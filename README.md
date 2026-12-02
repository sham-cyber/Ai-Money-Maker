Workflow: Small-business owners or office managers collect invoices and manager reports, retype details, check numbers, and chase follow-ups manually.
Input: Invoice photos, PDFs, audio notes, pasted text, WhatsApp messages, and daily manager reports.
Action: The SIE-backed agent extracts invoice data, summarizes reports, prepares reviewable drafts, schedules opted-in WhatsApp actions, and proposes questions for owner approval.
Proof: Owners can compare each suggestion with its original input and available approved evidence, correct drafts, and review message status and reply history when providers are connected.

# Ai Money Maker

**An owner-reviewed AI operations desk for small businesses in India.**

**Hackathon theme:** Agentic Businesses in India — SIE-powered work from messy input to a reviewed next action.

Ai Money Maker turns incoming invoices and manager updates into reviewed records, scheduled follow-ups, and clear next steps. It combines specialist AI extraction with deterministic workflow automation and owner approval; it is not a general-purpose chatbot.

> Hackathon build: SIE Serverless powers OCR, extraction, report analysis, and optional audio transcription. External messaging remains paused until a business configures its own provider credentials and approved templates.

## The problem

Small businesses receive important information in different forms: invoice photos, PDFs, voice notes, WhatsApp messages, and daily updates from managers. The owner then has to retype details, compare reports, remember who needs a follow-up, and decide what to ask next.

Existing GST and accounting products can record or file transactions, but the work of collecting messy inputs, checking them, and coordinating the next action still takes time. Ai Money Maker focuses on that operational gap. It does **not** replace GST filing software.

## What the app does

### Invoice intake and follow-up

- Create an invoice manually or provide an image, PDF, audio note, or pasted text for SIE extraction.
- Detect likely scripts after recognition and let the owner choose a language hint before extraction or rerun field extraction from the preserved text.
- Review and correct extracted fields before approving an invoice.
- Receive paired-owner WhatsApp invoice messages through a verified Meta webhook; supported image/PDF content is fetched for extraction and not retained as a media file.
- Schedule a WhatsApp reminder for the date and time the owner chooses. Sending stays paused until the provider credentials, approved reminder template, and recipient opt-in are configured.
- Record a payment as owner-reported and export invoice data as CSV for existing accounting or GST software.

### Daily manager reporting

- Add finance, sales, HR, production, and marketing managers with their numbers and recorded WhatsApp opt-in.
- Request each daily report at **10:00 IST** and send a reminder 15 minutes after a confirmed request if no reply arrived.
- Match replies to the correct manager using a unique reply code.
- Ask SIE to summarize a report and compare explicit claims against available owner-reviewed evidence, such as approved invoices and owner-confirmed bank messages.
- Review the evidence and suggested question. The app sends no follow-up until the owner edits or approves it.
- Review a manager’s reply and log the result of a manual phone call when clarification is still needed.

### Customer-message review

- Keep original message text in an owner-scoped review queue.
- Capture WhatsApp, Instagram, and YouTube messages manually; connect an owner’s Telegram bot to receive incoming text and captions.
- Ask SIE for an optional summary, possible intent, and key details, then review the suggestion against the original.
- Record WhatsApp consent separately before using any approved follow-up workflow.

### Consented voice comparison

- Save a manager-only baseline and upload a later explanation clip linked to a report.
- Keep the original audio in private App Storage until the owner deletes it; playback and deletion are owner-authenticated.
- Estimate pitch, pitch variation, pauses, silence, and (when SIE transcription is enabled) speech rate.
- Show a descriptive acoustic-difference percentage against the baseline.

**Voice limits:** clips are uploaded manually; this web app does not record phone or WhatsApp calls. All recorded speakers must consent. Mixed-speaker calls cannot be attributed to one person. Acoustic estimates and the difference percentage are uncalibrated and are not a stress, honesty, or deception score.

## How the agent works

1. **Read:** SIE extracts structured invoice fields from messy text, images, and PDFs. Optional audio transcription turns a voice note into text.
2. **Check:** extracted fields stay editable; financial comparisons use only the available owner-reviewed evidence and report period.
3. **Decide:** SIE returns a summary, evidence references, and a proposed next question. Unsupported claims are not treated as proof.
4. **Act:** deterministic schedulers queue opted-in WhatsApp requests and owner-scheduled invoice reminders. Webhook IDs and signed callbacks protect message handling.
5. **Prove:** the owner can inspect the original input, extracted data, evidence, message state, and any response before deciding what happens next.

