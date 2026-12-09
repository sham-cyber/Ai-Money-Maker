import {
  index,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export type OwnerInboxAttachment = {
  objectPath: string;
  fileName: string;
  contentType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  fileSizeBytes: number;
};

export const ownerInboxMessages = pgTable(
  "owner_inbox_messages",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    contactKey: varchar("contact_key", { length: 100 }).notNull(),
    body: varchar("body", { length: 2_000 }).notNull().default(""),
    attachment: jsonb("attachment").$type<OwnerInboxAttachment | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("owner_inbox_messages_owner_contact_created_idx").on(
      table.ownerId,
      table.contactKey,
      table.createdAt,
    ),
    index("owner_inbox_messages_owner_created_idx").on(
      table.ownerId,
      table.createdAt,
    ),
  ],
);

export type OwnerInboxMessage = typeof ownerInboxMessages.$inferSelect;
export type NewOwnerInboxMessage = typeof ownerInboxMessages.$inferInsert;
