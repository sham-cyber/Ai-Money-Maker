import { and, asc, eq, lte, gt } from "drizzle-orm";
import {
  db,
  invoiceFollowupWhatsappMarketingOptOuts,
  invoiceFollowupWelcomeMessages,
  type InvoiceFollowupWelcomeMessage,
} from "@workspace/db";
import { logger } from "../lib/logger";
import { normalizeWhatsAppPhoneNumber } from "./invoice-followup-reminders";
import { getOwnerCredential } from "./owner-api-vault";
import { getMetaApiFailure } from "./meta-api-errors";
import { parseOwnerWhatsAppCredentials } from "./whatsapp-customer-inbox";

const WELCOME_POLL_MS = 10_000;
const WELCOME_BATCH_SIZE = 10;

export type WelcomeWhatsAppConfig = {
  accessToken: string;
  phoneNumberId: string;
  templateName: string;
  language: string;
  apiVersion: string;
};

export type WelcomeMessageDispatchRow = Pick<
  InvoiceFollowupWelcomeMessage,
  "id" | "ownerId" | "recipientName" | "recipientPhone" | "attempts"
>;

export type WelcomeMessageSchedulerDependencies = {
  prepare: (now: Date) => Promise<void>;
  claimDue: (now: Date) => Promise<WelcomeMessageDispatchRow[]>;
  readConfig: (ownerId: string) => Promise<{
    config: WelcomeWhatsAppConfig | null;
  }>;
  isOptedOut: (
    row: WelcomeMessageDispatchRow,
    config: WelcomeWhatsAppConfig,
  ) => Promise<boolean>;
  send: (
    row: WelcomeMessageDispatchRow,
    config: WelcomeWhatsAppConfig,
  ) => Promise<string>;
  markNoSend: (id: number, reason: string, now: Date) => Promise<void>;
  markSent: (
    id: number,
    providerMessageId: string,
    now: Date,
  ) => Promise<void>;
  markUncertain: (id: number, now: Date) => Promise<void>;
};

export const UNCERTAIN_WELCOME_RESULT =
  "WhatsApp did not confirm this message. It may still have been accepted. Check the recipient’s conversation before scheduling another to avoid a duplicate.";

async function readWelcomeConfig(ownerId: string): Promise<{
  config: WelcomeWhatsAppConfig | null;
  missing: Array<"credentials" | "approved_template">;
}> {
  let credentials: { accessToken: string; phoneNumberId: string } | null = null;
  const saved = await getOwnerCredential(ownerId, "whatsapp");
  if (saved) {
    try {
      const parsed: unknown = JSON.parse(saved);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "accessToken" in parsed &&
        typeof parsed.accessToken === "string" &&
        "phoneNumberId" in parsed &&
        typeof parsed.phoneNumberId === "string"
      ) {
        credentials = {
          accessToken: parsed.accessToken.trim(),
          phoneNumberId: parsed.phoneNumberId.trim(),
        };
      }
    } catch {
      credentials = null;
    }
  }
  const accessToken = credentials?.accessToken ?? "";
  const phoneNumberId = credentials?.phoneNumberId ?? "";
  const templateName = process.env.WHATSAPP_WELCOME_TEMPLATE_NAME?.trim() ?? "";
  const missing: Array<"credentials" | "approved_template"> = [];

  if (!accessToken || !phoneNumberId) {
    missing.push("credentials");
  }
  if (!templateName) {
    missing.push("approved_template");
  }
  if (missing.length > 0) {
    return { config: null, missing };
  }

  const apiVersion = process.env.WHATSAPP_GRAPH_API_VERSION?.trim() || "v23.0";
  if (!/^v\d+\.\d+$/.test(apiVersion)) {
    return { config: null, missing: ["credentials"] };
  }

  return {
    config: {
      accessToken,
      phoneNumberId,
      templateName,
      language: process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "en",
      apiVersion,
    },
    missing: [],
  };
}

