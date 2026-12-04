import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const ownerApiSecuritySettings = pgTable("owner_api_security_settings", {
  ownerId: text("owner_id").primaryKey(),
  apiPasswordHash: text("api_password_hash"),
  aiPinHash: text("ai_pin_hash"),
  apiPasswordFailures: integer("api_password_failures").notNull().default(0),
  apiPasswordLockedUntil: timestamp("api_password_locked_until", {
    withTimezone: true,
  }),
  aiPinFailures: integer("ai_pin_failures").notNull().default(0),
  aiPinLockedUntil: timestamp("ai_pin_locked_until", {
    withTimezone: true,
  }),
  fraudGuardEventsStopped: boolean("fraudguard_events_stopped")
    .notNull()
    .default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const ownerApiCredentials = pgTable(
  "owner_api_credentials",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    provider: text("provider").notNull(),
    encryptedValue: text("encrypted_value").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("owner_api_credentials_owner_provider_unique_idx").on(
      table.ownerId,
      table.provider,
    ),
  ],
);

export type OwnerApiSecuritySettings =
  typeof ownerApiSecuritySettings.$inferSelect;
export type OwnerApiCredential = typeof ownerApiCredentials.$inferSelect;
