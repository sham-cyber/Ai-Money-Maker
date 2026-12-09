import { createHash, randomBytes } from "node:crypto";
import { getAuth } from "@clerk/express";
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  or,
  sql,
} from "drizzle-orm";
import { Router, type RequestHandler, type Response } from "express";
import {
  ApproveInvoiceFollowupInvoiceParams,
  ApproveInvoiceFollowupInvoiceResponse,
  CancelInvoiceFollowupInvoiceParams,
  CancelInvoiceFollowupInvoiceResponse,
  CancelInvoiceFollowupReminderParams,
  CancelInvoiceFollowupReminderResponse,
  CreateInvoiceFollowupInvoiceBody,
  CreateInvoiceFollowupInvoiceResponse,
  ExportInvoiceFollowupInvoicesCsvQueryParams,
  ExtractInvoiceFollowupAudioBody,
  ExtractInvoiceFollowupAudioResponse,
  ExtractInvoiceFollowupDocumentBody,
  ExtractInvoiceFollowupFieldsBody,
  ExtractInvoiceFollowupFieldsResponse,
  GetInvoiceFollowupDashboardResponse,
  GetInvoiceFollowupInvoiceParams,
  GetInvoiceFollowupInvoiceResponse,
  GetInvoiceFollowupSIESettingResponse,
  GetInvoiceFollowupWhatsAppStatusResponse,
  GetInvoiceFollowupWhatsAppIntakeResponse,
  DisconnectInvoiceFollowupWhatsAppIntakeResponse,
  CreateInvoiceFollowupWhatsAppPairingCodeResponse,
  ListInvoiceFollowupInvoicesQueryParams,
  ListInvoiceFollowupInvoicesResponse,
  MarkInvoiceFollowupPaidBody,
  MarkInvoiceFollowupPaidParams,
  MarkInvoiceFollowupPaidResponse,
  ScheduleInvoiceFollowupReminderBody,
  ScheduleInvoiceFollowupReminderParams,
  ScheduleInvoiceFollowupReminderResponse,
  SimulateInvoiceFollowupWhatsAppStatusBody,
  SimulateInvoiceFollowupWhatsAppStatusParams,
  SimulateInvoiceFollowupWhatsAppStatusResponse,
  UpdateInvoiceFollowupInvoiceBody,
  UpdateInvoiceFollowupInvoiceParams,
  UpdateInvoiceFollowupInvoiceResponse,
  UpdateInvoiceFollowupSIESettingBody,
  UpdateInvoiceFollowupSIESettingResponse,
} from "@workspace/api-zod";
import {
  db,
  invoiceFollowupInvoices,
  invoiceFollowupWhatsappConnections,
  invoiceFollowupWhatsappMarketingOptOuts,
  invoiceFollowupWhatsappPairingCodes,
  ownerApiCredentials,
  ownerApiSecuritySettings,
} from "@workspace/db";
import {
  AIMasterActivationError,
  AI_MODEL_LABELS,
  getAIMasterState,
  getSIEEnabled,
  requireSIECallAllowance,
  setAIMasterEnabled,
} from "../services/invoice-followup-settings";
import { getOwnerCredential } from "../services/owner-api-vault";
import {
  getWhatsAppSetupStatus,
  isWhatsAppReady,
  normalizeWhatsAppPhoneNumber,
} from "../services/invoice-followup-reminders";
import {
  extractInvoiceDocumentWithSIE,
  extractInvoiceTextWithSIE,
  transcribeInvoiceAudioWithSIE,
  InvoiceDocumentSIEError,
} from "../services/invoice-followup-sie";
import { buildInvoiceWhatsAppMarketingConsent } from "../services/invoice-whatsapp-marketing-consent";
import { detectInvoiceLanguage } from "../services/invoice-followup-language";
import { validateInvoiceDocumentUpload } from "../services/invoice-followup-validation";
import { isInboundWhatsAppConfigured } from "./whatsapp-webhook";

const router = Router();

type SafeParseSchema<T> = {
  safeParse(
    input: unknown,
  ):
    | { success: true; data: T }
    | { success: false; error: { issues: Array<{ message: string }> } };
};

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to access invoice records." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/invoice-followup", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

function parseInput<T>(
  schema: SafeParseSchema<T>,
  input: unknown,
  res: Response,
): T | null {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Please check the submitted information.",
    });
    return null;
  }
  return parsed.data;
}

