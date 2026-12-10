import { and, asc, eq, isNotNull, lte } from "drizzle-orm";
import { db, invoiceFollowupInvoices } from "@workspace/db";
import { logger } from "../lib/logger";
import { getOwnerCredential } from "./owner-api-vault";
import { getMetaApiFailure } from "./meta-api-errors";

const REMINDER_POLL_MS = 45_000;
const REMINDER_BATCH_SIZE = 10;

type WhatsAppConfig = {
  accessToken: string;
  phoneNumberId: string;
  templateName: string;
  language: string;
  apiVersion: string;
};

async function readWhatsAppConfig(ownerId: string): Promise<{
  config: WhatsAppConfig | null;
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
  const templateName = process.env.WHATSAPP_REMINDER_TEMPLATE_NAME?.trim() ?? "";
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
      language:
        process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "en",
      apiVersion,
    },
    missing: [],
  };
}

export async function getWhatsAppSetupStatus(ownerId: string) {
  const { config, missing } = await readWhatsAppConfig(ownerId);
  const ready = config !== null;
  const webhookMissing: Array<
    "app_secret" | "verify_token" | "phone_number_id"
  > = [];
  if (!process.env.WHATSAPP_APP_SECRET?.trim()) {
    webhookMissing.push("app_secret");
  }
  if (!process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim()) {
    webhookMissing.push("verify_token");
  }
  if (!process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()) {
    webhookMissing.push("phone_number_id");
  }

  let message = "Automatic WhatsApp reminders are ready.";
  if (missing.includes("credentials") && missing.includes("approved_template")) {
    message =
      "Reminders are paused until WhatsApp API credentials and an approved utility template are configured.";
  } else if (missing.includes("credentials")) {
    message =
      "Reminders are paused until WhatsApp API credentials are configured.";
  } else if (missing.includes("approved_template")) {
    message =
      "Add an approved template with body variables: customer name, invoice number, total amount, and due date.";
  }

  return {
    ready,
    missing,
    message,
    webhookReady: webhookMissing.length === 0,
    webhookMissing,
    webhookPath: "/api/webhooks/whatsapp",
  };
}

export async function isWhatsAppReady(ownerId: string): Promise<boolean> {
  return (await readWhatsAppConfig(ownerId)).config !== null;
}

export function normalizeWhatsAppPhoneNumber(value: string): string | null {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  if (digits.startsWith("0") && digits.length === 11) {
    digits = `91${digits.slice(1)}`;
  } else if (digits.length === 10) {
    digits = `91${digits}`;
  }
  if (digits.length < 11 || digits.length > 15) {
    return null;
  }
  return digits;
}

function formatRupees(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatDueDate(value: string | null): string {
  if (!value) {
    return "the agreed date";
  }
  const parsed = new Date(`${value}T00:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

async function sendTemplateReminder(
  row: typeof invoiceFollowupInvoices.$inferSelect,
  config: WhatsAppConfig,
): Promise<string> {
  const phone = row.customerPhone
    ? normalizeWhatsAppPhoneNumber(row.customerPhone)
    : null;
  if (!phone) {
    throw new Error("Customer phone number is not valid.");
  }

  const body = {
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
          parameters: [
            { type: "text", text: row.customerName },
            { type: "text", text: row.invoiceNumber ?? "" },
            {
              type: "text",
              text:
                row.totalAmount === null
                  ? ""
                  : formatRupees(row.totalAmount),
            },
            { type: "text", text: formatDueDate(row.dueDate) },
          ],
        },
      ],
    },
  };

  const response = await fetch(
    `https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(config.phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    },
  );

  const metaApiFailure = await getMetaApiFailure(response);
  if (metaApiFailure) {
    logger.warn(
      { operation: "invoice_reminder_template", metaApiFailure },
      "WhatsApp Graph API request failed",
    );
    throw new Error("WhatsApp rejected the scheduled reminder.");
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

async function claimDueReminders() {
  const now = new Date();

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(invoiceFollowupInvoices)
      .where(
        and(
          eq(invoiceFollowupInvoices.status, "approved"),
          eq(invoiceFollowupInvoices.whatsappOptIn, true),
          eq(invoiceFollowupInvoices.reminderStatus, "scheduled"),
          lte(invoiceFollowupInvoices.reminderScheduledAt, now),
          isNotNull(invoiceFollowupInvoices.customerPhone),
        ),
      )
      .orderBy(asc(invoiceFollowupInvoices.reminderScheduledAt))
      .limit(REMINDER_BATCH_SIZE)
      .for("update", { skipLocked: true });

    for (const row of rows) {
      await tx
        .update(invoiceFollowupInvoices)
        .set({
          reminderStatus: "sending",
          reminderAttempts: row.reminderAttempts + 1,
          updatedAt: now,
        })
        .where(eq(invoiceFollowupInvoices.id, row.id));
    }

    return rows.map((row) => ({
      ...row,
      reminderAttempts: row.reminderAttempts + 1,
    }));
  });
}

async function dispatchDueReminders(): Promise<void> {
  await db
    .update(invoiceFollowupInvoices)
    .set({ reminderStatus: "scheduled", updatedAt: new Date() })
    .where(eq(invoiceFollowupInvoices.reminderStatus, "awaiting_setup"));

  const claimed = await claimDueReminders();
  for (const row of claimed) {
    try {
      const { config } = await readWhatsAppConfig(row.ownerId);
      if (!config) {
        await db
          .update(invoiceFollowupInvoices)
          .set({
            reminderStatus: "awaiting_setup",
            reminderLastError: "Owner WhatsApp credentials or approved template are missing.",
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(invoiceFollowupInvoices.id, row.id),
              eq(invoiceFollowupInvoices.reminderStatus, "sending"),
            ),
          );
        continue;
      }
      const providerId = await sendTemplateReminder(row, config);
      await db
        .update(invoiceFollowupInvoices)
        .set({
          reminderStatus: "sent",
          reminderSentAt: new Date(),
          reminderDeliveryStatus: "sent",
          reminderDeliveredAt: null,
          reminderReadAt: null,
          reminderDeliveryMock: false,
          reminderProviderId: providerId,
          reminderLastError: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(invoiceFollowupInvoices.id, row.id),
            eq(invoiceFollowupInvoices.reminderStatus, "sending"),
          ),
        );
    } catch (error) {
      await db
        .update(invoiceFollowupInvoices)
        .set({
          reminderStatus: "failed",
          reminderLastError:
            error instanceof Error
              ? error.message.slice(0, 250)
              : "WhatsApp send failed.",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(invoiceFollowupInvoices.id, row.id),
            eq(invoiceFollowupInvoices.reminderStatus, "sending"),
          ),
        );
      logger.warn(
        { invoiceId: row.id, attempts: row.reminderAttempts },
        "Scheduled WhatsApp reminder failed",
      );
    }
  }
}

let schedulerStarted = false;

export function startInvoiceFollowupReminderScheduler(): void {
  if (schedulerStarted) {
    return;
  }
  schedulerStarted = true;

  const timer = setInterval(() => {
    void dispatchDueReminders().catch((error: unknown) => {
      logger.error(
        {
          error:
            error instanceof Error
              ? { name: error.name, message: error.message }
              : "Unknown scheduler error",
        },
        "Invoice reminder scheduler failed",
      );
    });
  }, REMINDER_POLL_MS);
  timer.unref();
}
