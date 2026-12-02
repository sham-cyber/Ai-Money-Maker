import {
  index,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const metaSocialChannel = pgEnum("meta_social_channel", [
  "whatsapp",
  "instagram",
]);

export const metaSocialConnections = pgTable(
  "meta_social_connections",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    channel: metaSocialChannel("channel").notNull(),
    businessAccountId: text("business_account_id").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    displayName: text("display_name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("meta_social_channel_provider_unique_idx").on(
      table.channel,
      table.providerAccountId,
    ),
    uniqueIndex("meta_social_owner_asset_unique_idx").on(
      table.ownerId,
      table.channel,
      table.providerAccountId,
    ),
    index("meta_social_owner_channel_idx").on(table.ownerId, table.channel),
  ],
);

export const metaSocialOAuthStates = pgTable(
  "meta_social_oauth_states",
  {
    stateHash: text("state_hash").primaryKey(),
    ownerId: text("owner_id").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("meta_social_oauth_state_expiry_idx").on(table.expiresAt)],
);

export type MetaSocialConnection = typeof metaSocialConnections.$inferSelect;
export type NewMetaSocialConnection = typeof metaSocialConnections.$inferInsert;
