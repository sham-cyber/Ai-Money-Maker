import assert from "node:assert/strict";
import test from "node:test";
import {
  AiCompanionSIEError,
  type AiCompanionSIEClientFactory,
} from "./ai-companion-sie";
import {
  analyzeBusinessManagerReport,
  assessBusinessManagerReply,
  BUSINESS_REPORT_VOICE_BACKUP_STOP_MS,
  BUSINESS_REPORT_VOICE_TIMEOUT_MS,
  BUSINESS_REVIEW_BACKUP_STOP_MS,
  BUSINESS_REVIEW_TIMEOUT_MS,
  transcribeBusinessVoiceWithSIE,
} from "./business-report-sie";

test("manager report, reply review, and business voice stop offline at configured backups", async (t) => {
  const previousFraudGuardFlag = process.env.FRAUDGUARD_ENABLED;
  process.env.FRAUDGUARD_ENABLED = "false";
  const scenarios = [
    {
      name: "manager report review",
      timeoutMs: BUSINESS_REVIEW_TIMEOUT_MS,
      backupStopMs: BUSINESS_REVIEW_BACKUP_STOP_MS,
      run: (clientFactory: AiCompanionSIEClientFactory) =>
        analyzeBusinessManagerReport({
          ownerId: "simulation-owner",
          role: "sales",
          reportText: "Reviewed report excerpt",
          financialFacts: [],
          apiKey: "mock-key",
          clientFactory,
        }),
    },
    {
      name: "manager reply review",
      timeoutMs: BUSINESS_REVIEW_TIMEOUT_MS,
      backupStopMs: BUSINESS_REVIEW_BACKUP_STOP_MS,
      run: (clientFactory: AiCompanionSIEClientFactory) =>
        assessBusinessManagerReply({
          ownerId: "simulation-owner",
          role: "sales",
          question: "What changed in the order count?",
          reply: "The reviewed order count changed.",
          apiKey: "mock-key",
          clientFactory,
        }),
    },
    {
      name: "business voice transcription",
      timeoutMs: BUSINESS_REPORT_VOICE_TIMEOUT_MS,
      backupStopMs: BUSINESS_REPORT_VOICE_BACKUP_STOP_MS,
      run: (clientFactory: AiCompanionSIEClientFactory) =>
        transcribeBusinessVoiceWithSIE({
          audio: new Uint8Array([1]),
          format: "wav",
          apiKey: "mock-key",
          ownerId: "simulation-owner",
          clientFactory,
        }),
    },
  ];

  try {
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
  } finally {
    if (previousFraudGuardFlag === undefined) delete process.env.FRAUDGUARD_ENABLED;
    else process.env.FRAUDGUARD_ENABLED = previousFraudGuardFlag;
  }
});
