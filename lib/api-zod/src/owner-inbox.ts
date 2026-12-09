import { z } from "zod/v4";

export const OwnerInboxContactKey = z
  .string()
  .min(1)
  .max(100)
  .regex(
    /^(owner|boss|supervisor|department:(finance|sales|hr|production|marketing|calling|scrap)|manager:[1-9]\d{0,8})$/,
  );

export const OwnerInboxAttachment = z.object({
  objectPath: z.string().min(1).max(512),
  fileName: z.string().min(1).max(160),
  contentType: z.enum([
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
  ]),
  fileSizeBytes: z.number().int().min(1).max(5 * 1024 * 1024),
}).strict();

export const CreateOwnerInboxMessageBody = z.object({
  contactKey: OwnerInboxContactKey,
  body: z.string().max(2_000).default(""),
  attachment: OwnerInboxAttachment.optional(),
}).strict().refine(
  (value) => value.body.trim().length > 0 || Boolean(value.attachment),
  "Add a message or attach a file.",
);

export const RequestOwnerInboxAttachmentUploadBody = z.object({
  fileName: z.string().trim().min(1).max(160),
  contentType: z.enum([
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
  ]),
  fileSizeBytes: z.number().int().min(1).max(5 * 1024 * 1024),
}).strict();

export const OwnerInboxMessage = z.object({
  id: z.number().int().positive(),
  contactKey: OwnerInboxContactKey,
  sender: z.literal("owner"),
  body: z.string(),
  attachment: OwnerInboxAttachment.nullable(),
  deliveryState: z.literal("saved_in_app"),
  createdAt: z.string().datetime(),
});

export const OwnerInboxMessagesResponse = z.array(OwnerInboxMessage);

export const RequestOwnerInboxAttachmentUploadResponse = z.object({
  uploadURL: z.string().url(),
  objectPath: z.string().min(1).max(512),
});

export type OwnerInboxAttachmentInput = z.infer<typeof OwnerInboxAttachment>;
export type CreateOwnerInboxMessageInput = z.infer<
  typeof CreateOwnerInboxMessageBody
>;
