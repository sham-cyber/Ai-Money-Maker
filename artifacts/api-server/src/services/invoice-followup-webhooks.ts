import { and, eq } from "drizzle-orm";
import {
  db,
  invoiceFollowupInvoices,
  invoiceFollowupWelcomeMessages,
  whatsappCustomerMessages,
} from "@workspace/db";

type WhatsAppDeliveryStatus = "sent" | "delivered" | "read" | "failed";

type StatusEvent = {
  messageId: string;
  status: WhatsAppDeliveryStatus;
  timestamp: Date;
};

type CustomerStatusEvent = StatusEvent & {
  businessPhoneNumberId: string;
};

type WelcomeDeliveryStatus = Extract<
  WhatsAppDeliveryStatus,
  "sent" | "delivered" | "read" | "failed"
>;

type WelcomeMessageStatus = typeof invoiceFollowupWelcomeMessages.$inferSelect.status;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseStatusEvent(value: unknown): StatusEvent | null {
  if (!isRecord(value)) {
    return null;
  }
  const { id, status, timestamp } = value;
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    id.length > 200 ||
    (status !== "sent" &&
      status !== "delivered" &&
      status !== "read" &&
      status !== "failed") ||
    typeof timestamp !== "string" ||
    !/^\d{1,12}$/.test(timestamp)
  ) {
    return null;
  }

  const timestampSeconds = Number(timestamp);
  if (!Number.isSafeInteger(timestampSeconds) || timestampSeconds <= 0) {
    return null;
  }

  const eventDate = new Date(timestampSeconds * 1000);
  if (Number.isNaN(eventDate.getTime())) {
    return null;
  }
  return { messageId: id, status, timestamp: eventDate };
}

function extractStatusEvents(
  payload: unknown,
  expectedPhoneNumberId: string,
): StatusEvent[] {
  if (!isRecord(payload) || payload.object !== "whatsapp_business_account") {
    return [];
  }

  const events: StatusEvent[] = [];
  if (!Array.isArray(payload.entry)) {
    return events;
  }
  for (const entry of payload.entry) {
    if (!isRecord(entry) || !Array.isArray(entry.changes)) {
      continue;
    }
    for (const change of entry.changes) {
      if (!isRecord(change) || change.field !== "messages" || !isRecord(change.value)) {
        continue;
      }
      const metadata = change.value.metadata;
      if (
        !isRecord(metadata) ||
        metadata.phone_number_id !== expectedPhoneNumberId ||
        !Array.isArray(change.value.statuses)
      ) {
        continue;
      }
      for (const candidate of change.value.statuses) {
        const event = parseStatusEvent(candidate);
        if (event) {
          events.push(event);
        }
      }
    }
  }
  return events;
}

export function extractWhatsAppCustomerInboxStatusEvents(
  payload: unknown,
): CustomerStatusEvent[] {
  if (!isRecord(payload) || payload.object !== "whatsapp_business_account") {
    return [];
  }
  const events: CustomerStatusEvent[] = [];
  if (!Array.isArray(payload.entry)) return events;

  for (const entry of payload.entry) {
    if (!isRecord(entry) || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      if (
        !isRecord(change) ||
        change.field !== "messages" ||
        !isRecord(change.value) ||
        !isRecord(change.value.metadata) ||
        !Array.isArray(change.value.statuses)
      ) {
        continue;
      }
      const businessPhoneNumberId = change.value.metadata.phone_number_id;
      if (
        typeof businessPhoneNumberId !== "string" ||
        !/^\d{6,30}$/.test(businessPhoneNumberId)
      ) {
        continue;
      }
      for (const candidate of change.value.statuses) {
        const event = parseStatusEvent(candidate);
        if (event) events.push({ ...event, businessPhoneNumberId });
      }
    }
  }
  return events;
}

const statusRank: Record<"unknown" | WhatsAppDeliveryStatus, number> = {
  unknown: 0,
  sent: 1,
  failed: 2,
  delivered: 3,
  read: 4,
};

export function getWelcomeStatusUpdate(
  current: {
    status: WelcomeMessageStatus;
    deliveredAt: Date | null;
    readAt: Date | null;
  },
  event: StatusEvent,
): Partial<typeof invoiceFollowupWelcomeMessages.$inferInsert> | null {
  const currentRank =
    current.status === "sent" ||
    current.status === "delivered" ||
    current.status === "read" ||
    current.status === "failed"
      ? statusRank[current.status]
      : null;
  if (currentRank === null || statusRank[event.status] <= currentRank) {
    return null;
  }

  const update: Partial<typeof invoiceFollowupWelcomeMessages.$inferInsert> = {
    status: event.status as WelcomeDeliveryStatus,
    updatedAt: new Date(),
  };
  if (event.status === "delivered" || event.status === "read") {
    update.deliveredAt = current.deliveredAt ?? event.timestamp;
  }
  if (event.status === "read") {
    update.readAt = current.readAt ?? event.timestamp;
  }
  update.lastError =
    event.status === "failed"
      ? "WhatsApp reported that this welcome message could not be delivered."
      : null;
  return update;
}

