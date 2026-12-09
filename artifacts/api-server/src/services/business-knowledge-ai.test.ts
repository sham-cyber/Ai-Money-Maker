import assert from "node:assert/strict";
import test from "node:test";
import { BusinessKnowledgeAnswerResponse } from "@workspace/api-zod";
import type { BusinessWorkflowPolicyChunk } from "./business-workflow-rag";
import type { OwnerQaChunk } from "./business-qa-rag";
import {
  answerBusinessKnowledgeQuestion,
  encodeBusinessProductText,
  BUSINESS_KNOWLEDGE_BACKUP_STOP_MS,
  BUSINESS_EMBEDDING_MODEL,
  BUSINESS_KNOWLEDGE_MODEL,
  BUSINESS_RERANKER_MODEL,
  BUSINESS_KNOWLEDGE_TIMEOUT_MS,
  BusinessKnowledgeAIError,
} from "./business-knowledge-ai";

const workflowChunks: BusinessWorkflowPolicyChunk[] = [
  {
    chunk_id: "invoice-check",
    document_type: "workflow_policy",
    index_group: "company_rag_workflow",
    page: "Invoice check",
    owner_questions: [],
    flow: "Review invoice fields before saving the draft.",
    source_refs: ["finance/invoice"],
    company_fact_claims: false,
  },
  {
    chunk_id: "gst-check",
    document_type: "workflow_policy",
    index_group: "company_rag_workflow",
    page: "GST check",
    owner_questions: [],
    flow: "Treat an unverified GSTIN as unknown and request an approved official check.",
    source_refs: ["finance/gst"],
    company_fact_claims: false,
  },
];

const ownerQaChunks: OwnerQaChunk[] = [
  {
    id: 21,
    question: "Who reviews a missing GSTIN?",
    answer: "Finance checks an approved source.",
    createdAt: new Date("2026-12-08T04:00:00Z"),
  },
];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function successfulPipelineFetcher() {
  const calls: Array<{ url: string; init: RequestInit; body: Record<string, unknown> }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    calls.push({ url, init: init ?? {}, body });
    if (url.includes("/v1/encode/")) {
      const items = body.items as Array<{ id: string }>;
      return jsonResponse({
        model: BUSINESS_EMBEDDING_MODEL,
        items: items.map((item) => ({
          id: item.id,
          dense: {
            values: item.id === "gst-check" || item.id.startsWith("owner-qa-") || item.id === "owner-question"
              ? [0, 1]
              : [1, 0],
          },
        })),
      });
    }
    if (url.includes("/v1/score/")) {
      const items = body.items as Array<{ id: string }>;
      return jsonResponse({
        model: BUSINESS_RERANKER_MODEL,
        scores: items.map((item) => ({
          item_id: item.id,
          score: item.id === "gst-check" ? 0.95 : 0.1,
          rank: item.id === "gst-check" ? 0 : 1,
        })),
      });
    }
    if (url.includes("/v1/generate/")) {
      return jsonResponse({
        text: "Treat the GSTIN as unknown until Finance checks an approved source [gst-check].",
        finish_reason: "stop",
      });
    }
    return jsonResponse({ error: "unexpected URL" }, 404);
  };
  return { calls, fetcher };
}

test("SIE RAG encodes the corpus, computes cosine candidates, reranks, and generates once", async () => {
  const { calls, fetcher } = successfulPipelineFetcher();
  const result = await answerBusinessKnowledgeQuestion({
    apiKey: "test-owner-key",
    question: "What should we do about an unverified GSTIN?",
    workflowChunks,
    ownerQaChunks,
    fetcher,
  });

  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((call) => call.url), [
    "https://api.superlinked.com/v1/encode/BAAI%2Fbge-m3",
    "https://api.superlinked.com/v1/score/BAAI%2Fbge-reranker-v2-m3",
    "https://api.superlinked.com/v1/generate/Qwen__Qwen3.5-4B",
  ]);
  const encodeBody = calls[0]!.body as {
    items: Array<{ id: string; text: string }>;
    params: { output_types: string[] };
  };
  assert.equal(encodeBody.items.length, workflowChunks.length + ownerQaChunks.length + 1);
  assert.deepEqual(encodeBody.params.output_types, ["dense"]);
  assert.equal(encodeBody.items.at(-1)?.id, "owner-question");
  const scoreBody = calls[1]!.body as { query: { text: string }; items: Array<{ id: string }> };
  assert.equal(scoreBody.query.text, "What should we do about an unverified GSTIN?");
  assert.ok(scoreBody.items.some((item) => item.id === "gst-check"));
  const generateBody = calls[2]!.body as {
    prompt: string;
    max_new_tokens: number;
    temperature: number;
    top_p: number;
  };
  assert.match(generateBody.prompt, /\[gst-check\]/u);
  assert.equal(generateBody.max_new_tokens, 50);
  assert.equal(generateBody.temperature, 0.1);
  assert.equal(generateBody.top_p, 0.9);
  for (const call of calls) {
    assert.equal(call.init.method, "POST");
    assert.equal(call.init.redirect, "error");
    assert.match(new Headers(call.init.headers).get("authorization") ?? "", /^Bearer /u);
    assert.doesNotMatch(JSON.stringify(call.body), /test-owner-key/u);
  }
  assert.deepEqual(result.workflowChunkIds, ["gst-check", "invoice-check"]);
  assert.deepEqual(result.qaChunkIds, [21]);
  assert.deepEqual(result.productIds, []);
  assert.equal(result.cosineCandidateCount, workflowChunks.length + ownerQaChunks.length);
  assert.equal(result.sieRequestCount, 3);
  assert.equal(result.sieReservedCallCount, 3);
  assert.ok(result.inputWords <= 250);
  assert.equal(result.outputWords, 12);
  assert.ok(BUSINESS_KNOWLEDGE_MODEL.includes("Qwen"));
});

