import assert from "node:assert/strict";
import { test } from "node:test";
import {
  classifyFraudGuardUsageWindow,
  extractProviderReportedSIEUsage,
  FRAUDGUARD_ANOMALY_POLICY,
  getFraudGuardUsageWindowStart,
  runSIEWithBestEffortObservation,
} from "./fraudguard-anomaly-policy";

test("call velocity requires five calls and a three-times active-window baseline", () => {
  assert.deepEqual(
    classifyFraudGuardUsageWindow(
      { callCount: 4, inputTokens: 0, outputTokens: 0 },
      [{ callCount: 1, inputTokens: 0, outputTokens: 0 }],
    ),
    [],
  );
  assert.deepEqual(
    classifyFraudGuardUsageWindow(
      { callCount: 5, inputTokens: 0, outputTokens: 0 },
      [{ callCount: 2, inputTokens: 0, outputTokens: 0 }],
    ),
    [],
  );
  assert.deepEqual(
    classifyFraudGuardUsageWindow(
      { callCount: 6, inputTokens: 0, outputTokens: 0 },
      [{ callCount: 2, inputTokens: 0, outputTokens: 0 }],
    ),
    [
      {
        type: "call_velocity",
        observed: 6,
        baseline: 2,
        multiplier: 3,
      },
    ],
  );
});

test("a first five-call burst stays local until the owner has a baseline", () => {
  assert.deepEqual(
    classifyFraudGuardUsageWindow(
      { callCount: 5, inputTokens: 0, outputTokens: 0 },
      [],
    ),
    [],
  );
});

test("token-volume anomalies require provider-reported usage, a 10k floor, and 3x baseline", () => {
  assert.deepEqual(
    classifyFraudGuardUsageWindow(
      { callCount: 1, inputTokens: 4_000, outputTokens: 5_999 },
      [],
    ),
    [],
  );
  assert.deepEqual(
    classifyFraudGuardUsageWindow(
      { callCount: 1, inputTokens: 10_000, outputTokens: 0 },
      [{ callCount: 1, inputTokens: 4_000, outputTokens: 0 }],
    ),
    [],
  );
  assert.deepEqual(
    classifyFraudGuardUsageWindow(
      { callCount: 1, inputTokens: 8_000, outputTokens: 2_000 },
      [{ callCount: 1, inputTokens: 3_000, outputTokens: 0 }],
    ),
    [
      {
        type: "token_volume",
        observed: 10_000,
        baseline: 3_000,
        multiplier: 10_000 / 3_000,
      },
    ],
  );
});

test("SIE usage extraction accepts only bounded reported prompt/completion counts", () => {
  assert.deepEqual(
    extractProviderReportedSIEUsage({
      usage: { prompt_tokens: 120, completion_tokens: 64 },
    }),
    { inputTokens: 120, outputTokens: 64 },
  );
  assert.equal(extractProviderReportedSIEUsage({}), null);
  assert.equal(
    extractProviderReportedSIEUsage({
      usage: { prompt_tokens: -1, completion_tokens: 10 },
    }),
    null,
  );
  assert.equal(
    extractProviderReportedSIEUsage({
      usage: { prompt_tokens: 1.5, completion_tokens: 10 },
    }),
    null,
  );
});

test("usage windows are fixed one-minute buckets and policy stays explicit", () => {
  assert.equal(
    getFraudGuardUsageWindowStart(new Date("2026-12-04T10:04:59.000Z")).toISOString(),
    "2026-12-04T10:04:00.000Z",
  );
  assert.equal(FRAUDGUARD_ANOMALY_POLICY.windowMs, 60_000);
  assert.equal(FRAUDGUARD_ANOMALY_POLICY.suppressionMs, 900_000);
  assert.equal(FRAUDGUARD_ANOMALY_POLICY.baselineDays, 7);
});

test("monitoring cannot change a successful SIE result or replace its error", async () => {
  const scheduled: Array<() => void> = [];
  const result = { choices: [{ message: { content: "ok" } }] };
  const observed: Array<{ result: unknown; error: unknown }> = [];

  const returned = await runSIEWithBestEffortObservation(
    async () => result,
    async (value, error) => {
      observed.push({ result: value, error });
      throw new Error("monitor failed");
    },
    (task) => scheduled.push(task),
  );
  assert.equal(returned, result);
  scheduled.shift()?.();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(observed[0]?.result, result);
  assert.equal(observed[0]?.error, undefined);

  const originalError = new Error("SIE failure");
  await assert.rejects(
    runSIEWithBestEffortObservation(
      async () => {
        throw originalError;
      },
      async (value, error) => {
        observed.push({ result: value, error });
        throw new Error("monitor failed");
      },
      (task) => scheduled.push(task),
    ),
    (error) => error === originalError,
  );
  scheduled.shift()?.();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(observed[1]?.result, undefined);
  assert.equal(observed[1]?.error, originalError);

  assert.equal(
    await runSIEWithBestEffortObservation(
      async () => result,
      async () => {
        throw new Error("must not run");
      },
      () => {
        throw new Error("scheduler failed");
      },
    ),
    result,
  );
  await assert.rejects(
    runSIEWithBestEffortObservation(
      async () => {
        throw originalError;
      },
      async () => {
        throw new Error("must not run");
      },
      () => {
        throw new Error("scheduler failed");
      },
    ),
    (error) => error === originalError,
  );
});
