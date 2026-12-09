import {
  integer,
  index,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { pgTable } from "drizzle-orm/pg-core";

export const businessAnswerDictionary = pgTable(
  "business_answer_dictionary",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    requestHash: varchar("request_hash", { length: 64 }).notNull(),
    question: varchar("question", { length: 500 }).notNull(),
    answer: text("answer").notNull(),
    answerHash: varchar("answer_hash", { length: 64 }).notNull(),
    feedbackStatus: varchar("feedback_status", { length: 8 })
      .$type<"ok" | "not_ok" | null>(),
    feedbackAt: timestamp("feedback_at", { withTimezone: true }),
    codeReuseCount: integer("code_reuse_count").notNull().default(0),
    answerBytesSavedTotal: integer("answer_bytes_saved_total").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("business_answer_dictionary_owner_request_unique_idx").on(
      table.ownerId,
      table.requestHash,
      table.answerHash,
    ),
    index("business_answer_dictionary_owner_created_idx").on(
      table.ownerId,
      table.createdAt,
    ),
  ],
);

export type BusinessAnswerDictionaryEntry =
  typeof businessAnswerDictionary.$inferSelect;
