import {
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { whatsappCustomerContacts } from "./whatsapp-customer-contacts";

export type WhatsAppCustomerCallTaskStatus =
  | "scheduled"
  | "completed"
  | "cancelled";

export const whatsappCustomerCallTasks = pgTable(
  "whatsapp_customer_call_tasks",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    contactId: integer("contact_id")
      .notNull()
      .references(() => whatsappCustomerContacts.id, { onDelete: "cascade" }),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    status: text("status")
      .$type<WhatsAppCustomerCallTaskStatus>()
      .notNull()
      .default("scheduled"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    outcome: text("outcome"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("whatsapp_customer_call_tasks_owner_schedule_idx").on(
      table.ownerId,
      table.scheduledAt,
    ),
    index("whatsapp_customer_call_tasks_contact_idx").on(table.contactId),
  ],
);

export type WhatsAppCustomerCallTask =
  typeof whatsappCustomerCallTasks.$inferSelect;
