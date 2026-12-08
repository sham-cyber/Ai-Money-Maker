import {
  index,
  jsonb,
  primaryKey,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { pgTable } from "drizzle-orm/pg-core";

export const businessWorkflowVectorCache = pgTable(
  "business_workflow_vector_cache",
  {
    embeddingModel: varchar("embedding_model", { length: 180 }).notNull(),
    contentHash: varchar("content_hash", { length: 64 }).notNull(),
    vectorJson: jsonb("vector_json").$type<number[]>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "business_workflow_vector_cache_pk",
      columns: [table.embeddingModel, table.contentHash],
    }),
    index("business_workflow_vector_cache_model_idx").on(table.embeddingModel),
  ],
);

export type BusinessWorkflowVector = typeof businessWorkflowVectorCache.$inferSelect;
