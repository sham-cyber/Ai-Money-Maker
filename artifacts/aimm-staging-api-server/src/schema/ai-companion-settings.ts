import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const aiCompanionSettings = pgTable(
  "ai_companion_settings",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    suggestionsEnabled: boolean("suggestions_enabled").notNull().default(false),
    healthTrackingEnabled: boolean("health_tracking_enabled").notNull().default(false),
    financeInsightsEnabled: boolean("finance_insights_enabled").notNull().default(false),
    callInsightsEnabled: boolean("call_insights_enabled").notNull().default(false),
    selectedHealthMetrics: text("selected_health_metrics")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    mealPreferences: text("meal_preferences"),
    allergyNotes: text("allergy_notes"),
    meetingPreferences: text("meeting_preferences"),
    entertainmentPreferences: text("entertainment_preferences"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("ai_companion_settings_owner_unique_idx").on(table.ownerId),
    index("ai_companion_settings_owner_updated_idx").on(
      table.ownerId,
      table.updatedAt,
    ),
  ],
);

export type AiCompanionSettings = typeof aiCompanionSettings.$inferSelect;
export type NewAiCompanionSettings = typeof aiCompanionSettings.$inferInsert;