function todayInIndia(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function dateInputToString(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

async function requireSIEEnabled(ownerId: string, res: Response): Promise<boolean> {
  let enabled: boolean;
  try {
    enabled = await getSIEEnabled(ownerId);
  } catch {
    res.status(500).json({ error: "Could not load the business AI setting. Try again." });
    return false;
  }
  if (!enabled) {
    res.status(409).json({
      error: "Business AI is off. Turn it on from the Owner dashboard to use invoice AI; manual entry is still available.",
    });
    return false;
  }
  return true;
}

async function ownerSIEKeyOrRespond(
  ownerId: string,
  res: Response,
): Promise<string | null> {
  try {
    const key = await getOwnerCredential(ownerId, "sie");
    if (key) return key;
    res.status(503).json({
      error: "Save your own SIE API key in Owner → API settings to use invoice AI.",
    });
  } catch {
    res.status(500).json({ error: "Could not open your private SIE settings." });
  }
  return null;
}

async function findInvoice(ownerId: string, id: number) {
  const [invoice] = await db
    .select()
    .from(invoiceFollowupInvoices)
    .where(
      and(
        eq(invoiceFollowupInvoices.ownerId, ownerId),
        eq(invoiceFollowupInvoices.id, id),
      ),
    )
    .limit(1);
  return invoice;
}

function makeCsvCell(value: string | number | boolean | null): string {
  if (value === null) {
    return "";
  }
  let text = String(value);
  if (typeof value === "string" && /^[\s]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

function toCsv(rows: (typeof invoiceFollowupInvoices.$inferSelect)[]): string {
  const columns: Array<{
    title: string;
    value: (row: (typeof rows)[number]) => string | number | boolean | null;
  }> = [
    { title: "Invoice number", value: (row) => row.invoiceNumber },
    { title: "Supplier GSTIN", value: (row) => row.supplierGstin },
    { title: "Customer", value: (row) => row.customerName },
    { title: "Customer phone", value: (row) => row.customerPhone },
    { title: "Invoice date", value: (row) => row.invoiceDate },
    { title: "Due date", value: (row) => row.dueDate },
    { title: "Taxable amount", value: (row) => row.taxableAmount },
    { title: "GST amount", value: (row) => row.gstAmount },
    { title: "Total amount", value: (row) => row.totalAmount },
    { title: "Status", value: (row) => row.status },
    { title: "WhatsApp opt-in", value: (row) => row.whatsappOptIn },
    {
      title: "Reminder scheduled at",
      value: (row) => row.reminderScheduledAt?.toISOString() ?? null,
    },
    {
      title: "Payment reported at",
      value: (row) => row.paymentReportedAt?.toISOString() ?? null,
    },
    { title: "Source channel", value: (row) => row.sourceChannel },
  ];

  return [
    columns.map((column) => makeCsvCell(column.title)).join(","),
    ...rows.map((row) =>
      columns.map((column) => makeCsvCell(column.value(row))).join(","),
    ),
  ].join("\r\n");
}

router.get("/invoice-followup/dashboard", async (_req, res) => {
  const ownerId = ownerIdFrom(res);
  const table = invoiceFollowupInvoices;
  const [totals] = await db
    .select({
      drafts: sql<number>`count(*) filter (where ${table.status} = 'draft')::int`,
      approved: sql<number>`count(*) filter (where ${table.status} = 'approved')::int`,
      overdue: sql<number>`count(*) filter (where ${table.status} = 'approved' and ${table.dueDate} < ${todayInIndia()})::int`,
      reportedPaid: sql<number>`count(*) filter (where ${table.status} = 'reported_paid')::int`,
      outstandingAmount: sql<number>`coalesce(sum(${table.totalAmount}) filter (where ${table.status} = 'approved'), 0)::float`,
      scheduledReminders: sql<number>`count(*) filter (where ${table.reminderStatus} in ('scheduled', 'awaiting_setup'))::int`,
    })
    .from(table)
    .where(eq(table.ownerId, ownerId));

  const now = new Date();
  const upcomingReminders = await db
    .select()
    .from(table)
    .where(
      and(
        eq(table.ownerId, ownerId),
        inArray(table.reminderStatus, ["scheduled", "awaiting_setup"]),
        isNotNull(table.reminderScheduledAt),
        sql`${table.reminderScheduledAt} >= ${now}`,
      ),
    )
    .orderBy(asc(table.reminderScheduledAt))
    .limit(5);
  const recentInvoices = await db
    .select()
    .from(table)
    .where(eq(table.ownerId, ownerId))
    .orderBy(desc(table.updatedAt))
    .limit(6);

  res.json(
    GetInvoiceFollowupDashboardResponse.parse({
      totals,
      upcomingReminders,
      recentInvoices,
    }),
  );
});

router.get("/invoice-followup/invoices", async (req, res) => {
  const filters = parseInput(
    ListInvoiceFollowupInvoicesQueryParams,
    req.query,
    res,
  );
  if (!filters) {
    return;
  }
  const ownerId = ownerIdFrom(res);
  const conditions = [eq(invoiceFollowupInvoices.ownerId, ownerId)];
  if (filters.status) {
    conditions.push(eq(invoiceFollowupInvoices.status, filters.status));
  }
  if (filters.search?.trim()) {
    const pattern = `%${filters.search.trim()}%`;
    conditions.push(
      or(
        ilike(invoiceFollowupInvoices.customerName, pattern),
        ilike(invoiceFollowupInvoices.invoiceNumber, pattern),
        ilike(invoiceFollowupInvoices.customerPhone, pattern),
      )!,
    );
  }
  const where = and(...conditions);
  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(invoiceFollowupInvoices)
    .where(where);
  const items = await db
    .select()
    .from(invoiceFollowupInvoices)
    .where(where)
    .orderBy(desc(invoiceFollowupInvoices.updatedAt))
    .limit(filters.limit);

  res.json(
    ListInvoiceFollowupInvoicesResponse.parse({
      items,
      total: countRow?.count ?? 0,
    }),
  );
});

router.get("/invoice-followup/invoices/export", async (req, res) => {
  const filters = parseInput(
    ExportInvoiceFollowupInvoicesCsvQueryParams,
    req.query,
    res,
  );
  if (!filters) {
    return;
  }
  const conditions = [eq(invoiceFollowupInvoices.ownerId, ownerIdFrom(res))];
  if (filters.status) {
    conditions.push(eq(invoiceFollowupInvoices.status, filters.status));
  }
  const rows = await db
    .select()
    .from(invoiceFollowupInvoices)
    .where(and(...conditions))
    .orderBy(asc(invoiceFollowupInvoices.invoiceDate));
  res
    .status(200)
    .setHeader("Content-Disposition", 'attachment; filename="invoice-followup.csv"')
    .type("text/csv")
    .send(`\uFEFF${toCsv(rows)}`);
});

router.post("/invoice-followup/invoices", async (req, res) => {
  const input = parseInput(CreateInvoiceFollowupInvoiceBody, req.body, res);
  if (!input) {
    return;
  }
  const now = new Date();
  const marketingConsent = buildInvoiceWhatsAppMarketingConsent({
    optedIn: input.whatsappMarketingOptIn,
    customerPhone: input.customerPhone,
    requestIp: req.ip,
    now,
  });
  if (!marketingConsent.ok) {
    res.status(400).json({ error: marketingConsent.error });
    return;
  }
  try {
    const businessPhoneNumberId =
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    const consentPhone =
      marketingConsent.fields.whatsappMarketingConsentPhone;
    if (
      marketingConsent.fields.whatsappMarketingOptIn &&
      businessPhoneNumberId &&
      consentPhone
    ) {
      const [optOut] = await db
        .select({ id: invoiceFollowupWhatsappMarketingOptOuts.id })
        .from(invoiceFollowupWhatsappMarketingOptOuts)
        .where(
          and(
            eq(
              invoiceFollowupWhatsappMarketingOptOuts.businessPhoneNumberId,
              businessPhoneNumberId,
            ),
            eq(invoiceFollowupWhatsappMarketingOptOuts.customerPhone, consentPhone),
          ),
        )
        .limit(1);
      if (optOut) {
        res.status(409).json({
          error:
            "This customer previously sent STOP. Save the invoice with offers consent unchecked; a separate re-consent flow is required before recording another offers opt-in.",
        });
        return;
      }
    }
    const [created] = await db
      .insert(invoiceFollowupInvoices)
      .values({
        ownerId: ownerIdFrom(res),
        invoiceNumber: input.invoiceNumber?.trim() || null,
        supplierGstin: input.supplierGstin?.trim().toUpperCase() || null,
        customerName: input.customerName.trim(),
        customerPhone: input.customerPhone?.trim() || null,
        sourceChannel: input.sourceChannel,
        invoiceDate: dateInputToString(input.invoiceDate) ?? todayInIndia(),
        dueDate: dateInputToString(input.dueDate),
        taxableAmount: input.taxableAmount ?? null,
        gstAmount: input.gstAmount ?? null,
        totalAmount: input.totalAmount ?? null,
        sourceText: input.sourceText?.trim() || null,
        whatsappOptIn: input.whatsappOptIn,
        whatsappOptInAt: input.whatsappOptIn ? now : null,
        ...marketingConsent.fields,
      })
      .returning();
    res
      .status(201)
      .json(CreateInvoiceFollowupInvoiceResponse.parse(created));
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      res.status(409).json({
        error: "An invoice with this number and GSTIN is already saved.",
      });
      return;
    }
    throw error;
  }
});

router.get("/invoice-followup/invoices/:invoiceId", async (req, res) => {
  const params = parseInput(
    GetInvoiceFollowupInvoiceParams,
    req.params,
    res,
  );
  if (!params) {
    return;
  }
  const invoice = await findInvoice(ownerIdFrom(res), params.invoiceId);
  if (!invoice) {
    res.status(404).json({ error: "Invoice not found." });
    return;
  }
  res.json(GetInvoiceFollowupInvoiceResponse.parse(invoice));
});

router.patch("/invoice-followup/invoices/:invoiceId", async (req, res) => {
  const params = parseInput(
    UpdateInvoiceFollowupInvoiceParams,
    req.params,
    res,
  );
  const input = parseInput(UpdateInvoiceFollowupInvoiceBody, req.body, res);
  if (!params || !input) {
    return;
  }
  const ownerId = ownerIdFrom(res);
  const invoice = await findInvoice(ownerId, params.invoiceId);
  if (!invoice) {
    res.status(404).json({ error: "Invoice not found." });
    return;
  }

  const keys = Object.keys(input);
  const consentWithdrawalOnly =
    invoice.status === "approved" &&
    keys.length === 1 &&
    input.whatsappOptIn === false;
  if (invoice.status !== "draft" && !consentWithdrawalOnly) {
    res.status(409).json({
      error:
        invoice.status === "approved"
          ? "Approved invoices can only be changed to withdraw WhatsApp consent."
          : "Only an invoice draft can be edited.",
    });
    return;
  }
  if (invoice.reminderStatus === "sending" && consentWithdrawalOnly) {
    res.status(409).json({
      error: "A reminder is already being sent and cannot be withdrawn now.",
    });
    return;
  }

  const updates: Partial<typeof invoiceFollowupInvoices.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.invoiceNumber !== undefined) {
    updates.invoiceNumber = input.invoiceNumber?.trim() || null;
  }
  if (input.supplierGstin !== undefined) {
    updates.supplierGstin = input.supplierGstin?.trim().toUpperCase() || null;
  }
  if (input.customerName !== undefined) {
    updates.customerName = input.customerName.trim();
  }
  if (input.customerPhone !== undefined) {
    updates.customerPhone = input.customerPhone?.trim() || null;
  }
  if (input.sourceChannel !== undefined) {
    updates.sourceChannel = input.sourceChannel;
  }
  if (input.invoiceDate !== undefined) {
    updates.invoiceDate =
      dateInputToString(input.invoiceDate) ?? todayInIndia();
  }
  if (input.dueDate !== undefined) {
    updates.dueDate = dateInputToString(input.dueDate);
  }
  if (input.taxableAmount !== undefined) {
    updates.taxableAmount = input.taxableAmount ?? null;
  }
  if (input.gstAmount !== undefined) {
    updates.gstAmount = input.gstAmount ?? null;
  }
  if (input.totalAmount !== undefined) {
    updates.totalAmount = input.totalAmount ?? null;
  }
  if (input.sourceText !== undefined) {
    updates.sourceText = input.sourceText?.trim() || null;
  }
  if (input.whatsappOptIn !== undefined) {
    updates.whatsappOptIn = input.whatsappOptIn;
    if (input.whatsappOptIn && !invoice.whatsappOptIn) {
      updates.whatsappOptInAt = new Date();
    } else if (!input.whatsappOptIn && invoice.status === "draft") {
      updates.whatsappOptInAt = null;
    }
    if (
      !input.whatsappOptIn &&
      ["scheduled", "awaiting_setup"].includes(invoice.reminderStatus)
    ) {
      updates.reminderStatus = "cancelled";
    }
  }

  try {
    const [updated] = await db
      .update(invoiceFollowupInvoices)
      .set(updates)
      .where(
        and(
          eq(invoiceFollowupInvoices.ownerId, ownerId),
          eq(invoiceFollowupInvoices.id, params.invoiceId),
        ),
      )
      .returning();
    res.json(UpdateInvoiceFollowupInvoiceResponse.parse(updated));
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      res.status(409).json({
        error: "An invoice with this number and GSTIN is already saved.",
      });
      return;
    }
    throw error;
  }
});

router.post(
  "/invoice-followup/invoices/:invoiceId/approve",
  async (req, res) => {
    const params = parseInput(
      ApproveInvoiceFollowupInvoiceParams,
      req.params,
      res,
    );
    if (!params) {
      return;
    }
    const ownerId = ownerIdFrom(res);
    const invoice = await findInvoice(ownerId, params.invoiceId);
    if (!invoice) {
      res.status(404).json({ error: "Invoice not found." });
      return;
    }
    if (invoice.status !== "draft") {
      res.status(409).json({ error: "Only a draft can be approved." });
      return;
    }
    if (
      !invoice.invoiceNumber ||
      !invoice.customerPhone ||
      !invoice.dueDate ||
      invoice.totalAmount === null ||
      invoice.totalAmount <= 0
    ) {
      res.status(400).json({
        error:
          "Add an invoice number, customer phone, due date, and total amount before approval.",
      });
      return;
    }
    if (!normalizeWhatsAppPhoneNumber(invoice.customerPhone)) {
      res.status(400).json({
        error: "Enter a valid phone number with country code before approval.",
      });
      return;
    }
    const [updated] = await db
      .update(invoiceFollowupInvoices)
      .set({ status: "approved", updatedAt: new Date() })
      .where(
        and(
          eq(invoiceFollowupInvoices.ownerId, ownerId),
          eq(invoiceFollowupInvoices.id, params.invoiceId),
          eq(invoiceFollowupInvoices.status, "draft"),
        ),
      )
      .returning();
    res.json(ApproveInvoiceFollowupInvoiceResponse.parse(updated));
  },
);

router.post(
  "/invoice-followup/invoices/:invoiceId/schedule-reminder",
  async (req, res) => {
    const params = parseInput(
      ScheduleInvoiceFollowupReminderParams,
      req.params,
      res,
    );
    const input = parseInput(ScheduleInvoiceFollowupReminderBody, req.body, res);
    if (!params || !input) {
      return;
    }
    const ownerId = ownerIdFrom(res);
    const invoice = await findInvoice(ownerId, params.invoiceId);
    if (!invoice) {
      res.status(404).json({ error: "Invoice not found." });
      return;
    }
    if (invoice.status !== "approved") {
      res.status(409).json({
        error: "Approve the invoice before scheduling a reminder.",
      });
      return;
    }
    if (invoice.reminderStatus === "sending" || invoice.reminderStatus === "sent") {
      res.status(409).json({
        error: "This invoice already has a reminder in progress or sent.",
      });
      return;
    }
    if (!invoice.whatsappOptIn) {
      res.status(400).json({
        error: "Record the customer's WhatsApp opt-in before scheduling.",
      });
      return;
    }
    if (
      !invoice.customerPhone ||
      !normalizeWhatsAppPhoneNumber(invoice.customerPhone)
    ) {
      res.status(400).json({
        error: "Add a valid customer phone number before scheduling.",
      });
      return;
    }
    if (
      invoice.totalAmount === null ||
      !invoice.invoiceNumber ||
      !invoice.dueDate
    ) {
      res.status(400).json({
        error: "Invoice number, total amount, and due date are required.",
      });
      return;
    }
    const scheduledAt = input.scheduledAt;
    if (scheduledAt.getTime() < Date.now() + 30_000) {
      res.status(400).json({
        error: "Choose a reminder time at least 30 seconds in the future.",
      });
      return;
    }

    const whatsappReady = await isWhatsAppReady(ownerId);
    const [updated] = await db
      .update(invoiceFollowupInvoices)
      .set({
        reminderStatus: whatsappReady ? "scheduled" : "awaiting_setup",
        reminderScheduledAt: scheduledAt,
        reminderLastError: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(invoiceFollowupInvoices.ownerId, ownerId),
          eq(invoiceFollowupInvoices.id, params.invoiceId),
          eq(invoiceFollowupInvoices.status, "approved"),
          eq(invoiceFollowupInvoices.whatsappOptIn, true),
        ),
      )
      .returning();
    if (!updated) {
      res.status(409).json({
        error: "The invoice changed before the reminder could be scheduled.",
      });
      return;
    }
    res.json(ScheduleInvoiceFollowupReminderResponse.parse(updated));
  },
);

router.post(
  "/invoice-followup/invoices/:invoiceId/simulate-whatsapp-status",
  async (req, res): Promise<void> => {
    if (process.env.NODE_ENV !== "development") {
      res.status(404).json({ error: "Not found." });
      return;
    }
    const params = parseInput(
      SimulateInvoiceFollowupWhatsAppStatusParams,
      req.params,
      res,
    );
    const input = parseInput(SimulateInvoiceFollowupWhatsAppStatusBody, req.body, res);
    if (!params || !input) {
      return;
    }

    const invoice = await findInvoice(ownerIdFrom(res), params.invoiceId);
    if (!invoice) {
      res.status(404).json({ error: "Invoice not found." });
      return;
    }
    if (invoice.status !== "approved" || !invoice.whatsappOptIn) {
      res.status(409).json({
        error: "Approve the invoice and record WhatsApp opt-in before simulating a receipt.",
      });
      return;
    }
    if (!invoice.reminderDeliveryMock && invoice.reminderDeliveryStatus !== "unknown") {
      res.status(409).json({
        error: "A real WhatsApp status already exists; mock status cannot replace it.",
      });
      return;
    }

    const ranks = { unknown: 0, sent: 1, failed: 2, delivered: 3, read: 4 } as const;
    if (ranks[input.status] < ranks[invoice.reminderDeliveryStatus]) {
      res.status(409).json({ error: "Mock delivery status cannot move backwards." });
      return;
    }
    if (ranks[input.status] === ranks[invoice.reminderDeliveryStatus]) {
      res.json(SimulateInvoiceFollowupWhatsAppStatusResponse.parse(invoice));
      return;
    }

    const now = new Date();
    const [updated] = await db
      .update(invoiceFollowupInvoices)
      .set({
        reminderDeliveryStatus: input.status,
        reminderDeliveryMock: true,
        reminderDeliveredAt:
          input.status === "delivered" || input.status === "read"
            ? invoice.reminderDeliveredAt ?? now
            : invoice.reminderDeliveredAt,
        reminderReadAt: input.status === "read" ? now : invoice.reminderReadAt,
        reminderLastError:
          input.status === "failed"
            ? "Mock status: WhatsApp reported that this reminder could not be delivered."
            : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(invoiceFollowupInvoices.ownerId, ownerIdFrom(res)),
          eq(invoiceFollowupInvoices.id, params.invoiceId),
        ),
      )
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Invoice not found." });
      return;
    }
    res.json(SimulateInvoiceFollowupWhatsAppStatusResponse.parse(updated));
  },
);

