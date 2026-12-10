import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { logger } from "../lib/logger";
import {
  db,
  invoiceFollowupInvoices,
  invoiceFollowupWhatsappMarketingOptOuts,
  invoiceFollowupWhatsappConnections,
  invoiceFollowupWhatsappPairingCodes,
  invoiceFollowupWhatsappWebhookEvents,
  metaSocialConnections,
  socialInquiries,
  whatsappCustomerContacts,
  whatsappCustomerMessages,
} from "@workspace/db";
import { normalizeWhatsAppPhoneNumber } from "../services/invoice-followup-reminders";
import { isWhatsAppMarketingStopMessage } from "../services/invoice-whatsapp-marketing-consent";
import {
  extractInvoiceDocumentWithSIE,
  extractInvoiceTextWithSIE,
} from "../services/invoice-followup-sie";
import {
  ReceiveWhatsAppWebhookBody,
  ReceiveWhatsAppWebhookResponse,
  type InvoiceExtractedFields,
} from "@workspace/api-zod";
import {
  getSIEEnabled,
  reserveSIECall,
} from "../services/invoice-followup-settings";
import { prepareInboundSIEMessage } from "../services/sie-ai-guardrails";
import { getOwnerCredential } from "../services/owner-api-vault";
import {
  processWhatsAppCustomerInboxStatusPayload,
  processWhatsAppStatusPayload,
} from "../services/invoice-followup-webhooks";
import { handleBusinessManagerWhatsAppMessage } from "../services/business-report-automation";
import {
  isMetaWebhookSignatureValid,
  isWebhookVerifyTokenValid,
} from "../services/whatsapp-webhook-security";
import {
  extractMetaSocialWebhookMessages,
} from "../services/meta-social-webhooks";
import {
  getMetaAppSecret,
  getMetaWebhookVerifyToken,
} from "../services/meta-social-integration";
import { getMetaApiFailure } from "../services/meta-api-errors";

const router = Router();
const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
const EVENT_STALE_AFTER_MS = 5 * 60 * 1000;
const ACCEPTED_MEDIA_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export function isInboundWhatsAppConfigured(): boolean {
  return Boolean(
    getMetaAppSecret() &&
      getMetaWebhookVerifyToken() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
  );
}

type WhatsAppMessage = {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  image?: { id?: string; mime_type?: string; caption?: string };
  document?: { id?: string; mime_type?: string; caption?: string };
};

