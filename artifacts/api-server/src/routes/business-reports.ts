import { getAuth } from "@clerk/express";
import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import {
  CloseBusinessDailyReportBody,
  CloseBusinessDailyReportParams,
  CloseBusinessDailyReportResponse,
  BusinessSupervisorReviewInput,
  BusinessSupervisorReviewResponse,
  BusinessSupervisorReviewsResponse,
  BusinessQaChunkInput,
  BusinessQaChunkResponse,
  BusinessQaChunksResponse,
  BusinessAnswerDictionaryEntryResponse,
  BusinessAnswerDictionaryEntriesResponse,
  BusinessAnswerDictionaryMetricsResponse,
  BusinessAnswerFeedbackInput,
  BusinessKnowledgeAnswerInput,
  BusinessKnowledgeAnswerResponse,
  BusinessKnowledgeRetrieveInput,
  BusinessKnowledgeRetrieveResponse,
  CreateBusinessManagerBody,
  CreateBusinessManagerResponse,
  DeactivateBusinessManagerParams,
  GetBusinessWorkspaceResponse,
  RecordBusinessReportCallOutcomeBody,
  RecordBusinessReportCallOutcomeParams,
  RecordBusinessReportCallOutcomeResponse,
  SendBusinessReportFollowupBody,
  SendBusinessReportFollowupParams,
  SendBusinessReportFollowupResponse,
  UpdateBusinessManagerBody,
  UpdateBusinessManagerParams,
  UpdateBusinessManagerResponse,
  UpdateBusinessSettingsBody,
  UpdateBusinessSettingsResponse,
} from "@workspace/api-zod";
import {
  businessDailyReports,
  businessAnswerDictionary,
  businessAgentReviews,
  businessManagers,
  businessQaChunks,
  businessProducts,
  businessSettings,
  businessVoiceRecordings,
  db,
} from "@workspace/db";
import { normalizeWhatsAppPhoneNumber } from "../services/invoice-followup-reminders";
import {
  getBusinessWhatsAppReadiness,
  sendBusinessReportFollowup,
} from "../services/business-report-automation";
import { businessVoiceRecordingResponse } from "../services/business-voice-recordings";
import { getOwnerCredential } from "../services/owner-api-vault";
import { getAIMasterState, reserveSIECall } from "../services/invoice-followup-settings";
import {
  BUSINESS_AGENT_MODEL,
  BusinessAgentAIError,
  runSupervisorReview,
} from "../services/business-agent-ai";
import {
  BusinessWorkflowRAGError,
  formatWorkflowPolicyForPrompt,
  getBusinessWorkflowPolicyChunks,
  retrieveBusinessWorkflowPolicies,
} from "../services/business-workflow-rag";
import {
  formatOwnerQaChunks,
  retrieveOwnerQaChunks,
} from "../services/business-qa-rag";
import {
  answerBusinessKnowledgeQuestion,
  BusinessKnowledgeAIError,
  BUSINESS_EMBEDDING_MODEL,
  BUSINESS_KNOWLEDGE_MODEL,
  BUSINESS_RERANKER_MODEL,
  getWorkflowVectorContentHash,
} from "../services/business-knowledge-ai";
import {
  BUSINESS_FIXED_ANSWER,
  buildBusinessAnswerRequestHash,
  countBusinessAnswerWords,
  calculateBusinessAnswerByteSavings,
  hashBusinessAnswer,
} from "../services/business-answer-dictionary";
import {
  buildBusinessProductChunk,
  hashBusinessProductChunk,
  retrieveOwnerProducts,
} from "../services/business-products";
import {
  listOwnerProductVectors,
  loadWorkflowVectors,
  saveWorkflowVectors,
} from "../services/business-vector-cache";
import {
  isBusinessAIOperationActive,
  releaseBusinessAIOperation,
  tryAcquireBusinessAIOperation,
} from "../services/business-ai-operation-lock";

const router = Router();

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to access your business reports." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/business", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

function serializeManager(manager: typeof businessManagers.$inferSelect) {
  return {
    id: manager.id,
    name: manager.name,
    role: manager.role,
    phone: manager.phone,
    whatsappConsentConfirmed: manager.whatsappConsentConfirmed,
    consentGrantedAt: manager.consentGrantedAt,
    consentEvidence: manager.consentEvidence,
    active: manager.active,
    createdAt: manager.createdAt,
    updatedAt: manager.updatedAt,
  };
}

function serializeReport(
  report: typeof businessDailyReports.$inferSelect,
  manager: { name: string; role: string; phone: string },
) {
  return {
    id: report.id,
    managerId: report.managerId,
    managerName: manager.name,
    managerRole: manager.role,
    managerPhone: manager.phone,
    reportDate: report.reportDate,
    scheduledAt: report.scheduledAt,
    status: report.status,
    requestSentAt: report.requestSentAt,
    reminderSentAt: report.reminderSentAt,
    reportText: report.reportText,
    reportReceivedAt: report.reportReceivedAt,
    analysisStage: report.analysisStage,
    summary: report.summary,
    financialSignal: report.financialSignal,
    financialReason: report.financialReason,
    financialEvidenceRefs: report.financialEvidenceRefs,
    financialEvidence: report.financialEvidence,
    draftQuestion: report.draftQuestion,
    ownerQuestion: report.ownerQuestion,
    followupSentAt: report.followupSentAt,
    followupReplyText: report.followupReplyText,
    followupReplyReceivedAt: report.followupReplyReceivedAt,
    followupAssessment: report.followupAssessment,
    followupAssessmentNote: report.followupAssessmentNote,
    manualCallDurationSeconds: report.manualCallDurationSeconds,
    manualCallOutcome: report.manualCallOutcome,
    manualCallCompletedAt: report.manualCallCompletedAt,
    ownerNote: report.ownerNote,
    lastError: report.lastError,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
  };
}

async function getOrCreateSettings(ownerId: string) {
  await db
    .insert(businessSettings)
    .values({ ownerId })
    .onConflictDoNothing({ target: businessSettings.ownerId });
  const [settings] = await db
    .select()
    .from(businessSettings)
    .where(eq(businessSettings.ownerId, ownerId))
    .limit(1);
  if (!settings) throw new Error("Business settings could not be loaded.");
  return settings;
}