router.post(
  "/invoice-followup/invoices/:invoiceId/cancel-reminder",
  async (req, res) => {
    const params = parseInput(
      CancelInvoiceFollowupReminderParams,
      req.params,
      res,
    );
    if (!params) {
      return;
    }
    const ownerId = ownerIdFrom(res);
    const invoice = await findInvoice(ownerId, params.invoiceId);
    if (!invoice) {
      res.status(404).json({ error: "Invoice not found." });
      return;
    }
    if (invoice.reminderStatus === "sending" || invoice.reminderStatus === "sent") {
      res.status(409).json({
        error: "This reminder is already being sent or has been sent.",
      });
      return;
    }
    const [updated] = await db
      .update(invoiceFollowupInvoices)
      .set({
        reminderStatus:
          invoice.reminderStatus === "not_scheduled" ? "not_scheduled" : "cancelled",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(invoiceFollowupInvoices.ownerId, ownerId),
          eq(invoiceFollowupInvoices.id, params.invoiceId),
        ),
      )
      .returning();
    res.json(CancelInvoiceFollowupReminderResponse.parse(updated));
  },
);

router.post(
  "/invoice-followup/invoices/:invoiceId/mark-paid",
  async (req, res) => {
    const params = parseInput(MarkInvoiceFollowupPaidParams, req.params, res);
    const input = parseInput(MarkInvoiceFollowupPaidBody, req.body ?? {}, res);
    if (!params || !input) {
      return;
    }
    const ownerId = ownerIdFrom(res);
    const invoice = await findInvoice(ownerId, params.invoiceId);
    if (!invoice) {
      res.status(404).json({ error: "Invoice not found." });
      return;
    }
    if (invoice.status !== "approved" && invoice.status !== "reported_paid") {
      res.status(409).json({
        error: "Only an approved invoice can be marked paid.",
      });
      return;
    }
    const [updated] = await db
      .update(invoiceFollowupInvoices)
      .set({
        status: "reported_paid",
        paymentReportedAt: invoice.paymentReportedAt ?? new Date(),
        paymentNote: input.note?.trim() || invoice.paymentNote,
        reminderStatus:
          invoice.reminderStatus === "scheduled" ||
          invoice.reminderStatus === "awaiting_setup"
            ? "cancelled"
            : invoice.reminderStatus,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(invoiceFollowupInvoices.ownerId, ownerId),
          eq(invoiceFollowupInvoices.id, params.invoiceId),
        ),
      )
      .returning();
    res.json(MarkInvoiceFollowupPaidResponse.parse(updated));
  },
);

