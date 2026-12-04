import { randomUUID } from "node:crypto";
import type {
  FraudGuardAnomalySignal,
  FraudGuardUsageWindow,
} from "./fraudguard-anomaly-policy";

export type FraudGuardAnomalyPayload = {
  event_id: string;
  timestamp: string;
  window_seconds: 60;
  source_app: "ai_money_maker";
  anomaly_type: FraudGuardAnomalySignal["type"];
  provider: "sie";
  profile_ref: string;
  observed_value: number;
  owner_baseline: number;
  observed_to_baseline_multiplier: number;
  input_tokens?: number;
  output_tokens?: number;
  token_count_source?: "provider-reported";
};

export function createFraudGuardAnomalyPayload(input: {
  profileRef: string;
  signal: FraudGuardAnomalySignal;
  usage: FraudGuardUsageWindow;
  eventId?: string;
  timestamp?: string;
}): FraudGuardAnomalyPayload {
  const { signal, usage } = input;
  if (
    !input.profileRef.trim() ||
    !Number.isFinite(signal.observed) ||
    !Number.isFinite(signal.baseline) ||
    signal.baseline <= 0 ||
    signal.observed <= 0 ||
    !Number.isFinite(signal.observed / signal.baseline)
  ) {
    throw new Error("FraudGuard anomaly summary is incomplete");
  }

  const payload: FraudGuardAnomalyPayload = {
    event_id: input.eventId ?? `evt_${randomUUID()}`,
    timestamp: input.timestamp ?? new Date().toISOString(),
    window_seconds: 60,
    source_app: "ai_money_maker",
    anomaly_type: signal.type,
    provider: "sie",
    profile_ref: input.profileRef,
    observed_value: signal.observed,
    owner_baseline: signal.baseline,
    observed_to_baseline_multiplier: signal.observed / signal.baseline,
  };

  if (signal.type === "token_volume") {
    const inputTokens = usage.inputTokens;
    const outputTokens = usage.outputTokens;
    if (
      !Number.isSafeInteger(inputTokens) ||
      !Number.isSafeInteger(outputTokens) ||
      inputTokens < 0 ||
      outputTokens < 0 ||
      inputTokens + outputTokens !== signal.observed
    ) {
      throw new Error("Token anomaly requires exact provider-reported totals");
    }
    payload.input_tokens = inputTokens;
    payload.output_tokens = outputTokens;
    payload.token_count_source = "provider-reported";
  }

  return payload;
}

export function resolveFraudGuardAnomalyEndpoint(receiverUrl: string): string {
  let url: URL;
  try {
    url = new URL(receiverUrl);
  } catch {
    throw new Error("FraudGuard receiver URL must be an absolute URL");
  }
  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localHost)) {
    throw new Error("FraudGuard receiver URL must use HTTPS");
  }
  const acceptedPaths = [
    "",
    "/",
    "/api/events",
    "/api/v2/events",
    "/api/v2/anomalies",
  ];
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !acceptedPaths.includes(url.pathname.replace(/\/$/, ""))
  ) {
    throw new Error("FraudGuard receiver URL has an unsupported path");
  }
  url.pathname = "/api/v2/anomalies";
  return url.toString();
}
