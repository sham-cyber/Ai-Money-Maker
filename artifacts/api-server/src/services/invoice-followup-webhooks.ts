import { eq } from "drizzle-orm";
import { db, invoiceFollowupInvoices } from "@workspace/db";

type WhatsAppDeliveryStatus = "sent" | "delivered" | "read" | "failed";

type StatusEvent = {
  messageId: string;
  status: WhatsAppDeliveryStatus;
  timestamp: Date;
};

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

const statusRank: Record<"unknown" | WhatsAppDeliveryStatus, number> = {
  unknown: 0,
  sent: 1,
  failed: 2,
  delivered: 3,
  read: 4,
};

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
      !invoice ||
      statusRank[event.status] <= statusRank[invoice.reminderDeliveryStatus]
    ) {
      continue;
    }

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
  }

  return processed;
}