function todayInIndia(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function createReplyCode(): string {
  return randomBytes(4).toString("hex").toUpperCase();
}

router.get("/business/workspace", async (_req: Request, res: Response) => {
  const ownerId = ownerIdFrom(res);
  const [settings, managerRows, reportRows, voiceRows] = await Promise.all([
    getOrCreateSettings(ownerId),
    db
      .select()
      .from(businessManagers)
      .where(eq(businessManagers.ownerId, ownerId))
      .orderBy(businessManagers.role, businessManagers.name),
    db
      .select({
        report: businessDailyReports,
        manager: {
          name: businessManagers.name,
          role: businessManagers.role,
          phone: businessManagers.phone,
        },
      })
      .from(businessDailyReports)
      .innerJoin(
        businessManagers,
        eq(businessManagers.id, businessDailyReports.managerId),
      )
      .where(eq(businessDailyReports.ownerId, ownerId))
      .orderBy(desc(businessDailyReports.reportDate), desc(businessDailyReports.updatedAt))
      .limit(100),
    db
      .select({
        recording: businessVoiceRecordings,
        managerName: businessManagers.name,
      })
      .from(businessVoiceRecordings)
      .innerJoin(
        businessManagers,
        eq(businessManagers.id, businessVoiceRecordings.managerId),
      )
      .where(eq(businessVoiceRecordings.ownerId, ownerId))
      .orderBy(desc(businessVoiceRecordings.createdAt))
      .limit(100),
  ]);
  const aiConfigured = Boolean(
    await getOwnerCredential(ownerId, "sie").catch(() => null),
  );

  const workspace = GetBusinessWorkspaceResponse.parse({
    today: todayInIndia(),
    settings: {
      aiAnalysisEnabled: settings.aiAnalysisEnabled,
      aiConfigured,
      updatedAt: settings.updatedAt,
    },
    readiness: await getBusinessWhatsAppReadiness(ownerId),
    managers: managerRows.map(serializeManager),
    reports: reportRows.map((row) =>
      serializeReport(row.report, row.manager),
    ),
    voiceRecordings: voiceRows.map((row) =>
      businessVoiceRecordingResponse(row.recording, row.managerName),
    ),
  });
  res.json(workspace);
});

router.get("/business/supervisor-reviews", async (req: Request, res: Response) => {
  const ownerId = ownerIdFrom(res);
  const requestedDate = typeof req.query.date === "string" ? req.query.date : "";
  const parsedDate = requestedDate ? new Date(`${requestedDate}T12:00:00Z`) : null;
  const validDate = Boolean(
    !requestedDate ||
    (/^\d{4}-\d{2}-\d{2}$/u.test(requestedDate) &&
      parsedDate &&
      !Number.isNaN(parsedDate.getTime()) &&
      parsedDate.toISOString().slice(0, 10) === requestedDate),
  );
  if (!validDate) {
    res.status(400).json({ error: "Choose a valid report date." });
    return;
  }
  const rows = await db
    .select()
    .from(businessAgentReviews)
    .where(validDate
      ? and(eq(businessAgentReviews.ownerId, ownerId), eq(businessAgentReviews.reviewDate, requestedDate))
      : eq(businessAgentReviews.ownerId, ownerId))
    .orderBy(desc(businessAgentReviews.createdAt))
    .limit(20);
  res.json(BusinessSupervisorReviewsResponse.parse(rows.map((row) => ({
    ...row,
    createdAt: row.createdAt,
  }))));
});

router.get("/business/qa-chunks", async (_req: Request, res: Response) => {
  const ownerId = ownerIdFrom(res);
  const rows = await db
    .select({
      id: businessQaChunks.id,
      question: businessQaChunks.question,
      answer: businessQaChunks.answer,
      createdAt: businessQaChunks.createdAt,
    })
    .from(businessQaChunks)
    .where(eq(businessQaChunks.ownerId, ownerId))
    .orderBy(desc(businessQaChunks.createdAt))
    .limit(100);
  res.json(BusinessQaChunksResponse.parse(rows));
});

router.post("/business/qa-chunks", async (req: Request, res: Response) => {
  const parsed = BusinessQaChunkInput.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Review the Q&A and confirm approval.",
    });
    return;
  }
  const ownerId = ownerIdFrom(res);
  const origin = req.get("origin");
  let sameOrigin = false;
  try {
    sameOrigin = Boolean(origin && new URL(origin).host === req.get("host"));
  } catch {
    sameOrigin = false;
  }
  if (!sameOrigin) {
    res.status(403).json({ error: "Save this answer from the signed-in Main app." });
    return;
  }
  const [existing] = await db
    .select({ id: businessQaChunks.id })
    .from(businessQaChunks)
    .where(and(
      eq(businessQaChunks.ownerId, ownerId),
      eq(businessQaChunks.question, parsed.data.question),
    ))
    .limit(1);
  if (existing) {
    res.status(409).json({ error: "That question is already saved in your private Q&A set." });
    return;
  }
  const existingRows = await db
    .select({ id: businessQaChunks.id })
    .from(businessQaChunks)
    .where(eq(businessQaChunks.ownerId, ownerId))
    .limit(100);
  if (existingRows.length >= 100) {
    res.status(409).json({ error: "Your private Q&A set already has 100 entries." });
    return;
  }
  const [saved] = await db
    .insert(businessQaChunks)
    .values({
      ownerId,
      question: parsed.data.question,
      answer: parsed.data.answer,
    })
    .returning({
      id: businessQaChunks.id,
      question: businessQaChunks.question,
      answer: businessQaChunks.answer,
      createdAt: businessQaChunks.createdAt,
    });
  if (!saved) {
    res.status(500).json({ error: "The approved answer could not be saved." });
    return;
  }
  res.status(201).json(BusinessQaChunkResponse.parse(saved));
});

router.delete("/business/qa-chunks/:chunkId", async (req: Request, res: Response) => {
  const ownerId = ownerIdFrom(res);
  const chunkId = Number(req.params.chunkId);
  if (!Number.isSafeInteger(chunkId) || chunkId <= 0) {
    res.status(400).json({ error: "Choose a valid Q&A entry." });
    return;
  }
  const origin = req.get("origin");
  let sameOrigin = false;
  try {
    sameOrigin = Boolean(origin && new URL(origin).host === req.get("host"));
  } catch {
    sameOrigin = false;
  }
  if (!sameOrigin) {
    res.status(403).json({ error: "Remove this answer from the signed-in Main app." });
    return;
  }
  const deleted = await db
    .delete(businessQaChunks)
    .where(and(
      eq(businessQaChunks.ownerId, ownerId),
      eq(businessQaChunks.id, chunkId),
    ))
    .returning({ id: businessQaChunks.id });
  if (deleted.length === 0) {
    res.status(404).json({ error: "That Q&A entry was not found for this owner." });
    return;
  }
  res.status(204).end();
});

