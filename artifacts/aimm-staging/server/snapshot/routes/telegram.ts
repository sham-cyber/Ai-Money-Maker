import { getAuth } from "@clerk/express";
import { and, eq, ne } from "drizzle-orm";
import { Router, type RequestHandler, type Response } from "express";
import {
  ConnectTelegramBotBody,
  DisconnectTelegramBotBody,
  GetTelegramConnectionStatusResponse,
} from "@workspace/api-zod";
import { db, telegramConnections } from "@workspace/db";
import {
  createTelegramWebhookSecret,
  getTelegramBotProfile,
  getTelegramWebhookUrl,
  hashTelegramWebhookSecret,
  removeTelegramWebhook,
  setTelegramWebhook,
  TelegramApiError,
  TelegramIntegrationError,
} from "../services/telegram-integration";
import {
  deleteOwnerCredential,
  getOwnerCredential,
  saveOwnerCredential,
} from "../services/owner-api-vault";

const router = Router();

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to manage your Telegram bot." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/invoice-followup/telegram/connection", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

function statusResponse(
  connection: typeof telegramConnections.$inferSelect | undefined,
) {
  return GetTelegramConnectionStatusResponse.parse({
    connected: connection?.state === "active",
    botUsername: connection?.botUsername ?? null,
    botFirstName: connection?.botFirstName ?? null,
    botUrl: connection?.botUsername
      ? `https://t.me/${connection.botUsername}`
      : null,
    connectedAt: connection?.connectedAt ?? null,
    setupPending: connection?.state === "pending",
    cleanupPending: connection?.state === "cleanup_pending",
  });
}

async function findOwnerConnection(ownerId: string) {
  const [connection] = await db
    .select()
    .from(telegramConnections)
    .where(eq(telegramConnections.ownerId, ownerId))
    .limit(1);
  return connection;
}

router.get(
  "/invoice-followup/telegram/connection",
  async (_req, res): Promise<void> => {
    const connection = await findOwnerConnection(ownerIdFrom(res));
    res.json(statusResponse(connection));
  },
);

router.put(
  "/invoice-followup/telegram/connection",
  async (req, res): Promise<void> => {
    const parsed = ConnectTelegramBotBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Enter a valid Telegram bot token and confirm the webhook change.",
      });
      return;
    }
    if (!parsed.data.confirmWebhookReplacement) {
      res.status(400).json({
        error: "Confirm that this bot will switch to the Ai Money Maker webhook.",
      });
      return;
    }

    const ownerId = ownerIdFrom(res);
    const botToken = parsed.data.botToken.trim();
    let profile: Awaited<ReturnType<typeof getTelegramBotProfile>>;
    try {
      getTelegramWebhookUrl();
      profile = await getTelegramBotProfile(botToken);
    } catch (error) {
      if (error instanceof TelegramIntegrationError && error.kind === "not_configured") {
        req.log.warn(
          { reason: error.kind },
          "Telegram connection is missing server configuration",
        );
        res.status(503).json({
          error: "A public HTTPS webhook URL is not configured for this app.",
        });
        return;
      }
      if (
        error instanceof TelegramApiError &&
        error.kind === "invalid_token"
      ) {
        res.status(400).json({ error: "Telegram did not accept this bot token." });
        return;
      }
      req.log.warn(
        { errorType: error instanceof Error ? error.name : "UnknownError" },
        "Could not verify the Telegram bot",
      );
      res.status(502).json({
        error: "Telegram could not verify this bot right now. Try again.",
      });
      return;
    }

    const existing = await findOwnerConnection(ownerId);
    if (existing && existing.state !== "pending") {
      res.status(409).json({
        error: "Disconnect the current Telegram bot before connecting another.",
      });
      return;
    }
    if (existing && existing.telegramBotId !== String(profile.id)) {
      res.status(409).json({
        error: "Remove the unfinished Telegram setup before changing bots.",
      });
      return;
    }

    const [claimedBot] = await db
      .select({ ownerId: telegramConnections.ownerId })
      .from(telegramConnections)
      .where(
        and(
          eq(telegramConnections.telegramBotId, String(profile.id)),
          ne(telegramConnections.ownerId, ownerId),
        ),
      )
      .limit(1);
    if (claimedBot) {
      res.status(409).json({
        error: "This Telegram bot is already connected to another account.",
      });
      return;
    }

    try {
      await saveOwnerCredential(ownerId, "telegram", botToken);
    } catch {
      res.status(500).json({ error: "The Telegram token could not be stored securely." });
      return;
    }

    const webhookSecret = createTelegramWebhookSecret();
    const connectionValues = {
      ownerId,
      telegramBotId: String(profile.id),
      botUsername: profile.username,
      botFirstName: profile.first_name.slice(0, 128),
      webhookSecretHash: hashTelegramWebhookSecret(webhookSecret),
      state: "pending" as const,
      connectedAt: new Date(),
      updatedAt: new Date(),
    };

    let connectionId = existing?.id;
    if (existing) {
      await db
        .update(telegramConnections)
        .set(connectionValues)
        .where(eq(telegramConnections.id, existing.id));
    } else {
      try {
        const [created] = await db
          .insert(telegramConnections)
          .values(connectionValues)
          .returning({ id: telegramConnections.id });
        connectionId = created?.id;
      } catch {
        res.status(409).json({
          error: "This Telegram bot or account is already connected.",
        });
        return;
      }
    }
    if (!connectionId) {
      res.status(500).json({ error: "Telegram setup could not be saved." });
      return;
    }

    try {
      await setTelegramWebhook(botToken, webhookSecret);
      const [connected] = await db
        .update(telegramConnections)
        .set({ state: "active", updatedAt: new Date() })
        .where(eq(telegramConnections.id, connectionId))
        .returning();
      res.json(statusResponse(connected));
    } catch (error) {
      req.log.warn(
        {
          errorType: error instanceof Error ? error.name : "UnknownError",
          connectionId,
        },
        "Telegram webhook setup did not complete",
      );
      res.status(502).json({
        error:
          "Telegram setup did not finish. The connection is pending; retry or disconnect it.",
      });
    }
  },
);

