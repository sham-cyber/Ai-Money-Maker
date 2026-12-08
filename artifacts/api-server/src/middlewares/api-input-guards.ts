import { getAuth } from "@clerk/express";
import type { Request, RequestHandler } from "express";

export const MAX_MESSAGE_WORDS = 30;
export const API_WRITE_REQUESTS_PER_MINUTE = 60;
export const API_READ_INPUTS_PER_MINUTE = 120;
export const API_INPUT_RATE_WINDOW_MS = 60_000;

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu;
const SENSITIVE_FIELD =
  /password|pin$|token$|secret$|credentials?$|base64$|signature$|authorization$|api.?key$/i;
const MESSAGE_FIELDS = new Set([
  "body",
  "content",
  "context",
  "message",
  "messageText",
  "question",
  "reply",
]);

type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
};

type RateBucket = {
  startedAt: number;
  count: number;
};

export class FixedWindowApiRateLimiter {
  private readonly buckets = new Map<string, RateBucket>();
  private lastCleanupAt = 0;

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  consume(key: string, now = Date.now()): RateLimitResult {
    if (now - this.lastCleanupAt >= this.windowMs) {
      for (const [bucketKey, bucket] of this.buckets) {
        if (now >= bucket.startedAt + this.windowMs) {
          this.buckets.delete(bucketKey);
        }
      }
      this.lastCleanupAt = now;
    }

    let bucket = this.buckets.get(key);
    if (!bucket || now >= bucket.startedAt + this.windowMs) {
      bucket = { startedAt: now, count: 0 };
      this.buckets.set(key, bucket);
    }

    const resetAt = bucket.startedAt + this.windowMs;
    if (bucket.count >= this.limit) {
      return {
        allowed: false,
        limit: this.limit,
        remaining: 0,
        resetAt,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
      };
    }

    bucket.count += 1;
    return {
      allowed: true,
      limit: this.limit,
      remaining: this.limit - bucket.count,
      resetAt,
      retryAfterSeconds: 0,
    };
  }
}

export function countMessageWords(value: string): number {
  const normalized = value.trim();
  return normalized ? normalized.split(/\s+/u).length : 0;
}

function sanitizeString(value: string, key: string): string {
  if (SENSITIVE_FIELD.test(key)) return value;
  return value
    .normalize("NFC")
    .replace(/\r\n?/gu, "\n")
    .replace(CONTROL_CHARACTERS, "")
    .replace(/\t/gu, " ")
    .trim();
}

function isMessageField(key: string, routePath: string): boolean {
  return (
    MESSAGE_FIELDS.has(key) ||
    (key === "sourceText" && routePath.includes("/ai-companion/bank-messages"))
  );
}

function sanitizeValue(
  value: unknown,
  key: string,
  routePath: string,
  fieldPath: string,
): { value: unknown; tooLongField?: string } {
  if (typeof value === "string") {
    const sanitized = sanitizeString(value, key);
    if (isMessageField(key, routePath) && countMessageWords(sanitized) > MAX_MESSAGE_WORDS) {
      return { value: sanitized, tooLongField: fieldPath };
    }
    return { value: sanitized };
  }

  if (Array.isArray(value)) {
    const output: unknown[] = [];
    let tooLongField: string | undefined;
    for (const [index, entry] of value.entries()) {
      const result = sanitizeValue(entry, key, routePath, `${fieldPath}[${index}]`);
      output.push(result.value);
      tooLongField ??= result.tooLongField;
    }
    return { value: output, tooLongField };
  }

  if (typeof value === "object" && value !== null) {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return { value };
    const output: Record<string, unknown> = {};
    let tooLongField: string | undefined;
    for (const [childKey, entry] of Object.entries(value)) {
      const childPath = fieldPath ? `${fieldPath}.${childKey}` : childKey;
      const result = sanitizeValue(entry, childKey, routePath, childPath);
      Object.defineProperty(output, childKey, {
        configurable: true,
        enumerable: true,
        value: result.value,
        writable: true,
      });
      tooLongField ??= result.tooLongField;
    }
    return { value: output, tooLongField };
  }

  return { value };
}

export function sanitizeApiRequestBody(
  body: unknown,
  routePath: string,
): { body: unknown; tooLongField?: string } {
  const result = sanitizeValue(body, "", routePath, "");
  return { body: result.value, tooLongField: result.tooLongField };
}

export function createApiInputGuards(options?: {
  writeLimit?: number;
  readInputLimit?: number;
  windowMs?: number;
  now?: () => number;
  resolveOwnerId?: (request: Request) => string | null;
}): RequestHandler {
  const windowMs = options?.windowMs ?? API_INPUT_RATE_WINDOW_MS;
  const writeLimiter = new FixedWindowApiRateLimiter(
    options?.writeLimit ?? API_WRITE_REQUESTS_PER_MINUTE,
    windowMs,
  );
  const readInputLimiter = new FixedWindowApiRateLimiter(
    options?.readInputLimit ?? API_READ_INPUTS_PER_MINUTE,
    windowMs,
  );

  return (req, res, next): void => {
    const method = req.method.toUpperCase();
    const isMutation = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
    const hasQueryInput = Object.keys(req.query ?? {}).length > 0;
    const hasBodyInput =
      req.body !== undefined &&
      req.body !== null &&
      (typeof req.body !== "object" || Object.keys(req.body).length > 0);

    if (method === "OPTIONS" || (!isMutation && !hasQueryInput && !hasBodyInput)) {
      next();
      return;
    }

    const ownerId = options?.resolveOwnerId
      ? options.resolveOwnerId(req)
      : getAuth(req).userId;
    const identity = ownerId
      ? `owner:${ownerId}`
      : `ip:${req.ip || req.socket.remoteAddress || "unknown"}`;
    const limiter = isMutation ? writeLimiter : readInputLimiter;
    const result = limiter.consume(identity, options?.now?.() ?? Date.now());
    res.setHeader("RateLimit-Limit", String(result.limit));
    res.setHeader("RateLimit-Remaining", String(result.remaining));
    res.setHeader("RateLimit-Reset", String(Math.ceil(result.resetAt / 1000)));

    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSeconds));
      res.status(429).json({
        error: "Too many requests. Wait for the limit to reset before trying again.",
        retryAfterSeconds: result.retryAfterSeconds,
      });
      return;
    }

    const sanitizedBody = sanitizeApiRequestBody(req.body, req.path);
    const sanitizedQuery = sanitizeApiRequestBody(req.query, req.path);
    const tooLongField =
      sanitizedBody.tooLongField ?? sanitizedQuery.tooLongField;
    if (tooLongField) {
      res.status(400).json({
        error: `Keep each message under ${MAX_MESSAGE_WORDS} words.`,
        field: tooLongField,
        maxWords: MAX_MESSAGE_WORDS,
      });
      return;
    }
    req.body = sanitizedBody.body;
    Object.defineProperty(req, "query", {
      configurable: true,
      enumerable: true,
      value: sanitizedQuery.body,
    });
    next();
  };
}
