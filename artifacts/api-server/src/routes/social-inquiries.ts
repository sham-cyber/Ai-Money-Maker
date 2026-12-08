import { getAuth } from "@clerk/express";
import { and, desc, eq } from "drizzle-orm";
import { Router, type RequestHandler, type Response } from "express";
import {
  AnalyzeSocialInquiryParams,
  AnalyzeSocialInquiryResponse,
  CreateSocialInquiryBody,
  CreateSocialInquiryResponse,
  ListSocialInquiriesResponse,
  ReviewSocialInquiryBody,
  ReviewSocialInquiryParams,
  ReviewSocialInquiryResponse,
} from "@workspace/api-zod";
import { db, socialInquiries } from "@workspace/db";
import {
  requireAIMasterEnabled,
  requireSIECallAllowance,
} from "../services/invoice-followup-settings";
import {
  prepareInboundSIEMessage,
  SIEMessageLimitError,
} from "../services/sie-ai-guardrails";
import { getOwnerCredential } from "../services/owner-api-vault";
import {
  analyzeSocialInquiryWithSIE,
  SocialInquirySIEError,
} from "../services/social-inquiry-sie";

const router = Router();

type SafeParseSchema<T> = {
  safeParse(
    input: unknown,
  ):
    | { success: true; data: T }
    | { success: false; error: { issues: Array<{ message: string }> } };
};

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to access social inquiries." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/invoice-followup/social-inquiries", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

function parseInput<T>(
  schema: SafeParseSchema<T>,
  input: unknown,
  res: Response,
): T | null {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    res.status(400).json({
      error:
        parsed.error.issues[0]?.message ??
        "Please check the submitted information.",
    });
    return null;
  }
  return parsed.data;
}

function parseId(rawId: string | string[], res: Response): number | null {
  const id = Number(Array.isArray(rawId) ? rawId[0] : rawId);
  if (!Number.isSafeInteger(id) || id < 1) {
    res.status(400).json({ error: "The inquiry ID is invalid." });
    return null;
  }
  return id;
}

async function findInquiry(ownerId: string, id: number) {
  const [inquiry] = await db
    .select()
    .from(socialInquiries)
    .where(and(eq(socialInquiries.ownerId, ownerId), eq(socialInquiries.id, id)))
    .limit(1);
  return inquiry;
}

router.get(
  "/invoice-followup/social-inquiries",
  async (_req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    const items = await db
      .select()
      .from(socialInquiries)
      .where(eq(socialInquiries.ownerId, ownerId))
      .orderBy(desc(socialInquiries.createdAt))
      .limit(100);
    res.json(ListSocialInquiriesResponse.parse({ items, total: items.length }));
  },
);

router.post(
  "/invoice-followup/social-inquiries",
  async (req, res): Promise<void> => {
    const input = parseInput(CreateSocialInquiryBody, req.body, res);
    if (!input) {
      return;
    }
    if (input.sourceMode === "demo" && process.env.NODE_ENV === "production") {
      res.status(404).json({ error: "Demo capture is disabled." });
      return;
    }
    if (input.sourceUrl) {
      try {
        if (new URL(input.sourceUrl).protocol !== "https:") {
          res.status(400).json({ error: "Source links must use HTTPS." });
          return;
        }
      } catch {
        res.status(400).json({ error: "The source link is invalid." });
        return;
      }
    }
    const messageText = input.messageText.trim();
    if (!messageText) {
      res.status(400).json({ error: "Add the message text to capture." });
      return;
    }

    const [created] = await db
      .insert(socialInquiries)
      .values({
        ownerId: ownerIdFrom(res),
        channel: input.channel,
        sourceMode: input.sourceMode ?? "manual",
        externalEventId: input.externalEventId ?? null,
        sourceUrl: input.sourceUrl ?? null,
        senderLabel: input.senderLabel?.trim() || null,
        messageText,
      })
      .onConflictDoNothing()
      .returning();

    if (created) {
      res.status(201).json(CreateSocialInquiryResponse.parse(created));
      return;
    }
    if (input.externalEventId) {
      const [existing] = await db
        .select()
        .from(socialInquiries)
        .where(
          and(
            eq(socialInquiries.ownerId, ownerIdFrom(res)),
            eq(socialInquiries.channel, input.channel),
            eq(socialInquiries.externalEventId, input.externalEventId),
          ),
        )
        .limit(1);
      if (existing) {
        res.json(CreateSocialInquiryResponse.parse(existing));
        return;
      }
    }
    res.status(409).json({ error: "This message could not be saved." });
  },
);

