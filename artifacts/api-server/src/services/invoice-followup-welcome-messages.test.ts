import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dispatchDueWelcomeMessages,
  UNCERTAIN_WELCOME_RESULT,
  type WelcomeMessageDispatchRow,
  type WelcomeMessageSchedulerDependencies,
  type WelcomeWhatsAppConfig,
} from "./invoice-followup-welcome-messages";

type FakeStatus =
  | "awaiting_setup"
  | "scheduled"
  | "sending"
  | "sent"
  | "failed"
  | "cancelled";

type FakeMessage = WelcomeMessageDispatchRow & {
  scheduledAt: Date;
  status: FakeStatus;
  lastError: string | null;
  providerMessageId: string | null;
};

const testConfig: WelcomeWhatsAppConfig = {
  accessToken: "test-token",
  phoneNumberId: "test-phone",
  templateName: "welcome",
  language: "en",
  apiVersion: "v23.0",
};

function createScheduler(
  initialStatus: FakeStatus = "scheduled",
  send: (row: WelcomeMessageDispatchRow) => Promise<string> = async () =>
    "provider-message-id",
  optedOut = false,
) {
  const message: FakeMessage = {
    id: 41,
    ownerId: "owner-1",
    recipientName: "Ari",
    recipientPhone: "15551234567",
    attempts: 0,
    scheduledAt: new Date("2026-12-02T10:00:00.000Z"),
    status: initialStatus,
    lastError: null,
    providerMessageId: null,
  };
  let sendCount = 0;

  const dependencies: WelcomeMessageSchedulerDependencies = {
    prepare: async () => {},
    claimDue: async (now) => {
      if (message.status !== "scheduled" || message.scheduledAt > now) {
        return [];
      }
      message.status = "sending";
      message.attempts += 1;
      return [
        {
          id: message.id,
          ownerId: message.ownerId,
          recipientName: message.recipientName,
          recipientPhone: message.recipientPhone,
          attempts: message.attempts,
        },
      ];
    },
    readConfig: async () => ({ config: testConfig }),
    isOptedOut: async () => optedOut,
    send: async (row) => {
      sendCount += 1;
      return send(row);
    },
    markNoSend: async (id, reason) => {
      if (message.id === id && message.status === "sending") {
        message.status = "failed";
        message.lastError = reason;
      }
    },
    markSent: async (id, providerMessageId) => {
      if (message.id === id && message.status === "sending") {
        message.status = "sent";
        message.providerMessageId = providerMessageId;
      }
    },
    markUncertain: async (id) => {
      if (message.id === id && message.status === "sending") {
        message.status = "failed";
        message.lastError = UNCERTAIN_WELCOME_RESULT;
      }
    },
  };

  return {
    message,
    dependencies,
    get sendCount() {
      return sendCount;
    },
    cancel: () => {
      if (message.status !== "scheduled" && message.status !== "awaiting_setup") {
        return false;
      }
      message.status = "cancelled";
      return true;
    },
  };
}

const dispatchTime = new Date("2026-12-02T10:01:00.000Z");

test("a cancelled welcome is not claimed or sent", async () => {
  const scheduler = createScheduler();
  assert.equal(scheduler.cancel(), true);

  await dispatchDueWelcomeMessages(scheduler.dependencies, dispatchTime);

  assert.equal(scheduler.message.status, "cancelled");
  assert.equal(scheduler.sendCount, 0);
});

test("a STOP opt-out blocks a scheduled template before provider send", async () => {
  const scheduler = createScheduler("scheduled", undefined, true);

  await dispatchDueWelcomeMessages(scheduler.dependencies, dispatchTime);

  assert.equal(scheduler.message.status, "failed");
  assert.match(scheduler.message.lastError ?? "", /opted out/);
  assert.equal(scheduler.sendCount, 0);
});

test("a provider error fails closed and a later scheduler run does not retry", async () => {
  const scheduler = createScheduler("scheduled", async () => {
    throw new Error("Provider returned an error");
  });

  await dispatchDueWelcomeMessages(scheduler.dependencies, dispatchTime);
  await dispatchDueWelcomeMessages(scheduler.dependencies, dispatchTime);

  assert.equal(scheduler.message.status, "failed");
  assert.equal(scheduler.message.lastError, UNCERTAIN_WELCOME_RESULT);
  assert.equal(scheduler.sendCount, 1);
});

test("a timeout after the send attempt warns that WhatsApp may have accepted it", async () => {
  const scheduler = createScheduler("scheduled", async () => {
    const timeout = new Error("Request timed out");
    timeout.name = "TimeoutError";
    throw timeout;
  });

  await dispatchDueWelcomeMessages(scheduler.dependencies, dispatchTime);
  await dispatchDueWelcomeMessages(scheduler.dependencies, dispatchTime);

  assert.equal(scheduler.message.status, "failed");
  assert.match(scheduler.message.lastError ?? "", /may still have been accepted/);
  assert.match(scheduler.message.lastError ?? "", /Check the recipient’s conversation/);
  assert.equal(scheduler.sendCount, 1);
});

test("concurrent scheduler workers claim and send a scheduled record only once", async () => {
  let releaseSend!: () => void;
  const sendGate = new Promise<void>((resolve) => {
    releaseSend = resolve;
  });
  const scheduler = createScheduler("scheduled", async () => {
    await sendGate;
    return "provider-message-id";
  });

  const firstWorker = dispatchDueWelcomeMessages(
    scheduler.dependencies,
    dispatchTime,
  );
  const secondWorker = dispatchDueWelcomeMessages(
    scheduler.dependencies,
    dispatchTime,
  );

  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(scheduler.sendCount, 1);
  releaseSend();
  await Promise.all([firstWorker, secondWorker]);

  assert.equal(scheduler.message.status, "sent");
  assert.equal(scheduler.sendCount, 1);
});

test("cancellation cannot replace a claim already made by a scheduler worker", async () => {
  let releaseSend!: () => void;
  const sendGate = new Promise<void>((resolve) => {
    releaseSend = resolve;
  });
  const scheduler = createScheduler("scheduled", async () => {
    await sendGate;
    return "provider-message-id";
  });

  const worker = dispatchDueWelcomeMessages(
    scheduler.dependencies,
    dispatchTime,
  );
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(scheduler.cancel(), false);
  releaseSend();
  await worker;

  assert.equal(scheduler.message.status, "sent");
  assert.equal(scheduler.sendCount, 1);
});
