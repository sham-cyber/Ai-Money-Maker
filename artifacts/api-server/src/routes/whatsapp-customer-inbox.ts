import { getAuth } from "@clerk/express";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { z } from "zod";
import {
  db,
  invoiceFollowupWelcomeMessages,
  invoiceFollowupWhatsappMarketingOptOuts,
  metaSocialConnections,
  whatsappCustomerCallTasks,
  whatsappCustomerContacts,
  whatsappCustomerMessages,
} from "@workspace/db";
import { getOwnerCredential } from "../services/owner-api-vault";
import { normalizeWhatsAppPhoneNumber } from "../services/invoice-followup-reminders";
import {
  customerReplyWordCount,
  checkOwnerWhatsAppConnection,
  isCustomerReplyWindowOpen,
  normalizeCustomerReply,
  parseOwnerWhatsAppCredentials,
  sendWhatsAppCustomerTextReply,
  WHATSAPP_CUSTOMER_REPLY_MAX_WORDS,
  WHATSAPP_CUSTOMER_REPLY_WINDOW_MS,
} from "../services/whatsapp-customer-inbox";

const router = Router();
const phoneIdSchema = z.string().regex(/^\d{6,30}$/);
const customerPhoneSchema = z.string().regex(/^\d{6,15}$/);
const sendBodySchema = z.object({
  businessPhoneNumberId: phoneIdSchema,
  customerPhone: customerPhoneSchema,
  requestId: z.string().uuid(),
  body: z.string().min(1).max(2_000),
});
const contactBodySchema = z.object({
  businessPhoneNumberId: phoneIdSchema,
  customerPhone: z.string().trim().min(6).max(32),
  customerName: z.string().max(120).nullable().optional(),
});
const contactIdSchema = z.coerce.number().int().positive();
const archiveBodySchema = z.object({ archived: z.boolean() });
const callTaskBodySchema = z.object({ scheduledAt: z.coerce.date() });
const callTaskIdSchema = z.coerce.number().int().positive();
const completeCallTaskSchema = z.object({
  outcome: z.string().trim().min(1).max(1_000),
});

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to open the WhatsApp inbox." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/whatsapp/customer-inbox", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

router.get(
  "/whatsapp/customer-inbox/status",
  async (_req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    res.setHeader("Cache-Control", "no-store");

    let rawCredentials: string | null;
    try {
      rawCredentials = await getOwnerCredential(ownerId, "whatsapp");
    } catch {
      res.json({ status: "unavailable" });
      return;
    }

    if (!rawCredentials) {
      res.json({ status: "not_configured" });
      return;
    }

    const credentials = parseOwnerWhatsAppCredentials(rawCredentials);
    if (!credentials) {
      res.json({ status: "invalid_credentials" });
      return;
    }

    const apiVersion =
      process.env.META_GRAPH_API_VERSION?.trim() || "v23.0";
    const status = await checkOwnerWhatsAppConnection({
      credentials,
      apiVersion,
    });
    res.json({ status });
  },
);

function isSameOrigin(req: Request): boolean {
  const origin = req.get("origin");
  if (!origin || !req.get("host")) return false;
  try {
    return new URL(origin).host === req.get("host");
  } catch {
    return false;
  }
}

function serializeMessage(
  message: typeof whatsappCustomerMessages.$inferSelect,
) {
  return {
    id: message.id,
    businessPhoneNumberId: message.businessPhoneNumberId,
    customerPhone: message.customerPhone,
    customerName: message.customerName,
    direction: message.direction,
    body: message.body,
    status: message.status,
    createdAt: message.createdAt.toISOString(),
    statusAt: message.statusAt?.toISOString() ?? null,
    errorCode: message.errorCode,
    errorSubcode: message.errorSubcode,
  };
}

function serializeContact(contact: typeof whatsappCustomerContacts.$inferSelect) {
  return {
    id: contact.id,
    businessPhoneNumberId: contact.businessPhoneNumberId,
    customerPhone: contact.customerPhone,
    customerName: contact.customerName,
    archivedAt: contact.archivedAt?.toISOString() ?? null,
    createdAt: contact.createdAt.toISOString(),
    updatedAt: contact.updatedAt.toISOString(),
  };
}

