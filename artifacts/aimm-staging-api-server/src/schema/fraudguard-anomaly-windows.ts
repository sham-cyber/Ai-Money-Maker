import { createInsertSchema } from "drizzle-zod";
import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export type FraudGuardAnomalySignal = {
  type: "call_velocity" | "token_volume";
  observed: number;
  baseline: number;
  multiplier: number | null;
};

export const fraudGuardAnomalyWindows = pgTable(
  "fraudguard_anomaly_windows",
  {
    ownerRef: text("owner_ref").notNull(),
    windowStartedAt: timestamp("window_started_at", {
      withTimezone: true,
    }).notNull(),
    callCount: integer("call_count").notNull().default(0),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    signals: jsonb("signals")
      .$type<FraudGuardAnomalySignal[]>()
      .notNull()
      .default([]),
    alertedAt: timestamp("alerted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    primaryKey({ columns: [table.ownerRef, table.windowStartedAt] }),
    index("fraudguard_anomaly_windows_retention_idx").on(
      table.windowStartedAt,
    ),
  ],
);

export const insertFraudGuardAnomalyWindowSchema = createInsertSchema(
  fraudGuardAnomalyWindows,
).omit({
  callCount: true,
  inputTokens: true,
  outputTokens: true,
  signals: true,
  alertedAt: true,
  updatedAt: true,
});

export const fraudGuardAnomalyOwnerState = pgTable(
  "fraudguard_anomaly_owner_state",
  {
    ownerRef: text("owner_ref").primaryKey(),
    lastAlertAt: timestamp("last_alert_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
);

export const insertFraudGuardAnomalyOwnerStateSchema = createInsertSchema(
  fraudGuardAnomalyOwnerState,
).omit({ lastAlertAt: true, updatedAt: true });

export type InsertFraudGuardAnomalyWindow = z.infer<
  typeof insertFraudGuardAnomalyWindowSchema
>;
export type FraudGuardAnomalyWindow =
  typeof fraudGuardAnomalyWindows.$inferSelect;
export type InsertFraudGuardAnomalyOwnerState = z.infer<
  typeof insertFraudGuardAnomalyOwnerStateSchema
>;
export type FraudGuardAnomalyOwnerState =
  typeof fraudGuardAnomalyOwnerState.$inferSelect;
