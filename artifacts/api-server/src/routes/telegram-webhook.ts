import { eq } from "drizzle-orm";
import { Router } from "express";
import {
  ReceiveTelegramWebhookBody,
  ReceiveTelegramWebhookHeader,
  ReceiveTelegramWebhookResponse,
  type TelegramWebhookUpdate,
} from "@workspace/api-zod";
import { db, socialInquiries, telegramConnections } from "@workspace/db";
import { hashTelegramWebhookSecret } from "../services/telegram-integration";

const router = Router();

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

router.post("/", async (req, res): Promise<void> => {
  const header = ReceiveTelegramWebhookHeader.safeParse({
    "X-Telegram-Bot-Api-Secret-Token":
      req.get("X-Telegram-Bot-Api-Secret-Token") ?? "",
  });
  const webhookSecret =
    header.success
      ? header.data["X-Telegram-Bot-Api-Secret-Token"]
      : "";
  if (!webhookSecret || !/^[A-Za-z0-9_-]{1,256}$/.test(webhookSecret)) {
    res.status(401).json({ error: "Invalid Telegram webhook authentication." });
    return;
  }

  const secretHash = hashTelegramWebhookSecret(webhookSecret);
  const [connection] = await db
    .select()
    .from(telegramConnections)
    .where(eq(telegramConnections.webhookSecretHash, secretHash))
    .limit(1);
  if (!connection) {
    res.status(401).json({ error: "Invalid Telegram webhook authentication." });
    return;
  }
  if (connection.state === "cleanup_pending") {
    res.json(ReceiveTelegramWebhookResponse.parse({ accepted: true }));
    return;
  }
  if (connection.state === "pending") {
    res.status(503).json({ error: "Telegram connection setup is still pending." });
    return;
  }

  const parsed = ReceiveTelegramWebhookBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn("Ignoring an invalid Telegram update payload");
    res.json(ReceiveTelegramWebhookResponse.parse({ accepted: true }));
    return;
  }

  const update = parsed.data as TelegramWebhookUpdate;
  const message = update.message;
  if (!isRecord(message) || !isRecord(message.chat)) {
    res.json(ReceiveTelegramWebhookResponse.parse({ accepted: true }));
    return;
  }

  const updateId = update.update_id;
  const chatId = message.chat.id;
  const messageId = message.message_id;
  if (
    typeof updateId !== "number" ||
    !Number.isSafeInteger(updateId) ||
    typeof chatId !== "number" ||
    !Number.isSafeInteger(chatId) ||
    typeof messageId !== "number" ||
    !Number.isSafeInteger(messageId)
  ) {
    res.json(ReceiveTelegramWebhookResponse.parse({ accepted: true }));
    return;
  }
  if (isRecord(message.from) && message.from.is_bot === true) {
    res.json(ReceiveTelegramWebhookResponse.parse({ accepted: true }));
    return;
  }

  const rawText =
    typeof message.text === "string"
      ? message.text
      : typeof message.caption === "string"
        ? message.caption
        : "";
  const messageText = rawText.trim();
  if (!messageText || messageText.length > 12_000) {
    res.json(ReceiveTelegramWebhookResponse.parse({ accepted: true }));
    return;
  }

  await db
    .insert(socialInquiries)
    .values({
      ownerId: connection.ownerId,
      channel: "telegram",
      sourceMode: "telegram",
      externalEventId: `${connection.telegramBotId}:${updateId}`,
      senderLabel: telegramSenderLabel(message.from),
      messageText,
    })
    .onConflictDoNothing();

  req.log.info(
    { connectionId: connection.id, messageId },
    "Telegram message captured for owner review",
  );
  res.json(ReceiveTelegramWebhookResponse.parse({ accepted: true }));
});

export default router;
