import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const invoiceFollowupStatus = pgEnum("invoice_followup_status", [
  "draft",
  "approved",
  "reported_paid",
  "cancelled",
]);

export const invoiceFollowupSourceChannel = pgEnum(
  "invoice_followup_source_channel",
  ["manual", "paper", "whatsapp", "phone"],
);

export const invoiceFollowupReminderStatus = pgEnum(
  "invoice_followup_reminder_status",
  [
    "not_scheduled",
    "scheduled",
    "awaiting_setup",
    "sending",
    "sent",
    "failed",
    "cancelled",
  ],
);

export const invoiceFollowupDeliveryStatus = pgEnum(
  "invoice_followup_delivery_status",
  ["unknown", "sent", "delivered", "read", "failed"],
);

export const invoiceFollowupInvoices = pgTable(
  "invoice_followup_invoices",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    invoiceNumber: text("invoice_number"),
    supplierGstin: text("supplier_gstin"),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone"),
    sourceChannel: invoiceFollowupSourceChannel("source_channel")
      .notNull()
      .default("manual"),
    invoiceDate: date("invoice_date", { mode: "string" }).notNull(),
    dueDate: date("due_date", { mode: "string" }),
    taxableAmount: numeric("taxable_amount", {
      precision: 14,
      scale: 2,
      mode: "number",
    }),
    gstAmount: numeric("gst_amount", {
      precision: 14,
      scale: 2,
      mode: "number",
    }),
    totalAmount: numeric("total_amount", {
      precision: 14,
      scale: 2,
      mode: "number",
    }),
    sourceText: text("source_text"),
    whatsappOptIn: boolean("whatsapp_opt_in").notNull().default(false),
    whatsappOptInAt: timestamp("whatsapp_opt_in_at", {
      withTimezone: true,
    }),
    whatsappMarketingOptIn: boolean("whatsapp_marketing_opt_in")
      .notNull()
      .default(false),
    whatsappMarketingOptInAt: timestamp(
      "whatsapp_marketing_opt_in_at",
      { withTimezone: true },
    ),
    whatsappMarketingConsentPhone: text(
      "whatsapp_marketing_consent_phone",
    ),
    whatsappMarketingConsentText: text("whatsapp_marketing_consent_text"),
    whatsappMarketingConsentSource: text("whatsapp_marketing_consent_source"),
    whatsappMarketingConsentIp: text("whatsapp_marketing_consent_ip"),
    whatsappMarketingOptOutAt: timestamp(
      "whatsapp_marketing_opt_out_at",
      { withTimezone: true },
    ),
    whatsappMarketingOptOutSource: text("whatsapp_marketing_opt_out_source"),
    status: invoiceFollowupStatus("status").notNull().default("draft"),
    reminderStatus: invoiceFollowupReminderStatus("reminder_status")
      .notNull()
      .default("not_scheduled"),
    reminderScheduledAt: timestamp("reminder_scheduled_at", {
      withTimezone: true,
    }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    reminderDeliveryStatus: invoiceFollowupDeliveryStatus(
      "reminder_delivery_status",
    )
      .notNull()
      .default("unknown"),
    reminderDeliveredAt: timestamp("reminder_delivered_at", {
      withTimezone: true,
    }),
    reminderReadAt: timestamp("reminder_read_at", { withTimezone: true }),
    reminderDeliveryMock: boolean("reminder_delivery_mock")
      .notNull()
      .default(false),
    reminderProviderId: text("reminder_provider_id"),
    reminderLastError: text("reminder_last_error"),
    reminderAttempts: integer("reminder_attempts").notNull().default(0),
    paymentReportedAt: timestamp("payment_reported_at", {
      withTimezone: true,
    }),
    paymentNote: text("payment_note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("invoice_followup_owner_updated_idx").on(
      table.ownerId,
      table.updatedAt,
    ),
    index("invoice_followup_owner_due_idx").on(table.ownerId, table.dueDate),
    index("invoice_followup_dispatch_idx").on(
      table.reminderStatus,
      table.reminderScheduledAt,
    ),
    index("invoice_followup_provider_idx").on(table.reminderProviderId),
    uniqueIndex("invoice_followup_owner_invoice_unique_idx")
      .on(table.ownerId, table.supplierGstin, table.invoiceNumber)
      .where(
        sql`${table.supplierGstin} IS NOT NULL AND ${table.invoiceNumber} IS NOT NULL`,
      ),
  ],
);

export const invoiceFollowupWhatsappConnections = pgTable(
  "invoice_followup_whatsapp_connections",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    phoneNumber: text("phone_number").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("invoice_followup_whatsapp_connection_owner_unique_idx").on(
      table.ownerId,
    ),
    uniqueIndex("invoice_followup_whatsapp_connection_phone_unique_idx").on(
      table.phoneNumber,
    ),
  ],
);

export const invoiceFollowupWhatsappPairingCodes = pgTable(
  "invoice_followup_whatsapp_pairing_codes",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    codeHash: text("code_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("invoice_followup_whatsapp_pairing_owner_unique_idx").on(
      table.ownerId,
    ),
    uniqueIndex("invoice_followup_whatsapp_pairing_hash_unique_idx").on(
      table.codeHash,
    ),
  ],
);

export const invoiceFollowupWhatsappWebhookEvents = pgTable(
  "invoice_followup_whatsapp_webhook_events",
  {
    messageId: text("message_id").primaryKey(),
    status: text("status").notNull().default("processing"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("invoice_followup_whatsapp_event_status_idx").on(
      table.status,
      table.updatedAt,
    ),
  ],
);

export const invoiceFollowupWhatsappMarketingOptOuts = pgTable(
  "invoice_followup_whatsapp_marketing_opt_outs",
  {
    id: serial("id").primaryKey(),
    businessPhoneNumberId: text("business_phone_number_id").notNull(),
    customerPhone: text("customer_phone").notNull(),
    optedOutAt: timestamp("opted_out_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    source: text("source").notNull().default("inbound_whatsapp_stop"),
    sourceMessageId: text("source_message_id").notNull(),
  },
  (table) => [
    uniqueIndex("invoice_followup_whatsapp_opt_out_phone_unique_idx").on(
      table.businessPhoneNumberId,
      table.customerPhone,
    ),
    uniqueIndex("invoice_followup_whatsapp_opt_out_message_unique_idx").on(
      table.sourceMessageId,
    ),
  ],
);

export type InvoiceFollowupInvoice =
  typeof invoiceFollowupInvoices.$inferSelect;
export type NewInvoiceFollowupInvoice =
  typeof invoiceFollowupInvoices.$inferInsert;
