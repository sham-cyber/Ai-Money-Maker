import { getAuth } from "@clerk/express";
import { and, desc, eq } from "drizzle-orm";
import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import {
  CreateOwnerInboxMessageBody,
  OwnerInboxContactKey,
  OwnerInboxMessagesResponse,
  RequestOwnerInboxAttachmentUploadBody,
  RequestOwnerInboxAttachmentUploadResponse,
} from "@workspace/api-zod";
import {
  businessManagers,
  db,
  ownerInboxMessages,
  type OwnerInboxAttachment,
} from "@workspace/db";
import { ObjectNotFoundError, ObjectStorageService } from "../lib/objectStorage";
import {
  isOwnerInboxAttachmentPath,
  hasOwnerInboxFileSignature,
  normalizeOwnerInboxBody,
  OWNER_INBOX_CONTENT_TYPES,
  OWNER_INBOX_MAX_FILE_BYTES,
  OWNER_INBOX_MAX_WORDS,
  ownerInboxOwnerScope,
  ownerInboxWordCount,
  safeOwnerInboxFileName,
} from "../services/owner-inbox";

const router = Router();
const objectStorage = new ObjectStorageService();

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to open your private inbox." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/business/inbox", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

function isSameOrigin(req: Request): boolean {
  const origin = req.get("origin");
  if (!origin || !req.get("host")) return false;
  try {
    return new URL(origin).host === req.get("host");
  } catch {
    return false;
  }
}

async function verifyContact(ownerId: string, contactKey: string): Promise<boolean> {
  const parsed = OwnerInboxContactKey.safeParse(contactKey);
  if (!parsed.success) return false;
  if (!contactKey.startsWith("manager:")) return true;
  const managerId = Number(contactKey.slice("manager:".length));
  if (!Number.isSafeInteger(managerId) || managerId < 1) return false;
  const [manager] = await db
    .select({ id: businessManagers.id })
    .from(businessManagers)
    .where(and(
      eq(businessManagers.ownerId, ownerId),
      eq(businessManagers.id, managerId),
    ))
    .limit(1);
  return Boolean(manager);
}

function serializeMessage(message: typeof ownerInboxMessages.$inferSelect) {
  return {
    id: message.id,
    contactKey: message.contactKey,
    sender: "owner" as const,
    body: message.body,
    attachment: message.attachment,
    deliveryState: "saved_in_app" as const,
    createdAt: message.createdAt.toISOString(),
  };
}

router.get(
  "/business/inbox/messages",
  async (req: Request, res: Response) => {
    const ownerId = ownerIdFrom(res);
    const contactKey =
      typeof req.query.contactKey === "string" ? req.query.contactKey : "";
    if (!(await verifyContact(ownerId, contactKey))) {
      res.status(404).json({ error: "Inbox conversation not found." });
      return;
    }
    const rows = await db
      .select()
      .from(ownerInboxMessages)
      .where(and(
        eq(ownerInboxMessages.ownerId, ownerId),
        eq(ownerInboxMessages.contactKey, contactKey),
      ))
      .orderBy(desc(ownerInboxMessages.createdAt), desc(ownerInboxMessages.id))
      .limit(100);
    res.json(OwnerInboxMessagesResponse.parse(rows.reverse().map(serializeMessage)));
  },
);

