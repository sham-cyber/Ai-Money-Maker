import assert from "node:assert/strict";
import test from "node:test";
import { extractTelegramInquiry } from "./telegram-webhook";

test("extracts private user messages with stable bot-scoped event IDs", () => {
  assert.deepEqual(
    extractTelegramInquiry(
      {
        update_id: 9182,
        message: {
          message_id: 42,
          chat: { id: 123, type: "private" },
          from: { id: 123, username: "customer_1" },
          text: "  Can you send a quote?  ",
        },
      },
      "bot-7",
    ),
    {
      eventId: "bot-7:9182",
      messageId: 42,
      senderLabel: "@customer_1",
      messageText: "Can you send a quote?",
    },
  );
});

test("retains captions and marks private attachments for owner review", () => {
  const captioned = extractTelegramInquiry(
    {
      update_id: 2,
      message: {
        message_id: 3,
        chat: { id: 123, type: "private" },
        from: { id: 123, first_name: "Ari" },
        caption: "Here is the receipt",
        photo: [{}],
      },
    },
    "bot-7",
  );
  assert.equal(captioned?.messageText, "Here is the receipt");
  assert.equal(captioned?.senderLabel, "Ari");

  const attachment = extractTelegramInquiry(
    {
      update_id: 4,
      message: {
        message_id: 5,
        chat: { id: 123, type: "private" },
        from: { id: 123 },
        voice: { file_id: "not-stored" },
      },
    },
    "bot-7",
  );
  assert.equal(
    attachment?.messageText,
    "Received a Telegram message with an attachment or unsupported content.",
  );
});

test("ignores group messages, bot messages, and malformed updates", () => {
  const groupMessage = {
    update_id: 1,
    message: {
      message_id: 1,
      chat: { id: -100, type: "group" },
      from: { id: 123 },
      text: "Group message",
    },
  };
  const botMessage = {
    update_id: 2,
    message: {
      message_id: 2,
      chat: { id: 123, type: "private" },
      from: { id: 123, is_bot: true },
      text: "Bot message",
    },
  };

  assert.equal(extractTelegramInquiry(groupMessage, "bot-7"), null);
  assert.equal(extractTelegramInquiry(botMessage, "bot-7"), null);
  assert.equal(extractTelegramInquiry({ update_id: "3" }, "bot-7"), null);
});
