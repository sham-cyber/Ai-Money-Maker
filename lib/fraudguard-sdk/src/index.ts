// Copyright 2026 sham-cyber
// SPDX-License-Identifier: Apache-2.0

import { createHmac, randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";

export type ModelEventType =
  | "start"
  | "completion"
  | "failure"
  | "cancellation";

export type TokenCountSource =
  | "provider-reported"
  | "estimated"
  | "unavailable";

export interface ModelUsage {
  inputTokens?: number;
  outputTokens?: number;
  source?: Exclude<TokenCountSource, "unavailable">;
}

export interface FraudGuardScore {
  schema_version: string;
  event_id: string;
  risk_score: number;
  threshold: number;
  alert: boolean;
  warmup: boolean;
  signals: Array<{ name: string; reason: string; weight: number }>;
  enforcement: "observe_only" | string;
}

export interface FraudGuardDeliveryResult {
  eventId: string;
  accepted: boolean;
  scored: boolean;
  score?: FraudGuardScore;
}

export type DeliveryErrorCode =
  | "invalid_configuration"
  | "invalid_event"
  | "timeout"
  | "network_error"
  | "http_error"
  | "invalid_response"
  | "rate_limited"
  | "hard_stopped"
  | "owner_hard_stopped"
  | "delivery_gate_error";

export type FraudGuardSendAdmission =
  | { allowed: true; waitMs?: number }
  | { allowed: false; reason: "daily_limit" | "hard_stop" };

export interface FraudGuardClientOptions {
  /** Receiver origin or full /api/v2/events URL. */
  receiverUrl: string;
  /** FraudGuard sender key. Keep this in server-side Secrets. */
  clientKey: string;
  /** Optional secret for deriving opaque profile references from internal IDs. */
  profileHmacKey?: string;
  /** Maximum queued events (active requests are bounded separately). */
  maxPending?: number;
  /** Maximum simultaneous requests to the receiver. */
  maxConcurrent?: number;
  /** Per-event HTTP deadline in milliseconds. */
  timeoutMs?: number;
  /** Optional server-side gate for durable quotas and pacing. */
  beforeSend?: () => Promise<FraudGuardSendAdmission>;
  /** Receives privacy-limited delivery diagnostics; callback failures are isolated. */
  onDeliveryResult?: (
    result: FraudGuardDeliveryRecord,
  ) => Promise<void> | void;
  /** Test seam; production normally uses Node's built-in fetch. */
  fetcher?: typeof fetch;
  /** Called with a safe error category and optional HTTP status only. */
  onDeliveryError?: (
    code: DeliveryErrorCode,
    details?: { httpStatus?: number },
  ) => void;
  /** Called asynchronously when FraudGuard returns a scored event. */
  onScore?: (result: FraudGuardDeliveryResult) => void;
}

export interface FraudGuardMetrics {
  queued: number;
  delivered: number;
  failed: number;
  dropped: number;
  pending: number;
  inFlight: number;
}

export interface FraudGuardDeliveryRecord {
  eventId: string;
  eventType: string;
  targetHost: string;
  targetPath: string;
  outcome: "delivered" | "failed" | "dropped";
  attemptedAt: string;
  httpStatus?: number;
  requestId?: string;
  responseSummary?: string;
  errorCode?: DeliveryErrorCode;
}

export interface ModelSummaryOptions {
  profileRef: string;
  /** Use the receiver's provider label, e.g. openai, anthropic, or gemini. */
  provider: string;
  model: string;
  /** Return provider usage when available, or an explicit estimate. */
  getUsage?: (result: unknown) => ModelUsage | undefined;
  /** Per-operation gate checked immediately before its outcome event is sent. */
  isDeliveryAllowed?: () => boolean | Promise<boolean>;
}

export interface TavilySearchOptions {
  profileRef: string;
  getResultCount: (result: unknown) => number;
}

export type CitationOutcomeOptions = {
  profileRef: string;
  outcome: "passed" | "failed" | "not_run";
} & (
  | {
      operation?: "model_summary";
      provider: string;
      model: string;
    }
  | {
      operation: "tavily_search";
      provider?: "tavily";
      model?: never;
    }
);

interface EventBase {
  event_id: string;
  attempt_id: string;
  profile_ref: string;
  operation: "model_summary" | "tavily_search";
  event_type: string;
  timestamp: string;
  status: string;
  validation_outcome?: "passed" | "failed" | "not_run";
}

interface ModelEvent extends EventBase {
  operation: "model_summary";
  provider: string;
  model: string;
  input_tokens?: number;
  output_tokens?: number;
  token_count_source?: TokenCountSource;
  duration_ms?: number;
}

interface TavilyEvent extends EventBase {
  operation: "tavily_search";
  provider: "tavily";
  duration_ms?: number;
  result_count?: number;
}

type FraudGuardEvent = ModelEvent | TavilyEvent;

interface QueuedFraudGuardEvent {
  event: FraudGuardEvent;
  isDeliveryAllowed?: ModelSummaryOptions["isDeliveryAllowed"];
}

interface ReceiverResponse {
  accepted?: unknown;
  scored?: unknown;
  score?: unknown;
}

const identifierPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const labelPattern = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$/;
const maxDurationMs = 600_000;
const maxResultCount = 1_000;
const maxTokenCount = 100_000_000;
const maxResponseBodyBytes = 4_096;
const maxResponseSummaryLength = 512;

/**
 * Server-side, best-effort sender for the FraudGuard v2 event API.
 *
 * The SDK never sends prompts, model responses, or AI provider credentials.
 * Its bounded queue keeps receiver delivery off the caller's response path.
 */
export class FraudGuard {
  private readonly endpoint: string;
  private readonly clientKey: string;
  private readonly profileHmacKey?: string;
  private readonly maxPending: number;
  private readonly maxConcurrent: number;
  private readonly timeoutMs: number;
  private readonly beforeSend?: () => Promise<FraudGuardSendAdmission>;
  private readonly onDeliveryResult?: (
    result: FraudGuardDeliveryRecord,
  ) => Promise<void> | void;
  private readonly fetcher: typeof fetch;
  private readonly onDeliveryError?: (
    code: DeliveryErrorCode,
    details?: { httpStatus?: number },
  ) => void;
  private readonly onScore?: (result: FraudGuardDeliveryResult) => void;
  private readonly queue: QueuedFraudGuardEvent[] = [];
  private readonly idleWaiters: Array<() => void> = [];
  private inFlight = 0;
  private closed = false;
  private metrics: FraudGuardMetrics = {
    queued: 0,
    delivered: 0,
    failed: 0,
    dropped: 0,
    pending: 0,
    inFlight: 0,
  };

  constructor(options: FraudGuardClientOptions) {
    this.endpoint = normalizeEndpoint(options.receiverUrl);
    if (!options.clientKey.trim()) {
      throw new Error("FraudGuard clientKey is required");
    }
    if (
      options.profileHmacKey !== undefined &&
      Buffer.byteLength(options.profileHmacKey, "utf8") < 32
    ) {
      throw new Error("profileHmacKey must be at least 32 bytes");
    }

    this.clientKey = options.clientKey;
    this.profileHmacKey = options.profileHmacKey;
    this.maxPending = boundedInteger(options.maxPending ?? 256, 1, 10_000);
    this.maxConcurrent = boundedInteger(options.maxConcurrent ?? 4, 1, 32);
    this.timeoutMs = boundedInteger(options.timeoutMs ?? 1_500, 100, 30_000);
    this.beforeSend = options.beforeSend;
    this.onDeliveryResult = options.onDeliveryResult;
    this.fetcher = options.fetcher ?? fetch;
    this.onDeliveryError = options.onDeliveryError;
    this.onScore = options.onScore;
  }

  /**
   * Convert an internal stable account/profile identifier into an opaque,
   * tenant-specific reference. The original identifier is never transmitted.
   */
  profileRefFromId(profileId: string): string {
    if (!this.profileHmacKey) {
      throw new Error("profileHmacKey is required to derive profile references");
    }
    if (!profileId.trim()) {
      throw new Error("profileId is required");
    }
    return createHmac("sha256", this.profileHmacKey)
      .update(profileId, "utf8")
      .digest("hex");
  }

  /**
   * Wrap an existing model call. It returns the exact provider result or
   * rethrows the exact provider error; FraudGuard delivery is asynchronous.
   */
  async modelSummary<T>(
    options: ModelSummaryOptions,
    run: () => Promise<T>,
  ): Promise<T> {
    const attemptId = randomUUID();
    const startedAt = performance.now();
    const base = {
      attemptId,
      profileRef: options.profileRef,
      operation: "model_summary" as const,
      provider: options.provider,
      model: options.model,
    };

    let result: T;
    try {
      result = await run();
    } catch (error) {
      const cancelled = isCancellation(error);
      this.enqueue({
        ...this.modelBase(
          base,
          cancelled ? "cancellation" : "failure",
          cancelled ? "cancelled" : "failed",
        ),
        ...this.modelUsage(undefined),
        duration_ms: this.durationSince(startedAt),
      }, options.isDeliveryAllowed);
      throw error;
    }

    let usage: ModelUsage | undefined;
    try {
      usage = options.getUsage?.(result);
    } catch {
      usage = undefined;
    }
    this.enqueue({
      ...this.modelBase(base, "completion", "completed"),
      ...this.modelUsage(usage),
      duration_ms: this.durationSince(startedAt),
    }, options.isDeliveryAllowed);
    return result;
  }

  /**
   * Optional Tavily hook. Search terms, URLs, and result text are never sent.
   */
  async tavilySearch<T>(
    options: TavilySearchOptions,
    run: () => Promise<T>,
  ): Promise<T> {
    const attemptId = randomUUID();
    const startedAt = performance.now();
    const base = {
      attemptId,
      profileRef: options.profileRef,
      operation: "tavily_search" as const,
      provider: "tavily" as const,
    };

    this.enqueue(this.tavilyBase(base, "start", "started"));

    let result: T;
    try {
      result = await run();
    } catch (error) {
      const cancelled = isCancellation(error);
      this.enqueue({
        ...this.tavilyBase(
          base,
          cancelled ? "cancellation" : "failure",
          cancelled ? "cancelled" : "failed",
        ),
        duration_ms: this.durationSince(startedAt),
      });
      throw error;
    }

    let resultCount: number | undefined;
    try {
      resultCount = options.getResultCount(result);
    } catch {
      resultCount = undefined;
    }
    this.enqueue({
      ...this.tavilyBase(base, "completion", "completed"),
      duration_ms: this.durationSince(startedAt),
      result_count: resultCount,
    });
    return result;
  }

  /** Send an optional citation/guardrail result without sending its content. */
  citationOutcome(options: CitationOutcomeOptions): void {
    const common = {
      event_id: this.newEventId(),
      attempt_id: randomUUID(),
      profile_ref: options.profileRef,
      event_type: "citation_guardrail",
      timestamp: new Date().toISOString(),
      status: options.outcome,
      validation_outcome: options.outcome,
    };
    if (options.operation === "tavily_search") {
      this.enqueue({
        ...common,
        operation: "tavily_search",
        provider: "tavily",
      });
      return;
    }
    this.enqueue({
      ...common,
      operation: "model_summary",
      provider: options.provider,
      model: options.model,
      token_count_source: "unavailable",
    });
  }

  /** Snapshot sender-side delivery counters; no identifiers or secrets included. */
  getMetrics(): FraudGuardMetrics {
    return { ...this.metrics, pending: this.queue.length, inFlight: this.inFlight };
  }

  /** Wait for currently queued delivery attempts to finish. */
  flush(): Promise<void> {
    if (this.queue.length === 0 && this.inFlight === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  /** Stop accepting new events, then wait for the bounded queue to drain. */
  async close(): Promise<void> {
    this.closed = true;
    await this.flush();
  }

  private modelBase(
    input: {
      attemptId: string;
      profileRef: string;
      operation: "model_summary";
      provider: string;
      model: string;
    },
    eventType: ModelEventType,
    status: string,
  ): ModelEvent {
    return {
      event_id: this.newEventId(),
      attempt_id: input.attemptId,
      profile_ref: input.profileRef,
      operation: input.operation,
      event_type: eventType,
      timestamp: new Date().toISOString(),
      status,
      provider: input.provider,
      model: input.model,
    };
  }

  private tavilyBase(
    input: {
      attemptId: string;
      profileRef: string;
      operation: "tavily_search";
      provider: "tavily";
    },
    eventType: ModelEventType,
    status: string,
  ): TavilyEvent {
    return {
      event_id: this.newEventId(),
      attempt_id: input.attemptId,
      profile_ref: input.profileRef,
      operation: input.operation,
      event_type: eventType,
      timestamp: new Date().toISOString(),
      status,
      provider: input.provider,
    };
  }

  private modelUsage(usage: ModelUsage | undefined): Partial<ModelEvent> {
    if (!usage) {
      return { token_count_source: "unavailable" };
    }
    const { inputTokens, outputTokens, source } = usage;
    if (
      !Number.isSafeInteger(inputTokens) ||
      !Number.isSafeInteger(outputTokens) ||
      inputTokens! < 0 ||
      outputTokens! < 0 ||
      inputTokens! > maxTokenCount ||
      outputTokens! > maxTokenCount ||
      (source !== "provider-reported" && source !== "estimated")
    ) {
      return { token_count_source: "unavailable" };
    }
    return {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      token_count_source: source,
    };
  }

  private durationSince(startedAt: number): number {
    return Math.max(0, Math.round(performance.now() - startedAt));
  }

  private newEventId(): string {
    return `evt_${randomUUID()}`;
  }

  private enqueue(
    event: FraudGuardEvent,
    isDeliveryAllowed?: ModelSummaryOptions["isDeliveryAllowed"],
  ): void {
    const validationError = validateEvent(event);
    if (validationError) {
      this.metrics.dropped += 1;
      this.reportError("invalid_event");
      return;
    }
    if (this.closed || this.queue.length >= this.maxPending) {
      this.metrics.dropped += 1;
      return;
    }
    this.queue.push({ event, isDeliveryAllowed });
    this.metrics.queued += 1;
    queueMicrotask(() => this.pump());
  }

  private pump(): void {
    while (this.inFlight < this.maxConcurrent && this.queue.length > 0) {
      const queued = this.queue.shift()!;
      this.inFlight += 1;
      void this.deliver(queued.event, queued.isDeliveryAllowed).finally(() => {
        this.inFlight -= 1;
        this.notifyIdle();
        this.pump();
      });
    }
    this.notifyIdle();
  }

  private async deliver(
    event: FraudGuardEvent,
    isDeliveryAllowed?: ModelSummaryOptions["isDeliveryAllowed"],
  ): Promise<void> {
    if (isDeliveryAllowed) {
      let allowed = false;
      try {
        allowed = await isDeliveryAllowed();
      } catch {
        this.metrics.dropped += 1;
        this.reportError("delivery_gate_error");
        await this.recordDelivery(event, "dropped", {
          errorCode: "delivery_gate_error",
        });
        return;
      }
      if (!allowed) {
        this.metrics.dropped += 1;
        this.reportError("owner_hard_stopped");
        await this.recordDelivery(event, "dropped", {
          errorCode: "owner_hard_stopped",
        });
        return;
      }
    }

    if (this.beforeSend) {
      let admission: FraudGuardSendAdmission;
      try {
        admission = await this.beforeSend();
      } catch {
        this.metrics.dropped += 1;
        this.reportError("delivery_gate_error");
        await this.recordDelivery(event, "dropped", {
          errorCode: "delivery_gate_error",
        });
        return;
      }

      if (!admission.allowed) {
        this.metrics.dropped += 1;
        const errorCode =
          admission.reason === "hard_stop" ? "hard_stopped" : "rate_limited";
        this.reportError(errorCode);
        await this.recordDelivery(event, "dropped", { errorCode });
        return;
      }

      const waitMs = admission.waitMs ?? 0;
      if (!Number.isFinite(waitMs) || waitMs < 0 || waitMs > 30_000) {
        this.metrics.dropped += 1;
        this.reportError("delivery_gate_error");
        await this.recordDelivery(event, "dropped", {
          errorCode: "delivery_gate_error",
        });
        return;
      }
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response | undefined;
    try {
      response = await this.fetcher(this.endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.clientKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(event),
        signal: controller.signal,
      });
      const responseText = await readBoundedResponseText(response);
      const responseSummary = summarizeResponseBody(responseText);
      const requestId = extractRequestId(response, responseText);
      if (!response.ok) {
        this.metrics.failed += 1;
        this.reportError("http_error", { httpStatus: response.status });
        await this.recordDelivery(event, "failed", {
          httpStatus: response.status,
          requestId,
          responseSummary,
          errorCode: "http_error",
        });
        return;
      }
      this.metrics.delivered += 1;
      let body: ReceiverResponse;
      try {
        body = JSON.parse(responseText) as ReceiverResponse;
      } catch {
        this.metrics.failed += 1;
        this.reportError("invalid_response");
        await this.recordDelivery(event, "failed", {
          httpStatus: response.status,
          requestId,
          responseSummary,
          errorCode: "invalid_response",
        });
        return;
      }
      await this.recordDelivery(event, "delivered", {
        httpStatus: response.status,
        requestId,
        responseSummary,
      });
      this.notifyScore(body, event.event_id);
    } catch {
      this.metrics.failed += 1;
      const errorCode = controller.signal.aborted ? "timeout" : "network_error";
      this.reportError(
        errorCode,
        response ? { httpStatus: response.status } : undefined,
      );
      await this.recordDelivery(event, "failed", {
        ...(response ? { httpStatus: response.status } : {}),
        ...(response ? { requestId: extractRequestId(response, "") } : {}),
        errorCode,
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  private async recordDelivery(
    event: FraudGuardEvent,
    outcome: FraudGuardDeliveryRecord["outcome"],
    details: Pick<
      FraudGuardDeliveryRecord,
      "httpStatus" | "requestId" | "responseSummary" | "errorCode"
    >,
  ): Promise<void> {
    try {
      const target = new URL(this.endpoint);
      await this.onDeliveryResult?.({
        eventId: event.event_id,
        eventType: event.event_type,
        targetHost: target.host,
        targetPath: target.pathname,
        outcome,
        attemptedAt: new Date().toISOString(),
        ...details,
      });
    } catch {
      // Diagnostic storage failures must never affect telemetry or AI results.
    }
  }

  private notifyScore(body: ReceiverResponse, eventId: string): void {
    if (
      body.accepted !== true ||
      body.scored !== true ||
      !body.score ||
      typeof body.score !== "object"
    ) {
      return;
    }
    const score = body.score as Partial<FraudGuardScore>;
    if (
      typeof score.risk_score !== "number" ||
      typeof score.threshold !== "number" ||
      typeof score.alert !== "boolean" ||
      typeof score.warmup !== "boolean" ||
      !Array.isArray(score.signals)
    ) {
      return;
    }
    try {
      this.onScore?.({
        eventId,
        accepted: true,
        scored: true,
        score: score as FraudGuardScore,
      });
    } catch {
      // Consumer callback errors must not affect the AI request or delivery.
    }
  }

  private reportError(
    code: DeliveryErrorCode,
    details?: { httpStatus?: number },
  ): void {
    try {
      this.onDeliveryError?.(code, details);
    } catch {
      // Observability callbacks are isolated from the sender and host app.
    }
  }

  private notifyIdle(): void {
    if (this.queue.length !== 0 || this.inFlight !== 0) {
      return;
    }
    for (const resolve of this.idleWaiters.splice(0)) {
      resolve();
    }
  }
}

function normalizeEndpoint(receiverUrl: string): string {
  let url: URL;
  try {
    url = new URL(receiverUrl);
  } catch {
    throw new Error("receiverUrl must be a valid absolute URL");
  }
  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localHost)) {
    throw new Error("receiverUrl must use HTTPS (HTTP is allowed only for localhost)");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("receiverUrl must not contain credentials, query, or fragment");
  }
  if (url.pathname === "/" || url.pathname === "") {
    url.pathname = "/api/v2/events";
  } else if (!["/api/v2/events", "/api/events"].includes(url.pathname)) {
    throw new Error("receiverUrl path must be /api/v2/events or /api/events");
  }
  return url.toString();
}

async function readBoundedResponseText(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";

  const decoder = new TextDecoder();
  let text = "";
  let bytesRead = 0;
  try {
    while (bytesRead < maxResponseBodyBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = maxResponseBodyBytes - bytesRead;
      const chunk = value.subarray(0, remaining);
      text += decoder.decode(chunk, { stream: true });
      bytesRead += chunk.byteLength;
      if (chunk.byteLength < value.byteLength) {
        await reader.cancel().catch(() => undefined);
        break;
      }
    }
    text += decoder.decode();
    if (bytesRead >= maxResponseBodyBytes) {
      await reader.cancel().catch(() => undefined);
    }
    return text;
  } finally {
    reader.releaseLock();
  }
}

function summarizeResponseBody(text: string): string | undefined {
  if (!text.trim()) return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const summary: Record<string, string | number | boolean> = {};
      for (const key of ["accepted", "scored", "error", "code", "message", "detail"]) {
        const value = record[key];
        if (
          typeof value === "string" ||
          typeof value === "number" ||
          typeof value === "boolean"
        ) {
          summary[key] =
            typeof value === "string"
              ? redactResponseText(value).slice(0, 240)
              : value;
        }
      }
      return Object.keys(summary).length
        ? JSON.stringify(summary).slice(0, maxResponseSummaryLength)
        : "[JSON response body omitted]";
    }
  } catch {
    // Preserve only a short, redacted plain-text diagnostic.
  }
  return redactResponseText(text).slice(0, maxResponseSummaryLength);
}

function redactResponseText(value: string): string {
  return value
    .replace(/\bBearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(
      /(["']?(?:authorization|api[_-]?key|secret|token|password)["']?\s*[:=]\s*["']?)[^"',\s;}]+/gi,
      "$1[REDACTED]",
    )
    .replace(/\b[A-Za-z0-9._~+/-]{48,}\b/g, "[LONG_VALUE_REDACTED]")
    .replace(/[\r\n\t]+/g, " ");
}

function extractRequestId(
  response: Response,
  bodyText: string,
): string | undefined {
  for (const header of ["x-request-id", "request-id", "x-correlation-id"]) {
    const value = response.headers.get(header);
    if (value && /^[A-Za-z0-9._:-]{1,128}$/.test(value.trim())) {
      return value.trim();
    }
  }
  try {
    const body: unknown = JSON.parse(bodyText);
    if (body && typeof body === "object" && !Array.isArray(body)) {
      const record = body as Record<string, unknown>;
      for (const key of ["request_id", "requestId"]) {
        const value = record[key];
        if (typeof value === "string" && /^[A-Za-z0-9._:-]{1,128}$/.test(value)) {
          return value;
        }
      }
    }
  } catch {
    // No request ID in a non-JSON body.
  }
  return undefined;
}

function boundedInteger(value: number, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`configuration value must be an integer from ${min} through ${max}`);
  }
  return value;
}

function validateEvent(event: FraudGuardEvent): DeliveryErrorCode | undefined {
  if (
    !identifierPattern.test(event.event_id) ||
    !identifierPattern.test(event.attempt_id) ||
    !identifierPattern.test(event.profile_ref) ||
    Number.isNaN(Date.parse(event.timestamp))
  ) {
    return "invalid_event";
  }
  if (event.operation === "model_summary") {
    if (!labelPattern.test(event.provider) || !labelPattern.test(event.model)) {
      return "invalid_event";
    }
    if (
      event.event_type === "completion" ||
      event.event_type === "failure" ||
      event.event_type === "cancellation"
    ) {
      if (
        !validRange(event.duration_ms, 0, maxDurationMs) ||
        !validTokenFields(event)
      ) {
        return "invalid_event";
      }
    }
    return;
  }
  if (event.provider !== "tavily") {
    return "invalid_event";
  }
  if (event.event_type === "completion") {
    return (
      validRange(event.duration_ms, 0, maxDurationMs) &&
      validRange(event.result_count, 0, maxResultCount)
    )
      ? undefined
      : "invalid_event";
  }
  if (event.event_type === "failure" || event.event_type === "cancellation") {
    return validRange(event.duration_ms, 0, maxDurationMs)
      ? undefined
      : "invalid_event";
  }
  return;
}

function validTokenFields(event: ModelEvent): boolean {
  if (event.token_count_source === "unavailable") {
    return event.input_tokens === undefined && event.output_tokens === undefined;
  }
  return (
    (event.token_count_source === "provider-reported" ||
      event.token_count_source === "estimated") &&
    validRange(event.input_tokens, 0, maxTokenCount) &&
    validRange(event.output_tokens, 0, maxTokenCount)
  );
}

function validRange(
  value: number | undefined,
  min: number,
  max: number,
): boolean {
  return (
    Number.isSafeInteger(value) &&
    value !== undefined &&
    value >= min &&
    value <= max
  );
}

function isCancellation(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const candidate = error as { name?: unknown; code?: unknown };
  return candidate.name === "AbortError" || candidate.code === "ABORT_ERR";
}