router.post(
  "/invoice-followup/invoices/:invoiceId/cancel",
  async (req, res) => {
    const params = parseInput(CancelInvoiceFollowupInvoiceParams, req.params, res);
    if (!params) {
      return;
    }
    const ownerId = ownerIdFrom(res);
    const invoice = await findInvoice(ownerId, params.invoiceId);
    if (!invoice) {
      res.status(404).json({ error: "Invoice not found." });
      return;
    }
    if (invoice.status === "reported_paid") {
      res.status(409).json({
        error: "An owner-reported paid invoice cannot be cancelled.",
      });
      return;
    }
    if (invoice.reminderStatus === "sending") {
      res.status(409).json({
        error: "A reminder is already being sent; the invoice cannot be cancelled now.",
      });
      return;
    }
    const [updated] = await db
      .update(invoiceFollowupInvoices)
      .set({
        status: "cancelled",
        reminderStatus:
          invoice.reminderStatus === "scheduled" ||
          invoice.reminderStatus === "awaiting_setup"
            ? "cancelled"
            : invoice.reminderStatus,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(invoiceFollowupInvoices.ownerId, ownerId),
          eq(invoiceFollowupInvoices.id, params.invoiceId),
        ),
      )
      .returning();
    res.json(CancelInvoiceFollowupInvoiceResponse.parse(updated));
  },
);

