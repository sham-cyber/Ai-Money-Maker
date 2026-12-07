import {
  index,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const telegramConnectionState = pgEnum("telegram_connection_state", [
  "pending",
  "active",
  "cleanup_pending",
]);

export const telegramConnections = pgTable(
  "telegram_connections",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    telegramBotId: text("telegram_bot_id").notNull(),
    botUsername: text("bot_username").notNull(),
    botFirstName: text("bot_first_name").notNull(),
    webhookSecretHash: text("webhook_secret_hash").notNull(),
    state: telegramConnectionState("state").notNull().default("pending"),
    connectedAt: timestamp("connected_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("telegram_connections_owner_unique_idx").on(table.ownerId),
    uniqueIndex("telegram_connections_bot_unique_idx").on(table.telegramBotId),
    uniqueIndex("telegram_connections_secret_hash_unique_idx").on(
      table.webhookSecretHash,
    ),
    index("telegram_connections_state_idx").on(table.state),
  ],
);

export type TelegramConnection = typeof telegramConnections.$inferSelect;
export type NewTelegramConnection = typeof telegramConnections.$inferInsert;
