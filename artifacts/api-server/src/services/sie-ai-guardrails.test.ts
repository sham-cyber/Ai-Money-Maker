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

test("SIE quota allows four calls per IST date and blocks the next until midnight", () => {
  const now = Date.parse("2026-12-08T12:00:00+05:30");
  let timestamps: number[] = [];
  for (let call = 0; call < SIE_CALLS_PER_OWNER_PER_IST_DAY; call += 1) {
    const decision = evaluateSIECallQuota(timestamps, now);
    assert.equal(decision.allowed, true);
    timestamps = decision.recentCallTimestamps;
  }
  const blocked = evaluateSIECallQuota(timestamps, now);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.callsRemainingToday, 0);
  assert.equal(blocked.quotaDate, "2026-12-08");
  assert.equal(blocked.quotaResetAt.toISOString(), "2026-12-08T18:30:00.000Z");
  assert.equal(blocked.retryAfterSeconds, 12 * 60 * 60);
});

test("SIE quota resets at the next Asia/Kolkata calendar date", () => {
  const beforeMidnight = Date.parse("2026-12-08T23:59:59+05:30");
  const afterMidnight = Date.parse("2026-12-09T00:00:01+05:30");
  const oldTimestamps = Array(SIE_CALLS_PER_OWNER_PER_IST_DAY).fill(beforeMidnight);
  const snapshot = getSIEQuotaSnapshot(oldTimestamps, afterMidnight);
  assert.equal(snapshot.quotaDate, "2026-12-09");
  assert.equal(snapshot.callsUsedToday, 0);
  assert.equal(snapshot.callsRemainingToday, SIE_CALLS_PER_OWNER_PER_IST_DAY);
  assert.deepEqual(snapshot.recentCallTimestamps, []);
});

test("SIE quota reserves multi-request features atomically", () => {
  const now = Date.parse("2026-12-08T12:00:00+05:30");
  const decision = evaluateSIECallQuota(
    Array(SIE_CALLS_PER_OWNER_PER_IST_DAY - 1).fill(now - 1),
    now,
    2,
  );
  assert.equal(decision.allowed, false);
  assert.equal(
    decision.recentCallTimestamps.length,
    SIE_CALLS_PER_OWNER_PER_IST_DAY - 1,
  );
});

test("SIE quota exposes a separate six-request backup hard stop", () => {
  const now = Date.parse("2026-12-08T12:00:00+05:30");
  const snapshot = getSIEQuotaSnapshot(
    Array(SIE_CALLS_PER_OWNER_PER_IST_DAY).fill(now),
    now,
  );
  assert.equal(snapshot.callsRemainingToday, 0);
  assert.equal(
    snapshot.hardStopCallsRemainingToday,
    SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY - SIE_CALLS_PER_OWNER_PER_IST_DAY,
  );
});