router.post(
  "/invoice-followup/social-inquiries/:inquiryId/analyze",
  async (req, res): Promise<void> => {
    const params = parseInput(AnalyzeSocialInquiryParams, req.params, res);
    if (!params) {
      return;
    }
    const inquiry = await findInquiry(ownerIdFrom(res), params.inquiryId);
    if (!inquiry) {
      res.status(404).json({ error: "Social inquiry not found." });
      return;
    }
    if (
      inquiry.channel === "telegram" &&
      inquiry.reviewStatus !== "reviewed"
    ) {
      res.status(409).json({
        error: "Review this Telegram message before preparing a suggestion.",
      });
      return;
    }

    let analysisText: string;
    try {
      analysisText = prepareInboundSIEMessage(inquiry.messageText);
    } catch (error) {
      if (error instanceof SIEMessageLimitError) {
        res.status(413).json({
          error: "This message exceeds the 1,000-word AI limit. The original is saved for manual review.",
        });
        return;
      }
      throw error;
    }
    if (!(await requireAIMasterEnabled(ownerIdFrom(res), res))) return;
    let apiKey: string | null = null;
    try {
      apiKey = await getOwnerCredential(ownerIdFrom(res), "sie");
    } catch {
      res.status(500).json({ error: "Could not open your private SIE settings." });
      return;
    }
    if (!apiKey) {
      res.status(503).json({
        error: "Save your own SIE API key in Owner → API settings to use AI.",
      });
      return;
    }
    if (!(await requireSIECallAllowance(ownerIdFrom(res), res, 1, [
      { modelId: "Qwen/Qwen3-4B-Instruct-2507", category: "other" },
    ]))) return;

    try {
      const suggestion = await analyzeSocialInquiryWithSIE(
        analysisText,
        apiKey,
        ownerIdFrom(res),
      );
      const [updated] = await db
        .update(socialInquiries)
        .set({ ...suggestion, analyzedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(socialInquiries.ownerId, ownerIdFrom(res)),
            eq(socialInquiries.id, inquiry.id),
          ),
        )
        .returning();
      res.json(AnalyzeSocialInquiryResponse.parse(updated));
    } catch (error) {
      req.log.error(
        { errorType: error instanceof Error ? error.name : "UnknownError" },
        "SIE social inquiry analysis failed",
      );
      if (
        error instanceof SocialInquirySIEError &&
        (error.kind === "not_configured" || error.kind === "invalid_key")
      ) {
        res.status(503).json({
          error:
            error.kind === "invalid_key"
              ? "SIE rejected this key. Check Owner → API settings."
              : "Save your own SIE API key in Owner → API settings.",
        });
        return;
      }
      if (error instanceof SIEMessageLimitError) {
        res.status(502).json({
          error: "SIE returned text outside the allowed message length.",
        });
        return;
      }
      res.status(502).json({ error: "SIE could not analyze this message. Try again." });
    }
  },
);

router.patch(
  "/invoice-followup/social-inquiries/:inquiryId/review",
  async (req, res): Promise<void> => {
    const params = parseInput(ReviewSocialInquiryParams, req.params, res);
    if (!params) {
      return;
    }
    const input = parseInput(ReviewSocialInquiryBody, req.body, res);
    if (!input) {
      return;
    }
    const existing = await findInquiry(ownerIdFrom(res), params.inquiryId);
    if (!existing) {
      res.status(404).json({ error: "Social inquiry not found." });
      return;
    }
    if (
      input.whatsappOptIn === true &&
      !input.consentEvidence?.trim()
    ) {
      res.status(400).json({
        error:
          "Record how the person explicitly agreed before enabling WhatsApp follow-up.",
      });
      return;
    }

    const optIn = input.whatsappOptIn ?? existing.whatsappOptIn;
    const [updated] = await db
      .update(socialInquiries)
      .set({
        reviewStatus:
          input.reviewStatus ??
          (existing.reviewStatus === "awaiting_review"
            ? "reviewed"
            : existing.reviewStatus),
        whatsappOptIn: input.reviewStatus === "dismissed" ? false : optIn,
        whatsappOptInAt:
          input.reviewStatus === "dismissed"
            ? null
            : input.whatsappOptIn === true
              ? new Date()
              : input.whatsappOptIn === false
                ? null
                : existing.whatsappOptInAt,
        consentEvidence:
          input.reviewStatus === "dismissed" || input.whatsappOptIn === false
            ? null
            : input.whatsappOptIn === true
              ? input.consentEvidence?.trim() ?? null
              : existing.consentEvidence,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(socialInquiries.ownerId, ownerIdFrom(res)),
          eq(socialInquiries.id, existing.id),
        ),
      )
      .returning();
    res.json(ReviewSocialInquiryResponse.parse(updated));
  },
);

export default router;
