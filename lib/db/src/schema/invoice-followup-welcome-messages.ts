import {
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const invoiceFollowupWelcomeMessageStatus = pgEnum(
  "invoice_followup_welcome_status",
  ["awaiting_setup", "scheduled", "sending", "sent", "failed", "cancelled"],
);

export const invoiceFollowupWelcomeMessages = pgTable(
  "invoice_followup_welcome_messages",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    recipientName: text("recipient_name").notNull(),
    recipientPhone: text("recipient_phone").notNull(),
    consentGrantedAt: timestamp("consent_granted_at", {
      withTimezone: true,
    }).notNull(),
    consentEvidence: text("consent_evidence").notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    status: invoiceFollowupWelcomeMessageStatus("status")
      .notNull()
      .default("awaiting_setup"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    providerMessageId: text("provider_message_id"),
    lastError: text("last_error"),
    attempts: integer("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("invoice_followup_welcome_owner_schedule_idx").on(
      table.ownerId,
      table.scheduledAt,
    ),
    index("invoice_followup_welcome_dispatch_idx").on(
      table.status,
      table.scheduledAt,
    ),
  ],
);

export type InvoiceFollowupWelcomeMessage =
  typeof invoiceFollowupWelcomeMessages.$inferSelect;
export type NewInvoiceFollowupWelcomeMessage =
  typeof invoiceFollowupWelcomeMessages.$inferInsert;
