import { eq } from "drizzle-orm";
import { Router } from "express";
import {
  ReceiveTelegramWebhookBody,
  ReceiveTelegramWebhookHeader,
  ReceiveTelegramWebhookResponse,
} from "@workspace/api-zod";
import { db, socialInquiries, telegramConnections } from "@workspace/db";
import { hashTelegramWebhookSecret } from "../services/telegram-integration";
import { extractTelegramInquiry } from "../services/telegram-webhook";

const router = Router();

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

  const inquiry = extractTelegramInquiry(
    parsed.data,
    connection.telegramBotId,
  );
  if (!inquiry) {
    res.json(ReceiveTelegramWebhookResponse.parse({ accepted: true }));
    return;
  }

  await db
    .insert(socialInquiries)
    .values({
      ownerId: connection.ownerId,
      channel: "telegram",
      sourceMode: "telegram",
      externalEventId: inquiry.eventId,
      senderLabel: inquiry.senderLabel,
      messageText: inquiry.messageText,
    })
    .onConflictDoNothing();

  req.log.info(
    { connectionId: connection.id, messageId: inquiry.messageId },
    "Telegram message captured for owner review",
  );
  res.json(ReceiveTelegramWebhookResponse.parse({ accepted: true }));
});

export default router;
