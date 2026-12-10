import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getMetaApiFailure,
  safeMetaApiFailure,
} from "./meta-api-errors";

test("safe Meta diagnostics keep error codes but discard provider messages and secrets", () => {
  const payload = {
    error: {
      message: "Access token secret-value is not allowed",
      type: "OAuthException",
      code: 200,
      error_subcode: 33,
      is_transient: false,
      fbtrace_id: "trace-123",
    },
  };

  assert.deepEqual(safeMetaApiFailure(400, payload), {
    httpStatus: 400,
    code: 200,
    errorSubcode: 33,
    errorType: "OAuthException",
    isTransient: false,
    fbtraceId: "trace-123",
  });
});

test("Meta success responses without an error have no failure diagnostics", async () => {
  const response = new Response(JSON.stringify({ data: [] }), { status: 200 });

  assert.equal(await getMetaApiFailure(response), null);
});

test("Meta code 200 in an HTTP 200 payload is still reported as a provider error", async () => {
  const response = new Response(
    JSON.stringify({
      error: {
        message: "Permission denied",
        type: "OAuthException",
        code: 200,
      },
    }),
    { status: 200 },
  );

  assert.deepEqual(await getMetaApiFailure(response), {
    httpStatus: 200,
    code: 200,
    errorType: "OAuthException",
  });
});

test("non-JSON Meta errors retain only the HTTP status", async () => {
  const response = new Response("provider unavailable", { status: 503 });

  assert.deepEqual(await getMetaApiFailure(response), { httpStatus: 503 });
});
