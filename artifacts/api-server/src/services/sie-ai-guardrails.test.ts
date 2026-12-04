import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateSIECallQuota,
  prepareInboundSIEMessage,
  prepareOutboundSIEMessage,
  SIE_CALL_RATE_WINDOW_MS,
  SIE_CALLS_PER_OWNER_PER_HOUR,
  SIE_MESSAGE_HARD_WORD_LIMIT,
  SIE_MESSAGE_WORD_LIMIT,
  SIEMessageLimitError,
} from "./sie-ai-guardrails";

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

test("SIE quota allows five calls and blocks the next with a retry interval", () => {
  const now = Date.now();
  let timestamps: number[] = [];
  for (let call = 0; call < SIE_CALLS_PER_OWNER_PER_HOUR; call += 1) {
    const decision = evaluateSIECallQuota(timestamps, now);
    assert.equal(decision.allowed, true);
    timestamps = decision.recentCallTimestamps;
  }
  const blocked = evaluateSIECallQuota(timestamps, now);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 3_600);
});

test("SIE quota expires calls outside the rolling hour", () => {
  const now = Date.now();
  const expired = now - SIE_CALL_RATE_WINDOW_MS - 1;
  const decision = evaluateSIECallQuota(
    Array(SIE_CALLS_PER_OWNER_PER_HOUR).fill(expired),
    now,
  );
  assert.equal(decision.allowed, true);
  assert.deepEqual(decision.recentCallTimestamps, [now]);
});

test("SIE quota reserves multi-request features atomically", () => {
  const now = Date.now();
  const decision = evaluateSIECallQuota(
    Array(SIE_CALLS_PER_OWNER_PER_HOUR - 1).fill(now - 1),
    now,
    2,
  );
  assert.equal(decision.allowed, false);
  assert.equal(
    decision.recentCallTimestamps.length,
    SIE_CALLS_PER_OWNER_PER_HOUR - 1,
  );
});

test("SIE quota retry time waits for enough calls to expire", () => {
  const now = Date.now();
  const timestamps = [
    now - 1_800_000,
    now - 1_200_000,
    now - 600_000,
    now - 300_000,
    now - 100_000,
  ];
  const decision = evaluateSIECallQuota(timestamps, now, 2);
  assert.equal(decision.allowed, false);
  assert.equal(decision.retryAfterSeconds, 2_400);
});
