import { createInsertSchema } from "drizzle-zod";
import { boolean, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const invoiceFollowupSettings = pgTable("invoice_followup_settings", {
  ownerId: text("owner_id").primaryKey(),
  sieEnabled: boolean("sie_enabled").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertInvoiceFollowupSettingsSchema = createInsertSchema(
  invoiceFollowupSettings,
).omit({ updatedAt: true });

export type InsertInvoiceFollowupSettings = z.infer<
  typeof insertInvoiceFollowupSettingsSchema
>;
export type InvoiceFollowupSettings =
  typeof invoiceFollowupSettings.$inferSelect;
