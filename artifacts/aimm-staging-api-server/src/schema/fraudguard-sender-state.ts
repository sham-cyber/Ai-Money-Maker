import { createInsertSchema } from "drizzle-zod";
import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const fraudGuardSenderState = pgTable("fraudguard_sender_state", {
  id: text("id").primaryKey(),
  lastScheduledAt: timestamp("last_scheduled_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertFraudGuardSenderStateSchema = createInsertSchema(
  fraudGuardSenderState,
).omit({ lastScheduledAt: true, updatedAt: true });

export type InsertFraudGuardSenderState = z.infer<
  typeof insertFraudGuardSenderStateSchema
>;
export type FraudGuardSenderState = typeof fraudGuardSenderState.$inferSelect;
