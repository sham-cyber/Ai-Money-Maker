import { and, eq, inArray, sql } from "drizzle-orm";
import {
  businessProductVectorCache,
  businessWorkflowVectorCache,
  db,
  type BusinessProductVector,
} from "@workspace/db";

export type WorkflowVector = {
  contentHash: string;
  vector: number[];
};

const workflowMemoryCache = new Map<string, number[]>();

function cacheKey(embeddingModel: string, contentHash: string) {
  return `${embeddingModel}:${contentHash}`;
}

export async function loadWorkflowVectors(
  embeddingModel: string,
  contentHashes: string[],
): Promise<Map<string, number[]>> {
  const uniqueHashes = [...new Set(contentHashes)];
  const vectors = new Map<string, number[]>();
  const missingHashes: string[] = [];

  for (const contentHash of uniqueHashes) {
    const cached = workflowMemoryCache.get(cacheKey(embeddingModel, contentHash));
    if (cached) vectors.set(contentHash, cached);
    else missingHashes.push(contentHash);
  }

  if (missingHashes.length === 0) return vectors;
  const rows = await db
    .select({
      contentHash: businessWorkflowVectorCache.contentHash,
      vectorJson: businessWorkflowVectorCache.vectorJson,
    })
    .from(businessWorkflowVectorCache)
    .where(and(
      eq(businessWorkflowVectorCache.embeddingModel, embeddingModel),
      inArray(businessWorkflowVectorCache.contentHash, missingHashes),
    ));

  for (const row of rows) {
    vectors.set(row.contentHash, row.vectorJson);
    workflowMemoryCache.set(
      cacheKey(embeddingModel, row.contentHash),
      row.vectorJson,
    );
  }
  return vectors;
}

export async function saveWorkflowVectors(
  embeddingModel: string,
  rows: WorkflowVector[],
): Promise<void> {
  const uniqueRows = [...new Map(rows.map((row) => [row.contentHash, row])).values()];
  if (uniqueRows.length === 0) return;

  await db
    .insert(businessWorkflowVectorCache)
    .values(uniqueRows.map((row) => ({
      embeddingModel,
      contentHash: row.contentHash,
      vectorJson: row.vector,
    })))
    .onConflictDoUpdate({
      target: [
        businessWorkflowVectorCache.embeddingModel,
        businessWorkflowVectorCache.contentHash,
      ],
      set: {
        vectorJson: sql`excluded.vector_json`,
        updatedAt: new Date(),
      },
    });

  for (const row of uniqueRows) {
    workflowMemoryCache.set(cacheKey(embeddingModel, row.contentHash), row.vector);
  }
}

export async function getOwnerProductVector(
  ownerId: string,
  productId: number,
  embeddingModel: string,
): Promise<BusinessProductVector | null> {
  const [row] = await db
    .select()
    .from(businessProductVectorCache)
    .where(and(
      eq(businessProductVectorCache.ownerId, ownerId),
      eq(businessProductVectorCache.productId, productId),
      eq(businessProductVectorCache.embeddingModel, embeddingModel),
    ))
    .limit(1);
  return row ?? null;
}

export async function listOwnerProductVectors(
  ownerId: string,
  embeddingModel: string,
): Promise<BusinessProductVector[]> {
  return db
    .select()
    .from(businessProductVectorCache)
    .where(and(
      eq(businessProductVectorCache.ownerId, ownerId),
      eq(businessProductVectorCache.embeddingModel, embeddingModel),
    ))
    .limit(1_000);
}

export async function saveOwnerProductVector(input: {
  ownerId: string;
  productId: number;
  embeddingModel: string;
  contentHash: string;
  chunkText: string;
  vector: number[];
}): Promise<void> {
  await db
    .insert(businessProductVectorCache)
    .values({
      ownerId: input.ownerId,
      productId: input.productId,
      embeddingModel: input.embeddingModel,
      contentHash: input.contentHash,
      chunkText: input.chunkText,
      vectorJson: input.vector,
    })
    .onConflictDoUpdate({
      target: [
        businessProductVectorCache.ownerId,
        businessProductVectorCache.productId,
        businessProductVectorCache.embeddingModel,
      ],
      set: {
        contentHash: input.contentHash,
        chunkText: input.chunkText,
        vectorJson: input.vector,
        updatedAt: new Date(),
      },
    });
}
