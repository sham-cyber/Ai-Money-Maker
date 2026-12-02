import { and, asc, eq, lte, gt } from "drizzle-orm";
import { db, invoiceFollowupWelcomeMessages } from "@workspace/db";
import { logger } from "../lib/logger";
import { normalizeWhatsAppPhoneNumber } from "./invoice-followup-reminders";
import { getOwnerCredential } from "./owner-api-vault";

const WELCOME_POLL_MS = 10_000;
const WELCOME_BATCH_SIZE = 10;

type WelcomeWhatsAppConfig = {
  accessToken: string;
  phoneNumberId: string;
  templateName: string;
  language: string;
  apiVersion: string;
};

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

async function sendWelcomeTemplate(
  row: typeof invoiceFollowupWelcomeMessages.$inferSelect,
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

  if (!response.ok) {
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

async function claimDueWelcomeMessages() {
  const now = new Date();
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

async function dispatchDueWelcomeMessages(): Promise<void> {
  const now = new Date();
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

  const claimed = await claimDueWelcomeMessages();
  for (const row of claimed) {
    try {
      const { config } = await readWelcomeConfig(row.ownerId);
      if (!config) {
        await db
          .update(invoiceFollowupWelcomeMessages)
          .set({
            status: "failed",
            lastError: "WhatsApp credentials or an approved template were missing at the scheduled time. No message was sent.",
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(invoiceFollowupWelcomeMessages.id, row.id),
              eq(invoiceFollowupWelcomeMessages.status, "sending"),
            ),
          );
        continue;
      }
      const providerMessageId = await sendWelcomeTemplate(row, config);
      await db
        .update(invoiceFollowupWelcomeMessages)
        .set({
          status: "sent",
          sentAt: new Date(),
          providerMessageId,
          lastError: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(invoiceFollowupWelcomeMessages.id, row.id),
            eq(invoiceFollowupWelcomeMessages.status, "sending"),
          ),
        );
    } catch {
      await db
        .update(invoiceFollowupWelcomeMessages)
        .set({
          status: "failed",
          lastError:
            "WhatsApp did not confirm this message. Check the recipient's conversation before scheduling another to avoid a duplicate.",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(invoiceFollowupWelcomeMessages.id, row.id),
            eq(invoiceFollowupWelcomeMessages.status, "sending"),
          ),
        );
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
