import { getAuth } from "@clerk/express";
import { and, asc, eq } from "drizzle-orm";
import { Router, type RequestHandler, type Response } from "express";
import {
  ApproveInvoiceFollowupCallParams,
  ApproveInvoiceFollowupCallResponse,
  CancelInvoiceFollowupCallParams,
  CancelInvoiceFollowupCallResponse,
  CompleteInvoiceFollowupCallBody,
  CompleteInvoiceFollowupCallParams,
  CompleteInvoiceFollowupCallResponse,
  CreateInvoiceFollowupCallBody,
  CreateInvoiceFollowupCallResponse,
  GetInvoiceFollowupCallReadinessResponse,
  ListInvoiceFollowupCallsResponse,
} from "@workspace/api-zod";
import {
  db,
  invoiceFollowupCalls,
  invoiceFollowupInvoices,
} from "@workspace/db";
import { normalizeWhatsAppPhoneNumber } from "../services/invoice-followup-reminders";

const router = Router();
const TEMPORARY_PERMISSION_MS = 7 * 24 * 60 * 60 * 1000;
const MINIMUM_SCHEDULE_LEAD_MS = 30_000;

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to manage call follow-ups." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/invoice-followup/calls", requireUser);
router.use("/invoice-followup/call-readiness", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

async function findOwnerCall(ownerId: string, callId: number) {
  const [call] = await db
    .select()
    .from(invoiceFollowupCalls)
    .where(
      and(
        eq(invoiceFollowupCalls.ownerId, ownerId),
        eq(invoiceFollowupCalls.id, callId),
      ),
    )
    .limit(1);
  return call;
}

router.get(
  "/invoice-followup/call-readiness",
  async (_req, res): Promise<void> => {
    // The app does not currently create live-call adapters. Keep each gate
    // explicitly false until that adapter is wired and reports its readiness.
    const readiness = {
      metaConfigured: false,
      mediaConfigured: false,
      voiceConfigured: false,
    };
    const aiVoiceCallsEnabled =
      readiness.metaConfigured &&
      readiness.mediaConfigured &&
      readiness.voiceConfigured;
    const missingGates = [
      !readiness.metaConfigured && "Meta Calling",
      !readiness.mediaConfigured && "WhatsApp media",
      !readiness.voiceConfigured && "voice agent",
    ].filter(Boolean);

    res.json(
      GetInvoiceFollowupCallReadinessResponse.parse({
        manualCallsEnabled: true,
        aiVoiceCallsEnabled,
        ...readiness,
        aiVoiceCallsMessage: aiVoiceCallsEnabled
          ? "All live-call adapters are configured."
          : `AI voice calls are paused because these call adapters are not configured: ${missingGates.join(", ")}. Approval records your decision only; no contact is called.`,
      }),
    );
  },
);

router.get(
  "/invoice-followup/calls",
  async (_req, res): Promise<void> => {
    const items = await db
      .select()
      .from(invoiceFollowupCalls)
      .where(eq(invoiceFollowupCalls.ownerId, ownerIdFrom(res)))
      .orderBy(asc(invoiceFollowupCalls.scheduledAt))
      .limit(100);
    res.json(ListInvoiceFollowupCallsResponse.parse({ items, total: items.length }));
  },
);

router.post(
  "/invoice-followup/calls",
  async (req, res): Promise<void> => {
    const parsed = CreateInvoiceFollowupCallBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Check the call mode, schedule time, and consent details.",
      });
      return;
    }

    const input = parsed.data;
    if (input.scheduledAt.getTime() < Date.now() + MINIMUM_SCHEDULE_LEAD_MS) {
      res.status(400).json({
        error: "Choose a call time at least 30 seconds in the future.",
      });
      return;
    }

    const ownerId = ownerIdFrom(res);
    const [invoice] = await db
      .select()
      .from(invoiceFollowupInvoices)
      .where(
        and(
          eq(invoiceFollowupInvoices.ownerId, ownerId),
          eq(invoiceFollowupInvoices.id, input.invoiceId),
        ),
      )
      .limit(1);

    if (!invoice) {
      res.status(404).json({ error: "Invoice not found." });
      return;
    }
    if (invoice.status !== "approved") {
      res.status(409).json({
        error: "Only an approved, unpaid invoice can have a call follow-up.",
      });
      return;
    }

    const contactPhone = invoice.customerPhone
      ? normalizeWhatsAppPhoneNumber(invoice.customerPhone)
      : null;
    if (!contactPhone) {
      res.status(400).json({
        error: "Add a valid customer phone number to the invoice first.",
      });
      return;
    }

    let permissionType: "temporary" | "permanent" | null = null;
    let permissionGrantedAt: Date | null = null;
    let permissionEvidence: string | null = null;
    if (input.mode === "ai_voice") {
      if (
        !input.callPermissionType ||
        !input.callPermissionGrantedAt ||
        !input.callPermissionEvidence?.trim()
      ) {
        res.status(400).json({
          error:
            "AI calls require the customer's call permission type, date, and evidence.",
        });
        return;
      }
      if (input.callPermissionGrantedAt.getTime() > Date.now()) {
        res.status(400).json({
          error: "The call permission date cannot be in the future.",
        });
        return;
      }
      if (
        input.callPermissionType === "temporary" &&
        (input.scheduledAt.getTime() >
          input.callPermissionGrantedAt.getTime() + TEMPORARY_PERMISSION_MS ||
          Date.now() >
            input.callPermissionGrantedAt.getTime() + TEMPORARY_PERMISSION_MS)
      ) {
        res.status(400).json({
          error:
            "Temporary WhatsApp call permission lasts seven days. Record current permission before scheduling.",
        });
        return;
      }
      permissionType = input.callPermissionType;
      permissionGrantedAt = input.callPermissionGrantedAt;
      permissionEvidence = input.callPermissionEvidence.trim();
    }

    const [created] = await db
      .insert(invoiceFollowupCalls)
      .values({
        ownerId,
        invoiceId: invoice.id,
        contactName: invoice.customerName,
        contactPhone,
        mode: input.mode,
        status:
          input.mode === "ai_voice"
            ? "awaiting_owner_approval"
            : "scheduled",
        scheduledAt: input.scheduledAt,
        callPermissionType: permissionType,
        callPermissionGrantedAt: permissionGrantedAt,
        callPermissionEvidence: permissionEvidence,
      })
      .returning();

    res.status(201).json(CreateInvoiceFollowupCallResponse.parse(created));
  },
);

