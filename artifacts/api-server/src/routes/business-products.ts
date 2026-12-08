import { getAuth } from "@clerk/express";
import { and, count, desc, eq } from "drizzle-orm";
import { Router, type RequestHandler, type Response } from "express";
import {
  BusinessProductInput,
  BusinessProductResponse,
  BusinessProductsResponse,
} from "@workspace/api-zod";
import {
  businessProductVectorCache,
  businessProducts,
  businessSettings,
  db,
} from "@workspace/db";
import {
  getAIMasterState,
  reserveSIECall,
} from "../services/invoice-followup-settings";
import {
  BUSINESS_EMBEDDING_MODEL,
  BusinessKnowledgeAIError,
  encodeBusinessProductText,
} from "../services/business-knowledge-ai";
import {
  buildBusinessProductChunk,
  hashBusinessProductChunk,
} from "../services/business-products";
import {
  getOwnerProductVector,
  saveOwnerProductVector,
} from "../services/business-vector-cache";
import {
  releaseBusinessAIOperation,
  tryAcquireBusinessAIOperation,
} from "../services/business-ai-operation-lock";
import { getOwnerCredential } from "../services/owner-api-vault";

const router = Router();

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to manage your product library." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/business/products", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

function sameOrigin(req: Parameters<RequestHandler>[0]): boolean {
  const origin = req.get("origin");
  try {
    return Boolean(origin && new URL(origin).host === req.get("host"));
  } catch {
    return false;
  }
}

