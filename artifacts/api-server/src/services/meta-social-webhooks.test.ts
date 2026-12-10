import assert from "node:assert/strict";
import test from "node:test";
import { extractMetaSocialWebhookMessages } from "./meta-social-webhooks";

test("extracts WhatsApp text and notes inbound messages without captions", () => {
  const messages = extractMetaSocialWebhookMessages({
    object: "whatsapp_business_account",
    entry: [
      {
        id: "waba-1",
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: "phone-1" },
              contacts: [{ wa_id: "15551234567", profile: { name: "Ari" } }],
              messages: [
                {
                  id: "wamid.1",
                  from: "15551234567",
                  type: "text",
                  text: { body: "Can you send a quote?" },
                },
                { id: "wamid.2", from: "15550001111", type: "audio" },
              ],
            },
          },
        ],
      },
    ],
  });
  assert.deepEqual(messages, [
    {
      channel: "whatsapp",
      providerAccountId: "phone-1",
      businessAccountId: "waba-1",
      eventId: "wamid.1",
      senderLabel: "Ari",
      senderPhone: "15551234567",
      messageText: "Can you send a quote?",
    },
    {
      channel: "whatsapp",
      providerAccountId: "phone-1",
      businessAccountId: "waba-1",
      eventId: "wamid.2",
      senderLabel: "Ari",
      senderPhone: "15550001111",
      messageText: "Received a WhatsApp audio message without text or a caption.",
    },
  ]);
});

test("extracts Instagram messages and comments but skips echoes and own comments", () => {
  const messages = extractMetaSocialWebhookMessages({
    object: "instagram",
    entry: [
      {
        id: "ig-account",
        messaging: [
          {
            sender: { id: "customer-1" },
            recipient: { id: "ig-account" },
            message: { mid: "mid.1", text: "Hello" },
          },
          {
            sender: { id: "ig-account" },
            recipient: { id: "customer-1" },
            message: { mid: "mid.echo", text: "Reply", is_echo: true },
          },
          {
            sender: { id: "customer-3" },
            recipient: { id: "ig-account" },
            message: {
              mid: "mid.attachment",
              attachments: [{ type: "image" }],
            },
          },
        ],
        changes: [
          {
            field: "comments",
            value: {
              id: "comment.1",
              from: { id: "customer-2", username: "ari" },
              text: "How much is this?",
            },
          },
          {
            field: "comments",
            value: {
              id: "comment.own",
              from: { id: "ig-account", username: "brand" },
              text: "Our own comment",
            },
          },
        ],
      },
    ],
  });
  assert.deepEqual(messages, [
    {
      channel: "instagram",
      providerAccountId: "ig-account",
      eventId: "mid.1",
      senderLabel: "Instagram customer",
      senderPhone: null,
      messageText: "Hello",
    },
    {
      channel: "instagram",
      providerAccountId: "ig-account",
      eventId: "mid.attachment",
      senderLabel: "Instagram customer",
      senderPhone: null,
      messageText:
        "Received an Instagram message with an attachment or unsupported content.",
    },
    {
      channel: "instagram",
      providerAccountId: "ig-account",
      eventId: "comment.1",
      senderLabel: "@ari",
      senderPhone: null,
      messageText: "How much is this?",
    },
  ]);
});
