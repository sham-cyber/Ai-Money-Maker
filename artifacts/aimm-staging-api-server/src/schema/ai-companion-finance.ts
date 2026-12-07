import {
  date,
  index,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const aiCompanionTransactionDirection = pgEnum(
  "ai_companion_transaction_direction",
  ["inflow", "outflow", "unknown"],
);

export const aiCompanionBankReviewStatus = pgEnum(
  "ai_companion_bank_review_status",
  ["pending", "confirmed", "rejected"],
);

export const aiCompanionBankMessages = pgTable(
  "ai_companion_bank_messages",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    sourceText: text("source_text").notNull(),
    transactionDate: date("transaction_date", { mode: "string" }),
    direction: aiCompanionTransactionDirection("direction")
      .notNull()
      .default("unknown"),
    amount: numeric("amount", { precision: 14, scale: 2, mode: "number" }),
    merchant: text("merchant"),
    category: text("category"),
    aiNote: text("ai_note").notNull(),
    status: aiCompanionBankReviewStatus("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ai_companion_bank_owner_created_idx").on(
      table.ownerId,
      table.createdAt,
    ),
    index("ai_companion_bank_owner_status_date_idx").on(
      table.ownerId,
      table.status,
      table.transactionDate,
    ),
  ],
);

export type AiCompanionBankMessage =
  typeof aiCompanionBankMessages.$inferSelect;
export type NewAiCompanionBankMessage =
  typeof aiCompanionBankMessages.$inferInsert;