router.post(
  "/business/inbox/attachments/request-url",
  async (req: Request, res: Response) => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ error: "Request the private upload from the signed-in Main app." });
      return;
    }
    const parsed = RequestOwnerInboxAttachmentUploadBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Choose a JPEG, PNG, WebP, or PDF file under 5 MB." });
      return;
    }
    if (!OWNER_INBOX_CONTENT_TYPES.has(parsed.data.contentType)) {
      res.status(415).json({ error: "This file type is not supported." });
      return;
    }
    if (parsed.data.fileSizeBytes > OWNER_INBOX_MAX_FILE_BYTES) {
      res.status(413).json({ error: "Inbox attachments must be 5 MB or smaller." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    try {
      const prefix = `owner-inbox/${ownerInboxOwnerScope(ownerId)}`;
      const uploadURL = await objectStorage.getObjectEntityUploadURL(prefix);
      res.json(RequestOwnerInboxAttachmentUploadResponse.parse({
        uploadURL,
        objectPath: objectStorage.normalizeObjectEntityPath(uploadURL),
      }));
    } catch (error) {
      req.log.error({ err: error }, "Could not create private inbox upload URL");
      res.status(503).json({
        error: "Private file storage is unavailable. The attachment was not saved.",
      });
    }
  },
);

router.post(
  "/business/inbox/messages",
  async (req: Request, res: Response) => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ error: "Save messages from the signed-in Main app." });
      return;
    }
    const parsed = CreateOwnerInboxMessageBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Add a message or attach a file.",
      });
      return;
    }
    const ownerId = ownerIdFrom(res);
    if (!(await verifyContact(ownerId, parsed.data.contactKey))) {
      res.status(404).json({ error: "Inbox conversation not found." });
      return;
    }
    const body = normalizeOwnerInboxBody(parsed.data.body);
    if (ownerInboxWordCount(body) > OWNER_INBOX_MAX_WORDS) {
      res.status(400).json({ error: "Keep each inbox message to 30 words or fewer." });
      return;
    }
    let attachment: OwnerInboxAttachment | null = null;
    if (parsed.data.attachment) {
      const submitted = {
        ...parsed.data.attachment,
        fileName: safeOwnerInboxFileName(parsed.data.attachment.fileName),
      };
      if (!submitted.fileName) {
        res.status(400).json({ error: "Enter a valid attachment file name." });
        return;
      }
      if (!isOwnerInboxAttachmentPath(submitted.objectPath, ownerId)) {
        res.status(403).json({ error: "This attachment does not belong to your account." });
        return;
      }
      try {
        const file = await objectStorage.getObjectEntityFile(submitted.objectPath);
        const [metadata] = await file.getMetadata();
        const actualSize = Number(metadata.size ?? 0);
        if (
          actualSize <= 0 ||
          actualSize > OWNER_INBOX_MAX_FILE_BYTES ||
          actualSize !== submitted.fileSizeBytes
        ) {
          await objectStorage.deleteObjectEntity(submitted.objectPath).catch(() => undefined);
          res.status(actualSize > OWNER_INBOX_MAX_FILE_BYTES ? 413 : 400).json({
            error: "The uploaded file size does not match the attachment details.",
          });
          return;
        }
        if (metadata.contentType !== submitted.contentType) {
          await objectStorage.deleteObjectEntity(submitted.objectPath).catch(() => undefined);
          res.status(415).json({ error: "The uploaded file type does not match." });
          return;
        }
        const [bytes] = await file.download();
        if (
          bytes.length !== actualSize ||
          !hasOwnerInboxFileSignature(submitted.contentType, bytes)
        ) {
          await objectStorage.deleteObjectEntity(submitted.objectPath).catch(() => undefined);
          res.status(415).json({ error: "The uploaded file contents do not match its file type." });
          return;
        }
      } catch (error) {
        if (error instanceof ObjectNotFoundError) {
          res.status(400).json({ error: "Upload the attachment before sending it." });
          return;
        }
        req.log.error({ err: error }, "Could not verify a private inbox attachment");
        res.status(503).json({ error: "The attachment could not be verified." });
        return;
      }
      attachment = submitted;
    }

    let created: typeof ownerInboxMessages.$inferSelect | undefined;
    try {
      [created] = await db
        .insert(ownerInboxMessages)
        .values({
          ownerId,
          contactKey: parsed.data.contactKey,
          body,
          attachment,
        })
        .returning();
    } catch (error) {
      if (attachment) {
        await objectStorage.deleteObjectEntity(attachment.objectPath).catch(() => undefined);
      }
      req.log.error({ err: error }, "Could not save an owner inbox message");
      res.status(500).json({ error: "The message could not be saved." });
      return;
    }
    if (!created) {
      if (attachment) {
        await objectStorage.deleteObjectEntity(attachment.objectPath).catch(() => undefined);
      }
      res.status(500).json({ error: "The message could not be saved." });
      return;
    }
    res.status(201).json(serializeMessage(created));
  },
);

router.get(
  "/business/inbox/attachments/:messageId",
  async (req: Request, res: Response) => {
    const ownerId = ownerIdFrom(res);
    const messageId = Number(req.params.messageId);
    if (!Number.isSafeInteger(messageId) || messageId < 1) {
      res.status(404).json({ error: "Attachment not found." });
      return;
    }
    const [message] = await db
      .select({
        attachment: ownerInboxMessages.attachment,
      })
      .from(ownerInboxMessages)
      .where(and(
        eq(ownerInboxMessages.ownerId, ownerId),
        eq(ownerInboxMessages.id, messageId),
      ))
      .limit(1);
    const attachment = message?.attachment as OwnerInboxAttachment | null | undefined;
    if (
      !attachment ||
      !isOwnerInboxAttachmentPath(attachment.objectPath, ownerId)
    ) {
      res.status(404).json({ error: "Attachment not found." });
      return;
    }
    try {
      const file = await objectStorage.getObjectEntityFile(attachment.objectPath);
      const [metadata] = await file.getMetadata();
      const actualSize = Number(metadata.size ?? 0);
      if (
        actualSize <= 0 ||
        actualSize > OWNER_INBOX_MAX_FILE_BYTES ||
        actualSize !== attachment.fileSizeBytes ||
        metadata.contentType !== attachment.contentType
      ) {
        res.status(404).json({ error: "Attachment details could not be verified." });
        return;
      }
      const [bytes] = await file.download();
      if (
        bytes.length !== actualSize ||
        !hasOwnerInboxFileSignature(attachment.contentType, bytes)
      ) {
        res.status(404).json({ error: "Attachment contents could not be verified." });
        return;
      }
      res.setHeader("Content-Type", attachment.contentType);
      res.setHeader(
        "Content-Disposition",
        `inline; filename="${safeOwnerInboxFileName(attachment.fileName)}"`,
      );
      res.setHeader("Cache-Control", "private, no-store");
      file.createReadStream().on("error", (error) => {
        req.log.error({ err: error }, "Could not stream a private inbox attachment");
        if (!res.headersSent) res.status(500).end();
        else res.end();
      }).pipe(res);
    } catch (error) {
      if (error instanceof ObjectNotFoundError) {
        res.status(404).json({ error: "Attachment not found." });
        return;
      }
      req.log.error({ err: error }, "Could not open a private inbox attachment");
      res.status(503).json({ error: "The attachment could not be opened." });
    }
  },
);

export default router;
