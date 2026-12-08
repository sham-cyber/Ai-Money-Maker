import {
  index,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { pgTable } from "drizzle-orm/pg-core";

export const businessProducts = pgTable(
  "business_products",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    name: varchar("name", { length: 180 }).notNull(),
    category: varchar("category", { length: 120 }).notNull().default(""),
    spec: varchar("spec", { length: 300 }).notNull().default(""),
    material: varchar("material", { length: 200 }).notNull().default(""),
    price: varchar("price", { length: 120 }).notNull().default(""),
    notes: varchar("notes", { length: 1_000 }).notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("business_products_owner_id_unique_idx").on(
      table.ownerId,
      table.id,
    ),
    index("business_products_owner_updated_idx").on(
      table.ownerId,
      table.updatedAt,
    ),
  ],
);

export type BusinessProduct = typeof businessProducts.$inferSelect;
export type NewBusinessProduct = typeof businessProducts.$inferInsert;