router.get("/business/answer-dictionary", async (_req: Request, res: Response) => {
  const ownerId = ownerIdFrom(res);
  const rows = await db
    .select({
      id: businessAnswerDictionary.id,
      question: businessAnswerDictionary.question,
      answer: businessAnswerDictionary.answer,
      feedbackStatus: businessAnswerDictionary.feedbackStatus,
      createdAt: businessAnswerDictionary.createdAt,
    })
    .from(businessAnswerDictionary)
    .where(eq(businessAnswerDictionary.ownerId, ownerId))
    .orderBy(desc(businessAnswerDictionary.createdAt))
    .limit(100);
  res.json(BusinessAnswerDictionaryEntriesResponse.parse(rows));
});

router.get("/business/answer-dictionary/metrics", async (_req: Request, res: Response) => {
  const [totals] = await db
    .select({
      savedAnswerCount: sql<number>`COUNT(*)::int`,
      codeReuseCount: sql<number>`COALESCE(SUM(${businessAnswerDictionary.codeReuseCount}), 0)::int`,
      answerBytesSaved: sql<number>`COALESCE(SUM(${businessAnswerDictionary.answerBytesSavedTotal}), 0)::int`,
    })
    .from(businessAnswerDictionary)
    .where(eq(businessAnswerDictionary.ownerId, ownerIdFrom(res)));
  const codeReuseCount = Number(totals?.codeReuseCount ?? 0);
  const answerBytesSaved = Number(totals?.answerBytesSaved ?? 0);
  res.json(BusinessAnswerDictionaryMetricsResponse.parse({
    savedAnswerCount: Number(totals?.savedAnswerCount ?? 0),
    codeReuseCount,
    answerBytesSaved,
    estimatedOutputTokensSaved: Math.floor(answerBytesSaved / 4),
    sieRequestsSkipped: codeReuseCount * 3,
  }));
});

router.get("/business/answer-dictionary/:answerId", async (req: Request, res: Response) => {
  const answerId = Number(req.params.answerId);
  if (!Number.isSafeInteger(answerId) || answerId <= 0) {
    res.status(400).json({ error: "Choose a valid saved answer code." });
    return;
  }
  const [entry] = await db
    .select({
      id: businessAnswerDictionary.id,
      question: businessAnswerDictionary.question,
      answer: businessAnswerDictionary.answer,
      feedbackStatus: businessAnswerDictionary.feedbackStatus,
      createdAt: businessAnswerDictionary.createdAt,
    })
    .from(businessAnswerDictionary)
    .where(and(
      eq(businessAnswerDictionary.ownerId, ownerIdFrom(res)),
      eq(businessAnswerDictionary.id, answerId),
    ))
    .limit(1);
  if (!entry) {
    res.status(404).json({ error: "That DP code was not found for this owner." });
    return;
  }
  res.json(BusinessAnswerDictionaryEntryResponse.parse(entry));
});

router.patch("/business/answer-dictionary/:answerId/feedback", async (req: Request, res: Response) => {
  const parsed = BusinessAnswerFeedbackInput.safeParse(req.body);
  const answerId = Number(req.params.answerId);
  if (!parsed.success || !Number.isSafeInteger(answerId) || answerId <= 0) {
    res.status(400).json({ error: "Choose a saved answer and select OK or Not OK." });
    return;
  }
  const ownerId = ownerIdFrom(res);
  const origin = req.get("origin");
  let sameOrigin = false;
  try {
    sameOrigin = Boolean(origin && new URL(origin).host === req.get("host"));
  } catch {
    sameOrigin = false;
  }
  if (!sameOrigin) {
    res.status(403).json({ error: "Review this answer from the signed-in Main app." });
    return;
  }
  const [updated] = await db
    .update(businessAnswerDictionary)
    .set({
      feedbackStatus: parsed.data.feedback,
      feedbackAt: new Date(),
    })
    .where(and(
      eq(businessAnswerDictionary.ownerId, ownerId),
      eq(businessAnswerDictionary.id, answerId),
    ))
    .returning({
      id: businessAnswerDictionary.id,
      feedbackStatus: businessAnswerDictionary.feedbackStatus,
    });
  if (!updated) {
    res.status(404).json({ error: "That answer was not found for this owner." });
    return;
  }
  res.json(updated);
});

router.post("/business/knowledge-retrieve", async (req: Request, res: Response) => {
  const parsed = BusinessKnowledgeRetrieveInput.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Enter a short local search question." });
    return;
  }
  const ownerId = ownerIdFrom(res);
  const origin = req.get("origin");
  let sameOrigin = false;
  try {
    sameOrigin = Boolean(origin && new URL(origin).host === req.get("host"));
  } catch {
    sameOrigin = false;
  }
  if (!sameOrigin) {
    res.status(403).json({ error: "Search from the signed-in Main app." });
    return;
  }

  try {
    const ownerQaRows = await db
      .select({
        id: businessQaChunks.id,
        question: businessQaChunks.question,
        answer: businessQaChunks.answer,
        createdAt: businessQaChunks.createdAt,
      })
      .from(businessQaChunks)
      .where(eq(businessQaChunks.ownerId, ownerId))
      .orderBy(desc(businessQaChunks.createdAt))
      .limit(100);
    const products = await db
      .select()
      .from(businessProducts)
      .where(eq(businessProducts.ownerId, ownerId))
      .orderBy(desc(businessProducts.updatedAt))
      .limit(1_000);
    const productVectors = await listOwnerProductVectors(ownerId, BUSINESS_EMBEDDING_MODEL);
    const productsById = new Map(products.map((product) => [product.id, product]));
    const currentVectorIds = new Set(productVectors.flatMap((vector) => {
      const product = productsById.get(vector.productId);
      if (
        !product ||
        hashBusinessProductChunk(buildBusinessProductChunk(product)) !== vector.contentHash
      ) return [];
      return [product.id];
    }));
    const ownerQaChunks = retrieveOwnerQaChunks(parsed.data.question, ownerQaRows, 2);
    const workflowChunks = await retrieveBusinessWorkflowPolicies(parsed.data.question, 2);
    const productMatches = retrieveOwnerProducts(
      parsed.data.question,
      products,
      currentVectorIds,
      2,
    );
    res.json(BusinessKnowledgeRetrieveResponse.parse({
      workflowChunks: workflowChunks.map((chunk) => ({
        chunkId: chunk.chunk_id,
        page: chunk.page,
        flow: chunk.flow,
        sourceRefs: chunk.source_refs,
      })),
      ownerQaChunks: ownerQaChunks.map((chunk) => ({
        id: chunk.id,
        question: chunk.question,
        answer: chunk.answer,
      })),
      productMatches: productMatches.map((product) => ({
        productId: product.id,
        name: product.name,
        category: product.category,
        spec: product.spec,
        material: product.material,
        price: product.price,
        notes: product.notes,
        vectorReady: product.vectorReady,
      })),
    }));
  } catch (error) {
    if (error instanceof BusinessWorkflowRAGError) {
      res.status(502).json({ error: error.message });
      return;
    }
    req.log.error(
      { errorKind: error instanceof Error ? error.name : "UnknownError" },
      "Business local knowledge retrieval failed",
    );
    res.status(500).json({ error: "Local business guidance could not be searched." });
  }
});