function isValidAudioSignature(file: Buffer, format: string): boolean {
  if (format === "wav") {
    return (
      (file.subarray(0, 4).toString("ascii") === "RIFF" ||
        file.subarray(0, 4).toString("ascii") === "RF64") &&
      file.subarray(8, 12).toString("ascii") === "WAVE"
    );
  }
  if (format === "mp3") {
    return (
      file.subarray(0, 3).toString("ascii") === "ID3" ||
      (file[0] === 0xff && ((file[1] ?? 0) & 0xe0) === 0xe0)
    );
  }
  if (format === "ogg") {
    return file.subarray(0, 4).toString("ascii") === "OggS";
  }
  if (format === "flac") {
    return file.subarray(0, 4).toString("ascii") === "fLaC";
  }
  if (format === "m4a" || format === "mp4") {
    return file.subarray(4, 8).toString("ascii") === "ftyp";
  }
  if (format === "webm") {
    return file.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  }
  return false;
}

function sendSIEError(
  error: unknown,
  res: Response,
  processingMessage = "SIE could not read the invoice. Try a clearer file or enter the details manually.",
): void {
  if (error instanceof InvoiceDocumentSIEError && error.kind === "not_configured") {
    res.status(503).json({
      error: "Save your own SIE API key in Owner → API settings.",
    });
    return;
  }
  if (error instanceof InvoiceDocumentSIEError && error.kind === "invalid_key") {
    res.status(503).json({
      error: "SIE rejected this key. Check the SIE key saved in Owner → API settings.",
    });
    return;
  }
  res.status(502).json({
    error: processingMessage,
  });
}