test("low cosine similarity returns a safe fallback without Score or Generate", async () => {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    calls.push({ url, body });
    if (url.includes("/v1/encode/")) {
      const items = body.items as Array<{ id: string }>;
      return jsonResponse({
        items: items.map((item) => ({
          id: item.id,
          dense: { values: item.id === "owner-question" ? [0, 1] : [1, 0] },
        })),
      });
    }
    return jsonResponse({}, 404);
  };

  const result = await answerBusinessKnowledgeQuestion({
    apiKey: "test-owner-key",
    question: "Tell me about an unrelated topic.",
    workflowChunks,
    ownerQaChunks: [],
    fetcher,
  });

  assert.equal(calls.length, 1);
  assert.match(result.answer, /couldn't find a close enough match/u);
  assert.deepEqual(result.workflowChunkIds, []);
  assert.deepEqual(result.productIds, []);
  assert.equal(result.sieRequestCount, 1);
  assert.equal(result.sieReservedCallCount, 3);
  assert.doesNotThrow(() => BusinessKnowledgeAnswerResponse.parse({
    answer: result.answer,
    answerCode: null,
    encodedOutput: false,
    mode: "saving",
    answerId: null,
    saved: false,
    fallback: true,
    feedbackStatus: null,
    workflowChunkIds: result.workflowChunkIds,
    qaChunkIds: result.qaChunkIds,
    productIds: result.productIds,
    embeddingModel: BUSINESS_EMBEDDING_MODEL,
    rerankerModel: BUSINESS_RERANKER_MODEL,
    model: BUSINESS_KNOWLEDGE_MODEL,
    sieRequestCount: result.sieRequestCount,
    sieReservedCallCount: result.sieReservedCallCount,
    inputWords: result.inputWords,
    outputWords: result.outputWords,
    cosineCandidateCount: result.cosineCandidateCount,
  }));
});

test("duplicate workflow text is encoded and reranked only once", async () => {
  const duplicateChunks = [
    ...workflowChunks,
    { ...workflowChunks[0]!, chunk_id: "invoice-check-copy" },
  ];
  const { calls, fetcher } = successfulPipelineFetcher();
  const result = await answerBusinessKnowledgeQuestion({
    apiKey: "test-owner-key",
    question: "How do I check GST?",
    workflowChunks: duplicateChunks,
    ownerQaChunks: [],
    fetcher,
  });

  const encodeItems = calls[0]!.body.items as Array<{ id: string }>;
  const scoreItems = calls[1]!.body.items as Array<{ id: string; text: string }>;
  assert.equal(encodeItems.length, 3);
  assert.equal(scoreItems.length, 2);
  assert.equal(new Set(scoreItems.map((item) => item.text)).size, scoreItems.length);
  assert.equal(result.cosineCandidateCount, 2);
});

test("SIE RAG stops after the first provider failure and does not retry", async () => {
  let calls = 0;
  await assert.rejects(
    answerBusinessKnowledgeQuestion({
      apiKey: "test-owner-key",
      question: "GST verification?",
      workflowChunks,
      ownerQaChunks: [],
      fetcher: async () => {
        calls += 1;
        return jsonResponse({ error: "unavailable" }, 503);
      },
    }),
    (error: unknown) =>
      error instanceof BusinessKnowledgeAIError && error.kind === "provider",
  );
  assert.equal(calls, 1);
});

