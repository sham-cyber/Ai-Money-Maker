import assert from "node:assert/strict";
import test from "node:test";
import {
  hasOwnerInboxFileSignature,
  isOwnerInboxAttachmentPath,
  normalizeOwnerInboxBody,
  ownerInboxOwnerScope,
  ownerInboxWordCount,
  safeOwnerInboxFileName,
} from "./owner-inbox";

test("inbox text is normalized and counted after control-byte removal", () => {
  const text = normalizeOwnerInboxBody("  Please\u0000  review   this invoice. ");
  assert.equal(text, "Please review this invoice.");
  assert.equal(ownerInboxWordCount(text), 4);
  assert.equal(ownerInboxWordCount("one two three four five"), 5);
});

test("inbox attachment paths are scoped to one owner", () => {
  const path = `/objects/owner-inbox/${ownerInboxOwnerScope("owner-a")}/file-1`;
  assert.equal(isOwnerInboxAttachmentPath(path, "owner-a"), true);
  assert.equal(isOwnerInboxAttachmentPath(path, "owner-b"), false);
});

test("attachment names cannot inject paths or response headers", () => {
  assert.equal(safeOwnerInboxFileName('../receipt".pdf'), ".._receipt_.pdf");
});

test("inbox uploads require file bytes to match the declared type", () => {
  assert.equal(hasOwnerInboxFileSignature("image/jpeg", Uint8Array.from([0xff, 0xd8, 0xff])), true);
  assert.equal(
    hasOwnerInboxFileSignature(
      "image/png",
      Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ),
    true,
  );
  assert.equal(
    hasOwnerInboxFileSignature(
      "image/webp",
      new TextEncoder().encode("RIFF0000WEBP"),
    ),
    true,
  );
  assert.equal(
    hasOwnerInboxFileSignature(
      "application/pdf",
      new TextEncoder().encode("%PDF-"),
    ),
    true,
  );
  assert.equal(
    hasOwnerInboxFileSignature("image/png", new TextEncoder().encode("<html>")),
    false,
  );
});