router.post("/business/knowledge-answer", async (req: Request, res: Response) => {
  const parsed = BusinessKnowledgeAnswerInput.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Enter a short question and choose Fixed or Saving." });
    return;
  }
  const ownerId = ownerIdFrom(res);
  const origin = req.get("origin");
  let sameOrigin = false;
  try {
    sameOrigin = Boolean(origin && new URL(origin).host === req.get("host"));
  } catch {
    sameOrigin = false;
  }
  if (!sameOrigin) {
    res.status(403).json({ error: "Ask from the signed-in Main app." });
    return;
  }

  if (parsed.data.mode === "fixed") {
    try {
      const [workflowChunks, ownerQaRows, products] = await Promise.all([
        getBusinessWorkflowPolicyChunks(),
        db
          .select({
            id: businessQaChunks.id,
            question: businessQaChunks.question,
            answer: businessQaChunks.answer,
            createdAt: businessQaChunks.createdAt,
          })
          .from(businessQaChunks)
          .where(eq(businessQaChunks.ownerId, ownerId))
          .orderBy(desc(businessQaChunks.createdAt))
          .limit(100),
        db
          .select()
          .from(businessProducts)
          .where(eq(businessProducts.ownerId, ownerId))
          .orderBy(desc(businessProducts.updatedAt))
          .limit(1_000),
      ]);
      const requestHash = buildBusinessAnswerRequestHash({
        ownerId,
        question: parsed.data.question,
        workflowChunks,
        ownerQaChunks: ownerQaRows,
        products,
      });
      const [saved] = await db
        .select({
          id: businessAnswerDictionary.id,
          answer: businessAnswerDictionary.answer,
          answerHash: businessAnswerDictionary.answerHash,
          feedbackStatus: businessAnswerDictionary.feedbackStatus,
        })
        .from(businessAnswerDictionary)
        .where(and(
          eq(businessAnswerDictionary.ownerId, ownerId),
          eq(businessAnswerDictionary.requestHash, requestHash),
          eq(businessAnswerDictionary.feedbackStatus, "ok"),
        ))
        .orderBy(desc(businessAnswerDictionary.createdAt))
        .limit(1);
      const validSaved = saved && hashBusinessAnswer(saved.answer) === saved.answerHash
        ? saved
        : undefined;
      const answer = validSaved?.answer ?? BUSINESS_FIXED_ANSWER;
      res.json(BusinessKnowledgeAnswerResponse.parse({
        answer,
        answerCode: null,
        encodedOutput: false,
        mode: "fixed",
        answerId: validSaved?.id ?? null,
        saved: Boolean(validSaved),
        fallback: !validSaved,
        feedbackStatus: validSaved?.feedbackStatus ?? null,
        workflowChunkIds: [],
        qaChunkIds: [],
        productIds: [],
        embeddingModel: "not used",
        rerankerModel: "not used",
        model: "owner answer dictionary",
        sieRequestCount: 0,
        sieReservedCallCount: 0,
        inputWords: 0,
        outputWords: countBusinessAnswerWords(answer),
        cosineCandidateCount: 0,
      }));
    } catch (error) {
      req.log.error(
        { errorKind: error instanceof Error ? error.name : "UnknownError" },
        "Fixed business answer lookup failed",
      );
      res.json(BusinessKnowledgeAnswerResponse.parse({
        answer: BUSINESS_FIXED_ANSWER,
        answerCode: null,
        encodedOutput: false,
        mode: "fixed",
        answerId: null,
        saved: false,
        fallback: true,
        feedbackStatus: null,
        workflowChunkIds: [],
        qaChunkIds: [],
        productIds: [],
        embeddingModel: "not used",
        rerankerModel: "not used",
        model: "owner answer dictionary",
        sieRequestCount: 0,
        sieReservedCallCount: 0,
        inputWords: 0,
        outputWords: countBusinessAnswerWords(BUSINESS_FIXED_ANSWER),
        cosineCandidateCount: 0,
      }));
    }
    return;
  }

  if (isBusinessAIOperationActive(ownerId)) {
    res.status(409).json({ error: "Another owner-triggered AI request is running. Wait for it to finish." });
    return;
  }

  if (!tryAcquireBusinessAIOperation(ownerId)) {
    res.status(409).json({ error: "Another owner-triggered AI request is running. Wait for it to finish." });
    return;
  }
  try {
    const workflowChunks = await getBusinessWorkflowPolicyChunks();
    const ownerQaRows = await db
      .select({
        id: businessQaChunks.id,
        question: businessQaChunks.question,
        answer: businessQaChunks.answer,
        createdAt: businessQaChunks.createdAt,
      })
      .from(businessQaChunks)
      .where(eq(businessQaChunks.ownerId, ownerId))
      .orderBy(desc(businessQaChunks.createdAt))
      .limit(100);
    const products = await db
      .select()
      .from(businessProducts)
      .where(eq(businessProducts.ownerId, ownerId))
      .orderBy(desc(businessProducts.updatedAt))
      .limit(1_000);
    const answerRequestHash = buildBusinessAnswerRequestHash({
      ownerId,
      question: parsed.data.question,
      workflowChunks,
      ownerQaChunks: ownerQaRows,
      products,
    });
    const [savedCode] = await db
      .select({
        id: businessAnswerDictionary.id,
        answer: businessAnswerDictionary.answer,
        answerHash: businessAnswerDictionary.answerHash,
        feedbackStatus: businessAnswerDictionary.feedbackStatus,
      })
      .from(businessAnswerDictionary)
      .where(and(
        eq(businessAnswerDictionary.ownerId, ownerId),
        eq(businessAnswerDictionary.requestHash, answerRequestHash),
        or(
          eq(businessAnswerDictionary.feedbackStatus, "ok"),
          isNull(businessAnswerDictionary.feedbackStatus),
        ),
      ))
      .orderBy(desc(businessAnswerDictionary.createdAt))
      .limit(1);
    if (savedCode && hashBusinessAnswer(savedCode.answer) === savedCode.answerHash) {
      const savings = calculateBusinessAnswerByteSavings(savedCode.answer, savedCode.id);
      const [usage] = await db
        .update(businessAnswerDictionary)
        .set({
          codeReuseCount: sql`${businessAnswerDictionary.codeReuseCount} + 1`,
          answerBytesSavedTotal: sql`${businessAnswerDictionary.answerBytesSavedTotal} + ${savings.answerBytesSaved}`,
        })
        .where(and(
          eq(businessAnswerDictionary.ownerId, ownerId),
          eq(businessAnswerDictionary.id, savedCode.id),
          eq(businessAnswerDictionary.requestHash, answerRequestHash),
          eq(businessAnswerDictionary.answerHash, savedCode.answerHash),
        ))
        .returning({ id: businessAnswerDictionary.id });
      if (!usage) {
        throw new Error("The exact DP code could not be recorded.");
      }
      res.json(BusinessKnowledgeAnswerResponse.parse({
        answer: null,
        answerCode: savedCode.id,
        encodedOutput: true,
        mode: "saving",
        answerId: savedCode.id,
        saved: true,
        fallback: false,
        feedbackStatus: savedCode.feedbackStatus,
        workflowChunkIds: [],
        qaChunkIds: [],
        productIds: [],
        embeddingModel: "not used",
        rerankerModel: "not used",
        model: "owner answer DP",
        sieRequestCount: 0,
        sieReservedCallCount: 0,
        inputWords: 0,
        outputWords: 0,
        cosineCandidateCount: 0,
      }));
      return;
    }
    if (parsed.data.confirmOwnerRequest !== true) {
      res.status(400).json({ error: "No usable DP code matches this question and current source data. Approve three SIE requests to seed a new answer." });
      return;
    }

    const aiState = await getAIMasterState(ownerId);
    if (!aiState.enabled) {
      res.status(423).json({ error: "Business AI is off. Turn it on with the owner AI PIN before requesting an answer." });
      return;
    }
    const [settings] = await db
      .select({ aiAnalysisEnabled: businessSettings.aiAnalysisEnabled })
      .from(businessSettings)
      .where(eq(businessSettings.ownerId, ownerId))
      .limit(1);
    if (!settings?.aiAnalysisEnabled) {
      res.status(423).json({ error: "Turn on SIE report analysis in the Business workspace before requesting an answer." });
      return;
    }
    const apiKey = await getOwnerCredential(ownerId, "sie").catch(() => null);
    if (!apiKey) {
      res.status(503).json({ error: "Save your own SIE key in Owner → API settings first." });
      return;
    }

    const qaChunks = retrieveOwnerQaChunks(parsed.data.question, ownerQaRows, 2);
    const productsById = new Map(products.map((product) => [product.id, product]));
    const ownerProductVectors = (await listOwnerProductVectors(
      ownerId,
      BUSINESS_EMBEDDING_MODEL,
    )).flatMap((vector) => {
      const product = productsById.get(vector.productId);
      if (
        !product ||
        hashBusinessProductChunk(buildBusinessProductChunk(product)) !== vector.contentHash
      ) return [];
      return [{
        productId: product.id,
        text: vector.chunkText,
        vector: vector.vectorJson,
      }];
    });

    if (!(await getAIMasterState(ownerId)).enabled) {
      res.status(423).json({ error: "AI was turned off before the SIE request. No provider request was sent." });
      return;
    }
    const [currentSettings] = await db
      .select({ aiAnalysisEnabled: businessSettings.aiAnalysisEnabled })
      .from(businessSettings)
      .where(eq(businessSettings.ownerId, ownerId))
      .limit(1);
    if (!currentSettings?.aiAnalysisEnabled) {
      res.status(423).json({ error: "Business SIE analysis was turned off before the request. No provider request was sent." });
      return;
    }
    await loadWorkflowVectors(
      BUSINESS_EMBEDDING_MODEL,
      workflowChunks.map(getWorkflowVectorContentHash),
    );
    const allowance = await reserveSIECall(ownerId, 3, Date.now(), [
      { modelId: BUSINESS_EMBEDDING_MODEL, category: "owner_question" },
      { modelId: BUSINESS_RERANKER_MODEL, category: "owner_question" },
      { modelId: BUSINESS_KNOWLEDGE_MODEL, category: "owner_question" },
    ]);
    if (!allowance.allowed) {
      res.setHeader("Retry-After", String(allowance.retryAfterSeconds));
      res.status(429).json({ error: "Three SIE requests are needed for Encode → cosine retrieval → Score → Generate. Nothing was sent because the full pipeline does not fit today's remaining IST allowance." });
      return;
    }

    const result = await answerBusinessKnowledgeQuestion({
      apiKey,
      question: parsed.data.question,
      workflowChunks,
      ownerQaChunks: qaChunks,
      ownerProductVectors,
      workflowVectorCache: {
        load: loadWorkflowVectors,
        save: saveWorkflowVectors,
      },
    });
    let answer = result.answer;
    let answerId: number | null = null;
    let answerCode: number | null = null;
    let encodedOutput = false;
    let saved = false;
    let fallback = result.sieRequestCount < 3;
    let feedbackStatus: "ok" | "not_ok" | null = null;
    if (fallback) {
      answer = BUSINESS_FIXED_ANSWER;
    }
    if (result.sieRequestCount === 3) {
      try {
        const answerHash = hashBusinessAnswer(result.answer);
        await db
          .insert(businessAnswerDictionary)
          .values({
            ownerId,
            requestHash: answerRequestHash,
            question: parsed.data.question,
            answer: result.answer,
            answerHash,
          })
          .onConflictDoNothing();
        const [dictionaryEntry] = await db
          .select({
            id: businessAnswerDictionary.id,
            answer: businessAnswerDictionary.answer,
            answerHash: businessAnswerDictionary.answerHash,
            feedbackStatus: businessAnswerDictionary.feedbackStatus,
          })
          .from(businessAnswerDictionary)
          .where(and(
            eq(businessAnswerDictionary.ownerId, ownerId),
            eq(businessAnswerDictionary.requestHash, answerRequestHash),
            eq(businessAnswerDictionary.answerHash, answerHash),
          ))
          .limit(1);
        if (
          !dictionaryEntry ||
          hashBusinessAnswer(dictionaryEntry.answer) !== dictionaryEntry.answerHash
        ) {
          throw new Error("Saved answer was not readable after insert.");
        }
        if (dictionaryEntry.feedbackStatus === "not_ok") {
          answer = BUSINESS_FIXED_ANSWER;
          fallback = true;
        } else {
          answer = dictionaryEntry.answer;
          answerId = dictionaryEntry.id;
          answerCode = dictionaryEntry.id;
          encodedOutput = true;
          feedbackStatus = dictionaryEntry.feedbackStatus;
          saved = true;
          fallback = false;
        }
      } catch (error) {
        req.log.error(
          { errorKind: error instanceof Error ? error.name : "UnknownError" },
          "Generated business answer could not be saved",
        );
        answer = BUSINESS_FIXED_ANSWER;
        fallback = true;
      }
    }
    res.json(BusinessKnowledgeAnswerResponse.parse({
      answer: encodedOutput ? null : answer,
      answerCode,
      encodedOutput,
      mode: "saving",
      answerId,
      saved,
      fallback,
      feedbackStatus: saved ? feedbackStatus ?? null : null,
      workflowChunkIds: fallback ? [] : result.workflowChunkIds,
      qaChunkIds: fallback ? [] : result.qaChunkIds,
      productIds: fallback ? [] : result.productIds,
      embeddingModel: BUSINESS_EMBEDDING_MODEL,
      rerankerModel: BUSINESS_RERANKER_MODEL,
      model: BUSINESS_KNOWLEDGE_MODEL,
      sieRequestCount: result.sieRequestCount,
      sieReservedCallCount: result.sieReservedCallCount,
      inputWords: result.inputWords,
      outputWords: countBusinessAnswerWords(answer),
      cosineCandidateCount: result.cosineCandidateCount,
    }));
  } catch (error) {
    if (error instanceof BusinessKnowledgeAIError) {
      const status = error.kind === "timeout" ? 504 : 502;
      res.status(status).json({ error: error.message });
      return;
    }
    if (error instanceof BusinessWorkflowRAGError) {
      res.status(502).json({ error: error.message });
      return;
    }
    req.log.error(
      { errorKind: error instanceof Error ? error.name : "UnknownError" },
      "Business knowledge answer failed",
    );
    res.status(500).json({ error: "The answer could not be completed. No retry was made." });
  } finally {
    releaseBusinessAIOperation(ownerId);
  }
});