SIE suggestions are aids for review, not financial, legal, medical, or employment decisions. The owner remains responsible for approvals and actions.

## Hackathon demo flow

1. Enable SIE in the owner settings and submit an invoice image or PDF. Review the extracted fields, correct any mistakes, and approve the record.
2. Add a test manager number only after that person has opted in. Configure the Meta test number, webhook, and approved manager templates.
3. Receive the 10:00 IST report prompt, reply with the manager’s unique code, and inspect the SIE summary and linked financial evidence in **Business**.
4. Edit the proposed follow-up and approve it before sending. Reply as the manager and review the next-step assessment.
5. Upload a consented manager-only baseline and explanation clip to see the approximate acoustic comparison.

Without SIE or WhatsApp configuration, keep those live actions disabled and describe them as setup-dependent; do not present a simulated send as a real message.

## Indian-language invoice OCR coverage

**Current status: no language has a verified coverage claim yet.** The invoice service selects OCR by file type (GLM-OCR for images and Docling for PDFs), then extracts fields from recognized text with GLiNER. Existing SIE tests use a stub client; they do not benchmark real OCR per language.

The app now applies a Unicode-script heuristic to recognized text, identifies a likely language only when the detected script maps to one candidate, and shows candidate languages for shared scripts such as Devanagari, Bengali, and Arabic-derived text. Owners can choose English or any of the 22 scheduled Indian languages as a field-extraction hint and rerun extraction from the recognized source text. The hint does not change the OCR model, and it is not a language classifier or proof of accuracy.

See the [multilingual OCR test plan and 23-language status matrix](MULTILINGUAL_OCR_TEST_PLAN.md). Every language remains **Not evaluated** until real, language-labeled results are recorded.

## SIE components

The server uses the SIE SDK and a server-side `SIE_API_KEY`. Current specialist tasks include:

- `zai-org/GLM-OCR` for invoice-image OCR.
- `docling` for PDF extraction.
- `urchade/gliner_multi-v2.1` for invoice-field extraction.
- `Qwen/Qwen3-4B-Instruct-2507` for structured manager-report review.
- `nvidia/parakeet-tdt-0.6b-v3` for optional voice transcription.

SIE settings are owner-controlled where available. Analysis can use SIE credits; keep the feature off until the owner approves that use. API keys belong in server-side environment variables, never browser code or Git.

## Important limits

- The app does not file GST returns, submit invoices to a tax authority, transfer money, verify bank balances, or confirm payments.
- WhatsApp delivery requires Meta WhatsApp Cloud API access, a verified webhook, recipient opt-in, and approved templates. No message is sent just because a job is queued.
- Instagram and YouTube messages are manually captured today; direct inbox/comment imports are not included.
- Telegram intake is per-owner and captures text and captions only; the app does not auto-reply.
- The app does not automatically call contacts or record phone calls. Scheduled calls are manual tasks; AI calling is not available.
- AI-generated summaries, intent labels, and questions can be wrong. Owners must check evidence and wording.

## Tech stack

- React, TypeScript, Vite, Tailwind CSS
- Node.js 24, Express 5, TypeScript
- PostgreSQL and Drizzle ORM
- Clerk authentication
- SIE Serverless via `@superlinked/sie-sdk`
- Meta WhatsApp Cloud API webhooks and Telegram Bot API
- OpenAPI, Orval-generated TypeScript clients and Zod schemas
- Replit App Storage for private voice originals
- pnpm workspaces

## Run locally

### Requirements

- Node.js 24
- pnpm 10
- PostgreSQL
- A Clerk development instance

1. Install workspace dependencies:

   ```sh
   pnpm install
   ```

2. Copy `.env.example` to `.env` and fill in the values required for local testing. Keep `.env` out of Git. Do not add real credentials to this repository.

3. Push the schema to a **development** database:

   ```sh
   pnpm --filter @workspace/db run push
   ```

4. Start the API server in one terminal:

   ```sh
   PORT=8080 pnpm --filter @workspace/api-server run dev
   ```