export async function processWhatsAppStatusPayload(
  payload: unknown,
  expectedPhoneNumberId: string,
): Promise<number> {
  if (!expectedPhoneNumberId) {
    return 0;
  }

  const events = extractStatusEvents(payload, expectedPhoneNumberId);
  let processed = 0;

  for (const event of events) {
    const [invoice] = await db
      .select({
        id: invoiceFollowupInvoices.id,
        reminderDeliveryStatus: invoiceFollowupInvoices.reminderDeliveryStatus,
        reminderDeliveredAt: invoiceFollowupInvoices.reminderDeliveredAt,
      })
      .from(invoiceFollowupInvoices)
      .where(eq(invoiceFollowupInvoices.reminderProviderId, event.messageId))
      .limit(1);

    if (
      invoice &&
      statusRank[event.status] > statusRank[invoice.reminderDeliveryStatus]
    ) {
      const update: Partial<typeof invoiceFollowupInvoices.$inferInsert> = {
        reminderDeliveryStatus: event.status,
        reminderDeliveryMock: false,
        updatedAt: new Date(),
      };
      if (event.status === "delivered" || event.status === "read") {
        update.reminderDeliveredAt = invoice.reminderDeliveredAt ?? event.timestamp;
      }
      if (event.status === "read") {
        update.reminderReadAt = event.timestamp;
      }
      if (event.status === "failed") {
        update.reminderLastError =
          "WhatsApp reported that this reminder could not be delivered.";
      } else {
        update.reminderLastError = null;
      }

      await db
        .update(invoiceFollowupInvoices)
        .set(update)
        .where(eq(invoiceFollowupInvoices.id, invoice.id));
      processed += 1;
      continue;
    }

    if (invoice) {
      continue;
    }

    const changed = await db.transaction(async (tx) => {
      const matches = await tx
        .select({
          id: invoiceFollowupWelcomeMessages.id,
          status: invoiceFollowupWelcomeMessages.status,
          deliveredAt: invoiceFollowupWelcomeMessages.deliveredAt,
          readAt: invoiceFollowupWelcomeMessages.readAt,
        })
        .from(invoiceFollowupWelcomeMessages)
        .where(
          eq(invoiceFollowupWelcomeMessages.providerMessageId, event.messageId),
        )
        .limit(2)
        .for("update");
      if (matches.length !== 1) {
        return false;
      }

      const [welcomeMessage] = matches;
      const update = getWelcomeStatusUpdate(welcomeMessage, event);
      if (!update) {
        return false;
      }

      await tx
        .update(invoiceFollowupWelcomeMessages)
        .set(update)
        .where(eq(invoiceFollowupWelcomeMessages.id, welcomeMessage.id));
      return true;
    });
    if (changed) {
      processed += 1;
    }
  }

  return processed;
}

export async function processWhatsAppCustomerInboxStatusPayload(
  payload: unknown,
): Promise<number> {
  let processed = 0;
  for (const event of extractWhatsAppCustomerInboxStatusEvents(payload)) {
    const [message] = await db
      .select({
        id: whatsappCustomerMessages.id,
        status: whatsappCustomerMessages.status,
      })
      .from(whatsappCustomerMessages)
      .where(
        and(
          eq(
            whatsappCustomerMessages.businessPhoneNumberId,
            event.businessPhoneNumberId,
          ),
          eq(whatsappCustomerMessages.providerMessageId, event.messageId),
        ),
      )
      .limit(1);
    if (!message) {
      continue;
    }
    const currentRank =
      message.status === "sent" ||
      message.status === "delivered" ||
      message.status === "read" ||
      message.status === "failed"
        ? statusRank[message.status]
        : 0;
    if (statusRank[event.status] <= currentRank) continue;
    await db
      .update(whatsappCustomerMessages)
      .set({
        status: event.status,
        statusAt: event.timestamp,
        updatedAt: new Date(),
      })
      .where(
        eq(whatsappCustomerMessages.id, message.id),
      );
    processed += 1;
  }
  return processed;
}
