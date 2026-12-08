import assert from "node:assert/strict";
import test from "node:test";
import {
  AI_COMPANION_BANK_MESSAGE_MAX_TOKENS,
  AI_COMPANION_CALL_REVIEW_MAX_TOKENS,
  AI_COMPANION_SUGGESTION_MAX_TOKENS,
  AI_COMPANION_TEXT_BACKUP_STOP_MS,
  AI_COMPANION_TEXT_TIMEOUT_MS,
  AI_COMPANION_VOICE_BACKUP_STOP_MS,
  AI_COMPANION_VOICE_TIMEOUT_MS,
  AiCompanionSIEError,
  analyzeCallRecordingWithSIE,
  extractBankMessageWithSIE,
  generateCompanionSuggestion,
  type AiCompanionSIEClientFactory,
} from "./ai-companion-sie";

test("call review, companion suggestion, and bank extraction hit their backup stops offline", async (t) => {
  const scenarios = [
    {
      name: "voice transcription plus review",
      timeoutMs: AI_COMPANION_VOICE_TIMEOUT_MS,
      backupStopMs: AI_COMPANION_VOICE_BACKUP_STOP_MS,
      run: (clientFactory: AiCompanionSIEClientFactory) =>
        analyzeCallRecordingWithSIE({
          audio: new Uint8Array([1]),
          format: "wav",
          apiKey: "mock-key",
          clientFactory,
        }),
    },
    {
      name: "companion suggestion",
      timeoutMs: AI_COMPANION_TEXT_TIMEOUT_MS,
      backupStopMs: AI_COMPANION_TEXT_BACKUP_STOP_MS,
      run: (clientFactory: AiCompanionSIEClientFactory) =>
        generateCompanionSuggestion({
          kind: "meeting",
          context: "Reviewed meeting note",
          apiKey: "mock-key",
          preferences: {
            mealPreferences: null,
            allergyNotes: null,
            meetingPreferences: null,
            entertainmentPreferences: null,
          },
          clientFactory,
        }),
    },
    {
      name: "bank-message extraction",
      timeoutMs: AI_COMPANION_TEXT_TIMEOUT_MS,
      backupStopMs: AI_COMPANION_TEXT_BACKUP_STOP_MS,
      run: (clientFactory: AiCompanionSIEClientFactory) =>
        extractBankMessageWithSIE("Bank debit notification", "mock-key", undefined, clientFactory),
    },
  ];

  for (const scenario of scenarios) {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let configuredTimeout: number | undefined;
    let closed = false;
    const clientFactory: AiCompanionSIEClientFactory = (_apiKey, timeoutMs) => {
      configuredTimeout = timeoutMs;
      return {
        extract: async () => new Promise<never>(() => {}),
        chatCompletions: async () => new Promise<never>(() => {}),
        close: async () => { closed = true; },
      } as never;
    };

    const pending = scenario.run(clientFactory);
    t.mock.timers.tick(scenario.backupStopMs);
    await assert.rejects(
      pending,
      (error: unknown) =>
        error instanceof AiCompanionSIEError &&
        error.kind === "processing_failed",
      scenario.name,
    );
    assert.equal(configuredTimeout, scenario.timeoutMs, scenario.name);
    assert.equal(closed, true, `${scenario.name} closes its SIE client`);
    t.mock.timers.reset();
  }
});

test("Companion outputs use their 100-token caps and bank extraction uses 30", async (t) => {
  const scenarios = [
    {
      name: "companion suggestion",
      expectedTokens: AI_COMPANION_SUGGESTION_MAX_TOKENS,
      backupStopMs: AI_COMPANION_TEXT_BACKUP_STOP_MS,
      run: (clientFactory: AiCompanionSIEClientFactory) =>
        generateCompanionSuggestion({
          kind: "meeting",
          context: "Reviewed meeting note",
          apiKey: "mock-key",
          preferences: {
            mealPreferences: null,
            allergyNotes: null,
            meetingPreferences: null,
            entertainmentPreferences: null,
          },
          clientFactory,
        }),
    },
    {
      name: "companion call recording",
      expectedTokens: AI_COMPANION_CALL_REVIEW_MAX_TOKENS,
      backupStopMs: AI_COMPANION_VOICE_BACKUP_STOP_MS,
      run: (clientFactory: AiCompanionSIEClientFactory) =>
        analyzeCallRecordingWithSIE({
          audio: new Uint8Array([1]),
          format: "wav",
          apiKey: "mock-key",
          clientFactory,
        }),
    },
    {
      name: "bank-message extraction",
      expectedTokens: AI_COMPANION_BANK_MESSAGE_MAX_TOKENS,
      backupStopMs: AI_COMPANION_TEXT_BACKUP_STOP_MS,
      run: (clientFactory: AiCompanionSIEClientFactory) =>
        extractBankMessageWithSIE(
          "Bank debit notification",
          "mock-key",
          undefined,
          clientFactory,
        ),
    },
  ];

  for (const scenario of scenarios) {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let requestedTokens: number | undefined;
    const clientFactory: AiCompanionSIEClientFactory = () => ({
      extract: async () => ({ data: { text: "Discussed the order status." } }),
      chatCompletions: async (request: { max_completion_tokens?: number }) => {
        requestedTokens = request.max_completion_tokens;
        return new Promise<never>(() => {});
      },
      close: async () => {},
    } as never);

    const pending = scenario.run(clientFactory);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(requestedTokens, scenario.expectedTokens, scenario.name);
    t.mock.timers.tick(scenario.backupStopMs);
    await assert.rejects(
      pending,
      (error: unknown) =>
        error instanceof AiCompanionSIEError &&
        error.kind === "processing_failed",
      `${scenario.name} remains bounded`,
    );
    t.mock.timers.reset();
  }
});
