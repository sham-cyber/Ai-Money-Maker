import { createInsertSchema } from "drizzle-zod";
import { boolean, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const invoiceFollowupSettings = pgTable("invoice_followup_settings", {
  ownerId: text("owner_id").primaryKey(),
  sieEnabled: boolean("sie_enabled").notNull().default(false),
  aiEnabledUntil: timestamp("ai_enabled_until", { withTimezone: true }),
  aiHardStopAt: timestamp("ai_hard_stop_at", { withTimezone: true }),
  aiSessionStartedAt: timestamp("ai_session_started_at", { withTimezone: true }),
  aiTotalUsageSeconds: integer("ai_total_usage_seconds").notNull().default(0),
  sieCallTimestamps: jsonb("sie_call_timestamps")
    .$type<number[]>()
    .notNull()
    .default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertInvoiceFollowupSettingsSchema = createInsertSchema(
  invoiceFollowupSettings,
).omit({ sieCallTimestamps: true, updatedAt: true });

export type InsertInvoiceFollowupSettings = z.infer<
  typeof insertInvoiceFollowupSettingsSchema
>;
export type InvoiceFollowupSettings =
  typeof invoiceFollowupSettings.$inferSelect;
