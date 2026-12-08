import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateSIECallQuota,
  getSIEQuotaSnapshot,
  prepareInboundSIEMessage,
  prepareOutboundSIEMessage,
  SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY,
  SIE_CALLS_PER_OWNER_PER_IST_DAY,
  SIE_MESSAGE_HARD_WORD_LIMIT,
  SIE_MESSAGE_WORD_LIMIT,
  SIEMessageLimitError,
} from "./sie-ai-guardrails";
import type { SIECallUsageRecord } from "./sie-ai-guardrails";

test("SIE message input keeps text within the 750-word working cap", () => {
  const text = Array.from(
    { length: SIE_MESSAGE_WORD_LIMIT },
    (_, index) => `w${index}`,
  ).join(" ");
  assert.equal(prepareInboundSIEMessage(text), text);
});

test("SIE message input clips 751–1,000 words to 750 for analysis", () => {
  const text = Array.from(
    { length: SIE_MESSAGE_WORD_LIMIT + 25 },
    (_, index) => `w${index}`,
  ).join(" ");
  assert.equal(
    prepareInboundSIEMessage(text).split(/\s+/u).length,
    SIE_MESSAGE_WORD_LIMIT,
  );
});

test("SIE message input and output reject text above the hard ceiling", () => {
  const text = Array.from(
    { length: SIE_MESSAGE_HARD_WORD_LIMIT + 1 },
    (_, index) => `w${index}`,
  ).join(" ");
  assert.throws(() => prepareInboundSIEMessage(text), SIEMessageLimitError);
  assert.throws(() => prepareOutboundSIEMessage(text), SIEMessageLimitError);
});

test("SIE generated output clips text over 750 words", () => {
  const text = Array.from(
    { length: SIE_MESSAGE_WORD_LIMIT + 1 },
    (_, index) => `w${index}`,
  ).join(" ");
  assert.equal(
    prepareOutboundSIEMessage(text).split(/\s+/u).length,
    SIE_MESSAGE_WORD_LIMIT,
  );
});

test("SIE quota allows 220 calls per IST date and blocks the next until midnight", () => {
  const now = Date.parse("2026-12-08T12:00:00+05:30");
  let timestamps: number[] = [];
  let usageLedger: SIECallUsageRecord[] = [];
  for (let call = 0; call < SIE_CALLS_PER_OWNER_PER_IST_DAY; call += 1) {
    const decision = evaluateSIECallQuota(timestamps, usageLedger, now, 1, [
      { modelId: "BAAI/bge-m3", category: "rag" },
    ]);
    assert.equal(decision.allowed, true);
    timestamps = decision.recentCallTimestamps;
    usageLedger = decision.recentCallRecords;
  }
  const blocked = evaluateSIECallQuota(timestamps, usageLedger, now, 1, [
    { modelId: "BAAI/bge-m3", category: "rag" },
  ]);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.blockedCategory, "other");
  assert.equal(blocked.callsRemainingToday, 0);
  assert.equal(blocked.quotaDate, "2026-12-08");
  assert.equal(blocked.quotaResetAt.toISOString(), "2026-12-08T18:30:00.000Z");
  assert.equal(blocked.retryAfterSeconds, 12 * 60 * 60);
});

test("SIE quota resets at the next Asia/Kolkata calendar date", () => {
  const beforeMidnight = Date.parse("2026-12-08T23:59:59+05:30");
  const afterMidnight = Date.parse("2026-12-09T00:00:01+05:30");
  const oldEntries = Array(SIE_CALLS_PER_OWNER_PER_IST_DAY).fill(beforeMidnight);
  const snapshot = getSIEQuotaSnapshot(oldEntries, [], afterMidnight);
  assert.equal(snapshot.quotaDate, "2026-12-09");
  assert.equal(snapshot.callsUsedToday, 0);
  assert.equal(snapshot.callsRemainingToday, SIE_CALLS_PER_OWNER_PER_IST_DAY);
  assert.deepEqual(snapshot.recentCallRecords, []);
});

test("SIE quota reserves multi-request features atomically", () => {
  const now = Date.parse("2026-12-08T12:00:00+05:30");
  const decision = evaluateSIECallQuota(
    Array(SIE_CALLS_PER_OWNER_PER_IST_DAY - 1).fill(now - 1),
    [],
    now,
    2,
    [
      { modelId: "BAAI/bge-m3", category: "rag" },
      { modelId: "Qwen/Qwen3.5-4B", category: "rag" },
    ],
  );
  assert.equal(decision.allowed, false);
  assert.equal(
    decision.recentCallTimestamps.length,
    SIE_CALLS_PER_OWNER_PER_IST_DAY - 1,
  );
});

