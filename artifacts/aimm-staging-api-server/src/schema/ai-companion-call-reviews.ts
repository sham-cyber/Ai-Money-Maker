import {
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export const aiCompanionCallReviews = pgTable(
  "ai_companion_call_reviews",
  {
    id: serial("id").primaryKey(),
    ownerId: varchar("owner_id", { length: 255 }).notNull(),
    contactLabel: varchar("contact_label", { length: 120 }).notNull(),
    sourceFormat: varchar("source_format", { length: 16 }).notNull(),
    durationMs: integer("duration_ms"),
    transcript: text("transcript").notNull(),
    summary: text("summary").notNull(),
    staleTalkPercent: integer("stale_talk_percent").notNull(),
    staleTalkExplanation: text("stale_talk_explanation").notNull(),
    staleTalkExamples: jsonb("stale_talk_examples")
      .$type<string[]>()
      .notNull()
      .default([]),
    consentAttestedAt: timestamp("consent_attested_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ai_companion_call_reviews_owner_created_idx").on(
      table.ownerId,
      table.createdAt,
    ),
  ],
);

export type AiCompanionCallReview =
  typeof aiCompanionCallReviews.$inferSelect;
export type NewAiCompanionCallReview =
  typeof aiCompanionCallReviews.$inferInsert;