router.post(
  "/invoice-followup/telegram/connection/disconnect",
  async (req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    const connection = await findOwnerConnection(ownerId);
    if (!connection) {
      res.json(statusResponse(undefined));
      return;
    }

    const parsed = DisconnectTelegramBotBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter the connected Telegram bot token." });
      return;
    }

    let botToken = parsed.data.botToken?.trim() ?? "";
    if (!botToken) {
      try {
        botToken = (await getOwnerCredential(ownerId, "telegram")) ?? "";
      } catch {
        botToken = "";
      }
    }
    if (!botToken) {
      res.status(400).json({ error: "Re-enter this bot token to remove its webhook." });
      return;
    }
    let profile: Awaited<ReturnType<typeof getTelegramBotProfile>>;
    try {
      profile = await getTelegramBotProfile(botToken);
    } catch (error) {
      if (
        error instanceof TelegramApiError &&
        error.kind === "invalid_token"
      ) {
        res.status(400).json({ error: "Telegram did not accept this bot token." });
        return;
      }
      req.log.warn(
        { errorType: error instanceof Error ? error.name : "UnknownError" },
        "Could not verify the Telegram bot before disconnect",
      );
      res.status(502).json({ error: "Telegram could not verify this bot right now." });
      return;
    }
    if (String(profile.id) !== connection.telegramBotId) {
      res.status(400).json({
        error: "This token does not match the bot connected to this account.",
      });
      return;
    }

    await db
      .update(telegramConnections)
      .set({ state: "cleanup_pending", updatedAt: new Date() })
      .where(eq(telegramConnections.id, connection.id));

    try {
      await removeTelegramWebhook(botToken);
      await db
        .delete(telegramConnections)
        .where(eq(telegramConnections.id, connection.id));
      await deleteOwnerCredential(ownerId, "telegram");
      res.json(statusResponse(undefined));
    } catch (error) {
      req.log.warn(
        {
          errorType: error instanceof Error ? error.name : "UnknownError",
          connectionId: connection.id,
        },
        "Telegram webhook removal needs retry",
      );
      const [pending] = await db
        .select()
        .from(telegramConnections)
        .where(eq(telegramConnections.id, connection.id))
        .limit(1);
      res.status(502).json({
        ...statusResponse(pending),
        error: "Message intake is disabled here, but Telegram webhook removal needs retry.",
      });
    }
  },
);

export default router;
