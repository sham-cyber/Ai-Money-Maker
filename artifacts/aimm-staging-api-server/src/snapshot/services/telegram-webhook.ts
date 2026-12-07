type TelegramInquiryMessage = {
  eventId: string;
  messageId: number;
  senderLabel: string | null;
  messageText: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function telegramSenderLabel(from: unknown): string | null {
  if (!isRecord(from) || from.is_bot === true) {
    return null;
  }
  if (typeof from.username === "string" && from.username.trim()) {
    return `@${from.username.trim()}`.slice(0, 200);
  }
  const name = [from.first_name, from.last_name]
    .filter((part): part is string => typeof part === "string" && !!part.trim())
    .map((part) => part.trim())
    .join(" ");
  return name ? name.slice(0, 200) : null;
}

export function extractTelegramInquiry(
  update: unknown,
  telegramBotId: string,
): TelegramInquiryMessage | null {
  if (!isRecord(update) || !isRecord(update.message)) {
    return null;
  }
  const { message } = update;
  if (
    !isRecord(message.chat) ||
    message.chat.type !== "private" ||
    !isRecord(message.from) ||
    message.from.is_bot === true
  ) {
    return null;
  }

  const updateId = update.update_id;
  const messageId = message.message_id;
  if (
    typeof updateId !== "number" ||
    !Number.isSafeInteger(updateId) ||
    typeof messageId !== "number" ||
    !Number.isSafeInteger(messageId)
  ) {
    return null;
  }

  const rawText =
    typeof message.text === "string"
      ? message.text
      : typeof message.caption === "string"
        ? message.caption
        : "";
  const messageText = rawText.trim()
    ? rawText.trim().slice(0, 12_000)
    : "Received a Telegram message with an attachment or unsupported content.";

  return {
    eventId: `${telegramBotId}:${updateId}`,
    messageId,
    senderLabel: telegramSenderLabel(message.from),
    messageText,
  };
}
