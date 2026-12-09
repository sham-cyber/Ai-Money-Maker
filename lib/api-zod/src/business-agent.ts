import { z } from "zod/v4";

export const BusinessSupervisorReviewInput = z
  .object({
    reportDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    question: z.string().trim().min(2).max(20),
    reportIds: z.array(z.number().int().positive()).length(1),
    confirmReviewed: z.literal(true),
  })
  .strict()
  .superRefine((input, context) => {
    const parsedDate = new Date(`${input.reportDate}T12:00:00Z`);
    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== input.reportDate
    ) {
      context.addIssue({
        code: "custom",
        path: ["reportDate"],
        message: "Enter a valid calendar date.",
      });
    }
  });

export const BusinessSupervisorReviewResponse = z.object({
  id: z.number().int().positive(),
  reportDate: z.string(),
  question: z.string(),
  supervisorSignal: z.enum(["positive", "negative", "uncertain"]),
  supervisorSummary: z.string(),
  recommendations: z.array(z.string()).max(1),
  sourceReportIds: z.array(z.number().int().positive()),
  policyChunkIds: z.array(z.string()),
  qaChunkIds: z.array(z.number().int().positive()),
  bossStatus: z.enum(["not_needed", "completed", "budget_blocked", "failed"]),
  bossSummary: z.string(),
  bossQuestions: z.array(z.string()).max(2),
  model: z.string(),
  sieRequestCount: z.number().int().min(1).max(2),
  supervisorInputWords: z.number().int().min(0).max(250),
  supervisorOutputWords: z.number().int().min(0).max(250),
  bossInputWords: z.number().int().min(0).max(250),
  bossOutputWords: z.number().int().min(0).max(250),
  createdAt: z.coerce.date(),
});

const qaTextLength = (question: string, answer: string) =>
  `Q: ${question} A: ${answer}`.length;

export const BusinessQaChunkInput = z
  .object({
    question: z.string().trim().min(3).max(100),
    answer: z.string().trim().min(1).max(100),
    confirmApproved: z.literal(true),
  })
  .strict()
  .superRefine((input, context) => {
    if (qaTextLength(input.question, input.answer) > 100) {
      context.addIssue({
        code: "custom",
        path: ["answer"],
        message: "The complete Q&A, including labels, must fit within 100 characters.",
      });
    }
  });

export const BusinessQaChunkResponse = z.object({
  id: z.number().int().positive(),
  question: z.string(),
  answer: z.string(),
  createdAt: z.coerce.date(),
});

export const BusinessQaChunksResponse = z.array(BusinessQaChunkResponse).max(100);

export const BusinessProductInput = z.object({
  productId: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(180),
  category: z.string().trim().max(120).default(""),
  spec: z.string().trim().max(300).default(""),
  material: z.string().trim().max(200).default(""),
  price: z.string().trim().max(120).default(""),
  notes: z.string().trim().max(1_000).default(""),
  confirmSIEIndex: z.literal(true).optional(),
}).strict();

export const BusinessProductResponse = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  category: z.string(),
  spec: z.string(),
  material: z.string(),
  price: z.string(),
  notes: z.string(),
  vectorReady: z.boolean(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export const BusinessProductsResponse = z.array(BusinessProductResponse).max(1_000);

export const BusinessKnowledgeAnswerInput = z
  .object({
    question: z.string().trim().min(2).max(500),
    confirmOwnerRequest: z.literal(true).optional(),
    mode: z.enum(["fixed", "saving"]),
  })
  .strict();

export const BusinessKnowledgeRetrieveInput = z
  .object({
    question: z.string().trim().min(2).max(500),
  })
  .strict();

export const BusinessKnowledgeRetrieveResponse = z.object({
  workflowChunks: z.array(z.object({
    chunkId: z.string(),
    page: z.string().max(120),
    flow: z.string().max(2_000),
    sourceRefs: z.array(z.string()).max(10),
  })).max(2),
  ownerQaChunks: z.array(z.object({
    id: z.number().int().positive(),
    question: z.string().max(100),
    answer: z.string().max(100),
  })).max(2),
  productMatches: z.array(z.object({
    productId: z.number().int().positive(),
    name: z.string().max(180),
    category: z.string().max(120),
    spec: z.string().max(300),
    material: z.string().max(200),
    price: z.string().max(120),
    notes: z.string().max(1_000),
    vectorReady: z.boolean(),
  })).max(2),
});

export const BusinessKnowledgeAnswerResponse = z.object({
  answer: z.string().max(3_000).nullable(),
  answerCode: z.number().int().positive().nullable(),
  encodedOutput: z.boolean(),
  mode: z.enum(["fixed", "saving"]),
  answerId: z.number().int().positive().nullable(),
  saved: z.boolean(),
  fallback: z.boolean(),
  feedbackStatus: z.enum(["ok", "not_ok"]).nullable(),
  workflowChunkIds: z.array(z.string()).max(3),
  qaChunkIds: z.array(z.number().int().positive()).max(3),
  productIds: z.array(z.number().int().positive()).max(3),
  embeddingModel: z.string(),
  rerankerModel: z.string(),
  model: z.string(),
  sieRequestCount: z.number().int().min(0).max(3),
  sieReservedCallCount: z.union([z.literal(0), z.literal(3)]),
  inputWords: z.number().int().min(0),
  outputWords: z.number().int().min(0),
  cosineCandidateCount: z.number().int().min(0).max(10),
});

export const BusinessAnswerDictionaryEntryResponse = z.object({
  id: z.number().int().positive(),
  question: z.string().max(500),
  answer: z.string().max(3_000),
  feedbackStatus: z.enum(["ok", "not_ok"]).nullable(),
  createdAt: z.coerce.date(),
});

export const BusinessAnswerFeedbackInput = z.object({
  feedback: z.enum(["ok", "not_ok"]),
}).strict();

export const BusinessAnswerDictionaryEntriesResponse = z.array(
  BusinessAnswerDictionaryEntryResponse,
).max(100);

export const BusinessAnswerDictionaryMetricsResponse = z.object({
  savedAnswerCount: z.number().int().nonnegative(),
  codeReuseCount: z.number().int().nonnegative(),
  answerBytesSaved: z.number().int().nonnegative(),
  estimatedOutputTokensSaved: z.number().int().nonnegative(),
  sieRequestsSkipped: z.number().int().nonnegative(),
});

export const BusinessSupervisorReviewsResponse = z.array(
  BusinessSupervisorReviewResponse,
).max(20);

export type BusinessSupervisorReviewRequest = z.infer<
  typeof BusinessSupervisorReviewInput
>;
export type BusinessSupervisorReview = z.infer<
  typeof BusinessSupervisorReviewResponse
>;