router.post("/business/supervisor-review", async (req: Request, res: Response) => {
  const parsed = BusinessSupervisorReviewInput.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Review the question and selected reports." });
    return;
  }
  const ownerId = ownerIdFrom(res);
  const origin = req.get("origin");
  let sameOrigin = false;
  try {
    sameOrigin = Boolean(origin && new URL(origin).host === req.get("host"));
  } catch {
    sameOrigin = false;
  }
  if (!sameOrigin) {
    res.status(403).json({ error: "Open this review from the signed-in Main app." });
    return;
  }
  if (new Set(parsed.data.reportIds).size !== parsed.data.reportIds.length) {
    res.status(400).json({ error: "Select each report only once." });
    return;
  }
  if (isBusinessAIOperationActive(ownerId)) {
    res.status(409).json({ error: "Another Supervisor review is running for this owner. Wait for it to finish." });
    return;
  }

  if (!tryAcquireBusinessAIOperation(ownerId)) {
    res.status(409).json({ error: "Another Supervisor review is running for this owner. Wait for it to finish." });
    return;
  }
  try {
    const aiState = await getAIMasterState(ownerId);
    if (!aiState.enabled) {
      res.status(423).json({ error: "Business AI is off. Turn it on with the owner AI PIN before requesting a review." });
      return;
    }
    const [settings] = await db
      .select({ aiAnalysisEnabled: businessSettings.aiAnalysisEnabled })
      .from(businessSettings)
      .where(eq(businessSettings.ownerId, ownerId))
      .limit(1);
    if (!settings?.aiAnalysisEnabled) {
      res.status(423).json({ error: "Turn on SIE report analysis in the Business workspace before requesting a review." });
      return;
    }
    const apiKey = await getOwnerCredential(ownerId, "sie").catch(() => null);
    if (!apiKey) {
      res.status(503).json({ error: "Save your own SIE key in Owner → API settings first." });
      return;
    }
    const rows = await db
      .select({
        report: businessDailyReports,
        managerName: businessManagers.name,
        managerRole: businessManagers.role,
      })
      .from(businessDailyReports)
      .innerJoin(businessManagers, eq(businessManagers.id, businessDailyReports.managerId))
      .where(and(
        eq(businessDailyReports.ownerId, ownerId),
        eq(businessDailyReports.reportDate, parsed.data.reportDate),
        inArray(businessDailyReports.id, parsed.data.reportIds),
        isNotNull(businessDailyReports.reportReceivedAt),
      ));
    if (rows.length !== parsed.data.reportIds.length || rows.some(({ report }) => !report.reportText.trim())) {
      res.status(409).json({ error: "One or more selected reports are unavailable for this owner or date." });
      return;
    }

    const sources = rows.map(({ report, managerName, managerRole }) => ({
      id: report.id,
      managerName,
      role: managerRole,
      date: report.reportDate,
      text: report.reportText,
    }));
    if (!(await getAIMasterState(ownerId)).enabled) {
      res.status(423).json({ error: "AI was turned off before the Supervisor request. No SIE request was sent." });
      return;
    }
    const [currentBusinessSettings] = await db
      .select({ aiAnalysisEnabled: businessSettings.aiAnalysisEnabled })
      .from(businessSettings)
      .where(eq(businessSettings.ownerId, ownerId))
      .limit(1);
    if (!currentBusinessSettings?.aiAnalysisEnabled) {
      res.status(423).json({ error: "Business SIE analysis was turned off before the Supervisor request. No SIE request was sent." });
      return;
    }
    if (aiState.callsRemainingToday < 1) {
      res.status(429).json({ error: "No SIE requests remain in the owner’s allowance for this IST calendar day. Local retrieval made no provider request." });
      return;
    }
    const supervisorAllowance = await reserveSIECall(ownerId, 1, Date.now(), [
      { modelId: BUSINESS_AGENT_MODEL, category: "supervisor" },
    ]);
    if (!supervisorAllowance.allowed) {
      res.setHeader("Retry-After", String(supervisorAllowance.retryAfterSeconds));
      res.status(429).json({ error: "The owner’s SIE daily limit has been reached. Local retrieval made no provider request." });
      return;
    }
    const reviewedAt = new Date();
    await db
      .update(businessDailyReports)
      .set({ ownerReviewedAt: reviewedAt, updatedAt: reviewedAt })
      .where(and(
        eq(businessDailyReports.ownerId, ownerId),
        eq(businessDailyReports.reportDate, parsed.data.reportDate),
        inArray(businessDailyReports.id, parsed.data.reportIds),
      ));

    let bossAllowanceGranted = false;
    const result = await runSupervisorReview({
      apiKey,
      question: parsed.data.question,
      sources,
      allowBoss: async () => {
      const allowance = await reserveSIECall(ownerId, 1, Date.now(), [
        { modelId: BUSINESS_AGENT_MODEL, category: "boss" },
      ]);
        bossAllowanceGranted = allowance.allowed;
        return allowance.allowed;
      },
    });
    const sieRequestCount = bossAllowanceGranted ? 2 : 1;
    const [saved] = await db
      .insert(businessAgentReviews)
      .values({
        ownerId,
        reviewDate: parsed.data.reportDate,
        question: parsed.data.question,
        sourceReportIds: parsed.data.reportIds,
        policyChunkIds: [],
        qaChunkIds: [],
        supervisorSignal: result.supervisor.signal,
        supervisorSummary: result.supervisor.summary,
        recommendations: result.supervisor.recommendations,
        bossStatus: result.bossStatus,
        bossSummary: result.boss?.summary ?? "",
        bossQuestions: result.boss?.questions ?? [],
        model: BUSINESS_AGENT_MODEL,
        sieRequestCount,
        supervisorInputWords: result.supervisorInputWords,
        supervisorOutputWords: result.supervisorOutputWords,
        bossInputWords: result.bossInputWords,
        bossOutputWords: result.bossOutputWords,
        createdAt: new Date(),
      })
      .returning();
    if (!saved) throw new Error("Supervisor review could not be saved.");
    res.json(BusinessSupervisorReviewResponse.parse({
      id: saved.id,
      reportDate: saved.reviewDate,
      question: saved.question,
      supervisorSignal: saved.supervisorSignal,
      supervisorSummary: saved.supervisorSummary,
      recommendations: saved.recommendations,
      sourceReportIds: saved.sourceReportIds,
      policyChunkIds: saved.policyChunkIds,
      qaChunkIds: saved.qaChunkIds,
      bossStatus: saved.bossStatus,
      bossSummary: saved.bossSummary,
      bossQuestions: saved.bossQuestions,
      model: saved.model,
      sieRequestCount: saved.sieRequestCount,
      supervisorInputWords: saved.supervisorInputWords,
      supervisorOutputWords: saved.supervisorOutputWords,
      bossInputWords: saved.bossInputWords,
      bossOutputWords: saved.bossOutputWords,
      createdAt: saved.createdAt,
    }));
  } catch (error) {
    if (error instanceof BusinessAgentAIError) {
      const status = error.kind === "too_many_words" ? 400 : 502;
      res.status(status).json({ error: error.message });
      return;
    }
    if (error instanceof BusinessWorkflowRAGError) {
      res.status(502).json({ error: error.message });
      return;
    }
    req.log.error(
      { errorKind: error instanceof Error ? error.name : "UnknownError" },
      "Business Supervisor review failed",
    );
    res.status(500).json({ error: "The review could not be completed or saved. No retry was made." });
  } finally {
    releaseBusinessAIOperation(ownerId);
  }
});