export async function getWhatsAppWelcomeMessageReadiness(ownerId: string) {
  const { config, missing } = await readWelcomeConfig(ownerId);
  let message = "Scheduled WhatsApp welcome messages are ready.";
  if (missing.includes("credentials") && missing.includes("approved_template")) {
    message =
      "Welcome messages are paused until WhatsApp credentials and an approved welcome template are configured.";
  } else if (missing.includes("credentials")) {
    message = "Welcome messages are paused until WhatsApp credentials are configured.";
  } else if (missing.includes("approved_template")) {
    message =
      "Add an approved WhatsApp welcome template with one body variable for the recipient’s name.";
  }
  return { ready: config !== null, missing, message };
}

async function isPhoneNumberOptedOut(
  businessPhoneNumberId: string,
  recipientPhone: string,
): Promise<boolean> {
  const phone = normalizeWhatsAppPhoneNumber(recipientPhone);
  if (!phone) return false;
  const [optOut] = await db
    .select({ id: invoiceFollowupWhatsappMarketingOptOuts.id })
    .from(invoiceFollowupWhatsappMarketingOptOuts)
    .where(
      and(
        eq(
          invoiceFollowupWhatsappMarketingOptOuts.businessPhoneNumberId,
          businessPhoneNumberId,
        ),
        eq(invoiceFollowupWhatsappMarketingOptOuts.customerPhone, phone),
      ),
    )
    .limit(1);
  return Boolean(optOut);
}

export async function isWelcomeRecipientOptedOut(
  ownerId: string,
  recipientPhone: string,
): Promise<boolean> {
  const saved = await getOwnerCredential(ownerId, "whatsapp");
  const credentials = parseOwnerWhatsAppCredentials(saved);
  if (!credentials) return false;
  return isPhoneNumberOptedOut(credentials.phoneNumberId, recipientPhone);
}

