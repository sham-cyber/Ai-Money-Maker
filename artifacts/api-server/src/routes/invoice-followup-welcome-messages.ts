import { getAuth } from "@clerk/express";
import { and, desc, eq, inArray } from "drizzle-orm";
import { Router, type RequestHandler, type Response } from "express";
import {
  CancelInvoiceFollowupWelcomeMessageParams,
  CancelInvoiceFollowupWelcomeMessageResponse,
  CreateInvoiceFollowupWelcomeMessageBody,
  CreateInvoiceFollowupWelcomeMessageResponse,
  GetInvoiceFollowupWelcomeMessageReadinessResponse,
  ListInvoiceFollowupWelcomeMessagesResponse,
} from "@workspace/api-zod";
import { db, invoiceFollowupWelcomeMessages } from "@workspace/db";
import {
  getWhatsAppWelcomeMessageReadiness,
  isWelcomeRecipientOptedOut,
} from "../services/invoice-followup-welcome-messages";
import { normalizeWhatsAppPhoneNumber } from "../services/invoice-followup-reminders";

const router = Router();
const MINIMUM_SCHEDULE_LEAD_MS = 30_000;

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to manage WhatsApp messages." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/invoice-followup/welcome-messages", requireUser);
router.use("/invoice-followup/welcome-message-readiness", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

router.get(
  "/invoice-followup/welcome-message-readiness",
  async (_req, res): Promise<void> => {
    res.json(
      GetInvoiceFollowupWelcomeMessageReadinessResponse.parse(
        await getWhatsAppWelcomeMessageReadiness(ownerIdFrom(res)),
      ),
    );
  },
);

router.get(
  "/invoice-followup/welcome-messages",
  async (_req, res): Promise<void> => {
    const items = await db
      .select()
      .from(invoiceFollowupWelcomeMessages)
      .where(eq(invoiceFollowupWelcomeMessages.ownerId, ownerIdFrom(res)))
      .orderBy(desc(invoiceFollowupWelcomeMessages.createdAt))
      .limit(100);
    res.json(
      ListInvoiceFollowupWelcomeMessagesResponse.parse({
        items,
        total: items.length,
      }),
    );
  },
);

router.post(
  "/invoice-followup/welcome-messages",
  async (req, res): Promise<void> => {
    const parsed = CreateInvoiceFollowupWelcomeMessageBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Check the contact, permission evidence, and schedule time.",
      });
      return;
    }

    const input = parsed.data;
    const recipientName = input.recipientName.trim();
    const consentEvidence = input.consentEvidence.trim();
    const recipientPhone = normalizeWhatsAppPhoneNumber(input.recipientPhone);
    if (!recipientName || recipientName.length > 120) {
      res.status(400).json({ error: "Enter a valid recipient name." });
      return;
    }
    if (!recipientPhone) {
      res.status(400).json({
        error: "Enter a valid WhatsApp number with its country code.",
      });
      return;
    }
    if (!input.consentConfirmed || consentEvidence.length < 8) {
      res.status(400).json({
        error:
          "Confirm the person opted in and record how they gave permission.",
      });
      return;
    }
    if (input.consentGrantedAt.getTime() > Date.now()) {
      res.status(400).json({
        error: "The permission date cannot be in the future.",
      });
      return;
    }
    if (input.scheduledAt.getTime() < Date.now() + MINIMUM_SCHEDULE_LEAD_MS) {
      res.status(400).json({
        error: "Choose a welcome time at least 30 seconds in the future.",
      });
      return;
    }

    const ownerId = ownerIdFrom(res);
    if (await isWelcomeRecipientOptedOut(ownerId, recipientPhone)) {
      res.status(409).json({
        error: "This recipient opted out. Do not schedule another WhatsApp message.",
      });
      return;
    }
    const readiness = await getWhatsAppWelcomeMessageReadiness(ownerId);
    const [created] = await db
      .insert(invoiceFollowupWelcomeMessages)
      .values({
        ownerId,
        recipientName,
        recipientPhone,
        consentGrantedAt: input.consentGrantedAt,
        consentEvidence,
        scheduledAt: input.scheduledAt,
        status: readiness.ready ? "scheduled" : "awaiting_setup",
      })
      .returning();

    res
      .status(201)
      .json(CreateInvoiceFollowupWelcomeMessageResponse.parse(created));
  },
);

router.post(
  "/invoice-followup/welcome-messages/:welcomeMessageId/cancel",
  async (req, res): Promise<void> => {
    const params = CancelInvoiceFollowupWelcomeMessageParams.safeParse(
      req.params,
    );
    if (!params.success) {
      res.status(400).json({ error: "Choose a valid welcome message." });
      return;
    }

    const [cancelled] = await db
      .update(invoiceFollowupWelcomeMessages)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(
        and(
          eq(invoiceFollowupWelcomeMessages.ownerId, ownerIdFrom(res)),
          eq(invoiceFollowupWelcomeMessages.id, params.data.welcomeMessageId),
          inArray(invoiceFollowupWelcomeMessages.status, [
            "scheduled",
            "awaiting_setup",
          ]),
        ),
      )
      .returning();

    if (!cancelled) {
      const [existing] = await db
        .select({ id: invoiceFollowupWelcomeMessages.id })
        .from(invoiceFollowupWelcomeMessages)
        .where(
          and(
            eq(invoiceFollowupWelcomeMessages.ownerId, ownerIdFrom(res)),
            eq(invoiceFollowupWelcomeMessages.id, params.data.welcomeMessageId),
          ),
        )
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: "Welcome message not found." });
        return;
      }
      res.status(409).json({
        error: "This welcome message is already being sent or is no longer cancellable.",
      });
      return;
    }

    res.json(CancelInvoiceFollowupWelcomeMessageResponse.parse(cancelled));
  },
);

export default router;
