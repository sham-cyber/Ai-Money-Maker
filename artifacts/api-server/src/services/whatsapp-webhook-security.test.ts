import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { isMetaWebhookSignatureValid } from "./whatsapp-webhook-security";

test("accepts only a matching Meta HMAC signature for the exact raw body", () => {
  const rawBody = Buffer.from('{"object":"instagram","entry":[]}');
  const appSecret = "test-app-secret";
  const signature = `sha256=${createHmac("sha256", appSecret)
    .update(rawBody)
    .digest("hex")}`;

  assert.equal(isMetaWebhookSignatureValid(rawBody, signature, appSecret), true);
  assert.equal(
    isMetaWebhookSignatureValid(
      Buffer.from('{"object":"instagram","entry":[{}]}'),
      signature,
      appSecret,
    ),
    false,
  );
  assert.equal(
    isMetaWebhookSignatureValid(rawBody, "sha256=invalid", appSecret),
    false,
  );
  assert.equal(isMetaWebhookSignatureValid(rawBody, signature, ""), false);
});
