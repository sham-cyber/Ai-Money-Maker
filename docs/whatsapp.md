# Ai-Money-Maker WhatsApp Integration

**Product attribution:** Ai-Money-Maker is the original product conceived and developed by Sham Mohite for AshaRatna Tech. This attribution does not change the repository's Apache License 2.0 or the copyright notice in `LICENSE`.

## Status

The public Main source now includes the WhatsApp customer inbox, webhook handling, owner-scoped storage, manual replies, contact management, manual call tasks, and scheduled approved-template messages.

The code has passed the workspace TypeScript checks, 144 API tests, and frontend production build. These checks do not prove a live Meta connection. No real WhatsApp message or call was sent during these checks.

The public source includes the runtime and database schema, but Meta has not been connected to the customer inbox. The development database has the new contact and call-task tables; production database changes have not been applied.

### Development-only WhatsApp API credential check — 2026-12-11

This check used the development Replit secrets and read-only Meta requests. It does not describe production credentials or deployment status.

- Meta accepted `WHATSAPP_API`; the token returned both `whatsapp_business_management` and `whatsapp_business_messaging` permissions.
- The configured phone-number ID included an invisible U+2069 character. The test removed non-digits before requesting metadata; Meta then returned HTTP 200, a verified name, and `GREEN` quality rating.
- This verifies development-token access to the sender-number metadata, not message delivery. No WhatsApp message was sent, the webhook was not tested, and production was not checked.
- Save the phone-number ID as plain ASCII digits. These environment-secret checks do not connect the customer inbox, which uses each signed-in owner's encrypted credentials from Owner API Settings.
- These environment-secret checks do not connect the customer inbox. The inbox uses each signed-in owner's encrypted credentials from Owner API Settings.

## Message and call behavior

- Customer conversations live in the signed-in **WhatsApp Customer Inbox**. The separate Owner Inbox remains app-only.
- Incoming messages use `POST /api/webhooks/whatsapp`. Meta verifies the endpoint with `GET /api/webhooks/whatsapp`; the POST handler checks Meta's request signature.
- Free-form replies are manual, limited to 30 words, and allowed only during the customer-initiated 24-hour reply window.
- A customer message containing `STOP` records an opt-out. The inbox blocks replies, and the scheduled-template sender checks the opt-out before sending.
- A scheduled message uses the configured, Meta-approved welcome template. The app does not generate the template wording. The customer must have explicit recorded consent.
- “Schedule call” creates a manual call task; it does not place or record a call. The owner starts the call using the contact's phone number.
- Deleting a contact removes its saved chat history, scheduled message records that have not started sending, and its call tasks. The STOP opt-out remains. A send already in progress cannot be recalled.
- Archived contacts are hidden from the active list and can be restored.

## Meta setup

1. In the app's **Owner API Settings**, save the WhatsApp access token and phone-number ID. The app encrypts these owner credentials.
2. Add `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, and `WHATSAPP_PHONE_NUMBER_ID` through the deployment's secure Secrets settings. Do not commit these values or paste them into chat.
3. In the Meta Developer dashboard, set the callback URL to `https://<your-live-main-domain>/api/webhooks/whatsapp`, use the same verification token, and subscribe the WhatsApp Business Account to the `messages` field.
4. For scheduled template messages, configure `WHATSAPP_WELCOME_TEMPLATE_NAME` and `WHATSAPP_TEMPLATE_LANGUAGE` and ensure the template is approved by Meta.
5. Send a test message from a personal WhatsApp number. Confirm it appears in the signed-in customer inbox, reply inside the 24-hour window, then send `STOP` and confirm the reply is blocked.
6. Test a scheduled template only with a consenting test recipient. Confirm the message status in the app and Meta; do not use a real customer for initial testing.

The phone-number ID saved in Owner API Settings must match the number used for the connected WhatsApp Business Account. The webhook's phone-number ID must match the number receiving the subscribed events.

## Database and deployment

The contact and call-task tables are part of the Main app schema. They have been added to the development database only. Production remains unchanged. Review the database schema diff in Replit's Publish flow before publishing; do not force a broad schema push.

After Meta setup and the production schema is applied, verify webhook challenge handling, signed inbound messages, manual replies, STOP blocking, contact deletion, and one approved-template schedule. A successful local build or API test is not a substitute for this live verification.