async function sendWelcomeTemplate(
  row: WelcomeMessageDispatchRow,
  config: WelcomeWhatsAppConfig,
): Promise<string> {
  const phone = normalizeWhatsAppPhoneNumber(row.recipientPhone);
  if (!phone) {
    throw new Error("Recipient phone number is no longer valid.");
  }

  const response = await fetch(
    `https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(config.phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: phone,
        type: "template",
        template: {
          name: config.templateName,
          language: { code: config.language },
          components: [
            {
              type: "body",
              parameters: [{ type: "text", text: row.recipientName }],
            },
          ],
        },
      }),
      signal: AbortSignal.timeout(15_000),
    },
  );

  const metaApiFailure = await getMetaApiFailure(response);
  if (metaApiFailure) {
    logger.warn(
      { operation: "welcome_template", metaApiFailure },
      "WhatsApp Graph API request failed",
    );
    throw new Error("WhatsApp rejected the scheduled welcome message.");
  }

  const result = (await response.json()) as {
    messages?: Array<{ id?: string }>;
  };
  const messageId = result.messages?.[0]?.id;
  if (!messageId) {
    throw new Error("WhatsApp did not return a message receipt.");
  }
  return messageId;
}

async function claimDueWelcomeMessages(
  now: Date,
): Promise<WelcomeMessageDispatchRow[]> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(invoiceFollowupWelcomeMessages)
      .where(
        and(
          eq(invoiceFollowupWelcomeMessages.status, "scheduled"),
          lte(invoiceFollowupWelcomeMessages.scheduledAt, now),
        ),
      )
      .orderBy(asc(invoiceFollowupWelcomeMessages.scheduledAt))
      .limit(WELCOME_BATCH_SIZE)
      .for("update", { skipLocked: true });

    for (const row of rows) {
      await tx
        .update(invoiceFollowupWelcomeMessages)
        .set({
          status: "sending",
          attempts: row.attempts + 1,
          updatedAt: now,
        })
        .where(eq(invoiceFollowupWelcomeMessages.id, row.id));
    }
    return rows.map((row) => ({ ...row, attempts: row.attempts + 1 }));
  });
}

async function prepareWelcomeMessages(now: Date): Promise<void> {
  await db
    .update(invoiceFollowupWelcomeMessages)
    .set({ status: "scheduled", updatedAt: now })
    .where(
      and(
        eq(invoiceFollowupWelcomeMessages.status, "awaiting_setup"),
        gt(invoiceFollowupWelcomeMessages.scheduledAt, now),
      ),
    );
  await db
    .update(invoiceFollowupWelcomeMessages)
    .set({
      status: "failed",
      lastError: "WhatsApp setup was not ready at the scheduled time. No message was sent.",
      updatedAt: now,
    })
    .where(
      and(
        eq(invoiceFollowupWelcomeMessages.status, "awaiting_setup"),
        lte(invoiceFollowupWelcomeMessages.scheduledAt, now),
      ),
    );
}

const productionSchedulerDependencies: WelcomeMessageSchedulerDependencies = {
  prepare: prepareWelcomeMessages,
  claimDue: claimDueWelcomeMessages,
  readConfig: async (ownerId) => {
    const { config } = await readWelcomeConfig(ownerId);
    return { config };
  },
  isOptedOut: (row, config) =>
    isPhoneNumberOptedOut(config.phoneNumberId, row.recipientPhone),
  send: sendWelcomeTemplate,
  markNoSend: async (id, reason, now) => {
    await db
      .update(invoiceFollowupWelcomeMessages)
      .set({ status: "failed", lastError: reason, updatedAt: now })
      .where(
        and(
          eq(invoiceFollowupWelcomeMessages.id, id),
          eq(invoiceFollowupWelcomeMessages.status, "sending"),
        ),
      );
  },
  markSent: async (id, providerMessageId, now) => {
    await db
      .update(invoiceFollowupWelcomeMessages)
      .set({
        status: "sent",
        sentAt: now,
        providerMessageId,
        lastError: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(invoiceFollowupWelcomeMessages.id, id),
          eq(invoiceFollowupWelcomeMessages.status, "sending"),
        ),
      );
  },
  markUncertain: async (id, now) => {
    await db
      .update(invoiceFollowupWelcomeMessages)
      .set({
        status: "failed",
        lastError: UNCERTAIN_WELCOME_RESULT,
        updatedAt: now,
      })
      .where(
        and(
          eq(invoiceFollowupWelcomeMessages.id, id),
          eq(invoiceFollowupWelcomeMessages.status, "sending"),
        ),
      );
  },
};

export async function dispatchDueWelcomeMessages(
  dependencies: WelcomeMessageSchedulerDependencies =
    productionSchedulerDependencies,
  now = new Date(),
): Promise<void> {
  await dependencies.prepare(now);
  const claimed = await dependencies.claimDue(now);
  for (const row of claimed) {
    let config: WelcomeWhatsAppConfig | null;
    try {
      ({ config } = await dependencies.readConfig(row.ownerId));
    } catch {
      await dependencies.markNoSend(
        row.id,
        "WhatsApp setup could not be checked. No message was sent.",
        new Date(),
      );
      continue;
    }

    if (!config) {
      await dependencies.markNoSend(
        row.id,
        "WhatsApp credentials or an approved template were missing at the scheduled time. No message was sent.",
        new Date(),
      );
      continue;
    }

    try {
      if (await dependencies.isOptedOut(row, config)) {
        await dependencies.markNoSend(
          row.id,
          "The recipient opted out. No WhatsApp message was sent.",
          new Date(),
        );
        continue;
      }
    } catch {
      await dependencies.markNoSend(
        row.id,
        "The recipient’s opt-out status could not be checked. No message was sent.",
        new Date(),
      );
      continue;
    }

    try {
      const providerMessageId = await dependencies.send(row, config);
      await dependencies.markSent(row.id, providerMessageId, new Date());
    } catch {
      await dependencies.markUncertain(row.id, new Date());
      logger.warn(
        { welcomeMessageId: row.id, attempts: row.attempts },
        "Scheduled WhatsApp welcome message failed",
      );
    }
  }
}

let schedulerStarted = false;

export function startInvoiceFollowupWelcomeMessageScheduler(): void {
  if (schedulerStarted) {
    return;
  }
  schedulerStarted = true;

  const timer = setInterval(() => {
    void dispatchDueWelcomeMessages().catch((error: unknown) => {
      logger.error(
        {
          error:
            error instanceof Error
              ? { name: error.name, message: error.message }
              : "Unknown scheduler error",
        },
        "WhatsApp welcome message scheduler failed",
      );
    });
  }, WELCOME_POLL_MS);
  timer.unref();
}
