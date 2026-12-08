import { getAuth } from "@clerk/express";
import { and, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import express, {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import {
  AnalyzeAiCompanionCallRecordingResponse,
  AnalyzeAiCompanionBankMessageBody,
  AnalyzeAiCompanionBankMessageResponse,
  CreateAiCompanionHealthEntryBody,
  CreateAiCompanionHealthEntryResponse,
  DeleteAiCompanionCallReviewParams,
  DeleteAiCompanionBankMessageParams,
  DeleteAiCompanionHealthEntryParams,
  DeleteAiCompanionSuggestionParams,
  DeleteAiCompanionDataResponse,
  GenerateAiCompanionSuggestionBody,
  GenerateAiCompanionSuggestionResponse,
  GetAiCompanionCallReadinessResponse,
  GetAiCompanionFinanceSummaryResponse,
  GetAiCompanionSettingsResponse,
  ListAiCompanionCallReviewsResponse,
  ListAiCompanionBankMessagesResponse,
  ListAiCompanionHealthEntriesResponse,
  ListAiCompanionSuggestionsResponse,
  ReviewAiCompanionBankMessageBody,
  ReviewAiCompanionBankMessageParams,
  ReviewAiCompanionBankMessageResponse,
  UpdateAiCompanionHealthEntryBody,
  UpdateAiCompanionHealthEntryParams,
  UpdateAiCompanionHealthEntryResponse,
  UpdateAiCompanionSettingsBody,
  UpdateAiCompanionSettingsResponse,
} from "@workspace/api-zod";
import {
  aiCompanionBankMessages,
  aiCompanionCallReviews,
  aiCompanionHealthEntries,
  aiCompanionSettings,
  aiCompanionSuggestions,
  db,
} from "@workspace/db";
import {
  AiCompanionSIEError,
  extractBankMessageWithSIE,
  analyzeCallRecordingWithSIE,
  generateCompanionSuggestion,
} from "../services/ai-companion-sie";
import {
  requireAIMasterEnabled,
  requireSIECallAllowance,
} from "../services/invoice-followup-settings";
import { getOwnerCredential } from "../services/owner-api-vault";
import {
  prepareInboundSIEMessage,
  SIEMessageLimitError,
} from "../services/sie-ai-guardrails";

const router = Router();
const MAX_CALL_AUDIO_BYTES = 20 * 1024 * 1024;
const SUPPORTED_CALL_AUDIO_FORMATS = new Set([
  "wav",
  "mp3",
  "flac",
  "m4a",
  "ogg",
  "webm",
  "aac",
]);
const inFlightCallReviewOwners = new Set<string>();
const MAX_HEALTH_VALUE: Record<string, { unit: string; min: number; max: number }> = {
  weight_kg: { unit: "kg", min: 1, max: 1_000 },
  sleep_hours: { unit: "hours", min: 0, max: 24 },
  activity_minutes: { unit: "minutes", min: 0, max: 1_440 },
  resting_heart_rate: { unit: "bpm", min: 20, max: 260 },
  energy_rating: { unit: "out of 5", min: 1, max: 5 },
};

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to access your companion data." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/ai-companion", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

async function ownerSIEKey(ownerId: string, res: Response): Promise<string | null> {
  try {
    const apiKey = await getOwnerCredential(ownerId, "sie");
    if (apiKey) return apiKey;
    res.status(503).json({
      error: "Save your own SIE API key in Owner → API settings to use AI.",
    });
  } catch {
    res.status(500).json({ error: "Could not open your private SIE settings." });
  }
  return null;
}

async function getOrCreateSettings(ownerId: string) {
  await db
    .insert(aiCompanionSettings)
    .values({ ownerId })
    .onConflictDoNothing({ target: aiCompanionSettings.ownerId });
  const [settings] = await db
    .select()
    .from(aiCompanionSettings)
    .where(eq(aiCompanionSettings.ownerId, ownerId))
    .limit(1);
  if (!settings) {
    throw new Error("Companion settings could not be loaded.");
  }
  return settings;
}

function parseSIEError(error: unknown, res: Response): boolean {
  if (!(error instanceof AiCompanionSIEError)) {
    return false;
  }
  if (error.kind === "not_configured") {
    res.status(503).json({
      error: "Save your own SIE API key in Owner → API settings.",
    });
  } else if (error.kind === "invalid_key") {
    res.status(503).json({
      error: "SIE rejected this key. Check Owner → API settings.",
    });
  } else {
    res.status(502).json({
      error: "SIE could not produce a reliable result. Nothing was saved.",
    });
  }
  return true;
}

function currentMonthKey(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-01`;
}

function todayInIndia(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function audioSignatureMatches(buffer: Buffer, format: string): boolean {
  switch (format) {
    case "wav":
      return buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WAVE";
    case "mp3":
      return buffer.toString("ascii", 0, 3) === "ID3" ||
        (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
    case "flac":
      return buffer.toString("ascii", 0, 4) === "fLaC";
    case "m4a":
      return buffer.toString("ascii", 4, 8) === "ftyp";
    case "ogg":
      return buffer.toString("ascii", 0, 4) === "OggS";
    case "webm":
      return buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    case "aac":
      return buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0;
    default:
      return false;
  }
}

function callLabelFrom(req: Request): string {
  const encodedLabel = req.get("x-call-label");
  if (!encodedLabel) return "Call recording";
  let label = encodedLabel;
  try {
    label = decodeURIComponent(encodedLabel);
  } catch {
    // Keep the raw header and apply the same cleanup below.
  }
  return label.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120) ||
    "Call recording";
}

router.get("/ai-companion/settings", async (_req, res): Promise<void> => {
  const settings = await getOrCreateSettings(ownerIdFrom(res));
  res.json(GetAiCompanionSettingsResponse.parse(settings));
});

router.patch("/ai-companion/settings", async (req, res): Promise<void> => {
  const parsed = UpdateAiCompanionSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Check your companion preferences." });
    return;
  }
  if (parsed.data.callInsightsEnabled === true) {
    res.status(409).json({
      error:
        "Incoming WhatsApp audio is not supported by this setup. No calls can be captured or analyzed.",
    });
    return;
  }

  const ownerId = ownerIdFrom(res);
  await getOrCreateSettings(ownerId);
  const [updated] = await db
    .update(aiCompanionSettings)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(aiCompanionSettings.ownerId, ownerId))
    .returning();
  res.json(UpdateAiCompanionSettingsResponse.parse(updated));
});

router.get(
  "/ai-companion/health-entries",
  async (_req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    const entries = await db
      .select()
      .from(aiCompanionHealthEntries)
      .where(eq(aiCompanionHealthEntries.ownerId, ownerId))
      .orderBy(desc(aiCompanionHealthEntries.monthKey), aiCompanionHealthEntries.metric)
      .limit(250);
    res.json(ListAiCompanionHealthEntriesResponse.parse({ items: entries }));
  },
);

router.post(
  "/ai-companion/health-entries",
  async (req, res): Promise<void> => {
    const parsed = CreateAiCompanionHealthEntryBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the measurement and unit." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const settings = await getOrCreateSettings(ownerId);
    if (!settings.healthTrackingEnabled) {
      res.status(409).json({
        error: "Turn on monthly health tracking before adding a measurement.",
      });
      return;
    }
    if (!settings.selectedHealthMetrics.includes(parsed.data.metric)) {
      res.status(409).json({
        error: "Choose this metric in your companion settings before adding it.",
      });
      return;
    }
    const bounds = MAX_HEALTH_VALUE[parsed.data.metric];
    if (
      !bounds ||
      parsed.data.unit !== bounds.unit ||
      parsed.data.value < bounds.min ||
      parsed.data.value > bounds.max
    ) {
      res.status(400).json({
        error: "The value or unit is outside the supported range for this metric.",
      });
      return;
    }

    try {
      const [entry] = await db
        .insert(aiCompanionHealthEntries)
        .values({
          ownerId,
          metric: parsed.data.metric,
          value: parsed.data.value,
          unit: bounds.unit,
          monthKey: currentMonthKey(),
        })
        .returning();
      res
        .status(201)
        .json(CreateAiCompanionHealthEntryResponse.parse(entry));
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505"
      ) {
        res.status(409).json({
          error:
            "This metric already has an entry for this month. Edit the saved entry instead.",
        });
        return;
      }
      throw error;
    }
  },
);

router.patch(
  "/ai-companion/health-entries/:entryId",
  async (req, res): Promise<void> => {
    const params = UpdateAiCompanionHealthEntryParams.safeParse(req.params);
    const parsed = UpdateAiCompanionHealthEntryBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Check the measurement update." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const [entry] = await db
      .select()
      .from(aiCompanionHealthEntries)
      .where(
        and(
          eq(aiCompanionHealthEntries.ownerId, ownerId),
          eq(aiCompanionHealthEntries.id, params.data.entryId),
        ),
      )
      .limit(1);
    if (!entry) {
      res.status(404).json({ error: "Measurement not found." });
      return;
    }
    const bounds = MAX_HEALTH_VALUE[entry.metric];
    const value = parsed.data.value ?? entry.value;
    const unit = parsed.data.unit ?? entry.unit;
    if (
      !bounds ||
      unit !== bounds.unit ||
      value < bounds.min ||
      value > bounds.max
    ) {
      res.status(400).json({
        error: "The value or unit is outside the supported range for this metric.",
      });
      return;
    }
    const [updated] = await db
      .update(aiCompanionHealthEntries)
      .set({ value, unit, updatedAt: new Date() })
      .where(
        and(
          eq(aiCompanionHealthEntries.ownerId, ownerId),
          eq(aiCompanionHealthEntries.id, params.data.entryId),
        ),
      )
      .returning();
    res.json(UpdateAiCompanionHealthEntryResponse.parse(updated));
  },
);

router.delete(
  "/ai-companion/health-entries/:entryId",
  async (req, res): Promise<void> => {
    const params = DeleteAiCompanionHealthEntryParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "Choose a valid measurement." });
      return;
    }
    const deleted = await db
      .delete(aiCompanionHealthEntries)
      .where(
        and(
          eq(aiCompanionHealthEntries.ownerId, ownerIdFrom(res)),
          eq(aiCompanionHealthEntries.id, params.data.entryId),
        ),
      )
      .returning({ id: aiCompanionHealthEntries.id });
    if (!deleted.length) {
      res.status(404).json({ error: "Measurement not found." });
      return;
    }
    res.sendStatus(204);
  },
);

router.get(
  "/ai-companion/suggestions",
  async (_req, res): Promise<void> => {
    const suggestions = await db
      .select()
      .from(aiCompanionSuggestions)
      .where(eq(aiCompanionSuggestions.ownerId, ownerIdFrom(res)))
      .orderBy(desc(aiCompanionSuggestions.createdAt))
      .limit(50);
    res.json(
      ListAiCompanionSuggestionsResponse.parse({ items: suggestions }),
    );
  },
);

router.post(
  "/ai-companion/suggestions",
  async (req, res): Promise<void> => {
    const parsed = GenerateAiCompanionSuggestionBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Add context for the suggestion." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    if (!(await requireAIMasterEnabled(ownerId, res))) return;
    const apiKey = await ownerSIEKey(ownerId, res);
    if (!apiKey) return;
    const settings = await getOrCreateSettings(ownerId);
    if (!settings.suggestionsEnabled) {
      res.status(409).json({
        error: "Turn on daily suggestions in your companion settings first.",
      });
      return;
    }
    if (!(await requireSIECallAllowance(ownerId, res, 1, [
      { modelId: "Qwen/Qwen3-4B-Instruct-2507", category: "other" },
    ]))) return;

    try {
      const draft = await generateCompanionSuggestion({
        ...parsed.data,
        apiKey,
        ownerId,
        preferences: {
          mealPreferences: settings.mealPreferences,
          allergyNotes: settings.allergyNotes,
          meetingPreferences: settings.meetingPreferences,
          entertainmentPreferences: settings.entertainmentPreferences,
        },
      });
      const [suggestion] = await db
        .insert(aiCompanionSuggestions)
        .values({ ownerId, kind: parsed.data.kind, ...draft })
        .returning();
      res
        .status(201)
        .json(GenerateAiCompanionSuggestionResponse.parse(suggestion));
    } catch (error) {
      if (parseSIEError(error, res)) {
        return;
      }
      throw error;
    }
  },
);

router.delete(
  "/ai-companion/suggestions/:suggestionId",
  async (req, res): Promise<void> => {
    const params = DeleteAiCompanionSuggestionParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "Choose a valid suggestion." });
      return;
    }
    const deleted = await db
      .delete(aiCompanionSuggestions)
      .where(
        and(
          eq(aiCompanionSuggestions.ownerId, ownerIdFrom(res)),
          eq(aiCompanionSuggestions.id, params.data.suggestionId),
        ),
      )
      .returning({ id: aiCompanionSuggestions.id });
    if (!deleted.length) {
      res.status(404).json({ error: "Suggestion not found." });
      return;
    }
    res.sendStatus(204);
  },
);

router.get(
  "/ai-companion/bank-messages",
  async (_req, res): Promise<void> => {
    const items = await db
      .select()
      .from(aiCompanionBankMessages)
      .where(eq(aiCompanionBankMessages.ownerId, ownerIdFrom(res)))
      .orderBy(desc(aiCompanionBankMessages.createdAt))
      .limit(100);
    res.json(ListAiCompanionBankMessagesResponse.parse({ items }));
  },
);

router.post(
  "/ai-companion/bank-messages",
  async (req, res): Promise<void> => {
    const parsed = AnalyzeAiCompanionBankMessageBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Paste a bank notification to review." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    if (!(await requireAIMasterEnabled(ownerId, res))) return;
    const apiKey = await ownerSIEKey(ownerId, res);
    if (!apiKey) return;
    const settings = await getOrCreateSettings(ownerId);
    if (!settings.financeInsightsEnabled) {
      res.status(409).json({
        error: "Turn on financial insights before analyzing a message.",
      });
      return;
    }
    let boundedSourceText: string;
    try {
      boundedSourceText = prepareInboundSIEMessage(parsed.data.sourceText);
    } catch (error) {
      if (error instanceof SIEMessageLimitError) {
        res.status(413).json({
          error: "This message exceeds the 1,000-word AI limit. Shorten it before analysis.",
        });
        return;
      }
      throw error;
    }
    if (!(await requireSIECallAllowance(ownerId, res, 1, [
      { modelId: "urchade/gliner_multi-v2.1", category: "ocr" },
    ]))) return;

    try {
      const extraction = await extractBankMessageWithSIE(
        boundedSourceText,
        apiKey,
        ownerId,
      );
      const note =
        extraction.amount === null || extraction.direction === "unknown"
          ? `${extraction.note} Some transaction details are unclear; correct them before confirming.`
          : extraction.note;
      const [message] = await db
        .insert(aiCompanionBankMessages)
        .values({
          ownerId,
          sourceText: parsed.data.sourceText.trim(),
          transactionDate: extraction.transactionDate,
          direction: extraction.direction,
          amount: extraction.amount,
          merchant: extraction.merchant,
          category: extraction.category,
          aiNote: note,
          status: "pending",
        })
        .returning();
      res
        .status(201)
        .json(AnalyzeAiCompanionBankMessageResponse.parse(message));
    } catch (error) {
      if (parseSIEError(error, res)) {
        return;
      }
      throw error;
    }
  },
);

router.patch(
  "/ai-companion/bank-messages/:messageId",
  async (req, res): Promise<void> => {
    const params = ReviewAiCompanionBankMessageParams.safeParse(req.params);
    const parsed = ReviewAiCompanionBankMessageBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Check the transaction review." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const [message] = await db
      .select()
      .from(aiCompanionBankMessages)
      .where(
        and(
          eq(aiCompanionBankMessages.ownerId, ownerId),
          eq(aiCompanionBankMessages.id, params.data.messageId),
        ),
      )
      .limit(1);
    if (!message) {
      res.status(404).json({ error: "Bank message not found." });
      return;
    }
    if (message.status !== "pending") {
      res.status(409).json({
        error: "This proposal was already reviewed and cannot be changed.",
      });
      return;
    }
    if (
      parsed.data.status === "confirmed" &&
      (!parsed.data.transactionDate ||
        parsed.data.transactionDate.toISOString().slice(0, 10) > todayInIndia() ||
        parsed.data.amount === null ||
        parsed.data.amount <= 0 ||
        parsed.data.direction === "unknown")
    ) {
      res.status(400).json({
        error:
          "Confirm only after checking a past or current date, positive amount, and transaction direction.",
      });
      return;
    }
    const [updated] = await db
      .update(aiCompanionBankMessages)
      .set({
        ...parsed.data,
        transactionDate:
          parsed.data.transactionDate?.toISOString().slice(0, 10) ?? null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(aiCompanionBankMessages.ownerId, ownerId),
          eq(aiCompanionBankMessages.id, params.data.messageId),
          eq(aiCompanionBankMessages.status, "pending"),
        ),
      )
      .returning();
    res.json(ReviewAiCompanionBankMessageResponse.parse(updated));
  },
);

router.delete(
  "/ai-companion/bank-messages/:messageId",
  async (req, res): Promise<void> => {
    const params = DeleteAiCompanionBankMessageParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "Choose a valid bank message." });
      return;
    }
    const deleted = await db
      .delete(aiCompanionBankMessages)
      .where(
        and(
          eq(aiCompanionBankMessages.ownerId, ownerIdFrom(res)),
          eq(aiCompanionBankMessages.id, params.data.messageId),
        ),
      )
      .returning({ id: aiCompanionBankMessages.id });
    if (!deleted.length) {
      res.status(404).json({ error: "Bank message not found." });
      return;
    }
    res.sendStatus(204);
  },
);

router.get(
  "/ai-companion/finance-summary",
  async (_req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    const [currentYear, currentMonth] = currentMonthKey()
      .slice(0, 7)
      .split("-")
      .map(Number);
    const twelveMonthsAgo = new Date(Date.UTC(currentYear, currentMonth - 1, 1));
    twelveMonthsAgo.setUTCMonth(twelveMonthsAgo.getUTCMonth() - 11);
    const startMonth = twelveMonthsAgo.toISOString().slice(0, 7) + "-01";
    const monthExpression = sql<string>`to_char(${aiCompanionBankMessages.transactionDate}, 'YYYY-MM')`;
    const rows = await db
      .select({
        month: monthExpression,
        inflow: sql<number>`coalesce(sum(case when ${aiCompanionBankMessages.direction} = 'inflow' then ${aiCompanionBankMessages.amount} else 0 end), 0)::float`,
        outflow: sql<number>`coalesce(sum(case when ${aiCompanionBankMessages.direction} = 'outflow' then ${aiCompanionBankMessages.amount} else 0 end), 0)::float`,
      })
      .from(aiCompanionBankMessages)
      .where(
        and(
          eq(aiCompanionBankMessages.ownerId, ownerId),
          eq(aiCompanionBankMessages.status, "confirmed"),
          isNotNull(aiCompanionBankMessages.transactionDate),
          gte(aiCompanionBankMessages.transactionDate, startMonth),
          lte(aiCompanionBankMessages.transactionDate, todayInIndia()),
        ),
      )
      .groupBy(monthExpression)
      .orderBy(monthExpression);
    res.json(
      GetAiCompanionFinanceSummaryResponse.parse({
        items: rows.map((row) => ({
          ...row,
          inflow: Number(row.inflow),
          outflow: Number(row.outflow),
          net: Number(row.inflow) - Number(row.outflow),
        })),
      }),
    );
  },
);

router.get(
  "/ai-companion/call-readiness",
  async (_req, res): Promise<void> => {
    res.json(
      GetAiCompanionCallReadinessResponse.parse({
        enabled: false,
        reason:
          "Automatic phone and WhatsApp call capture are unavailable. Owners can upload existing recordings for review after confirming consent.",
        provider: "unsupported",
      }),
    );
  },
);

router.get("/ai-companion/call-reviews", async (_req, res): Promise<void> => {
  const reviews = await db
    .select()
    .from(aiCompanionCallReviews)
    .where(eq(aiCompanionCallReviews.ownerId, ownerIdFrom(res)))
    .orderBy(desc(aiCompanionCallReviews.createdAt))
    .limit(25);
  res.json(ListAiCompanionCallReviewsResponse.parse({ items: reviews }));
});

router.post(
  "/ai-companion/call-reviews",
  express.raw({
    type: ["audio/*", "application/octet-stream"],
    limit: MAX_CALL_AUDIO_BYTES,
  }),
  async (req, res): Promise<void> => {
    const format = req.get("x-audio-format")?.trim().toLowerCase() ?? "";
    const contentType = req.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
    const audio = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (req.get("x-call-consent") !== "confirmed") {
      res.status(400).json({
        error: "Confirm that everyone in the recording agreed to its analysis.",
      });
      return;
    }
    if (
      !SUPPORTED_CALL_AUDIO_FORMATS.has(format) ||
      (!contentType.startsWith("audio/") &&
        contentType !== "application/octet-stream") ||
      !audio.length ||
      audio.length > MAX_CALL_AUDIO_BYTES ||
      !audioSignatureMatches(audio, format)
    ) {
      res.status(415).json({
        error:
          "Upload a supported audio file (WAV, MP3, FLAC, M4A, OGG, WebM, or AAC).",
      });
      return;
    }

    const ownerId = ownerIdFrom(res);
    if (!(await requireAIMasterEnabled(ownerId, res))) return;
    const apiKey = await ownerSIEKey(ownerId, res);
    if (!apiKey) return;
    if (inFlightCallReviewOwners.has(ownerId)) {
      res.status(429).json({
        error: "A call review is already processing for this account.",
      });
      return;
    }
    if (!(await requireSIECallAllowance(ownerId, res, 2, [
      {
        modelId: process.env.SIE_CALL_TRANSCRIPTION_MODEL?.trim() ||
          "nvidia/parakeet-tdt-0.6b-v3",
        category: "voice",
      },
      { modelId: "Qwen/Qwen3-4B-Instruct-2507", category: "other" },
    ]))) return;
    inFlightCallReviewOwners.add(ownerId);

    try {
      const review = await analyzeCallRecordingWithSIE({
        audio,
        format,
        apiKey,
        ownerId,
      });
      const [saved] = await db
        .insert(aiCompanionCallReviews)
        .values({
          ownerId,
          contactLabel: callLabelFrom(req),
          sourceFormat: format,
          durationMs: review.durationMs,
          transcript: review.transcript,
          summary: review.summary,
          staleTalkPercent: review.staleTalkPercent,
          staleTalkExplanation: review.staleTalkExplanation,
          staleTalkExamples: review.staleTalkExamples,
          consentAttestedAt: new Date(),
        })
        .returning();
      res
        .status(201)
        .json(AnalyzeAiCompanionCallRecordingResponse.parse(saved));
    } catch (error) {
      if (!parseSIEError(error, res)) {
        throw error;
      }
    } finally {
      inFlightCallReviewOwners.delete(ownerId);
    }
  },
);

router.delete(
  "/ai-companion/call-reviews/:reviewId",
  async (req, res): Promise<void> => {
    const params = DeleteAiCompanionCallReviewParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "Choose a valid call review." });
      return;
    }
    const deleted = await db
      .delete(aiCompanionCallReviews)
      .where(
        and(
          eq(aiCompanionCallReviews.ownerId, ownerIdFrom(res)),
          eq(aiCompanionCallReviews.id, params.data.reviewId),
        ),
      )
      .returning({ id: aiCompanionCallReviews.id });
    if (!deleted.length) {
      res.status(404).json({ error: "Call review not found." });
      return;
    }
    res.sendStatus(204);
  },
);

router.delete("/ai-companion/data", async (_req, res): Promise<void> => {
  const ownerId = ownerIdFrom(res);
  const result = await db.transaction(async (tx) => {
    const health = await tx
      .delete(aiCompanionHealthEntries)
      .where(eq(aiCompanionHealthEntries.ownerId, ownerId))
      .returning({ id: aiCompanionHealthEntries.id });
    const suggestions = await tx
      .delete(aiCompanionSuggestions)
      .where(eq(aiCompanionSuggestions.ownerId, ownerId))
      .returning({ id: aiCompanionSuggestions.id });
    const bankMessages = await tx
      .delete(aiCompanionBankMessages)
      .where(eq(aiCompanionBankMessages.ownerId, ownerId))
      .returning({ id: aiCompanionBankMessages.id });
    const callReviews = await tx
      .delete(aiCompanionCallReviews)
      .where(eq(aiCompanionCallReviews.ownerId, ownerId))
      .returning({ id: aiCompanionCallReviews.id });
    const settings = await tx
      .delete(aiCompanionSettings)
      .where(eq(aiCompanionSettings.ownerId, ownerId))
      .returning({ id: aiCompanionSettings.id });
    return {
      healthEntriesDeleted: health.length,
      suggestionsDeleted: suggestions.length,
      bankMessagesDeleted: bankMessages.length,
      callReviewsDeleted: callReviews.length,
      settingsDeleted: settings.length,
    };
  });
  res.json(DeleteAiCompanionDataResponse.parse(result));
});

export default router;
