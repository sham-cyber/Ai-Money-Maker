import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decryptOwnerCredential,
  encryptOwnerCredential,
  hashOwnerSecret,
  verifyOwnerSecret,
} from "./owner-api-vault";

test("owner API credentials are encrypted and can be decrypted", () => {
  process.env.SESSION_SECRET = "test-session-secret-with-sufficient-entropy";
  const secret = "sie-test-key-value";
  const encrypted = encryptOwnerCredential(secret);
  assert.notEqual(encrypted.encryptedValue, secret);
  assert.equal(decryptOwnerCredential(encrypted), secret);
});

test("owner credential encryption rejects tampering", () => {
  process.env.SESSION_SECRET = "test-session-secret-with-sufficient-entropy";
  const encrypted = encryptOwnerCredential("private-api-token");
  assert.throws(() =>
    decryptOwnerCredential({ ...encrypted, authTag: Buffer.alloc(16).toString("base64") }),
  );
});

test("owner passwords and PINs are stored as scrypt hashes", async () => {
  const hash = await hashOwnerSecret("correct horse battery staple");
  assert.notEqual(hash, "correct horse battery staple");
  assert.equal(await verifyOwnerSecret("correct horse battery staple", hash), true);
  assert.equal(await verifyOwnerSecret("wrong value", hash), false);
});
