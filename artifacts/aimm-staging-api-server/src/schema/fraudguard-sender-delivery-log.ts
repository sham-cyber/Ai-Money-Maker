import { createInsertSchema } from "drizzle-zod";
import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const fraudGuardSenderDeliveryLog = pgTable(
  "fraudguard_sender_delivery_log",
  {
    eventId: text("event_id").primaryKey(),
    eventType: text("event_type").notNull(),
    targetHost: text("target_host").notNull(),
    targetPath: text("target_path").notNull(),
    outcome: text("outcome").notNull(),
    httpStatus: integer("http_status"),
    requestId: text("request_id"),
    responseSummary: text("response_summary"),
    errorCode: text("error_code"),
    attemptedAt: timestamp("attempted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("fraudguard_sender_delivery_log_attempted_at_idx").on(table.attemptedAt)],
);

export const insertFraudGuardSenderDeliveryLogSchema = createInsertSchema(
  fraudGuardSenderDeliveryLog,
);

export type InsertFraudGuardSenderDeliveryLog = z.infer<
  typeof insertFraudGuardSenderDeliveryLogSchema
>;
export type FraudGuardSenderDeliveryLog =
  typeof fraudGuardSenderDeliveryLog.$inferSelect;