router.post("/invoice-followup/extract", async (req, res): Promise<void> => {
  const input = parseInput(ExtractInvoiceFollowupFieldsBody, req.body, res);
  if (!input) {
    return;
  }
  if (!(await requireSIEEnabled(ownerIdFrom(res), res))) {
    return;
  }
  const apiKey = await ownerSIEKeyOrRespond(ownerIdFrom(res), res);
  if (!apiKey) return;
  if (!(await requireSIECallAllowance(ownerIdFrom(res), res, 1, [
    { modelId: "urchade/gliner_multi-v2.1", category: "ocr" },
  ]))) return;
  try {
    const fields = await extractInvoiceTextWithSIE(
      input.sourceText,
      undefined,
      apiKey,
      input.languageHint,
      ownerIdFrom(res),
    );
    res.json(
      ExtractInvoiceFollowupFieldsResponse.parse({
        fields,
        languageDetection: detectInvoiceLanguage(
          fields.sourceText,
          input.languageHint,
        ),
        reviewRequired: true,
        message: "SIE suggestions are not verified. Review and correct every field before saving.",
      }),
    );
  } catch (error) {
    req.log.error(
      { errorType: error instanceof Error ? error.name : "UnknownError" },
      "SIE invoice note extraction failed",
    );
    sendSIEError(error, res);
  }
});

