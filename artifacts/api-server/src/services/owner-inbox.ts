import { createHash } from "node:crypto";

export const OWNER_INBOX_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const OWNER_INBOX_MAX_WORDS = 30;

export const OWNER_INBOX_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export function normalizeOwnerInboxBody(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

export function ownerInboxWordCount(value: string): number {
  return normalizeOwnerInboxBody(value).split(/\s+/u).filter(Boolean).length;
}

export function ownerInboxOwnerScope(ownerId: string): string {
  return createHash("sha256").update(ownerId).digest("hex").slice(0, 32);
}

export function ownerInboxAttachmentPrefix(ownerId: string): string {
  return `/objects/owner-inbox/${ownerInboxOwnerScope(ownerId)}/`;
}

export function isOwnerInboxAttachmentPath(
  objectPath: string,
  ownerId: string,
): boolean {
  return objectPath.startsWith(ownerInboxAttachmentPrefix(ownerId));
}

export function safeOwnerInboxFileName(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f/\\"]/gu, "_")
    .trim()
    .slice(0, 160);
}

export function hasOwnerInboxFileSignature(
  contentType: string,
  bytes: Uint8Array,
): boolean {
  switch (contentType) {
    case "image/jpeg":
      return bytes.length >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff;
    case "image/png":
      return bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a;
    case "image/webp":
      return bytes.length >= 12 &&
        String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
        String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
    case "application/pdf":
      return bytes.length >= 5 &&
        String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
    default:
      return false;
  }
}
