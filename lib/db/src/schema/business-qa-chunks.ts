import {
  index,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { pgTable } from "drizzle-orm/pg-core";

export const businessQaChunks = pgTable(
  "business_qa_chunks",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    question: varchar("question", { length: 100 }).notNull(),
    answer: varchar("answer", { length: 100 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("business_qa_chunks_owner_question_unique_idx").on(
      table.ownerId,
      table.question,
    ),
    index("business_qa_chunks_owner_created_idx").on(
      table.ownerId,
      table.createdAt,
    ),
  ],
);

export type BusinessQaChunk = typeof businessQaChunks.$inferSelect;
export type NewBusinessQaChunk = typeof businessQaChunks.$inferInsert;