function serializeCallTask(
  task: typeof whatsappCustomerCallTasks.$inferSelect,
  contact: typeof whatsappCustomerContacts.$inferSelect,
) {
  return {
    id: task.id,
    contactId: contact.id,
    businessPhoneNumberId: contact.businessPhoneNumberId,
    customerPhone: contact.customerPhone,
    customerName: contact.customerName,
    scheduledAt: task.scheduledAt.toISOString(),
    status: task.status,
    completedAt: task.completedAt?.toISOString() ?? null,
    outcome: task.outcome,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

async function isOptedOut(
  businessPhoneNumberId: string,
  customerPhone: string,
): Promise<boolean> {
  const [optOut] = await db
    .select({ id: invoiceFollowupWhatsappMarketingOptOuts.id })
    .from(invoiceFollowupWhatsappMarketingOptOuts)
    .where(
      and(
        eq(
          invoiceFollowupWhatsappMarketingOptOuts.businessPhoneNumberId,
          businessPhoneNumberId,
        ),
        eq(invoiceFollowupWhatsappMarketingOptOuts.customerPhone, customerPhone),
      ),
    )
    .limit(1);
  return Boolean(optOut);
}

async function latestInboundAt(
  ownerId: string,
  businessPhoneNumberId: string,
  customerPhone: string,
): Promise<Date | null> {
  const [message] = await db
    .select({ createdAt: whatsappCustomerMessages.createdAt })
    .from(whatsappCustomerMessages)
    .where(
      and(
        eq(whatsappCustomerMessages.ownerId, ownerId),
        eq(whatsappCustomerMessages.businessPhoneNumberId, businessPhoneNumberId),
        eq(whatsappCustomerMessages.customerPhone, customerPhone),
        eq(whatsappCustomerMessages.direction, "inbound"),
      ),
    )
    .orderBy(desc(whatsappCustomerMessages.createdAt))
    .limit(1);
  return message?.createdAt ?? null;
}

router.get(
  "/whatsapp/customer-inbox/conversations",
  async (req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    const includeArchived = req.query.includeArchived === "true";
    const [rows, contacts, phoneNumbers] = await Promise.all([
      db
      .select()
      .from(whatsappCustomerMessages)
      .where(eq(whatsappCustomerMessages.ownerId, ownerId))
      .orderBy(desc(whatsappCustomerMessages.createdAt))
      .limit(2_000),
      db
        .select()
        .from(whatsappCustomerContacts)
        .where(eq(whatsappCustomerContacts.ownerId, ownerId)),
      db
        .select({
          id: metaSocialConnections.providerAccountId,
          label: metaSocialConnections.displayName,
        })
        .from(metaSocialConnections)
        .where(
          and(
            eq(metaSocialConnections.ownerId, ownerId),
            eq(metaSocialConnections.channel, "whatsapp"),
          ),
        ),
    ]);
    const grouped = new Map<
      string,
      {
        businessPhoneNumberId: string;
        customerPhone: string;
        customerName: string | null;
        latestMessage: (typeof rows)[number] | null;
        latestInboundAt: Date | null;
      }
    >();

    for (const message of rows) {
      const key = `${message.businessPhoneNumberId}:${message.customerPhone}`;
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, {
          businessPhoneNumberId: message.businessPhoneNumberId,
          customerPhone: message.customerPhone,
          customerName: message.customerName,
          latestMessage: message,
          latestInboundAt:
            message.direction === "inbound" ? message.createdAt : null,
        });
      } else if (
        message.direction === "inbound" &&
        (!existing.latestInboundAt ||
          message.createdAt > existing.latestInboundAt)
      ) {
        existing.latestInboundAt = message.createdAt;
        if (!existing.customerName && message.customerName) {
          existing.customerName = message.customerName;
        }
      }
    }

    const contactByConversation = new Map(
      contacts.map((contact) => [
        `${contact.businessPhoneNumberId}:${contact.customerPhone}`,
        contact,
      ]),
    );
    const conversationsByKey = new Map<
      string,
      {
        contactId: number | null;
        businessPhoneNumberId: string;
        customerPhone: string;
        customerName: string | null;
        archivedAt: Date | null;
        latestMessage: (typeof rows)[number] | null;
        latestInboundAt: Date | null;
        updatedAt: Date;
      }
    >();
    for (const [key, messageConversation] of grouped) {
      const contact = contactByConversation.get(key);
      if (contact?.archivedAt && !includeArchived) continue;
      conversationsByKey.set(key, {
        contactId: contact?.id ?? null,
        businessPhoneNumberId: messageConversation.businessPhoneNumberId,
        customerPhone: messageConversation.customerPhone,
        customerName: contact?.customerName ?? messageConversation.customerName,
        archivedAt: contact?.archivedAt ?? null,
        latestMessage: messageConversation.latestMessage,
        latestInboundAt: messageConversation.latestInboundAt,
        updatedAt: contact?.updatedAt ?? messageConversation.latestMessage?.createdAt ?? new Date(0),
      });
    }
    for (const contact of contacts) {
      if (contact.archivedAt && !includeArchived) continue;
      const key = `${contact.businessPhoneNumberId}:${contact.customerPhone}`;
      const messageConversation = grouped.get(key);
      conversationsByKey.set(key, {
        contactId: contact.id,
        businessPhoneNumberId: contact.businessPhoneNumberId,
        customerPhone: contact.customerPhone,
        customerName: contact.customerName ?? messageConversation?.customerName ?? null,
        archivedAt: contact.archivedAt,
        latestMessage: messageConversation?.latestMessage ?? null,
        latestInboundAt: messageConversation?.latestInboundAt ?? null,
        updatedAt: contact.updatedAt,
      });
    }

    const now = new Date();
    const conversations = await Promise.all(
      [...conversationsByKey.values()]
        .sort((a, b) => {
          const aAt = a.latestMessage?.createdAt ?? a.updatedAt;
          const bAt = b.latestMessage?.createdAt ?? b.updatedAt;
          return bAt.getTime() - aAt.getTime();
        })
        .map(async (conversation) => {
        const optedOut = await isOptedOut(
          conversation.businessPhoneNumberId,
          conversation.customerPhone,
        );
        const replyWindowOpen = isCustomerReplyWindowOpen(
          conversation.latestInboundAt,
          now,
        );
        return {
          contactId: conversation.contactId,
          businessPhoneNumberId: conversation.businessPhoneNumberId,
          customerPhone: conversation.customerPhone,
          customerName: conversation.customerName,
          archivedAt: conversation.archivedAt?.toISOString() ?? null,
          latestMessage: conversation.latestMessage
            ? serializeMessage(conversation.latestMessage)
            : null,
          latestInboundAt: conversation.latestInboundAt?.toISOString() ?? null,
          replyWindowExpiresAt: conversation.latestInboundAt
            ? new Date(
                conversation.latestInboundAt.getTime() +
                  WHATSAPP_CUSTOMER_REPLY_WINDOW_MS,
              ).toISOString()
            : null,
          replyAllowed: replyWindowOpen && !optedOut,
          optedOut,
        };
      }),
    );

    res.json({
      conversations,
      businessPhoneNumbers: phoneNumbers,
      messageLimitWords: WHATSAPP_CUSTOMER_REPLY_MAX_WORDS,
      note: "Replies are manual and limited to customer-initiated 24-hour sessions.",
    });
  },
);