function serializeProduct(
  product: typeof businessProducts.$inferSelect,
  vectorReady: boolean,
) {
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    spec: product.spec,
    material: product.material,
    price: product.price,
    notes: product.notes,
    vectorReady,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

async function indexProduct(
  ownerId: string,
  product: typeof businessProducts.$inferSelect,
): Promise<{ ready: boolean; message: string }> {
  const chunkText = buildBusinessProductChunk(product);
  const contentHash = hashBusinessProductChunk(chunkText);
  const existing = await getOwnerProductVector(
    ownerId,
    product.id,
    BUSINESS_EMBEDDING_MODEL,
  );
  if (existing?.contentHash === contentHash) {
    return { ready: true, message: "This product already has a current vector." };
  }

  const aiState = await getAIMasterState(ownerId);
  if (!aiState.enabled) {
    return { ready: false, message: "Product saved. Turn on owner AI before indexing." };
  }
  const [settings] = await db
    .select({ aiAnalysisEnabled: businessSettings.aiAnalysisEnabled })
    .from(businessSettings)
    .where(eq(businessSettings.ownerId, ownerId))
    .limit(1);
  if (!settings?.aiAnalysisEnabled) {
    return { ready: false, message: "Product saved. Enable Business SIE analysis before indexing." };
  }
  const apiKey = await getOwnerCredential(ownerId, "sie").catch(() => null);
  if (!apiKey) {
    return { ready: false, message: "Product saved. Add your own SIE key before indexing." };
  }

  const currentState = await getAIMasterState(ownerId);
  const [currentSettings] = await db
    .select({ aiAnalysisEnabled: businessSettings.aiAnalysisEnabled })
    .from(businessSettings)
    .where(eq(businessSettings.ownerId, ownerId))
    .limit(1);
  if (!currentState.enabled || !currentSettings?.aiAnalysisEnabled) {
    return { ready: false, message: "Product saved. AI was stopped before indexing; no SIE request was sent." };
  }

  const allowance = await reserveSIECall(ownerId, 1, Date.now(), [
    { modelId: BUSINESS_EMBEDDING_MODEL, category: "product_index" },
  ]);
  if (!allowance.allowed) {
    return {
      ready: false,
      message: `Product saved. No SIE request was sent because the daily IST allowance is exhausted. The quota resets at midnight IST.`,
    };
  }

  const vector = await encodeBusinessProductText({ apiKey, text: chunkText });
  await saveOwnerProductVector({
    ownerId,
    productId: product.id,
    embeddingModel: BUSINESS_EMBEDDING_MODEL,
    contentHash,
    chunkText,
    vector,
  });
  return { ready: true, message: "Product saved and indexed with one SIE request." };
}

router.get("/business/products", async (req, res) => {
  const ownerId = ownerIdFrom(res);
  try {
    const products = await db
      .select()
      .from(businessProducts)
      .where(eq(businessProducts.ownerId, ownerId))
      .orderBy(desc(businessProducts.updatedAt))
      .limit(1_000);
    const vectorRows = products.length
      ? await db
        .select({ productId: businessProductVectorCache.productId })
        .from(businessProductVectorCache)
        .where(and(
          eq(businessProductVectorCache.ownerId, ownerId),
          eq(businessProductVectorCache.embeddingModel, BUSINESS_EMBEDDING_MODEL),
        ))
      : [];
    const readyIds = new Set(vectorRows.map((row) => row.productId));
    res.json(BusinessProductsResponse.parse(
      products.map((product) => serializeProduct(product, readyIds.has(product.id))),
    ));
  } catch (error) {
    req.log.error(
      { errorKind: error instanceof Error ? error.name : "UnknownError" },
      "Could not load the owner's product library",
    );
    res.status(500).json({ error: "The product library could not be loaded." });
  }
});

router.post("/business/products", async (req, res) => {
  const parsed = BusinessProductInput.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Check the product details." });
    return;
  }
  if (!sameOrigin(req)) {
    res.status(403).json({ error: "Save products from the signed-in Main app." });
    return;
  }

  const ownerId = ownerIdFrom(res);
  let savedProduct: typeof businessProducts.$inferSelect | undefined;
  try {
    savedProduct = await db.transaction(async (tx) => {
      if (parsed.data.productId) {
        const [previous] = await tx
          .select()
          .from(businessProducts)
          .where(and(
            eq(businessProducts.id, parsed.data.productId),
            eq(businessProducts.ownerId, ownerId),
          ))
          .limit(1);
        if (!previous) return undefined;

        const nextProductData = {
          name: parsed.data.name,
          category: parsed.data.category,
          spec: parsed.data.spec,
          material: parsed.data.material,
          price: parsed.data.price,
          notes: parsed.data.notes,
          updatedAt: new Date(),
        };
        const previousHash = hashBusinessProductChunk(buildBusinessProductChunk(previous));
        const nextHash = hashBusinessProductChunk(
          buildBusinessProductChunk({ id: previous.id, ...nextProductData }),
        );
        const [updated] = await tx
          .update(businessProducts)
          .set(nextProductData)
          .where(and(
            eq(businessProducts.id, parsed.data.productId),
            eq(businessProducts.ownerId, ownerId),
          ))
          .returning();
        if (previousHash !== nextHash) {
          await tx
            .delete(businessProductVectorCache)
            .where(and(
              eq(businessProductVectorCache.ownerId, ownerId),
              eq(businessProductVectorCache.productId, previous.id),
            ));
        }
        return updated;
      }

      const [existingCount] = await tx
        .select({ value: count() })
        .from(businessProducts)
        .where(eq(businessProducts.ownerId, ownerId));
      if ((existingCount?.value ?? 0) >= 1_000) {
        throw new Error("PRODUCT_LIBRARY_LIMIT");
      }
      const [created] = await tx
        .insert(businessProducts)
        .values({
          ownerId,
          name: parsed.data.name,
          category: parsed.data.category,
          spec: parsed.data.spec,
          material: parsed.data.material,
          price: parsed.data.price,
          notes: parsed.data.notes,
        })
        .returning();
      return created;
    });
  } catch (error) {
    if (error instanceof Error && error.message === "PRODUCT_LIBRARY_LIMIT") {
      res.status(409).json({ error: "This owner already has 1,000 products. Remove an old product before adding another." });
      return;
    }
    req.log.error(
      { errorKind: error instanceof Error ? error.name : "UnknownError" },
      "Could not save the owner's product",
    );
    res.status(500).json({ error: "The product could not be saved." });
    return;
  }

  if (!savedProduct) {
    res.status(404).json({ error: "That product was not found in your account." });
    return;
  }

  let indexStatus: { ready: boolean; message: string } = {
    ready: false,
    message: "Product saved. No SIE request was made.",
  };
  if (parsed.data.confirmSIEIndex) {
    if (!tryAcquireBusinessAIOperation(ownerId)) {
      indexStatus = {
        ready: false,
        message: "Product saved. Another AI operation is active, so indexing was not started.",
      };
    } else {
      try {
        indexStatus = await indexProduct(ownerId, savedProduct);
      } catch (error) {
        const timedOut = error instanceof BusinessKnowledgeAIError && error.kind === "timeout";
        indexStatus = {
          ready: false,
          message: timedOut
            ? "Product saved, but SIE indexing timed out. No retry was made."
            : "Product saved, but SIE indexing failed. No retry was made.",
        };
      } finally {
        releaseBusinessAIOperation(ownerId);
      }
    }
  }

  res.json({
    product: BusinessProductResponse.parse(
      serializeProduct(savedProduct, indexStatus.ready),
    ),
    indexMessage: indexStatus.message,
  });
});

router.delete("/business/products/:productId", async (req, res) => {
  if (!sameOrigin(req)) {
    res.status(403).json({ error: "Remove products from the signed-in Main app." });
    return;
  }
  const productId = Number(req.params.productId);
  if (!Number.isSafeInteger(productId) || productId < 1) {
    res.status(400).json({ error: "That product ID is invalid." });
    return;
  }
  const ownerId = ownerIdFrom(res);
  const deleted = await db
    .delete(businessProducts)
    .where(and(
      eq(businessProducts.id, productId),
      eq(businessProducts.ownerId, ownerId),
    ))
    .returning({ id: businessProducts.id });
  if (deleted.length === 0) {
    res.status(404).json({ error: "That product was not found in your account." });
    return;
  }
  res.status(204).end();
});

export default router;
