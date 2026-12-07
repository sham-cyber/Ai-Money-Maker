import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const socialInquiryChannel = pgEnum("social_inquiry_channel", [
  "whatsapp",
  "instagram",
  "telegram",
  "youtube",
]);

export const socialInquiryIntent = pgEnum("social_inquiry_intent", [
  "invoice_or_payment",
  "product_or_quote",
  "support",
  "other",
]);

export const socialInquirySourceMode = pgEnum("social_inquiry_source_mode", [
  "manual",
  "demo",
  "telegram",
  "meta",
  "youtube",
]);

export const socialInquiryReviewStatus = pgEnum(
  "social_inquiry_review_status",
  ["awaiting_review", "reviewed", "dismissed"],
);

export const socialInquiries = pgTable(
  "social_inquiries",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    channel: socialInquiryChannel("channel").notNull(),
    sourceMode: socialInquirySourceMode("source_mode")
      .notNull()
      .default("manual"),
    externalEventId: text("external_event_id"),
    sourceUrl: text("source_url"),
    senderLabel: text("sender_label"),
    messageText: text("message_text").notNull(),
    summary: text("summary"),
    intent: socialInquiryIntent("intent"),
    keyDetails: jsonb("key_details").$type<string[]>().notNull().default([]),
    reviewStatus: socialInquiryReviewStatus("review_status")
      .notNull()
      .default("awaiting_review"),
    whatsappOptIn: boolean("whatsapp_opt_in").notNull().default(false),
    whatsappOptInAt: timestamp("whatsapp_opt_in_at", { withTimezone: true }),
    consentEvidence: text("consent_evidence"),
    analyzedAt: timestamp("analyzed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("social_inquiries_owner_created_idx").on(
      table.ownerId,
      table.createdAt,
    ),
    index("social_inquiries_owner_status_idx").on(
      table.ownerId,
      table.reviewStatus,
    ),
    uniqueIndex("social_inquiries_owner_event_unique_idx")
      .on(table.ownerId, table.channel, table.externalEventId)
      .where(sql`${table.externalEventId} IS NOT NULL`),
  ],
);

export type SocialInquiry = typeof socialInquiries.$inferSelect;
export type NewSocialInquiry = typeof socialInquiries.$inferInsert;
