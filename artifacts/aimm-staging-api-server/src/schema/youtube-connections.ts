import {
  index,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const youtubeConnections = pgTable("youtube_connections", {
  ownerId: text("owner_id").primaryKey(),
  channelId: text("channel_id").notNull(),
  channelTitle: text("channel_title").notNull(),
  selectedAt: timestamp("selected_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const youtubeOAuthStates = pgTable(
  "youtube_oauth_states",
  {
    stateHash: text("state_hash").primaryKey(),
    ownerId: text("owner_id").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("youtube_oauth_state_expiry_idx").on(table.expiresAt)],
);
