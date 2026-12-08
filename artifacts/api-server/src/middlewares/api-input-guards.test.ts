import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import {
  API_INPUT_RATE_WINDOW_MS,
  API_READ_INPUTS_PER_MINUTE,
  API_WRITE_REQUESTS_PER_MINUTE,
  FixedWindowApiRateLimiter,
  MAX_MESSAGE_WORDS,
  countMessageWords,
  createApiInputGuards,
  sanitizeApiRequestBody,
} from "./api-input-guards";

function createRequest(method: string, body: unknown, query: Record<string, unknown> = {}) {
  return {
    method,
    path: "/business/messages",
    body,
    query,
    ip: "127.0.0.1",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as Request;
}

function createResponse() {
  const state: {
    statusCode: number;
    headers: Record<string, string>;
    body?: unknown;
  } = { statusCode: 200, headers: {} };
  const response = {
    setHeader(name: string, value: string) {
      state.headers[name] = value;
      return response;
    },
    status(statusCode: number) {
      state.statusCode = statusCode;
      return response;
    },
    json(body: unknown) {
      state.body = body;
      return response;
    },
  };
  return { response: response as unknown as Response, state };
}

test("fixed-window API limits are isolated per owner and reset after the window", () => {
  const limiter = new FixedWindowApiRateLimiter(2, 1_000);
  assert.equal(limiter.consume("owner:a", 10).allowed, true);
  assert.equal(limiter.consume("owner:a", 11).remaining, 0);
  const blocked = limiter.consume("owner:a", 12);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 1);
  assert.equal(limiter.consume("owner:b", 12).allowed, true);
  assert.equal(limiter.consume("owner:a", 1_010).allowed, true);
  assert.equal(API_INPUT_RATE_WINDOW_MS, 60_000);
  assert.equal(API_WRITE_REQUESTS_PER_MINUTE, 60);
  assert.equal(API_READ_INPUTS_PER_MINUTE, 120);
});

test("API write limiter blocks repeated submissions per owner and exposes retry timing", () => {
  const guard = createApiInputGuards({
    writeLimit: 1,
    windowMs: 60_000,
    now: () => 100_000,
    resolveOwnerId: () => "owner-a",
  });
  const first = createRequest("POST", { message: "one message" });
  const firstResponse = createResponse();
  let firstNext = 0;
  guard(first, firstResponse.response, () => { firstNext += 1; });
  assert.equal(firstNext, 1);
  assert.deepEqual(first.body, { message: "one message" });

  const secondResponse = createResponse();
  let secondNext = 0;
  guard(createRequest("POST", { message: "another" }), secondResponse.response, () => {
    secondNext += 1;
  });
  assert.equal(secondNext, 0);
  assert.equal(secondResponse.state.statusCode, 429);
  assert.equal(secondResponse.state.headers["Retry-After"], "60");
});

test("API guard rejects overlong messages before route handlers run", () => {
  const guard = createApiInputGuards({ resolveOwnerId: () => "owner-a" });
  const text = Array.from({ length: MAX_MESSAGE_WORDS + 1 }, (_, index) => `word${index}`).join(" ");
  const response = createResponse();
  let nextCalled = false;
  guard(createRequest("POST", { messageText: text }), response.response, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(response.state.statusCode, 400);
});

test("API guard sanitizes search query values and enforces the word cap on query messages", () => {
  const guard = createApiInputGuards({ resolveOwnerId: () => "owner-a" });
  const request = createRequest("GET", undefined, { search: "  Cafe\u0301\u0000  " });
  let nextCalled = false;
  guard(request, createResponse().response, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.deepEqual(request.query, { search: "Café" });

  const longQuestion = Array.from(
    { length: MAX_MESSAGE_WORDS + 1 },
    (_, index) => `word${index}`,
  ).join(" ");
  const response = createResponse();
  nextCalled = false;
  guard(createRequest("GET", undefined, { question: longQuestion }), response.response, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(response.state.statusCode, 400);
});

test("message input keeps Unicode, normalizes whitespace, and removes control bytes", () => {
  const result = sanitizeApiRequestBody(
    { messageText: "  Cafe\u0301\u0000 update\trequested\r\nToday  " },
    "/invoice-followup/social-inquiries",
  );
  assert.equal(result.tooLongField, undefined);
  assert.deepEqual(result.body, {
    messageText: "Café update requested\nToday",
  });
});

test("message fields accept 30 words and reject 31 without truncating", () => {
  const acceptedText = Array.from({ length: MAX_MESSAGE_WORDS }, (_, index) => `word${index}`).join(" ");
  const rejectedText = `${acceptedText} extra`;
  assert.equal(countMessageWords(acceptedText), 30);
  assert.equal(
    sanitizeApiRequestBody({ question: acceptedText }, "/business/knowledge-answer").tooLongField,
    undefined,
  );
  const rejected = sanitizeApiRequestBody(
    { nested: { message: rejectedText } },
    "/ai-companion",
  );
  assert.equal(rejected.tooLongField, "nested.message");
  assert.equal((rejected.body as { nested: { message: string } }).nested.message, rejectedText);
});

test("only bank-message source text uses the message word cap", () => {
  const sourceText = Array.from({ length: 31 }, (_, index) => `transaction${index}`).join(" ");
  assert.equal(
    sanitizeApiRequestBody({ sourceText }, "/ai-companion/bank-messages").tooLongField,
    "sourceText",
  );
  assert.equal(
    sanitizeApiRequestBody({ sourceText }, "/invoice-followup/invoices").tooLongField,
    undefined,
  );
});

test("sensitive credential fields are preserved exactly while normal fields are cleaned", () => {
  const password = "  pass\u0000 word  ";
  const result = sanitizeApiRequestBody(
    { currentPassword: password, name: "  Owner\u0000 Name  " },
    "/owner/api-settings/unlock",
  );
  assert.deepEqual(result.body, {
    currentPassword: password,
    name: "Owner Name",
  });
});

test("sanitizer preserves a JSON __proto__ field without changing object prototypes", () => {
  const body = JSON.parse('{"__proto__":{"polluted":true},"name":"Owner"}') as object;
  const result = sanitizeApiRequestBody(body, "/business/messages").body as Record<string, unknown>;
  assert.equal(Object.getPrototypeOf(result), Object.prototype);
  assert.equal(Object.hasOwn(result, "__proto__"), true);
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);
});