type WebhookPayload = {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        messages?: WhatsAppMessage[];
        statuses?: unknown[];
      };
    }>;
  }>;
};

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function isValidDocumentSignature(
  file: Buffer,
  contentType: string,
): contentType is "image/jpeg" | "image/png" | "image/webp" | "application/pdf" {
  if (contentType === "image/jpeg") {
    return file.length >= 3 && file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff;
  }
  if (contentType === "image/png") {
    return file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (contentType === "image/webp") {
    return file.length >= 12 && file.toString("ascii", 0, 4) === "RIFF" && file.toString("ascii", 8, 12) === "WEBP";
  }
  if (contentType === "application/pdf") {
    return file.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  return false;
}

async function downloadWhatsAppMedia(
  mediaId: string,
  ownerId: string,
): Promise<{ file: Buffer; contentType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf" }> {
  const ownerConfig = await getOwnerCredential(ownerId, "whatsapp");
  let accessToken = "";
  let phoneNumberId = "";
  if (ownerConfig) {
    try {
      const parsed: unknown = JSON.parse(ownerConfig);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "accessToken" in parsed &&
        typeof parsed.accessToken === "string" &&
        "phoneNumberId" in parsed &&
        typeof parsed.phoneNumberId === "string"
      ) {
        accessToken = parsed.accessToken.trim();
        phoneNumberId = parsed.phoneNumberId.trim();
      }
    } catch {
      throw new Error("The owner's WhatsApp credentials are invalid.");
    }
  }
  const apiVersion = process.env.WHATSAPP_GRAPH_API_VERSION?.trim() || "v23.0";
  if (!accessToken || !phoneNumberId || !/^v\d+\.\d+$/.test(apiVersion)) {
    throw new Error("WhatsApp media download is not configured.");
  }

  const metadataResponse = await fetch(
    `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(mediaId)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  const metadataFailure = await getMetaApiFailure(metadataResponse);
  if (metadataFailure) {
    logger.warn(
      { operation: "whatsapp_media_metadata", metaApiFailure: metadataFailure },
      "WhatsApp Graph API media lookup failed",
    );
    throw new Error("WhatsApp media metadata could not be retrieved.");
  }
  const metadata = (await metadataResponse.json()) as {
    url?: unknown;
    mime_type?: unknown;
  };
  const mediaUrl =
    typeof metadata.url === "string" ? new URL(metadata.url) : null;
  const contentType =
    typeof metadata.mime_type === "string"
      ? metadata.mime_type.split(";")[0]?.trim().toLowerCase()
      : "";
  if (
    !mediaUrl ||
    mediaUrl.protocol !== "https:" ||
    !["lookaside.fbsbx.com", "graph.facebook.com"].includes(mediaUrl.hostname) ||
    !ACCEPTED_MEDIA_TYPES.has(contentType)
  ) {
    throw new Error("WhatsApp sent an unsupported invoice file.");
  }

  const mediaResponse = await fetch(mediaUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(30_000),
  });
  const mediaFailure = await getMetaApiFailure(mediaResponse);
  if (mediaFailure) {
    logger.warn(
      { operation: "whatsapp_media_download", metaApiFailure: mediaFailure },
      "WhatsApp media download failed",
    );
    throw new Error("WhatsApp invoice media could not be downloaded.");
  }
  const declaredLength = Number(mediaResponse.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_MEDIA_BYTES) {
    throw new Error("WhatsApp invoice files must be under 5 MB.");
  }
  const file = Buffer.from(await mediaResponse.arrayBuffer());
  if (
    !file.length ||
    file.length > MAX_MEDIA_BYTES ||
    !isValidDocumentSignature(file, contentType)
  ) {
    throw new Error("WhatsApp sent an invalid or oversized invoice file.");
  }
  return { file, contentType };
}

async function claimMessage(messageId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [created] = await tx
      .insert(invoiceFollowupWhatsappWebhookEvents)
      .values({ messageId, status: "processing", createdAt: now, updatedAt: now })
      .onConflictDoNothing()
      .returning({ messageId: invoiceFollowupWhatsappWebhookEvents.messageId });
    if (created) {
      return true;
    }

    const [existing] = await tx
      .select()
      .from(invoiceFollowupWhatsappWebhookEvents)
      .where(eq(invoiceFollowupWhatsappWebhookEvents.messageId, messageId))
      .for("update");
    if (!existing || existing.status === "processed") {
      return false;
    }
    const stale =
      existing.status !== "processing" ||
      now.getTime() - existing.updatedAt.getTime() > EVENT_STALE_AFTER_MS;
    if (!stale) {
      return false;
    }
    await tx
      .update(invoiceFollowupWhatsappWebhookEvents)
      .set({ status: "processing", updatedAt: now })
      .where(eq(invoiceFollowupWhatsappWebhookEvents.messageId, messageId));
    return true;
  });
}

async function finishMessage(messageId: string, status: "processed" | "failed") {
  await db
    .update(invoiceFollowupWhatsappWebhookEvents)
    .set({ status, updatedAt: new Date() })
    .where(eq(invoiceFollowupWhatsappWebhookEvents.messageId, messageId));
}

async function pairOwner(sender: string, codeText: string): Promise<void> {
  const codeHash = digest(codeText);
  await db.transaction(async (tx) => {
    const [pairing] = await tx
      .select()
      .from(invoiceFollowupWhatsappPairingCodes)
      .where(eq(invoiceFollowupWhatsappPairingCodes.codeHash, codeHash))
      .for("update");
    if (!pairing || pairing.expiresAt.getTime() <= Date.now()) {
      return;
    }

    const [phoneOwner] = await tx
      .select()
      .from(invoiceFollowupWhatsappConnections)
      .where(eq(invoiceFollowupWhatsappConnections.phoneNumber, sender))
      .for("update");
    if (phoneOwner && phoneOwner.ownerId !== pairing.ownerId) {
      await tx
        .delete(invoiceFollowupWhatsappPairingCodes)
        .where(eq(invoiceFollowupWhatsappPairingCodes.id, pairing.id));
      return;
    }
    await tx
      .delete(invoiceFollowupWhatsappConnections)
      .where(eq(invoiceFollowupWhatsappConnections.ownerId, pairing.ownerId));
    await tx
      .insert(invoiceFollowupWhatsappConnections)
      .values({ ownerId: pairing.ownerId, phoneNumber: sender })
      .onConflictDoUpdate({
        target: invoiceFollowupWhatsappConnections.phoneNumber,
        set: { ownerId: pairing.ownerId, createdAt: new Date() },
      });
    await tx
      .delete(invoiceFollowupWhatsappPairingCodes)
      .where(eq(invoiceFollowupWhatsappPairingCodes.id, pairing.id));
  });
}

async function createDraft(
  message: WhatsAppMessage,
  ownerId: string,
  messageText: string,
  sieEnabled: boolean,
  apiKey: string | null,
): Promise<void> {
  const image = message.type === "image" ? message.image : undefined;
  const document = message.type === "document" ? message.document : undefined;
  const media = image ?? document;
  let fields: InvoiceExtractedFields;
  let sieInputText = messageText || media?.caption || "";
  let canUseSIE = sieEnabled && Boolean(apiKey);
  if (canUseSIE) {
    try {
      sieInputText = prepareInboundSIEMessage(sieInputText);
      const isPdf = document?.mime_type?.toLowerCase() === "application/pdf";
      const requestTags = media?.id
        ? [
            {
              modelId: isPdf ? "docling" : "zai-org/GLM-OCR",
              category: "ocr" as const,
            },
            {
              modelId: "urchade/gliner_multi-v2.1",
              category: "ocr" as const,
            },
          ]
        : [
            {
              modelId: "urchade/gliner_multi-v2.1",
              category: "ocr" as const,
            },
          ];
      canUseSIE = (await reserveSIECall(
        ownerId,
        requestTags.length,
        Date.now(),
        requestTags,
      )).allowed;
    } catch {
      logger.warn(
        { ownerId },
        "WhatsApp invoice intake skipped SIE due to message size or quota; preserving a manual-review draft",
      );
      canUseSIE = false;
    }
  }
  if (!canUseSIE || !apiKey) {
    fields = {
      customerName: null,
      customerPhone: null,
      invoiceNumber: null,
      supplierGstin: null,
      invoiceDate: null,
      dueDate: null,
      taxableAmount: null,
      gstAmount: null,
      totalAmount: null,
      sourceText:
        messageText ||
        media?.caption ||
        "Invoice media received through WhatsApp. SIE extraction is turned off; review and enter the invoice details manually.",
    };
  } else if (media?.id) {
    const { file, contentType } = await downloadWhatsAppMedia(media.id, ownerId);
    fields = await extractInvoiceDocumentWithSIE(
      file,
      contentType,
      sieInputText,
      undefined,
      apiKey ?? undefined,
      undefined,
      ownerId,
    );
  } else if (message.type === "text" && messageText.trim()) {
    fields = await extractInvoiceTextWithSIE(
      sieInputText,
      undefined,
      apiKey ?? undefined,
      undefined,
      ownerId,
    );
    fields.sourceText = messageText.slice(0, 12_000);
  } else {
    return;
  }

  await db.transaction(async (tx) => {
    await tx.insert(invoiceFollowupInvoices).values({
      ownerId,
      invoiceNumber: fields.invoiceNumber,
      supplierGstin: fields.supplierGstin,
      customerName: fields.customerName ?? "Needs review",
      customerPhone: fields.customerPhone,
      sourceChannel: "whatsapp",
      invoiceDate: fields.invoiceDate?.toISOString().slice(0, 10) ?? new Date().toISOString().slice(0, 10),
      dueDate: fields.dueDate?.toISOString().slice(0, 10) ?? null,
      taxableAmount: fields.taxableAmount,
      gstAmount: fields.gstAmount,
      totalAmount: fields.totalAmount,
      sourceText: fields.sourceText.slice(0, 12_000),
      whatsappOptIn: false,
      whatsappOptInAt: null,
    });
    await tx
      .update(invoiceFollowupWhatsappWebhookEvents)
      .set({ status: "processed", updatedAt: new Date() })
      .where(eq(invoiceFollowupWhatsappWebhookEvents.messageId, message.id!));
  });
}

async function recordWhatsAppMarketingOptOut(
  businessPhoneNumberId: string,
  customerPhone: string,
  messageId: string,
): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .insert(invoiceFollowupWhatsappMarketingOptOuts)
      .values({
        businessPhoneNumberId,
        customerPhone,
        optedOutAt: now,
        source: "inbound_whatsapp_stop",
        sourceMessageId: messageId,
      })
      .onConflictDoUpdate({
        target: [
          invoiceFollowupWhatsappMarketingOptOuts.businessPhoneNumberId,
          invoiceFollowupWhatsappMarketingOptOuts.customerPhone,
        ],
        set: {
          optedOutAt: now,
          source: "inbound_whatsapp_stop",
          sourceMessageId: messageId,
        },
      });
    await tx
      .update(invoiceFollowupInvoices)
      .set({
        whatsappMarketingOptIn: false,
        whatsappMarketingOptOutAt: now,
        whatsappMarketingOptOutSource: "inbound_whatsapp_stop",
        updatedAt: now,
      })
      .where(
        and(
          eq(invoiceFollowupInvoices.whatsappMarketingConsentPhone, customerPhone),
          eq(invoiceFollowupInvoices.whatsappMarketingOptIn, true),
        ),
      );
  });
}

async function handleMessage(
  message: WhatsAppMessage,
  businessPhoneNumberId: string,
): Promise<boolean> {
  const messageId = message.id?.trim();
  const sender = message.from
    ? normalizeWhatsAppPhoneNumber(message.from)
    : null;
  if (!messageId || !sender || !(await claimMessage(messageId))) {
    return false;
  }

  try {
    const messageText =
      message.type === "text" ? message.text?.body?.trim() ?? "" : "";
    const pairingMatch = /^LINK-[A-Z0-9]{16}$/i.exec(messageText);
    if (pairingMatch) {
      await pairOwner(sender, pairingMatch[0].toUpperCase());
      await finishMessage(messageId, "processed");
      return true;
    }

    if (
      message.type === "text" &&
      isWhatsAppMarketingStopMessage(messageText)
    ) {
      await recordWhatsAppMarketingOptOut(
        businessPhoneNumberId,
        sender,
        messageId,
      );
      await finishMessage(messageId, "processed");
      return true;
    }

    const managerMessageHandled =
      message.type === "text"
        ? await handleBusinessManagerWhatsAppMessage(
            sender,
            messageText,
            messageId,
          )
        : false;
    if (managerMessageHandled) {
      await finishMessage(messageId, "processed");
      return true;
    }

    const [connection] = await db
      .select()
      .from(invoiceFollowupWhatsappConnections)
      .where(eq(invoiceFollowupWhatsappConnections.phoneNumber, sender))
      .limit(1);
    if (!connection) {
      await finishMessage(messageId, "processed");
      return true;
    }

    const sieEnabled = await getSIEEnabled(connection.ownerId);
    const apiKey = await getOwnerCredential(connection.ownerId, "sie").catch(() => null);
    await createDraft(message, connection.ownerId, messageText, sieEnabled, apiKey);
    await finishMessage(messageId, "processed");
    return true;
  } catch (error) {
    await finishMessage(messageId, "failed");
    throw error;
  }
}

async function captureMetaSocialMessages(payload: unknown): Promise<number> {
  let captured = 0;
  for (const message of extractMetaSocialWebhookMessages(payload)) {
    const [connection] = await db
      .select({
        ownerId: metaSocialConnections.ownerId,
        businessAccountId: metaSocialConnections.businessAccountId,
      })
      .from(metaSocialConnections)
      .where(
        and(
          eq(metaSocialConnections.channel, message.channel),
          eq(
            metaSocialConnections.providerAccountId,
            message.providerAccountId,
          ),
          ...(message.businessAccountId
            ? [
                eq(
                  metaSocialConnections.businessAccountId,
                  message.businessAccountId,
                ),
              ]
            : []),
        ),
      )
      .limit(1);
    if (!connection) {
      continue;
    }
    const externalEventId = `${message.providerAccountId}:${message.eventId}`;
    if (externalEventId.length > 200) {
      continue;
    }
    let capturedMessage = false;
    if (message.channel === "whatsapp" && message.senderPhone) {
      const customerPhone = normalizeWhatsAppPhoneNumber(message.senderPhone);
      if (customerPhone) {
        const customerName =
          message.senderLabel
            ?.replace(/[\u0000-\u001f\u007f]/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 80) || null;
        const now = new Date();
        await db
          .insert(whatsappCustomerContacts)
          .values({
            ownerId: connection.ownerId,
            businessPhoneNumberId: message.providerAccountId,
            customerPhone,
            customerName,
            archivedAt: null,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [
              whatsappCustomerContacts.ownerId,
              whatsappCustomerContacts.businessPhoneNumberId,
              whatsappCustomerContacts.customerPhone,
            ],
            set: {
              ...(customerName ? { customerName } : {}),
              archivedAt: null,
              updatedAt: now,
            },
          });
        if (isWhatsAppMarketingStopMessage(message.messageText)) {
          await db
            .insert(invoiceFollowupWhatsappMarketingOptOuts)
            .values({
              businessPhoneNumberId: message.providerAccountId,
              customerPhone,
              source: "inbound_whatsapp_stop",
              sourceMessageId: message.eventId,
            })
            .onConflictDoNothing();
        }
        const [storedMessage] = await db
          .insert(whatsappCustomerMessages)
          .values({
            ownerId: connection.ownerId,
            businessPhoneNumberId: message.providerAccountId,
            customerPhone,
            customerName,
            direction: "inbound",
            body: message.messageText.slice(0, 12_000),
            providerMessageId: message.eventId,
            status: "received",
            statusAt: new Date(),
          })
          .onConflictDoNothing()
          .returning({ id: whatsappCustomerMessages.id });
        capturedMessage = Boolean(storedMessage);
      }
    }
    const [created] = await db
      .insert(socialInquiries)
      .values({
        ownerId: connection.ownerId,
        channel: message.channel,
        sourceMode: "meta",
        externalEventId,
        senderLabel: message.senderLabel?.slice(0, 200) ?? null,
        messageText: message.messageText,
      })
      .onConflictDoNothing()
      .returning({ id: socialInquiries.id });
    if (created || capturedMessage) {
      captured += 1;
    }
  }
  return captured;
}

router.get("/", (req, res): void => {
  const verifyToken = getMetaWebhookVerifyToken();
  if (!verifyToken) {
    res.status(503).send("WhatsApp webhook verification is not configured.");
    return;
  }
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode !== "subscribe" || typeof challenge !== "string") {
    res.status(400).json({ error: "Invalid WhatsApp webhook verification request." });
    return;
  }
  if (
    typeof token !== "string" ||
    !isWebhookVerifyTokenValid(token, verifyToken)
  ) {
    res.status(403).json({ error: "WhatsApp webhook verification failed." });
    return;
  }
  res.status(200).type("text/plain").send(challenge);
});

router.post("/", async (req: Request, res: Response): Promise<void> => {
  if (!Buffer.isBuffer(req.body)) {
    res.status(400).json({ error: "Expected an application/json webhook payload." });
    return;
  }
  const appSecret = getMetaAppSecret();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!appSecret) {
    res.status(503).json({ error: "WhatsApp webhook signature verification is not configured." });
    return;
  }
  if (!phoneNumberId) {
    res.status(503).json({ error: "WhatsApp webhook phone number ID is not configured." });
    return;
  }
  if (
    !isMetaWebhookSignatureValid(
      req.body,
      req.header("x-hub-signature-256"),
      appSecret,
    )
  ) {
    res.status(401).json({ error: "Invalid WhatsApp webhook signature." });
    return;
  }

  let payload: WebhookPayload | Record<string, unknown>;
  try {
    const decoded: unknown = JSON.parse(req.body.toString("utf8"));
    if (
      typeof decoded !== "object" ||
      decoded === null ||
      Array.isArray(decoded)
    ) {
      res.status(400).json({ error: "Invalid WhatsApp webhook JSON." });
      return;
    }
    const objectType = (decoded as { object?: unknown }).object;
    if (objectType === "whatsapp_business_account") {
      const parsed = ReceiveWhatsAppWebhookBody.safeParse(decoded);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid WhatsApp webhook JSON." });
        return;
      }
      payload = parsed.data as WebhookPayload;
    } else if (objectType === "instagram") {
      payload = decoded as Record<string, unknown>;
    } else {
      res.status(400).json({ error: "Invalid Meta webhook object." });
      return;
    }
  } catch {
    res.status(400).json({ error: "Invalid WhatsApp webhook JSON." });
    return;
  }

  const expectedPhoneNumberId = phoneNumberId;
  const messages =
    payload.object === "whatsapp_business_account" && expectedPhoneNumberId
      ? (((payload as WebhookPayload).entry ?? []).flatMap((entry) =>
          (entry.changes ?? [])
            .filter(
              (change) =>
                change.field === "messages" &&
                change.value?.metadata?.phone_number_id === expectedPhoneNumberId,
            )
            .flatMap((change) => change.value?.messages ?? []),
        ))
      : [];

  try {
    const statusEventsProcessed = expectedPhoneNumberId
      ? await processWhatsAppStatusPayload(payload, expectedPhoneNumberId)
      : 0;
    const customerInboxStatusEventsProcessed =
      await processWhatsAppCustomerInboxStatusPayload(payload);
    const socialMessagesProcessed = await captureMetaSocialMessages(payload);
    let messagesProcessed = 0;
    for (const message of messages) {
      if (
        expectedPhoneNumberId &&
        (await handleMessage(message, expectedPhoneNumberId))
      ) {
        messagesProcessed += 1;
      }
    }
    const result = ReceiveWhatsAppWebhookResponse.parse({
      ok: true,
      processed:
        statusEventsProcessed +
        customerInboxStatusEventsProcessed +
        socialMessagesProcessed +
        messagesProcessed,
    });
    req.log.info({ processed: result.processed }, "WhatsApp webhook accepted");
    res.json(result);
  } catch (error) {
    req.log.error(
      { errorType: error instanceof Error ? error.name : "UnknownError" },
      "WhatsApp message processing failed",
    );
    res.status(503).json({ error: "WhatsApp message processing failed; retry later." });
  }
});

export default router;