router.post(
  "/whatsapp/customer-inbox/contacts",
  async (req, res): Promise<void> => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ error: "This request origin is not allowed." });
      return;
    }
    const parsed = contactBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid name, number, and Meta line." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const { businessPhoneNumberId } = parsed.data;
    const customerPhone = normalizeWhatsAppPhoneNumber(parsed.data.customerPhone);
    if (!customerPhone) {
      res.status(400).json({ error: "Enter a valid international phone number." });
      return;
    }
    const [connection] = await db
      .select({ id: metaSocialConnections.id })
      .from(metaSocialConnections)
      .where(
        and(
          eq(metaSocialConnections.ownerId, ownerId),
          eq(metaSocialConnections.channel, "whatsapp"),
          eq(metaSocialConnections.providerAccountId, businessPhoneNumberId),
        ),
      )
      .limit(1);
    if (!connection) {
      res.status(409).json({ error: "Connect this WhatsApp business number first." });
      return;
    }
    const customerName = parsed.data.customerName
      ?.replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || null;
    const now = new Date();
    const [contact] = await db
      .insert(whatsappCustomerContacts)
      .values({
        ownerId,
        businessPhoneNumberId,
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
        set: { customerName, archivedAt: null, updatedAt: now },
      })
      .returning();
    res.status(201).json({ contact: serializeContact(contact) });
  },
);