router.patch(
  "/business/settings",
  async (req: Request, res: Response) => {
    const parsed = UpdateBusinessSettingsBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Choose whether SIE report analysis is on or off." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    if (
      parsed.data.aiAnalysisEnabled &&
      !(await getOwnerCredential(ownerId, "sie").catch(() => null))
    ) {
      res.status(503).json({
        error: "Save your own SIE API key in Owner → API settings first.",
      });
      return;
    }
    const now = new Date();
    const [settings] = await db
      .insert(businessSettings)
      .values({
        ownerId,
        aiAnalysisEnabled: parsed.data.aiAnalysisEnabled,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: businessSettings.ownerId,
        set: {
          aiAnalysisEnabled: parsed.data.aiAnalysisEnabled,
          updatedAt: now,
        },
      })
      .returning();
    const response = UpdateBusinessSettingsResponse.parse({
      aiAnalysisEnabled: settings.aiAnalysisEnabled,
      aiConfigured: Boolean(
        await getOwnerCredential(ownerId, "sie").catch(() => null),
      ),
      updatedAt: settings.updatedAt,
    });
    res.json(response);
  },
);

router.post("/business/managers", async (req: Request, res: Response) => {
  const parsed = CreateBusinessManagerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Complete the manager details and opt-in record." });
    return;
  }
  if (
    !parsed.data.whatsappConsentConfirmed ||
    new Date(parsed.data.consentGrantedAt).getTime() > Date.now()
  ) {
    res.status(400).json({
      error: "Record an existing WhatsApp opt-in before enabling daily requests.",
    });
    return;
  }
  const phone = normalizeWhatsAppPhoneNumber(parsed.data.phone);
  if (!phone) {
    res.status(400).json({ error: "Enter a valid WhatsApp phone number." });
    return;
  }
  const ownerId = ownerIdFrom(res);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const [manager] = await db
        .insert(businessManagers)
        .values({
          ownerId,
          name: parsed.data.name.trim(),
          role: parsed.data.role,
          phone,
          replyCode: createReplyCode(),
          whatsappConsentConfirmed: true,
          consentGrantedAt: new Date(parsed.data.consentGrantedAt),
          consentEvidence: parsed.data.consentEvidence.trim(),
          active: parsed.data.active,
        })
        .returning();
      const response = CreateBusinessManagerResponse.parse(
        serializeManager(manager),
      );
      res.status(201).json(response);
      return;
    } catch (error) {
      if (attempt === 3) {
        req.log.error({ err: error }, "Could not create business manager");
      }
    }
  }
  res.status(409).json({
    error: "The manager could not be added. Review the details and try again.",
  });
});