test("SIE quota records per-model usage and accepts legacy timestamp rows", () => {
  const now = Date.parse("2026-12-08T12:00:00+05:30");
  const decision = evaluateSIECallQuota(
    [now - 1],
    [],
    now,
    2,
    [
      { modelId: "BAAI/bge-m3", category: "owner_question" },
      { modelId: "BAAI/bge-reranker-v2-m3", category: "owner_question" },
    ],
  );
  assert.equal(decision.allowed, true);
  assert.deepEqual(decision.modelUsage, [
    { modelId: "BAAI/bge-m3", callsUsedToday: 1 },
    { modelId: "BAAI/bge-reranker-v2-m3", callsUsedToday: 1 },
    { modelId: "legacy-unattributed", callsUsedToday: 1 },
  ]);
  assert.equal(
    decision.categoryUsage.find((usage) => usage.category === "owner_question")
      ?.callsUsedToday,
    2,
  );
});

test("SIE category stops reserve multi-call answers atomically", () => {
  const now = Date.parse("2026-12-08T12:00:00+05:30");
  const overOwnerQuestionCap = evaluateSIECallQuota(
    Array.from({ length: 8 }, (_, index) => now - index - 1),
    Array.from({ length: 8 }, (_, index) => ({
      timestamp: now - index - 1,
      modelId: "Qwen/Qwen3.5-4B",
      category: "owner_question" as const,
    })),
    now,
    3,
    [
      { modelId: "BAAI/bge-m3", category: "owner_question" },
      { modelId: "BAAI/bge-reranker-v2-m3", category: "owner_question" },
      { modelId: "Qwen/Qwen3.5-4B", category: "owner_question" },
    ],
  );
  assert.equal(overOwnerQuestionCap.allowed, false);
  assert.equal(overOwnerQuestionCap.blockedCategory, "owner_question");
  assert.equal(overOwnerQuestionCap.callsUsedToday, 8);
});

test("Supervisor, Boss, OCR, and voice reservations enforce their daily stop values", () => {
  const now = Date.parse("2026-12-08T12:00:00+05:30");
  const cases = [
    { category: "supervisor" as const, limit: 3, modelId: "Qwen/Qwen3.5-4B" },
    { category: "boss" as const, limit: 3, modelId: "Qwen/Qwen3.5-4B" },
    { category: "ocr" as const, limit: 55, modelId: "zai-org/GLM-OCR" },
    { category: "voice" as const, limit: 22, modelId: "nvidia/parakeet-tdt-0.6b-v3" },
  ];
  for (const { category, limit, modelId } of cases) {
    const timestamps = Array.from({ length: limit - 1 }, (_, index) => now - index - 1);
    const usageLedger = timestamps.map((timestamp) => ({
      timestamp,
      modelId,
      category,
    }));
    const lastAllowed = evaluateSIECallQuota(
      timestamps,
      usageLedger,
      now,
      1,
      [{ modelId, category }],
    );
    assert.equal(lastAllowed.allowed, true, `${category} should allow its final daily slot`);
    const next = evaluateSIECallQuota(
      lastAllowed.recentCallTimestamps,
      lastAllowed.recentCallRecords,
      now,
      1,
      [{ modelId, category }],
    );
    assert.equal(next.allowed, false, `${category} should stop after its daily cap`);
    assert.equal(next.blockedCategory, category);
  }
});

test("Supervisor blocks request four and Boss blocks request four with its six-slot backup stop", () => {
  const now = Date.parse("2026-12-08T12:00:00+05:30");
  for (const [category, backupStop] of [
    ["supervisor", 4],
    ["boss", 6],
  ] as const) {
    const calls = Array.from({ length: 3 }, (_, index) => now - index - 1);
    const records = calls.map((timestamp) => ({
      timestamp,
      modelId: "Qwen/Qwen3.5-4B",
      category,
    }));
    const blocked = evaluateSIECallQuota(calls, records, now, 1, [
      { modelId: "Qwen/Qwen3.5-4B", category },
    ]);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.blockedCategory, category);
    assert.equal(
      blocked.categoryUsage.find((usage) => usage.category === category)?.backupStop,
      backupStop,
    );
    assert.equal(blocked.recentCallRecords.length, 3);
  }
});

test("SIE quota exposes a 250-request backup hard stop", () => {
  const now = Date.parse("2026-12-08T12:00:00+05:30");
  const snapshot = getSIEQuotaSnapshot(
    Array(SIE_CALLS_PER_OWNER_PER_IST_DAY).fill(now),
    [],
    now,
  );
  assert.equal(snapshot.callsRemainingToday, 0);
  assert.equal(
    snapshot.hardStopCallsRemainingToday,
    SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY - SIE_CALLS_PER_OWNER_PER_IST_DAY,
  );
});
