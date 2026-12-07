import { createInsertSchema } from "drizzle-zod";
import {
  date,
  integer,
  pgTable,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const fraudGuardSenderDailyUsage = pgTable(
  "fraudguard_sender_daily_usage",
  {
    usageDate: date("usage_date", { mode: "string" }).primaryKey(),
    eventAttempts: integer("event_attempts").notNull().default(0),
    hardStopped: boolean("hard_stopped").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
);

export const insertFraudGuardSenderDailyUsageSchema = createInsertSchema(
  fraudGuardSenderDailyUsage,
).omit({ eventAttempts: true, hardStopped: true, updatedAt: true });

export type InsertFraudGuardSenderDailyUsage = z.infer<
  typeof insertFraudGuardSenderDailyUsageSchema
>;
export type FraudGuardSenderDailyUsage =
  typeof fraudGuardSenderDailyUsage.$inferSelect;