router.patch(
  "/business/managers/:managerId",
  async (req: Request, res: Response) => {
    const params = UpdateBusinessManagerParams.safeParse(req.params);
    const parsed = UpdateBusinessManagerBody.safeParse(req.body);
    if (!params.success || !parsed.success || !Object.keys(parsed.data ?? {}).length) {
      res.status(400).json({ error: "No valid manager changes were provided." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const changes = { ...parsed.data, updatedAt: new Date() };
    if (parsed.data.phone !== undefined) {
      const phone = normalizeWhatsAppPhoneNumber(parsed.data.phone);
      if (!phone) {
        res.status(400).json({ error: "Enter a valid WhatsApp phone number." });
        return;
      }
      changes.phone = phone;
    }
    if (parsed.data.whatsappConsentConfirmed === false) {
      changes.active = false;
    }
    const [current] = await db
      .select()
      .from(businessManagers)
      .where(
        and(
          eq(businessManagers.ownerId, ownerId),
          eq(businessManagers.id, params.data.managerId),
        ),
      )
      .limit(1);
    if (!current) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }
    const updatedConsent =
      parsed.data.whatsappConsentConfirmed ?? current.whatsappConsentConfirmed;
    const updatedActive = parsed.data.active ?? current.active;
    const grantedAt = parsed.data.consentGrantedAt
      ? new Date(parsed.data.consentGrantedAt)
      : current.consentGrantedAt;
    if (
      updatedActive &&
      (!updatedConsent || grantedAt.getTime() > Date.now())
    ) {
      res.status(400).json({
        error: "A manager must have a recorded WhatsApp opt-in before activation.",
      });
      return;
    }
    const [manager] = await db
      .update(businessManagers)
      .set({
        ...changes,
        ...(parsed.data.consentGrantedAt
          ? { consentGrantedAt: grantedAt }
          : {}),
      })
      .where(
        and(
          eq(businessManagers.ownerId, ownerId),
          eq(businessManagers.id, params.data.managerId),
        ),
      )
      .returning();
    res.json(UpdateBusinessManagerResponse.parse(serializeManager(manager)));
  },
);

router.delete(
  "/business/managers/:managerId",
  async (req: Request, res: Response) => {
    const params = DeactivateBusinessManagerParams.safeParse(req.params);
    if (!params.success) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const changed = await db
      .update(businessManagers)
      .set({ active: false, updatedAt: new Date() })
      .where(
        and(
          eq(businessManagers.ownerId, ownerId),
          eq(businessManagers.id, params.data.managerId),
        ),
      )
      .returning({ id: businessManagers.id });
    if (!changed.length) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }
    res.status(204).end();
  },
);

router.post(
  "/business/reports/:reportId/follow-up",
  async (req: Request, res: Response) => {
    const params = SendBusinessReportFollowupParams.safeParse(req.params);
    const parsed = SendBusinessReportFollowupBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Enter the approved follow-up question." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    if (!(await getBusinessWhatsAppReadiness(ownerId)).followupReady) {
      res.status(409).json({ error: "WhatsApp follow-up setup is not ready." });
      return;
    }
    const [row] = await db
      .select({
        report: businessDailyReports,
        manager: businessManagers,
      })
      .from(businessDailyReports)
      .innerJoin(
        businessManagers,
        eq(businessManagers.id, businessDailyReports.managerId),
      )
      .where(
        and(
          eq(businessDailyReports.ownerId, ownerId),
          eq(businessDailyReports.id, params.data.reportId),
        ),
      )
      .limit(1);
    if (!row) {
      res.status(404).json({ error: "Report not found." });
      return;
    }
    if (
      !row.report.reportReceivedAt ||
      row.report.followupSentAt ||
      !row.manager.active ||
      !row.manager.whatsappConsentConfirmed ||
      row.report.status === "closed"
    ) {
      res.status(409).json({
        error: "This report is not ready for a manager follow-up.",
      });
      return;
    }

    const question = parsed.data.question.trim();
    const [claimed] = await db
      .update(businessDailyReports)
      .set({
        status: "sending_followup",
        ownerQuestion: question,
        lastError: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(businessDailyReports.ownerId, ownerId),
          eq(businessDailyReports.id, params.data.reportId),
          inArray(businessDailyReports.status, [
            "needs_owner_review",
            "analysis_unavailable",
            "received",
          ]),
          isNull(businessDailyReports.followupSentAt),
        ),
      )
      .returning();
    if (!claimed) {
      res.status(409).json({ error: "A follow-up is already being sent." });
      return;
    }

    try {
      const providerMessageId = await sendBusinessReportFollowup(
        ownerId,
        {
          name: row.manager.name,
          phone: row.manager.phone,
          replyCode: row.manager.replyCode,
        },
        question,
      );
      const [updated] = await db
        .update(businessDailyReports)
        .set({
          status: "followup_sent",
          followupSentAt: new Date(),
          reportMessageIds: [
            ...claimed.reportMessageIds,
            `out:${providerMessageId}`,
          ],
          lastError: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(businessDailyReports.ownerId, ownerId),
            eq(businessDailyReports.id, params.data.reportId),
            eq(businessDailyReports.status, "sending_followup"),
          ),
        )
        .returning();
      if (!updated) {
        res.status(409).json({
          error: "The report changed while WhatsApp was sending the follow-up.",
        });
        return;
      }
      const response = SendBusinessReportFollowupResponse.parse(
        serializeReport(updated, {
          name: row.manager.name,
          role: row.manager.role,
          phone: row.manager.phone,
        }),
      );
      res.json(response);
    } catch (error) {
      req.log.warn(
        { businessReportId: params.data.reportId, errorName: error instanceof Error ? error.name : "UnknownError" },
        "Owner-approved WhatsApp manager follow-up failed",
      );
      const [updated] = await db
        .update(businessDailyReports)
        .set({
          status: "needs_owner_review",
          lastError:
            "WhatsApp did not confirm the message. Check the conversation before retrying.",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(businessDailyReports.ownerId, ownerId),
            eq(businessDailyReports.id, params.data.reportId),
            eq(businessDailyReports.status, "sending_followup"),
          ),
        )
        .returning();
      if (!updated) {
        res.status(409).json({ error: "The follow-up state changed while sending." });
        return;
      }
      res.status(502).json({
        error: "WhatsApp did not confirm the follow-up. Check the conversation before retrying.",
      });
    }
  },
);

