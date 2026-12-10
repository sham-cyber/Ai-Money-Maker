import {
  index,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const whatsappCustomerContacts = pgTable(
  "whatsapp_customer_contacts",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    businessPhoneNumberId: text("business_phone_number_id").notNull(),
    customerPhone: text("customer_phone").notNull(),
    customerName: text("customer_name"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("whatsapp_customer_contacts_owner_number_unique_idx").on(
      table.ownerId,
      table.businessPhoneNumberId,
      table.customerPhone,
    ),
    index("whatsapp_customer_contacts_owner_archived_idx").on(
      table.ownerId,
      table.archivedAt,
    ),
  ],
);

export type WhatsAppCustomerContact =
  typeof whatsappCustomerContacts.$inferSelect;
