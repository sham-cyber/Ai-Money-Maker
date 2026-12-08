import {
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { pgTable } from "drizzle-orm/pg-core";
import { businessProducts } from "./business-products";

export const businessProductVectorCache = pgTable(
  "business_product_vector_cache",
  {
    ownerId: text("owner_id").notNull(),
    productId: integer("product_id").notNull(),
    embeddingModel: varchar("embedding_model", { length: 180 }).notNull(),
    contentHash: varchar("content_hash", { length: 64 }).notNull(),
    chunkText: text("chunk_text").notNull(),
    vectorJson: jsonb("vector_json").$type<number[]>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "business_product_vector_cache_pk",
      columns: [table.ownerId, table.productId, table.embeddingModel],
    }),
    foreignKey({
      name: "business_product_vector_cache_product_owner_fk",
      columns: [table.ownerId, table.productId],
      foreignColumns: [businessProducts.ownerId, businessProducts.id],
    }).onDelete("cascade"),
    index("business_product_vector_cache_owner_model_idx").on(
      table.ownerId,
      table.embeddingModel,
    ),
    index("business_product_vector_cache_hash_idx").on(
      table.embeddingModel,
      table.contentHash,
    ),
  ],
);

export type BusinessProductVector = typeof businessProductVectorCache.$inferSelect;
