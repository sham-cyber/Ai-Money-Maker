import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decideFraudGuardAdmission,
  FRAUDGUARD_SENDER_LIMITS,
  getFraudGuardUsageDateKey,
  scheduleFraudGuardEvent,
  shouldEnterFraudGuardPipeline,
} from "./fraudguard-telemetry-policy";
import {
  inspectFraudGuardConfiguration,
  withFraudGuardModelCall,
} from "./fraudguard-telemetry";

test("sender usage date changes at midnight in India, not at UTC midnight", () => {
  assert.equal(
    getFraudGuardUsageDateKey(new Date("2026-12-03T18:29:59.000Z")),
    "2026-12-03",
  );
  assert.equal(
    getFraudGuardUsageDateKey(new Date("2026-12-03T18:30:00.000Z")),
    "2026-12-04",
  );
});

test("allows ten events, rate-limits attempts 11 through 14, and stops at 15", () => {
  assert.deepEqual(decideFraudGuardAdmission(9, false), {
    allowed: true,
    attemptCount: 10,
  });
  assert.deepEqual(decideFraudGuardAdmission(10, false), {
    allowed: false,
    reason: "daily_limit",
    attemptCount: 11,
  });
  assert.deepEqual(decideFraudGuardAdmission(13, false), {
    allowed: false,
    reason: "daily_limit",
    attemptCount: 14,
  });
  assert.deepEqual(decideFraudGuardAdmission(14, false), {
    allowed: false,
    reason: "hard_stop",
    attemptCount: 15,
  });
  assert.deepEqual(decideFraudGuardAdmission(15, true), {
    allowed: false,
    reason: "hard_stop",
    attemptCount: 15,
  });
});

test("paces at most ten events across the day and keeps the per-send guard", () => {
  const now = new Date("2026-12-03T10:00:01.000Z");
  assert.deepEqual(scheduleFraudGuardEvent(null, now), {
    scheduledAt: now,
    waitMs: 0,
  });
  const previous = new Date("2026-12-03T10:00:00.000Z");
  const nextSlot = new Date(
    previous.getTime() + FRAUDGUARD_SENDER_LIMITS.dailyPacingIntervalMs,
  );
  assert.deepEqual(scheduleFraudGuardEvent(previous, now), {
    scheduledAt: nextSlot,
    waitMs: nextSlot.getTime() - now.getTime(),
  });
  const afterSlot = new Date(nextSlot.getTime() + 1_000);
  assert.deepEqual(scheduleFraudGuardEvent(previous, afterSlot), {
    scheduledAt: afterSlot,
    waitMs: 0,
  });
  assert.equal(FRAUDGUARD_SENDER_LIMITS.minimumIntervalMs, 2_000);
  assert.equal(FRAUDGUARD_SENDER_LIMITS.requestTimeoutMs, 3_000);
  assert.equal(FRAUDGUARD_SENDER_LIMITS.dailyPacingIntervalMs, 8_640_000);
});

test("missing shared sender key disables FraudGuard configuration", () => {
  const configuration = inspectFraudGuardConfiguration({
    FRAUDGUARD_ENABLED: "true",
    FRAUDGUARD_RECEIVER_URL: "https://receiver.example/api/v2/events",
    FRAUDGUARD_PROFILE_HMAC_KEY: "h".repeat(32),
  });

  assert.deepEqual(configuration.missingSettings, ["FRAUDGUARD_CLIENT_KEY"]);
  assert.deepEqual(configuration.invalidSettings, []);
});

test("the global FraudGuard gate defaults off and requires the exact true flag", () => {
  const credentials = {
    FRAUDGUARD_RECEIVER_URL: "https://receiver.example/api/v2/events",
    FRAUDGUARD_CLIENT_KEY: "sender-key",
    FRAUDGUARD_PROFILE_HMAC_KEY: "h".repeat(32),
  };
  assert.equal(
    inspectFraudGuardConfiguration(credentials).masterSwitchEnabled,
    false,
  );
  assert.equal(
    inspectFraudGuardConfiguration({
      ...credentials,
      FRAUDGUARD_ENABLED: "yes",
    }).masterSwitchEnabled,
    false,
  );
  assert.equal(
    inspectFraudGuardConfiguration({
      ...credentials,
      FRAUDGUARD_ENABLED: "true",
    }).masterSwitchEnabled,
    true,
  );
});

test("FraudGuard must pass the master, credential, owner, and sender gates", () => {
  const active = {
    ownerId: "owner-1",
    masterSwitchEnabled: true,
    configurationReady: true,
    ownerEventsStopped: false,
    senderKeyRejected: false,
  };

  assert.equal(shouldEnterFraudGuardPipeline(active), true);
  assert.equal(
    shouldEnterFraudGuardPipeline({ ...active, masterSwitchEnabled: false }),
    false,
  );
  assert.equal(
    shouldEnterFraudGuardPipeline({ ...active, configurationReady: false }),
    false,
  );
  assert.equal(
    shouldEnterFraudGuardPipeline({ ...active, ownerEventsStopped: true }),
    false,
  );
  assert.equal(
    shouldEnterFraudGuardPipeline({ ...active, senderKeyRejected: true }),
    false,
  );
  assert.equal(
    shouldEnterFraudGuardPipeline({ ...active, ownerId: undefined }),
    false,
  );
});

test("the disabled master gate runs SIE directly with its original result", async () => {
  const previousValue = process.env.FRAUDGUARD_ENABLED;
  delete process.env.FRAUDGUARD_ENABLED;
  const result = { choices: [{ message: { content: "unchanged" } }] };
  let calls = 0;

  try {
    const returned = await withFraudGuardModelCall(
      "owner-test",
      "test-model",
      async () => {
        calls += 1;
        return result;
      },
    );
    assert.equal(returned, result);
    assert.equal(calls, 1);
  } finally {
    if (previousValue === undefined) delete process.env.FRAUDGUARD_ENABLED;
    else process.env.FRAUDGUARD_ENABLED = previousValue;
  }
});
