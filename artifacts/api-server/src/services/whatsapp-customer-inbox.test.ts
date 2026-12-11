import assert from "node:assert/strict";
import test from "node:test";
import {
  customerReplyWordCount,
  checkOwnerWhatsAppConnection,
  isCustomerReplyWindowOpen,
  normalizeCustomerReply,
  parseOwnerWhatsAppCredentials,
  sendWhatsAppCustomerTextReply,
  WHATSAPP_CUSTOMER_REPLY_WINDOW_MS,
} from "./whatsapp-customer-inbox";

test("parses only a complete owner-scoped WhatsApp credential pair", () => {
  assert.deepEqual(
    parseOwnerWhatsAppCredentials(
      JSON.stringify({ accessToken: "test-token-value", phoneNumberId: "123456789" }),
    ),
    { accessToken: "test-token-value", phoneNumberId: "123456789" },
  );
  assert.equal(
    parseOwnerWhatsAppCredentials(
      JSON.stringify({ accessToken: "short", phoneNumberId: "123456789" }),
    ),
    null,
  );
  assert.equal(parseOwnerWhatsAppCredentials("not-json"), null);
});

test("checks WhatsApp metadata with a read-only owner-token request", async () => {
  let receivedUrl = "";
  let receivedInit: RequestInit | undefined;
  const status = await checkOwnerWhatsAppConnection({
    credentials: { accessToken: "owner-token", phoneNumberId: "123456789" },
    apiVersion: "v23.0",
    fetcher: async (input, init) => {
      receivedUrl = String(input);
      receivedInit = init;
      return new Response(JSON.stringify({ id: "123456789" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });

  assert.equal(status, "connected");
  assert.equal(
    receivedUrl,
    "https://graph.facebook.com/v23.0/123456789?fields=id",
  );
  assert.equal(receivedInit?.method, "GET");
  assert.equal(
    (receivedInit?.headers as Record<string, string>).Authorization,
    "Bearer owner-token",
  );
});

test("does not report a disconnected or mismatched WhatsApp sender as active", async () => {
  const rejected = await checkOwnerWhatsAppConnection({
    credentials: { accessToken: "owner-token", phoneNumberId: "123456789" },
    apiVersion: "v23.0",
    fetcher: async () => new Response("{}", { status: 401 }),
  });
  const mismatched = await checkOwnerWhatsAppConnection({
    credentials: { accessToken: "owner-token", phoneNumberId: "123456789" },
    apiVersion: "v23.0",
    fetcher: async () =>
      new Response(JSON.stringify({ id: "987654321" }), { status: 200 }),
  });

  assert.equal(rejected, "reauthorize");
  assert.equal(mismatched, "unavailable");
});

test("reports Meta network failures without exposing credentials", async () => {
  const status = await checkOwnerWhatsAppConnection({
    credentials: { accessToken: "owner-token", phoneNumberId: "123456789" },
    apiVersion: "v23.0",
    fetcher: async () => {
      throw new Error("network failure");
    },
  });

  assert.equal(status, "unreachable");
});

test("allows free-form replies only inside the customer-initiated 24-hour window", () => {
  const now = new Date("2026-12-10T12:00:00.000Z");
  assert.equal(
    isCustomerReplyWindowOpen(
      new Date(now.getTime() - WHATSAPP_CUSTOMER_REPLY_WINDOW_MS + 1),
      now,
    ),
    true,
  );
  assert.equal(
    isCustomerReplyWindowOpen(
      new Date(now.getTime() - WHATSAPP_CUSTOMER_REPLY_WINDOW_MS),
      now,
    ),
    false,
  );
  assert.equal(isCustomerReplyWindowOpen(new Date(now.getTime() + 1), now), false);
});

test("normalizes replies and counts the shared 30-word cap", () => {
  const message = normalizeCustomerReply("  Please\u0000 send   the updated GST invoice. ");
  assert.equal(message, "Please send the updated GST invoice.");
  assert.equal(customerReplyWordCount(message), 6);
});

test("sends a text reply using the owner credential and returns only the provider id", async () => {
  let receivedUrl = "";
  let receivedInit: RequestInit | undefined;
  const result = await sendWhatsAppCustomerTextReply({
    credentials: { accessToken: "test-secret-token", phoneNumberId: "123456789" },
    customerPhone: "15551234567",
    body: "Thanks, we received your message.",
    apiVersion: "v23.0",
    fetcher: async (input, init) => {
      receivedUrl = String(input);
      receivedInit = init;
      return new Response(JSON.stringify({ messages: [{ id: "wamid.test" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });

  assert.deepEqual(result, { accepted: true, providerMessageId: "wamid.test" });
  assert.equal(
    receivedUrl,
    "https://graph.facebook.com/v23.0/123456789/messages",
  );
  assert.equal(receivedInit?.method, "POST");
  assert.equal(
    (receivedInit?.headers as Record<string, string>).Authorization,
    "Bearer test-secret-token",
  );
  assert.equal(
    JSON.parse(String(receivedInit?.body)).text.body,
    "Thanks, we received your message.",
  );
});