router.post(
  "/invoice-followup/calls/:callId/approve",
  async (req, res): Promise<void> => {
    const parsed = ApproveInvoiceFollowupCallParams.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ error: "Choose a valid call." });
      return;
    }

    const ownerId = ownerIdFrom(res);
    const call = await findOwnerCall(ownerId, parsed.data.callId);
    if (!call) {
      res.status(404).json({ error: "Call not found." });
      return;
    }
    if (
      call.mode !== "ai_voice" ||
      call.status !== "awaiting_owner_approval"
    ) {
      res.status(409).json({
        error: "This AI call is not waiting for owner approval.",
      });
      return;
    }
    if (
      call.callPermissionType === "temporary" &&
      (!call.callPermissionGrantedAt ||
        Date.now() >
          call.callPermissionGrantedAt.getTime() + TEMPORARY_PERMISSION_MS)
    ) {
      res.status(409).json({
        error:
          "The temporary call permission has expired. Record new permission before approval.",
      });
      return;
    }

    const [updated] = await db
      .update(invoiceFollowupCalls)
      .set({
        ownerApprovedAt: new Date(),
        status: "awaiting_setup",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(invoiceFollowupCalls.id, call.id),
          eq(invoiceFollowupCalls.ownerId, ownerId),
          eq(invoiceFollowupCalls.status, "awaiting_owner_approval"),
        ),
      )
      .returning();

    req.log.info(
      { callId: call.id },
      "Owner approved an AI call; live calling remains paused",
    );
    res.json(ApproveInvoiceFollowupCallResponse.parse(updated));
  },
);

router.post(
  "/invoice-followup/calls/:callId/cancel",
  async (req, res): Promise<void> => {
    const parsed = CancelInvoiceFollowupCallParams.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ error: "Choose a valid call." });
      return;
    }

    const ownerId = ownerIdFrom(res);
    const call = await findOwnerCall(ownerId, parsed.data.callId);
    if (!call) {
      res.status(404).json({ error: "Call not found." });
      return;
    }
    if (
      call.status === "completed" ||
      call.status === "cancelled"
    ) {
      res.status(409).json({ error: "This call can no longer be cancelled." });
      return;
    }

    const [updated] = await db
      .update(invoiceFollowupCalls)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(
        and(
          eq(invoiceFollowupCalls.id, call.id),
          eq(invoiceFollowupCalls.ownerId, ownerId),
          eq(invoiceFollowupCalls.status, call.status),
        ),
      )
      .returning();
    res.json(CancelInvoiceFollowupCallResponse.parse(updated));
  },
);

router.post(
  "/invoice-followup/calls/:callId/complete",
  async (req, res): Promise<void> => {
    const params = CompleteInvoiceFollowupCallParams.safeParse(req.params);
    const body = CompleteInvoiceFollowupCallBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "Add a short manual call outcome." });
      return;
    }

    const ownerId = ownerIdFrom(res);
    const call = await findOwnerCall(ownerId, params.data.callId);
    if (!call) {
      res.status(404).json({ error: "Call not found." });
      return;
    }
    if (call.mode !== "manual" || call.status !== "scheduled") {
      res.status(409).json({
        error: "Only a scheduled manual call can be completed here.",
      });
      return;
    }

    const now = new Date();
    const [updated] = await db
      .update(invoiceFollowupCalls)
      .set({
        status: "completed",
        completedAt: now,
        outcome: body.data.outcome.trim(),
        updatedAt: now,
      })
      .where(
        and(
          eq(invoiceFollowupCalls.id, call.id),
          eq(invoiceFollowupCalls.ownerId, ownerId),
          eq(invoiceFollowupCalls.status, "scheduled"),
        ),
      )
      .returning();
    res.json(CompleteInvoiceFollowupCallResponse.parse(updated));
  },
);

export default router;
