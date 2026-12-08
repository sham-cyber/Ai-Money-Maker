import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeSocialInquiryWithSIE,
  SOCIAL_INQUIRY_BACKUP_STOP_MS,
  SOCIAL_INQUIRY_MAX_TOKENS,
  SOCIAL_INQUIRY_TIMEOUT_MS,
  SocialInquirySIEError,
  type SocialInquirySIEClientFactory,
} from "./social-inquiry-sie";

test("social inquiry uses its SDK timeout and an independent backup stop offline", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let configuredTimeout: number | undefined;
  let requestedTokens: number | undefined;
  let closed = false;
  const clientFactory: SocialInquirySIEClientFactory = (_apiKey, timeoutMs) => {
    configuredTimeout = timeoutMs;
    return {
      chatCompletions: async (request: { max_completion_tokens?: number }) => {
        requestedTokens = request.max_completion_tokens;
        return new Promise<never>(() => {});
      },
      close: async () => { closed = true; },
    };
  };

  try {
    const pending = analyzeSocialInquiryWithSIE(
      "Customer asks about an invoice.",
      "mock-key",
      undefined,
      clientFactory,
    );
    t.mock.timers.tick(SOCIAL_INQUIRY_BACKUP_STOP_MS);
    await assert.rejects(
      pending,
      (error: unknown) =>
        error instanceof SocialInquirySIEError &&
        error.kind === "processing_failed",
    );
    assert.equal(requestedTokens, SOCIAL_INQUIRY_MAX_TOKENS);
    assert.equal(configuredTimeout, SOCIAL_INQUIRY_TIMEOUT_MS);
    assert.equal(closed, true);
  } finally {
    t.mock.timers.reset();
  }
});
