import {
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { invoiceFollowupInvoices } from "./invoice-followup";

export const invoiceFollowupCallMode = pgEnum("invoice_followup_call_mode", [
  "manual",
  "ai_voice",
]);

export const invoiceFollowupCallStatus = pgEnum(
  "invoice_followup_call_status",
  [
    "scheduled",
    "awaiting_owner_approval",
    "awaiting_setup",
    "completed",
    "cancelled",
  ],
);

export const invoiceFollowupCallPermissionType = pgEnum(
  "invoice_followup_call_permission_type",
  ["temporary", "permanent"],
);

export const invoiceFollowupCalls = pgTable(
  "invoice_followup_calls",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    invoiceId: integer("invoice_id")
      .notNull()
      .references(() => invoiceFollowupInvoices.id, { onDelete: "cascade" }),
    contactName: text("contact_name").notNull(),
    contactPhone: text("contact_phone").notNull(),
    mode: invoiceFollowupCallMode("mode").notNull(),
    status: invoiceFollowupCallStatus("status").notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    callPermissionType: invoiceFollowupCallPermissionType(
      "call_permission_type",
    ),
    callPermissionGrantedAt: timestamp("call_permission_granted_at", {
      withTimezone: true,
    }),
    callPermissionEvidence: text("call_permission_evidence"),
    ownerApprovedAt: timestamp("owner_approved_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    outcome: text("outcome"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("invoice_followup_calls_owner_schedule_idx").on(
      table.ownerId,
      table.scheduledAt,
    ),
    index("invoice_followup_calls_invoice_idx").on(table.invoiceId),
  ],
);

export type InvoiceFollowupCall =
  typeof invoiceFollowupCalls.$inferSelect;
export type NewInvoiceFollowupCall =
  typeof invoiceFollowupCalls.$inferInsert;