router.patch(
  "/whatsapp/customer-inbox/contacts/:contactId",
  async (req, res): Promise<void> => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ error: "This request origin is not allowed." });
      return;
    }
    const contactId = contactIdSchema.safeParse(req.params.contactId);
    const body = archiveBodySchema.safeParse(req.body);
    if (!contactId.success || !body.success) {
      res.status(400).json({ error: "Choose a valid contact action." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const now = new Date();
    const [contact] = await db
      .update(whatsappCustomerContacts)
      .set({
        archivedAt: body.data.archived ? now : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(whatsappCustomerContacts.ownerId, ownerId),
          eq(whatsappCustomerContacts.id, contactId.data),
        ),
      )
      .returning();
    if (!contact) {
      res.status(404).json({ error: "Customer contact not found." });
      return;
    }
    res.json({ contact: serializeContact(contact) });
  },
);

router.delete(
  "/whatsapp/customer-inbox/contacts/:contactId",
  async (req, res): Promise<void> => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ error: "This request origin is not allowed." });
      return;
    }
    const contactId = contactIdSchema.safeParse(req.params.contactId);
    if (!contactId.success) {
      res.status(400).json({ error: "Choose a valid customer contact." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const [contact] = await db
      .select()
      .from(whatsappCustomerContacts)
      .where(
        and(
          eq(whatsappCustomerContacts.ownerId, ownerId),
          eq(whatsappCustomerContacts.id, contactId.data),
        ),
      )
      .limit(1);
    if (!contact) {
      res.status(404).json({ error: "Customer contact not found." });
      return;
    }
    await db.transaction(async (tx) => {
      await tx
        .delete(whatsappCustomerMessages)
        .where(
          and(
            eq(whatsappCustomerMessages.ownerId, ownerId),
            eq(
              whatsappCustomerMessages.businessPhoneNumberId,
              contact.businessPhoneNumberId,
            ),
            eq(whatsappCustomerMessages.customerPhone, contact.customerPhone),
          ),
        );
      await tx
        .update(invoiceFollowupWelcomeMessages)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(
          and(
            eq(invoiceFollowupWelcomeMessages.ownerId, ownerId),
            eq(
              invoiceFollowupWelcomeMessages.recipientPhone,
              contact.customerPhone,
            ),
            inArray(invoiceFollowupWelcomeMessages.status, [
              "scheduled",
              "awaiting_setup",
            ]),
          ),
        );
      await tx
        .delete(whatsappCustomerContacts)
        .where(
          and(
            eq(whatsappCustomerContacts.ownerId, ownerId),
            eq(whatsappCustomerContacts.id, contactId.data),
          ),
        );
    });
    res.json({ deleted: true, optOutBlockPreserved: true });
  },
);

router.get(
  "/whatsapp/customer-inbox/call-tasks",
  async (_req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    const rows = await db
      .select({ task: whatsappCustomerCallTasks, contact: whatsappCustomerContacts })
      .from(whatsappCustomerCallTasks)
      .innerJoin(
        whatsappCustomerContacts,
        eq(whatsappCustomerCallTasks.contactId, whatsappCustomerContacts.id),
      )
      .where(
        and(
          eq(whatsappCustomerCallTasks.ownerId, ownerId),
          eq(whatsappCustomerContacts.ownerId, ownerId),
        ),
      )
      .orderBy(desc(whatsappCustomerCallTasks.scheduledAt))
      .limit(100);
    res.json({
      items: rows.map(({ task, contact }) => serializeCallTask(task, contact)),
      total: rows.length,
    });
  },
);

router.post(
  "/whatsapp/customer-inbox/contacts/:contactId/call-tasks",
  async (req, res): Promise<void> => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ error: "This request origin is not allowed." });
      return;
    }
    const contactId = contactIdSchema.safeParse(req.params.contactId);
    const body = callTaskBodySchema.safeParse(req.body);
    if (!contactId.success || !body.success) {
      res.status(400).json({ error: "Choose a customer and a valid call time." });
      return;
    }
    if (body.data.scheduledAt.getTime() < Date.now() + 30_000) {
      res.status(400).json({ error: "Choose a call time at least 30 seconds ahead." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const [contact] = await db
      .select()
      .from(whatsappCustomerContacts)
      .where(
        and(
          eq(whatsappCustomerContacts.ownerId, ownerId),
          eq(whatsappCustomerContacts.id, contactId.data),
        ),
      )
      .limit(1);
    if (!contact || contact.archivedAt) {
      res.status(404).json({ error: "Active customer contact not found." });
      return;
    }
    const [task] = await db
      .insert(whatsappCustomerCallTasks)
      .values({
        ownerId,
        contactId: contact.id,
        scheduledAt: body.data.scheduledAt,
      })
      .returning();
    res.status(201).json({ task: serializeCallTask(task, contact) });
  },
);

router.post(
  "/whatsapp/customer-inbox/call-tasks/:taskId/cancel",
  async (req, res): Promise<void> => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ error: "This request origin is not allowed." });
      return;
    }
    const taskId = callTaskIdSchema.safeParse(req.params.taskId);
    if (!taskId.success) {
      res.status(400).json({ error: "Choose a valid call task." });
      return;
    }
    const [task] = await db
      .update(whatsappCustomerCallTasks)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(
        and(
          eq(whatsappCustomerCallTasks.ownerId, ownerIdFrom(res)),
          eq(whatsappCustomerCallTasks.id, taskId.data),
          eq(whatsappCustomerCallTasks.status, "scheduled"),
        ),
      )
      .returning();
    if (!task) {
      res.status(404).json({ error: "Open customer call task not found." });
      return;
    }
    const [contact] = await db
      .select()
      .from(whatsappCustomerContacts)
      .where(
        and(
          eq(whatsappCustomerContacts.ownerId, ownerIdFrom(res)),
          eq(whatsappCustomerContacts.id, task.contactId),
        ),
      )
      .limit(1);
    if (!contact) {
      res.status(404).json({ error: "Customer contact not found." });
      return;
    }
    res.json({ task: serializeCallTask(task, contact) });
  },
);

