Workflow: Indian small businesses coordinate finance and department work across scattered paperwork and messages.
Input: Invoice images/PDFs and pasted text, social messages for review, and manager-submitted daily reports.
Action: With the owner’s AI switch enabled, Superlinked SIE extracts invoice fields and drafts summaries or suggestions for owner review.
Proof: Owners compare extracted fields with the original source; mock scenarios are separate from live production checks.

# Ai Money Maker

Ai Money Maker is an AI-assisted business hub for Indian small businesses. It brings finance, marketing, calling, and manager-report workflows into one owner-controlled app. Invoice management is one Finance workflow, not the product’s overall goal.

## Production verification

- Public app: https://ai-money-maker-100.replit.app/
- Checked: December 3, 2026.
- Replit reports a public autoscale deployment with a successful build.
- A live request to the homepage returned HTTP 200 and the page title `Ai Money Maker`.
- Production telemetry for December 1, 21:58 UTC through December 2, 21:58 UTC showed 46 requests, one 4xx, and no 5xx datapoints. Logs recorded brief `/api` health-check 500s during startup, followed by the server listening and successful health-check/application requests.
- The logs also included Google credentials deprecation and PostgreSQL SSL-mode warnings. These should be reviewed; this check does not establish that every app feature works.
- FraudGuard: earlier development probes showed HTTP 403 and later two-event failures. A production-targeted synthetic wrapper probe returned HTTPS 404 with `Cannot POST /api/v2/events`, so it did not validate the sender key. On December 3, the requested development endpoint and the endpoint saved in Replit Secrets each redirected both wrapper events with HTTP 307 before receiver authentication; the receiver did not validate the key. The development daily counter is 8 of 10 events, with no hard stop. These were synthetic callbacks; no live SIE model request was made.
- Keep the development receiver URL and sender key paired to the same environment. The currently saved receiver URL does not match the development host and `/api/v2/events` path that were requested.

This is a deployment/availability check, not proof of live SIE extraction, WhatsApp delivery, or every workflow. Mock test results are synthetic and must not be presented as live provider activity.

## Current public-source update

See [PUBLIC_UPDATE.md](PUBLIC_UPDATE.md) for the December 5, 2026 work summary and Bifrost safety status. **The local anomaly window is now 60 seconds.** This supersedes the historical five-minute description below. The one-minute payload builder is prepared, but remote delivery is not wired or live-verified. Sending remains disabled; no deployment or live test is included in this source update.

## What the app does

- Owners can enter invoices manually or use SIE to extract fields from invoice notes, images, and PDFs when their AI controls and credentials allow it.
- Extracted fields remain reviewable before an invoice is saved.
- Owners can manage social-message intake and department manager reports; AI summaries and proposed questions remain suggestions for owner review.
- WhatsApp sends and AI calling stay paused unless their required permissions, credentials, and provider setup are present.
- Each owner supplies their own SIE API key. AI has an owner-controlled PIN-protected switch, short active window, hard stop, and per-owner request limit.
- FraudGuard monitoring now records only owner-level five-minute aggregates after SIE returns: call count and provider-reported input/output token totals. A call-volume signal requires at least 5 calls in 5 minutes and 3× the owner's median active-window baseline from the prior 7 days. A token signal requires at least 10,000 reported tokens in 5 minutes and 3× baseline; missing usage is never estimated. Prompts, responses, credentials, and individual call rows are not stored. Alerts are suppressed for 15 minutes and aggregate windows expire after 30 days.
- SIE runs directly and its result/error is returned unchanged. Monitoring and database writes are asynchronous and fail-open. When the global gate is off, SIE bypasses the monitor entirely with no FraudGuard database lookup, SDK import, or network request. The latest pushed receiver accepts the `ai_money_maker` source label but has no explicit anomaly-summary fields, so remote delivery remains paused; no FraudGuard event is sent. Keep the global gate off until the receiver contract and multi-business tenant setup are confirmed. The existing 2-second send guard, 3-second timeout, 10-event IST-day limit, and 15-attempt hard stop are dormant until a supported anomaly event can be sent.
- The sender key remains configured-but-unverified. This change made no live SIE call, FraudGuard request, secret change, Git push, or deployment.

## Superlinked SIE models and where they execute

The backend uses `SIEClient` from `@superlinked/sie-sdk`. The implemented calls are:

| Model / pipeline | SIE execution | App workflow |
| --- | --- | --- |
| `zai-org/GLM-OCR` | `extract` | Finance invoice/receipt image OCR |
| `docling` | `extract`, OCR profile | Finance invoice PDF text recognition |
| `urchade/gliner_multi-v2.1` | `extract` | Invoice entity and field extraction from text |
| `nvidia/parakeet-tdt-0.6b-v3` | `extract` | Invoice voice notes, Companion recordings, and Business manager voice transcription |
| `Qwen/Qwen3-4B-Instruct-2507` | `chatCompletions` | Marketing inquiry summaries; Business report/reply analysis; Companion suggestions, bank messages, and transcript review |

See [Superlinked SIE implementation details](SIE_MODELS.md) for source links, audio-model overrides, and compound request paths. No SIE `encode` or `score` call is implemented in this backend. These are actual code integrations, but the stored mock evidence is **not** a live model execution or accuracy benchmark. AI still requires the owner's key, PIN-controlled activation, and request allowance. This documentation update does not enable AI or FraudGuard, send a request, or deploy the app.

## Run locally

Requirements: Node.js 24, pnpm, and a PostgreSQL database.

```sh
pnpm install
# Terminal 1
pnpm --filter @workspace/api-server run dev
# Terminal 2
pnpm --filter @workspace/invoice-followup run dev
pnpm run typecheck
pnpm --filter @workspace/api-server test
pnpm test:report
```

Set `DATABASE_URL` in the server environment. SIE, WhatsApp, and other provider integrations require their own credentials and remain unavailable until configured. Never commit credentials or place server secrets in browser code.

## Hackathon proof notes

- **Workflow:** The app combines small-business finance and department-reporting workflows that otherwise arrive through separate paperwork and messages.
- **Input:** Invoice documents/text, owner-reviewed social messages, and manager reports.
- **Action:** SIE performs extraction or produces draft analysis only when enabled for that owner; the app keeps human review before important records or messages are finalized.
- **Proof:** Compare extracted invoice fields with their source and inspect the reviewable drafts. Use the test report for mock-flow coverage; use production telemetry only as availability evidence.

Superlinked has permission to republish this project as an example.

## Contributors

- Authors: Sham Mohite, Anup Mohite, Aniket Mohite
- Collaborator: Kavya R
- Sponsors: [Asha Ratna Tech](https://AshaRatnatech.com), Suanpower Industries
- Support: connect@asharatnatech.com

## License

This project is licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE).