test("knowledge prompt has no 250-word cap and Generate is limited to 50 tokens", async () => {
  const longChunks = workflowChunks.map((chunk) => ({
    ...chunk,
    flow: Array.from({ length: 130 }, (_, index) => `detail${index}`).join(" "),
  }));
  const { calls, fetcher: baseFetcher } = successfulPipelineFetcher();
  const longAnswer = Array.from({ length: 300 }, (_, index) => `word${index}`).join(" ");
  const fetcher: typeof fetch = async (input, init) => {
    const response = await baseFetcher(input, init);
    return String(input).includes("/v1/generate/")
      ? jsonResponse({ text: longAnswer })
      : response;
  };
  const result = await answerBusinessKnowledgeQuestion({
    apiKey: "test-owner-key",
    question: "Summarize this.",
    workflowChunks: longChunks,
    ownerQaChunks: [],
    fetcher,
  });
  const generateBody = calls[2]!.body as { prompt: string };
  assert.equal(calls.length, 3);
  assert.ok(generateBody.prompt.trim().split(/\s+/u).length > 250);
  assert.equal((calls[2]!.body as { max_new_tokens: number }).max_new_tokens, 50);
  assert.ok(result.inputWords > 250);
  assert.equal(result.outputWords, 300);
  assert.ok(result.workflowChunkIds.length > 0);
  assert.doesNotThrow(() => BusinessKnowledgeAnswerResponse.parse({
    answer: longAnswer,
    answerCode: null,
    encodedOutput: false,
    mode: "saving",
    answerId: 1,
    saved: true,
    fallback: false,
    feedbackStatus: null,
    workflowChunkIds: result.workflowChunkIds,
    qaChunkIds: result.qaChunkIds,
    productIds: result.productIds,
    embeddingModel: BUSINESS_EMBEDDING_MODEL,
    rerankerModel: BUSINESS_RERANKER_MODEL,
    model: BUSINESS_KNOWLEDGE_MODEL,
    sieRequestCount: 3,
    sieReservedCallCount: 3,
    inputWords: result.inputWords,
    outputWords: result.outputWords,
    cosineCandidateCount: result.cosineCandidateCount,
  }));
});

test("Saving code responses contain only a DP code for local decoding", () => {
  const response = BusinessKnowledgeAnswerResponse.parse({
    answer: null,
    answerCode: 17,
    encodedOutput: true,
    mode: "saving",
    answerId: 17,
    saved: true,
    fallback: false,
    feedbackStatus: "ok",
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
  });
  assert.equal(response.answer, null);
  assert.equal(response.answerCode, 17);
  assert.equal(response.encodedOutput, true);
  assert.equal(response.sieRequestCount, 0);
});

test("shared workflow vectors are saved once and reused without resending their text", async () => {
  const saved = new Map<string, number[]>();
  const cache = {
    load: async (_model: string, hashes: string[]) =>
      new Map(hashes.flatMap((hash) => saved.has(hash) ? [[hash, saved.get(hash)!] as const] : [])),
    save: async (_model: string, rows: Array<{ contentHash: string; vector: number[] }>) => {
      for (const row of rows) saved.set(row.contentHash, row.vector);
    },
  };
  const first = successfulPipelineFetcher();
  await answerBusinessKnowledgeQuestion({
    apiKey: "test-owner-key",
    question: "GST status?",
    workflowChunks,
    ownerQaChunks: [],
    workflowVectorCache: cache,
    fetcher: first.fetcher,
  });
  const firstEncode = first.calls[0]!.body.items as Array<{ id: string }>;
  assert.equal(firstEncode.length, workflowChunks.length + 1);
  assert.equal(saved.size, workflowChunks.length);

  const second = successfulPipelineFetcher();
  await answerBusinessKnowledgeQuestion({
    apiKey: "test-owner-key",
    question: "GST status?",
    workflowChunks,
    ownerQaChunks: [],
    workflowVectorCache: cache,
    fetcher: second.fetcher,
  });
  const secondEncode = second.calls[0]!.body.items as Array<{ id: string }>;
  assert.deepEqual(secondEncode.map((item) => item.id), ["owner-question"]);
});