router.post(
  "/whatsapp/customer-inbox/call-tasks/:taskId/complete",
  async (req, res): Promise<void> => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ error: "This request origin is not allowed." });
      return;
    }
    const taskId = callTaskIdSchema.safeParse(req.params.taskId);
    const body = completeCallTaskSchema.safeParse(req.body);
    if (!taskId.success || !body.success) {
      res.status(400).json({ error: "Add a short outcome for the call." });
      return;
    }
    const [task] = await db
      .update(whatsappCustomerCallTasks)
      .set({
        status: "completed",
        completedAt: new Date(),
        outcome: body.data.outcome,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(whatsappCustomerCallTasks.ownerId, ownerIdFrom(res)),
          eq(whatsappCustomerCallTasks.id, taskId.data),
          eq(whatsappCustomerCallTasks.status, "scheduled"),
        ),
      )
      .returning();
    if (!task) {
      res.status(404).json({ error: "Open customer call task not found." });
      return;
    }
    const [contact] = await db
      .select()
      .from(whatsappCustomerContacts)
      .where(
        and(
          eq(whatsappCustomerContacts.ownerId, ownerIdFrom(res)),
          eq(whatsappCustomerContacts.id, task.contactId),
        ),
      )
      .limit(1);
    if (!contact) {
      res.status(404).json({ error: "Customer contact not found." });
      return;
    }
    res.json({ task: serializeCallTask(task, contact) });
  },
);

