import {
  index,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const aiCompanionSuggestionKind = pgEnum(
  "ai_companion_suggestion_kind",
  ["meal", "meeting", "entertainment"],
);

export const aiCompanionSuggestions = pgTable(
  "ai_companion_suggestions",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    kind: aiCompanionSuggestionKind("kind").notNull(),
    title: text("title").notNull(),
    content: text("content").notNull(),
    caveat: text("caveat"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ai_companion_suggestions_owner_created_idx").on(
      table.ownerId,
      table.createdAt,
    ),
  ],
);

export type AiCompanionSuggestion =
  typeof aiCompanionSuggestions.$inferSelect;
export type NewAiCompanionSuggestion =
  typeof aiCompanionSuggestions.$inferInsert;