router.post("/invoice-followup/extract-document", async (req, res): Promise<void> => {
  const input = parseInput(ExtractInvoiceFollowupDocumentBody, req.body, res);
  if (!input) {
    return;
  }

  const upload = validateInvoiceDocumentUpload(input.base64, input.contentType);
  if (!upload.ok) {
    res.status(upload.status).json({ error: upload.error });
    return;
  }

  if (!(await requireSIEEnabled(ownerIdFrom(res), res))) {
    return;
  }
  const apiKey = await ownerSIEKeyOrRespond(ownerIdFrom(res), res);
  if (!apiKey) return;
  if (!(await requireSIECallAllowance(ownerIdFrom(res), res, 2, [
    {
      modelId: input.contentType === "application/pdf"
        ? "docling"
        : "zai-org/GLM-OCR",
      category: "ocr",
    },
    { modelId: "urchade/gliner_multi-v2.1", category: "ocr" },
  ]))) return;

  try {
    const fields = await extractInvoiceDocumentWithSIE(
      upload.file,
      input.contentType,
      "",
      undefined,
      apiKey,
      input.languageHint,
      ownerIdFrom(res),
    );
    res.json(
      ExtractInvoiceFollowupFieldsResponse.parse({
        fields,
        languageDetection: detectInvoiceLanguage(
          fields.sourceText,
          input.languageHint,
        ),
        reviewRequired: true,
        message: "SIE suggestions are not verified. Review and correct every field before saving.",
      }),
    );
  } catch (error) {
    req.log.error(
      { errorType: error instanceof Error ? error.name : "UnknownError" },
      "SIE invoice document extraction failed",
    );
    sendSIEError(error, res);
  }
});

router.post("/invoice-followup/extract-audio", async (req, res): Promise<void> => {
  const input = parseInput(ExtractInvoiceFollowupAudioBody, req.body, res);
  if (!input) {
    return;
  }

  if (
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      input.base64,
    )
  ) {
    res.status(400).json({ error: "The uploaded audio data is invalid." });
    return;
  }

  const file = Buffer.from(input.base64, "base64");
  if (!file.length) {
    res.status(400).json({ error: "Choose a non-empty audio recording." });
    return;
  }
  if (file.length > 5 * 1024 * 1024) {
    res.status(413).json({ error: "Keep audio recordings under 5 MB." });
    return;
  }
  if (
    file.toString("base64") !== input.base64 ||
    !isValidAudioSignature(file, input.format)
  ) {
    res.status(415).json({
      error: "The recording contents do not match the selected audio format.",
    });
    return;
  }

  if (!(await requireSIEEnabled(ownerIdFrom(res), res))) {
    return;
  }
  const apiKey = await ownerSIEKeyOrRespond(ownerIdFrom(res), res);
  if (!apiKey) return;
  if (!(await requireSIECallAllowance(ownerIdFrom(res), res, 2, [
    {
      modelId: process.env.SIE_AUDIO_TRANSCRIPTION_MODEL?.trim() ||
        "nvidia/parakeet-tdt-0.6b-v3",
      category: "voice",
    },
    { modelId: "urchade/gliner_multi-v2.1", category: "ocr" },
  ]))) return;

  try {
    const { transcript, fields } = await transcribeInvoiceAudioWithSIE(
      file,
      input.format,
      undefined,
      apiKey,
      input.languageHint,
      ownerIdFrom(res),
    );
    res.json(
      ExtractInvoiceFollowupAudioResponse.parse({
        transcript,
        fields,
        languageDetection: detectInvoiceLanguage(
          transcript,
          input.languageHint,
        ),
        reviewRequired: true,
        message: "The transcript and field suggestions are not verified. Review and correct every field before saving.",
      }),
    );
  } catch (error) {
    req.log.error(
      { errorType: error instanceof Error ? error.name : "UnknownError" },
      "SIE invoice audio transcription failed",
    );
    sendSIEError(
      error,
      res,
      "SIE could not transcribe this recording. Try a clearer supported audio file or enter the details manually.",
    );
  }
});

router.get("/invoice-followup/sie-setting", async (_req, res): Promise<void> => {
  try {
    const ownerId = ownerIdFrom(res);
    const state = await getAIMasterState(ownerId);
    const [security] = await db
      .select({ aiPinHash: ownerApiSecuritySettings.aiPinHash })
      .from(ownerApiSecuritySettings)
      .where(eq(ownerApiSecuritySettings.ownerId, ownerId))
      .limit(1);
    const [credential] = await db
      .select({ id: ownerApiCredentials.id })
      .from(ownerApiCredentials)
      .where(
        and(
          eq(ownerApiCredentials.ownerId, ownerId),
          eq(ownerApiCredentials.provider, "sie"),
        ),
      )
      .limit(1);
    res.json(
      GetInvoiceFollowupSIESettingResponse.parse({
        enabled: state.enabled,
        enabledUntil: state.enabledUntil?.toISOString() ?? null,
        hardStopAt: state.hardStopAt?.toISOString() ?? null,
        totalUsageSeconds: state.totalUsageSeconds,
        callsUsedToday: state.callsUsedToday,
        callsRemainingToday: state.callsRemainingToday,
        callsPerDayLimit: state.callsPerDayLimit,
        hardStopCallsPerDayLimit: state.hardStopCallsPerDayLimit,
        modelUsage: state.modelUsage,
        categoryUsage: state.categoryUsage,
        quotaDate: state.quotaDate,
        quotaResetAt: state.quotaResetAt.toISOString(),
        pinConfigured: Boolean(security?.aiPinHash),
        apiKeyConfigured: Boolean(credential),
        models: [...AI_MODEL_LABELS],
      }),
    );
  } catch {
    res.status(500).json({ error: "Could not load the business AI setting. Try again." });
  }
});