router.get(
  "/whatsapp/customer-inbox/messages",
  async (req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    const businessPhoneNumberId = phoneIdSchema.safeParse(
      req.query.businessPhoneNumberId,
    );
    const customerPhone = customerPhoneSchema.safeParse(req.query.customerPhone);
    if (!businessPhoneNumberId.success || !customerPhone.success) {
      res.status(400).json({ error: "Choose a valid WhatsApp conversation." });
      return;
    }
    const rows = await db
      .select()
      .from(whatsappCustomerMessages)
      .where(
        and(
          eq(whatsappCustomerMessages.ownerId, ownerId),
          eq(
            whatsappCustomerMessages.businessPhoneNumberId,
            businessPhoneNumberId.data,
          ),
          eq(whatsappCustomerMessages.customerPhone, customerPhone.data),
        ),
      )
      .orderBy(desc(whatsappCustomerMessages.createdAt))
      .limit(100);
    res.json({ messages: rows.reverse().map(serializeMessage) });
  },
);

router.post(
  "/whatsapp/customer-inbox/messages",
  async (req, res): Promise<void> => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ error: "This request origin is not allowed." });
      return;
    }
    const parsed = sendBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid message and recipient." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const businessPhoneNumberId = parsed.data.businessPhoneNumberId;
    const customerPhone = parsed.data.customerPhone;
    const requestId = parsed.data.requestId;
    const body = normalizeCustomerReply(parsed.data.body);
    if (!body) {
      res.status(400).json({ error: "Enter a message before sending." });
      return;
    }
    const wordCount = customerReplyWordCount(body);
    if (wordCount > WHATSAPP_CUSTOMER_REPLY_MAX_WORDS) {
      res.status(400).json({
        error: `Keep WhatsApp replies to ${WHATSAPP_CUSTOMER_REPLY_MAX_WORDS} words or fewer.`,
      });
      return;
    }

    const [existingRequest] = await db
      .select()
      .from(whatsappCustomerMessages)
      .where(
        and(
          eq(whatsappCustomerMessages.ownerId, ownerId),
          eq(whatsappCustomerMessages.requestId, requestId),
        ),
      )
      .limit(1);
    if (existingRequest) {
      if (
        existingRequest.businessPhoneNumberId !== businessPhoneNumberId ||
        existingRequest.customerPhone !== customerPhone ||
        existingRequest.body !== body
      ) {
        res.status(409).json({ error: "This request ID was already used." });
        return;
      }
      res
        .status(existingRequest.status === "sending" ? 202 : 200)
        .json({ message: serializeMessage(existingRequest) });
      return;
    }

    const [connection] = await db
      .select({ id: metaSocialConnections.id })
      .from(metaSocialConnections)
      .where(
        and(
          eq(metaSocialConnections.ownerId, ownerId),
          eq(metaSocialConnections.channel, "whatsapp"),
          eq(metaSocialConnections.providerAccountId, businessPhoneNumberId),
        ),
      )
      .limit(1);
    if (!connection) {
      res.status(409).json({
        error: "Connect this WhatsApp business number in Meta settings first.",
      });
      return;
    }

    const inboundAt = await latestInboundAt(
      ownerId,
      businessPhoneNumberId,
      customerPhone,
    );
    if (!isCustomerReplyWindowOpen(inboundAt)) {
      res.status(409).json({
        error:
          "The customer-initiated 24-hour window is closed. Use an approved template flow instead.",
      });
      return;
    }
    if (await isOptedOut(businessPhoneNumberId, customerPhone)) {
      res.status(409).json({
        error: "This customer opted out. Do not send WhatsApp messages.",
      });
      return;
    }

    let rawCredentials: string | null;
    try {
      rawCredentials = await getOwnerCredential(ownerId, "whatsapp");
    } catch {
      res.status(503).json({
        error: "WhatsApp credentials are unavailable. Check Owner API settings.",
      });
      return;
    }
    const credentials = parseOwnerWhatsAppCredentials(rawCredentials);
    if (!credentials) {
      res.status(503).json({
        error: "Save the Meta access token and phone-number ID in Owner API settings.",
      });
      return;
    }
    if (credentials.phoneNumberId !== businessPhoneNumberId) {
      res.status(409).json({
        error:
          "The saved WhatsApp phone-number ID does not match this conversation.",
      });
      return;
    }

    const [pending] = await db
      .insert(whatsappCustomerMessages)
      .values({
        ownerId,
        businessPhoneNumberId,
        customerPhone,
        direction: "outbound",
        body,
        requestId,
        status: "sending",
        statusAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();
    if (!pending) {
      const [racedRequest] = await db
        .select()
        .from(whatsappCustomerMessages)
        .where(
          and(
            eq(whatsappCustomerMessages.ownerId, ownerId),
            eq(whatsappCustomerMessages.requestId, requestId),
          ),
        )
        .limit(1);
      if (
        !racedRequest ||
        racedRequest.businessPhoneNumberId !== businessPhoneNumberId ||
        racedRequest.customerPhone !== customerPhone ||
        racedRequest.body !== body
      ) {
        res.status(409).json({ error: "This request ID was already used." });
        return;
      }
      res
        .status(racedRequest.status === "sending" ? 202 : 200)
        .json({ message: serializeMessage(racedRequest) });
      return;
    }

    const apiVersion =
      process.env.WHATSAPP_GRAPH_API_VERSION?.trim() || "v23.0";
    if (!/^v\d+\.\d+$/.test(apiVersion)) {
      await db
        .update(whatsappCustomerMessages)
        .set({ status: "failed", statusAt: new Date() })
        .where(eq(whatsappCustomerMessages.id, pending.id));
      res.status(503).json({ error: "WhatsApp API version is not configured." });
      return;
    }

    try {
      const result = await sendWhatsAppCustomerTextReply({
        credentials,
        customerPhone,
        body,
        apiVersion,
      });
      if (!result.accepted) {
        const failure = result.failure;
        await db
          .update(whatsappCustomerMessages)
          .set({
            status: "failed",
            statusAt: new Date(),
            errorCode: failure?.code ?? null,
            errorSubcode: failure?.errorSubcode ?? null,
          })
          .where(eq(whatsappCustomerMessages.id, pending.id));
        if (failure) {
          req.log.warn(
            {
              httpStatus: failure.httpStatus,
              providerCode: failure.code,
              providerSubcode: failure.errorSubcode,
              providerType: failure.errorType,
              traceId: failure.fbtraceId,
            },
            "Meta rejected a WhatsApp customer reply",
          );
        }
        res.status(502).json({
          error: failure
            ? "Meta rejected the reply. Check the provider code before trying again."
            : "Meta did not confirm delivery. Check the conversation before trying again.",
          diagnostic: failure
            ? {
                httpStatus: failure.httpStatus,
                providerCode: failure.code,
                providerSubcode: failure.errorSubcode,
                providerType: failure.errorType,
                traceId: failure.fbtraceId,
              }
            : undefined,
        });
        return;
      }

      const [saved] = await db
        .update(whatsappCustomerMessages)
        .set({
          providerMessageId: result.providerMessageId,
          status: "sent",
          statusAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(whatsappCustomerMessages.id, pending.id))
        .returning();
      res.status(201).json({
        message: saved ? serializeMessage(saved) : serializeMessage(pending),
      });
    } catch (error) {
      await db
        .update(whatsappCustomerMessages)
        .set({
          status: "uncertain",
          statusAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(whatsappCustomerMessages.id, pending.id))
        .catch(() => undefined);
      req.log.warn(
        { errorType: error instanceof Error ? error.name : "UnknownError" },
        "WhatsApp customer reply delivery is uncertain; automatic retry was skipped",
      );
      res.status(502).json({
        error:
          "Delivery is unconfirmed. Check this conversation before making another send attempt.",
      });
    }
  },
);

export default router;