router.post(
  "/business/reports/:reportId/call-outcome",
  async (req: Request, res: Response) => {
    const params = RecordBusinessReportCallOutcomeParams.safeParse(req.params);
    const parsed = RecordBusinessReportCallOutcomeBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Enter the manual call outcome." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const [updated] = await db
      .update(businessDailyReports)
      .set({
        manualCallDurationSeconds: parsed.data.durationSeconds,
        manualCallOutcome: parsed.data.outcome.trim(),
        manualCallCompletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(businessDailyReports.ownerId, ownerId),
          eq(businessDailyReports.id, params.data.reportId),
          eq(businessDailyReports.status, "call_recommended"),
        ),
      )
      .returning();
    if (!updated) {
      res.status(404).json({ error: "A call-recommended report was not found." });
      return;
    }
    const [manager] = await db
      .select({
        name: businessManagers.name,
        role: businessManagers.role,
        phone: businessManagers.phone,
      })
      .from(businessManagers)
      .where(eq(businessManagers.id, updated.managerId))
      .limit(1);
    if (!manager) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }
    res.json(
      RecordBusinessReportCallOutcomeResponse.parse(
        serializeReport(updated, manager),
      ),
    );
  },
);

router.post(
  "/business/reports/:reportId/close",
  async (req: Request, res: Response) => {
    const params = CloseBusinessDailyReportParams.safeParse(req.params);
    const parsed = CloseBusinessDailyReportBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "The report could not be closed." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const [updated] = await db
      .update(businessDailyReports)
      .set({
        status: "closed",
        ownerNote: parsed.data.ownerNote?.trim() || null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(businessDailyReports.ownerId, ownerId),
          eq(businessDailyReports.id, params.data.reportId),
        ),
      )
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Report not found." });
      return;
    }
    const [manager] = await db
      .select({
        name: businessManagers.name,
        role: businessManagers.role,
        phone: businessManagers.phone,
      })
      .from(businessManagers)
      .where(eq(businessManagers.id, updated.managerId))
      .limit(1);
    if (!manager) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }
    res.json(
      CloseBusinessDailyReportResponse.parse(
        serializeReport(updated, manager),
      ),
    );
  },
);

export default router;