5. Start the web app in another terminal:

   ```sh
   PORT=5173 BASE_PATH=/ pnpm --filter @workspace/invoice-followup run dev
   ```

6. Open the Vite URL and sign in through Clerk. The `/healthz` API endpoint checks server availability.

Voice uploads use Replit App Storage. When running outside Replit, configure a private compatible object-storage adapter before enabling voice uploads.

## Environment variables

See [`.env.example`](.env.example) for the names used by the code. Main groups:

| Purpose | Variables |
| --- | --- |
| Database and API | `DATABASE_URL`, `PORT`, `LOG_LEVEL` |
| Clerk | `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `VITE_CLERK_PUBLISHABLE_KEY`, optional `VITE_CLERK_PROXY_URL` |
| SIE | `SIE_API_KEY`; optional `SIE_AUDIO_TRANSCRIPTION_MODEL`, `SIE_CALL_TRANSCRIPTION_MODEL` |
| Private voice storage | `PRIVATE_OBJECT_DIR`, `PUBLIC_OBJECT_SEARCH_PATHS` |
| WhatsApp Cloud API | `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN` |
| WhatsApp templates | `WHATSAPP_REMINDER_TEMPLATE_NAME`, `WHATSAPP_WELCOME_TEMPLATE_NAME`, `WHATSAPP_BUSINESS_REPORT_TEMPLATE_NAME`, `WHATSAPP_BUSINESS_REMINDER_TEMPLATE_NAME`, `WHATSAPP_BUSINESS_FOLLOWUP_TEMPLATE_NAME` |
| WhatsApp optional settings | `WHATSAPP_GRAPH_API_VERSION`, `WHATSAPP_TEMPLATE_LANGUAGE`, `WHATSAPP_BUSINESS_PHONE_NUMBER` |
| Telegram optional webhook | `TELEGRAM_WEBHOOK_URL` |

Template names must match templates approved in Meta. The manager-report templates need the expected manager name and reply-code variables; the follow-up template also needs the owner-approved question. If required WhatsApp setup is missing, sending remains paused.

## Test results and proof

Latest recorded verification: **2026-12-03**.

- **Route smoke:** 19/19 routes returned the app shell successfully; this does not verify authenticated page interactions.
- **Mock workflows:** 19 per-page scenarios are documented in [TEST_REPORT.md](TEST_REPORT.md), including an ambiguous-script and owner-override example. The mock run made zero SIE calls, sent no external messages or calls, and changed no records.
- **API service tests:** 47 passed, including script-heuristic and manual-hint tests.
- **Automated checks:** 5/5 passed across mock-contract tests, API tests, workspace typecheck, and web/API production builds.
- **Live SIE:** not run. The mock scenarios are fixtures, not live model output or proof of model accuracy.

Read the [full page-by-page test report](TEST_REPORT.md) for inputs, actions, expected proof, and limitations.


Run `pnpm test:report` in the configured Replit workspace to regenerate the Markdown report and PDF.

## Checks

```sh
pnpm run typecheck
pnpm --filter @workspace/api-server run test
pnpm --filter @workspace/api-server run build
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/invoice-followup run build
```

When changing `lib/api-spec/openapi.yaml`, regenerate the client and validation schemas:

```sh
pnpm --filter @workspace/api-spec run codegen
```

## Data and privacy

- All application records are scoped to the signed-in Clerk owner.
- Keep credentials in server-side secrets. Never commit `.env` files, tokens, webhook secrets, or private audio.
- WhatsApp and Telegram webhook inputs are validated; Meta callbacks require signature verification.
- Invoice media used for extraction is not retained as an uploaded file.
- Business voice clips are a separate, explicit owner-upload flow and remain in private storage until deleted.
- Do not use voice measurements as evidence of dishonesty or as an automated employment decision.

## Credits

**Authors:** Sham Mohite, Anup Mohite, Aniket Mohite  
**Collaborator:** Kavya R

## License

This project is licensed under the Apache License 2.0. See [`LICENSE`](LICENSE). GitHub’s [guide to adding a license](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/adding-a-license-to-a-repository) explains how GitHub recognizes the license file.

## Republishing

Superlinked has permission to republish this project as an example.
