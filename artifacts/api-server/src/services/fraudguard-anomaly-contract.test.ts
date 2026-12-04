import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createFraudGuardAnomalyPayload,
  resolveFraudGuardAnomalyEndpoint,
} from "./fraudguard-anomaly-contract";

test("creates a one-minute metadata-only call-velocity summary", () => {
  const payload = createFraudGuardAnomalyPayload({
    profileRef: "pseudonymous-profile",
    signal: {
      type: "call_velocity",
      observed: 9,
      baseline: 3,
      multiplier: 3,
    },
    usage: { callCount: 9, inputTokens: 120, outputTokens: 45 },
    eventId: "evt_test",
    timestamp: "2026-12-04T10:00:00.000Z",
  });

  assert.deepEqual(payload, {
    event_id: "evt_test",
    timestamp: "2026-12-04T10:00:00.000Z",
    window_seconds: 60,
    source_app: "ai_money_maker",
    anomaly_type: "call_velocity",
    provider: "sie",
    profile_ref: "pseudonymous-profile",
    observed_value: 9,
    owner_baseline: 3,
    observed_to_baseline_multiplier: 3,
  });
});

test("includes token totals only for provider-reported token anomalies", () => {
  const payload = createFraudGuardAnomalyPayload({
    profileRef: "pseudonymous-profile",
    signal: {
      type: "token_volume",
      observed: 12_000,
      baseline: 3_000,
      multiplier: 4,
    },
    usage: {
      callCount: 6,
      inputTokens: 8_000,
      outputTokens: 4_000,
    },
  });

  assert.equal(payload.token_count_source, "provider-reported");
  assert.equal(payload.input_tokens, 8_000);
  assert.equal(payload.output_tokens, 4_000);
});

test("rejects token summaries that cannot be tied to exact reported totals", () => {
  assert.throws(
    () =>
      createFraudGuardAnomalyPayload({
        profileRef: "pseudonymous-profile",
        signal: {
          type: "token_volume",
          observed: 12_000,
          baseline: 3_000,
          multiplier: 4,
        },
        usage: { callCount: 6, inputTokens: 8_000, outputTokens: 3_999 },
      }),
    /provider-reported totals/,
  );
});

test("normalizes legacy receiver URL paths to the anomaly endpoint", () => {
  assert.equal(
    resolveFraudGuardAnomalyEndpoint(
      "https://receiver.example/api/v2/events/",
    ),
    "https://receiver.example/api/v2/anomalies",
  );
});

test("rejects receiver URLs that could redirect credentials to an arbitrary path", () => {
  assert.throws(
    () =>
      resolveFraudGuardAnomalyEndpoint(
        "https://receiver.example/unexpected/path",
      ),
    /unsupported path/,
  );
});
