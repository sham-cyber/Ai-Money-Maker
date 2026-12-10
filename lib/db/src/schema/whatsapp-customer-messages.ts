import { sql } from "drizzle-orm";
import {
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type WhatsAppCustomerMessageDirection = "inbound" | "outbound";
export type WhatsAppCustomerMessageStatus =
  | "received"
  | "sending"
  | "sent"
  | "delivered"
  | "read"
  | "failed"
  | "uncertain";

export const whatsappCustomerMessages = pgTable(
  "whatsapp_customer_messages",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    businessPhoneNumberId: text("business_phone_number_id").notNull(),
    customerPhone: text("customer_phone").notNull(),
    customerName: text("customer_name"),
    direction: text("direction")
      .$type<WhatsAppCustomerMessageDirection>()
      .notNull(),
    body: text("body").notNull(),
    providerMessageId: text("provider_message_id"),
    requestId: text("request_id"),
    status: text("status")
      .$type<WhatsAppCustomerMessageStatus>()
      .notNull(),
    statusAt: timestamp("status_at", { withTimezone: true }),
    errorCode: integer("error_code"),
    errorSubcode: integer("error_subcode"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("whatsapp_customer_messages_owner_conversation_created_idx").on(
      table.ownerId,
      table.businessPhoneNumberId,
      table.customerPhone,
      table.createdAt,
    ),
    uniqueIndex("whatsapp_customer_messages_provider_id_unique_idx")
      .on(table.businessPhoneNumberId, table.providerMessageId)
      .where(sql`${table.providerMessageId} IS NOT NULL`),
    uniqueIndex("whatsapp_customer_messages_owner_request_unique_idx")
      .on(table.ownerId, table.requestId)
      .where(sql`${table.requestId} IS NOT NULL`),
  ],
);

export type WhatsAppCustomerMessage =
  typeof whatsappCustomerMessages.$inferSelect;
