import {
  date,
  index,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const aiCompanionHealthEntries = pgTable(
  "ai_companion_health_entries",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    metric: text("metric").notNull(),
    value: numeric("value", { precision: 12, scale: 2, mode: "number" }).notNull(),
    unit: text("unit").notNull(),
    monthKey: date("month_key", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("ai_companion_health_owner_metric_month_unique_idx").on(
      table.ownerId,
      table.metric,
      table.monthKey,
    ),
    index("ai_companion_health_owner_month_idx").on(
      table.ownerId,
      table.monthKey,
    ),
  ],
);

export type AiCompanionHealthEntry =
  typeof aiCompanionHealthEntries.$inferSelect;
export type NewAiCompanionHealthEntry =
  typeof aiCompanionHealthEntries.$inferInsert;
