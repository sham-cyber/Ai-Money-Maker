export type MetaSocialWebhookMessage = {
  channel: "whatsapp" | "instagram";
  providerAccountId: string;
  businessAccountId?: string;
  eventId: string;
  senderLabel: string | null;
  senderPhone: string | null;
  messageText: string;
};

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asText(value: unknown, maxLength = 12_000): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const text = value.trim();
  return text.length > 0 && text.length <= maxLength ? text : null;
}

function collectWhatsAppMessages(
  payload: RecordValue,
): MetaSocialWebhookMessage[] {
  if (payload.object !== "whatsapp_business_account" || !Array.isArray(payload.entry)) {
    return [];
  }
  const messages: MetaSocialWebhookMessage[] = [];
  for (const entry of payload.entry) {
    if (!isRecord(entry) || !Array.isArray(entry.changes)) {
      continue;
    }
    const businessAccountId = asText(entry.id, 200);
    if (!businessAccountId) {
      continue;
    }
    for (const change of entry.changes) {
      if (
        !isRecord(change) ||
        change.field !== "messages" ||
        !isRecord(change.value) ||
        !isRecord(change.value.metadata) ||
        !Array.isArray(change.value.messages)
      ) {
        continue;
      }
      const phoneNumberId = asText(change.value.metadata.phone_number_id, 200);
      if (!phoneNumberId) {
        continue;
      }
      const contacts = Array.isArray(change.value.contacts)
        ? change.value.contacts
        : [];
      for (const candidate of change.value.messages) {
        if (!isRecord(candidate)) {
          continue;
        }
        const eventId = asText(candidate.id, 200);
        const sender = asText(candidate.from, 200);
        const type = candidate.type;
        const textOrCaption =
          type === "text" && isRecord(candidate.text)
            ? asText(candidate.text.body)
            : (type === "image" || type === "document") &&
                isRecord(candidate[type])
              ? asText(candidate[type].caption)
              : null;
        const messageText =
          textOrCaption ||
          (typeof type === "string" && /^[a-z_]{1,30}$/.test(type)
            ? `Received a WhatsApp ${type} message without text or a caption.`
            : null);
        if (!eventId || !messageText) {
          continue;
        }
        const contact = contacts.find(
          (item) =>
            isRecord(item) &&
            (item.wa_id === sender || item.user_id === candidate.from_user_id),
        );
        const profileName =
          isRecord(contact) && isRecord(contact.profile)
            ? asText(contact.profile.name, 200)
            : null;
        messages.push({
          channel: "whatsapp",
          providerAccountId: phoneNumberId,
          businessAccountId,
          eventId,
          senderLabel: profileName || sender,
          senderPhone: sender,
          messageText,
        });
      }
    }
  }
  return messages;
}

function collectInstagramMessages(
  payload: RecordValue,
): MetaSocialWebhookMessage[] {
  if (payload.object !== "instagram" || !Array.isArray(payload.entry)) {
    return [];
  }
  const messages: MetaSocialWebhookMessage[] = [];
  for (const entry of payload.entry) {
    if (!isRecord(entry)) {
      continue;
    }
    const accountId = asText(entry.id, 200);
    if (!accountId) {
      continue;
    }

    if (Array.isArray(entry.messaging)) {
      for (const event of entry.messaging) {
        if (
          !isRecord(event) ||
          !isRecord(event.recipient) ||
          event.recipient.id !== accountId ||
          !isRecord(event.sender) ||
          !isRecord(event.message) ||
          event.message.is_echo === true ||
          event.message.is_self === true
        ) {
          continue;
        }
        const eventId = asText(event.message.mid, 200);
        const messageText =
          asText(event.message.text) ||
          ((event.message.is_unsupported === true ||
            (Array.isArray(event.message.attachments) &&
              event.message.attachments.length > 0))
            ? "Received an Instagram message with an attachment or unsupported content."
            : null);
        if (!eventId || !messageText) {
          continue;
        }
        messages.push({
          channel: "instagram",
          providerAccountId: accountId,
          eventId,
          senderLabel: "Instagram customer",
          senderPhone: null,
          messageText,
        });
      }
    }

    if (!Array.isArray(entry.changes)) {
      continue;
    }
    for (const change of entry.changes) {
      if (
        !isRecord(change) ||
        (change.field !== "comments" && change.field !== "live_comments") ||
        !isRecord(change.value)
      ) {
        continue;
      }
      const eventId = asText(change.value.id, 200);
      const messageText = asText(change.value.text);
      const from = isRecord(change.value.from) ? change.value.from : null;
      const senderId = from ? asText(from.id, 200) : null;
      const username = from ? asText(from.username, 200) : null;
      if (
        !eventId ||
        !messageText ||
        !senderId ||
        senderId === accountId
      ) {
        continue;
      }
      messages.push({
        channel: "instagram",
        providerAccountId: accountId,
        eventId,
        senderLabel: username ? `@${username}` : "Instagram customer",
          senderPhone: null,
        messageText,
      });
    }
  }
  return messages;
}

export function extractMetaSocialWebhookMessages(
  payload: unknown,
): MetaSocialWebhookMessage[] {
  if (!isRecord(payload)) {
    return [];
  }
  if (payload.object === "whatsapp_business_account") {
    return collectWhatsAppMessages(payload);
  }
  if (payload.object === "instagram") {
    return collectInstagramMessages(payload);
  }
  return [];
}