test("approved owner product vectors are included as product-only Score candidates", async () => {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    calls.push({ url, body });
    if (url.includes("/v1/encode/")) {
      const items = body.items as Array<{ id: string }>;
      return jsonResponse({
        items: items.map((item) => ({
          id: item.id,
          dense: { values: item.id === "owner-question" ? [0, 1] : [1, 0] },
        })),
      });
    }
    if (url.includes("/v1/score/")) {
      const items = body.items as Array<{ id: string }>;
      return jsonResponse({
        scores: items.map((item) => ({
          item_id: item.id,
          score: item.id === "owner-product-8" ? 1 : 0.2,
        })),
      });
    }
    if (url.includes("/v1/generate/")) return jsonResponse({ text: "Printed tape [owner-product-8]." });
    return jsonResponse({}, 404);
  };
  const result = await answerBusinessKnowledgeQuestion({
    apiKey: "test-owner-key",
    question: "Which product is this?",
    workflowChunks,
    ownerQaChunks: [],
    ownerProductVectors: [{
      productId: 8,
      text: "Product: Printed tape | Spec: 48mm",
      vector: [0, 1],
    }],
    fetcher,
  });
  const encodedItems = calls[0]!.body.items as Array<{ id: string }>;
  assert.equal(encodedItems.some((item) => item.id === "owner-product-8"), false);
  const scoredItems = calls[1]!.body.items as Array<{ id: string; text: string }>;
  assert.ok(scoredItems.some((item) => item.id === "owner-product-8" && item.text.includes("Printed tape")));
  assert.deepEqual(result.productIds, [8]);
});

test("product indexing calls Encode once and validates the response", async () => {
  let calls = 0;
  const vector = await encodeBusinessProductText({
    apiKey: "test-owner-key",
    text: "Product: Printed tape",
    fetcher: async (input, init) => {
      calls += 1;
      assert.match(String(input), /\/v1\/encode\/BAAI%2Fbge-m3$/u);
      assert.equal(init?.method, "POST");
      const body = JSON.parse(String(init?.body)) as { items: Array<{ id: string; text: string }> };
      assert.deepEqual(body.items, [{ id: "owner-product", text: "Product: Printed tape" }]);
      return jsonResponse({
        items: [{ id: "owner-product", dense: { values: [0.25, 0.75] } }],
      });
    },
  });
  assert.deepEqual(vector, [0.25, 0.75]);
  assert.equal(calls, 1);
});

test("SIE embedding output is validated before scoring", async () => {
  let calls = 0;
  await assert.rejects(
    answerBusinessKnowledgeQuestion({
      apiKey: "test-owner-key",
      question: "GST?",
      workflowChunks,
      ownerQaChunks: [],
      fetcher: async () => {
        calls += 1;
        return jsonResponse({ items: [] });
      },
    }),
    (error: unknown) =>
      error instanceof BusinessKnowledgeAIError && error.kind === "invalid_output",
  );
  assert.equal(calls, 1);
});

test("knowledge retrieval aborts at the primary timeout and independently stops a hung provider", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let requestSignal: AbortSignal | undefined;
    let settled = false;
    const pending = answerBusinessKnowledgeQuestion({
      apiKey: "test-owner-key",
      question: "How do I review GST evidence?",
      workflowChunks,
      ownerQaChunks: [],
      fetcher: async (_input, init) => {
        requestSignal = init?.signal as AbortSignal;
        return new Promise<Response>(() => {});
      },
    });
    void pending.finally(() => { settled = true; }).catch(() => {});

    t.mock.timers.tick(BUSINESS_KNOWLEDGE_TIMEOUT_MS);
    await Promise.resolve();
    assert.equal(requestSignal?.aborted, true);
    assert.equal(settled, false);

    t.mock.timers.tick(BUSINESS_KNOWLEDGE_BACKUP_STOP_MS - BUSINESS_KNOWLEDGE_TIMEOUT_MS);
    await assert.rejects(pending, (error: unknown) =>
      error instanceof BusinessKnowledgeAIError &&
      error.kind === "timeout" &&
      error.message.includes("backup stop"),
    );
    assert.equal(settled, true);
  } finally {
    t.mock.timers.reset();
  }
});

test("product-vector Encode also returns at the independent backup stop", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let calls = 0;
    let requestSignal: AbortSignal | undefined;
    const pending = encodeBusinessProductText({
      apiKey: "test-owner-key",
      text: "Product: Printed tape",
      fetcher: async (_input, init) => {
        calls += 1;
        requestSignal = init?.signal as AbortSignal;
        return new Promise<Response>(() => {});
      },
    });

    t.mock.timers.tick(BUSINESS_KNOWLEDGE_TIMEOUT_MS);
    await Promise.resolve();
    assert.equal(requestSignal?.aborted, true);
    t.mock.timers.tick(BUSINESS_KNOWLEDGE_BACKUP_STOP_MS - BUSINESS_KNOWLEDGE_TIMEOUT_MS);
    await assert.rejects(pending, (error: unknown) =>
      error instanceof BusinessKnowledgeAIError && error.kind === "timeout",
    );
    assert.equal(calls, 1);
  } finally {
    t.mock.timers.reset();
  }
});
