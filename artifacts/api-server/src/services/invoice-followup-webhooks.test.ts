import assert from "node:assert/strict";
import test from "node:test";
import {
  extractWhatsAppCustomerInboxStatusEvents,
  getWelcomeStatusUpdate,
} from "./invoice-followup-webhooks";

const deliveredAt = new Date("2026-12-01T09:01:00.000Z");
const readAt = new Date("2026-12-01T09:02:00.000Z");

test("welcome delivery callbacks advance accepted messages to delivered and read", () => {
  const delivered = getWelcomeStatusUpdate(
    { status: "sent", deliveredAt: null, readAt: null },
    { messageId: "wamid.1", status: "delivered", timestamp: deliveredAt },
  );

  assert.equal(delivered?.status, "delivered");
  assert.equal(delivered?.deliveredAt, deliveredAt);
  assert.equal(delivered?.lastError, null);

  const read = getWelcomeStatusUpdate(
    { status: "delivered", deliveredAt, readAt: null },
    { messageId: "wamid.1", status: "read", timestamp: readAt },
  );

  assert.equal(read?.status, "read");
  assert.equal(read?.deliveredAt, deliveredAt);
  assert.equal(read?.readAt, readAt);
});

test("duplicate and out-of-order welcome callbacks do not regress status", () => {
  const current = { status: "read" as const, deliveredAt, readAt };

  assert.equal(
    getWelcomeStatusUpdate(current, {
      messageId: "wamid.1",
      status: "read",
      timestamp: readAt,
    }),
    null,
  );
  assert.equal(
    getWelcomeStatusUpdate(current, {
      messageId: "wamid.1",
      status: "delivered",
      timestamp: deliveredAt,
    }),
    null,
  );
});

test("welcome failure is shown until a later delivery receipt supersedes it", () => {
  const failed = getWelcomeStatusUpdate(
    { status: "sent", deliveredAt: null, readAt: null },
    {
      messageId: "wamid.1",
      status: "failed",
      timestamp: deliveredAt,
    },
  );
  assert.equal(failed?.status, "failed");
  assert.match(failed?.lastError ?? "", /could not be delivered/);

  const delivered = getWelcomeStatusUpdate(
    { status: "failed", deliveredAt: null, readAt: null },
    {
      messageId: "wamid.1",
      status: "delivered",
      timestamp: readAt,
    },
  );
  assert.equal(delivered?.status, "delivered");
  assert.equal(delivered?.lastError, null);
});

test("welcome callbacks cannot update records that have not been accepted", () => {
  assert.equal(
    getWelcomeStatusUpdate(
      { status: "scheduled", deliveredAt: null, readAt: null },
      { messageId: "wamid.1", status: "read", timestamp: readAt },
    ),
    null,
  );
});

test("customer inbox status extraction matches business number and validates event data", () => {
  const events = extractWhatsAppCustomerInboxStatusEvents({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: "123456789012345" },
              statuses: [
                { id: "wamid.outbound", status: "delivered", timestamp: "1796624460" },
                { id: "invalid", status: "queued", timestamp: "1796624460" },
              ],
            },
          },
        ],
      },
    ],
  });

  assert.deepEqual(events, [
    {
      businessPhoneNumberId: "123456789012345",
      messageId: "wamid.outbound",
      status: "delivered",
      timestamp: new Date(1_796_624_460_000),
    },
  ]);
});