router.patch("/invoice-followup/sie-setting", async (req, res): Promise<void> => {
  const input = parseInput(UpdateInvoiceFollowupSIESettingBody, req.body, res);
  if (!input) {
    return;
  }
  try {
    const state = await setAIMasterEnabled(
      ownerIdFrom(res),
      input.enabled,
      input.pin ?? undefined,
    );
    const ownerId = ownerIdFrom(res);
    const [security] = await db
      .select({ aiPinHash: ownerApiSecuritySettings.aiPinHash })
      .from(ownerApiSecuritySettings)
      .where(eq(ownerApiSecuritySettings.ownerId, ownerId))
      .limit(1);
    const [credential] = await db
      .select({ id: ownerApiCredentials.id })
      .from(ownerApiCredentials)
      .where(
        and(
          eq(ownerApiCredentials.ownerId, ownerId),
          eq(ownerApiCredentials.provider, "sie"),
        ),
      )
      .limit(1);
    res.json(
      UpdateInvoiceFollowupSIESettingResponse.parse({
        enabled: state.enabled,
        enabledUntil: state.enabledUntil?.toISOString() ?? null,
        hardStopAt: state.hardStopAt?.toISOString() ?? null,
        totalUsageSeconds: state.totalUsageSeconds,
        callsUsedToday: state.callsUsedToday,
        callsRemainingToday: state.callsRemainingToday,
        callsPerDayLimit: state.callsPerDayLimit,
        hardStopCallsPerDayLimit: state.hardStopCallsPerDayLimit,
        modelUsage: state.modelUsage,
        categoryUsage: state.categoryUsage,
        quotaDate: state.quotaDate,
        quotaResetAt: state.quotaResetAt.toISOString(),
        pinConfigured: Boolean(security?.aiPinHash),
        apiKeyConfigured: Boolean(credential),
        models: [...AI_MODEL_LABELS],
      }),
    );
  } catch (error) {
    if (error instanceof AIMasterActivationError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: "Could not save the business AI setting. Try again." });
  }
});

function getWhatsAppIntakeStatus(ownerId: string) {
  return db
    .select()
    .from(invoiceFollowupWhatsappConnections)
    .where(eq(invoiceFollowupWhatsappConnections.ownerId, ownerId))
    .limit(1)
    .then(([connection]) => ({
      connected: Boolean(connection),
      phoneNumber: connection ? `+${connection.phoneNumber}` : null,
      webhookReady: isInboundWhatsAppConfigured(),
      message: isInboundWhatsAppConfigured()
        ? connection
          ? "Incoming WhatsApp messages will be added as drafts for your review."
          : "Connect your own WhatsApp number to start sending invoice notes and photos."
        : "Inbound WhatsApp needs the Meta webhook verification token, app secret, access token, and business phone number ID configured on the server.",
    }));
}

router.get("/invoice-followup/whatsapp-intake", async (_req, res) => {
  res.json(
    GetInvoiceFollowupWhatsAppIntakeResponse.parse(
      await getWhatsAppIntakeStatus(ownerIdFrom(res)),
    ),
  );
});

router.post(
  "/invoice-followup/whatsapp-intake/pairing-code",
  async (_req, res): Promise<void> => {
    if (!isInboundWhatsAppConfigured()) {
      res.status(503).json({
        error: "Inbound WhatsApp webhook credentials are not configured.",
      });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const code = `LINK-${randomBytes(8).toString("hex").toUpperCase()}`;
    const codeHash = createHash("sha256").update(code).digest("hex");
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await db
      .insert(invoiceFollowupWhatsappPairingCodes)
      .values({ ownerId, codeHash, expiresAt })
      .onConflictDoUpdate({
        target: invoiceFollowupWhatsappPairingCodes.ownerId,
        set: { codeHash, expiresAt, createdAt: new Date() },
      });
    res.status(201).json(
      CreateInvoiceFollowupWhatsAppPairingCodeResponse.parse({
        code,
        expiresAt,
        businessNumber: process.env.WHATSAPP_BUSINESS_PHONE_NUMBER?.trim() || null,
      }),
    );
  },
);

router.delete(
  "/invoice-followup/whatsapp-intake",
  async (_req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    await db.transaction(async (tx) => {
      await tx
        .delete(invoiceFollowupWhatsappConnections)
        .where(eq(invoiceFollowupWhatsappConnections.ownerId, ownerId));
      await tx
        .delete(invoiceFollowupWhatsappPairingCodes)
        .where(eq(invoiceFollowupWhatsappPairingCodes.ownerId, ownerId));
    });
    res.json(
      DisconnectInvoiceFollowupWhatsAppIntakeResponse.parse(
        await getWhatsAppIntakeStatus(ownerId),
      ),
    );
  },
);

router.get("/invoice-followup/whatsapp-status", async (_req, res) => {
  res.json(
    GetInvoiceFollowupWhatsAppStatusResponse.parse(
      await getWhatsAppSetupStatus(ownerIdFrom(res)),
    ),
  );
});

export default router;
