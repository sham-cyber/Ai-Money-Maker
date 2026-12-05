Workflow: Indian small businesses coordinate finance and department work across scattered paperwork and messages.
Input: Invoice images/PDFs and pasted text, social messages for review, and manager-submitted daily reports.
Action: With the owner’s AI switch enabled, Superlinked SIE extracts invoice fields and drafts summaries or suggestions for owner review.
Proof: A separately approved SIE operator trial returned HTTP 200 with recorded tokens and timing; mock tests remain separate.

# Ai Money Maker

Ai Money Maker is an AI-assisted business hub for Indian small businesses. It brings finance, marketing, calling, and manager-report workflows into one owner-controlled app. Invoice management is one Finance workflow, not the product’s overall goal.

## Latest Superlinked SIE execution evidence

One approved staging operator request to **`Qwen/Qwen3.5-4B`** returned **HTTP
200 in 4.346 seconds**, with **838 input tokens and 302 output tokens**. It
produced a 106-word company brief within the 250-word maximum and stopped:
one attempt, no retry, no new search. GSTIN and financial condition remained
unknown. SIE reported 72 credits; USD cost and wallet balance were not supplied.

[Workflow, input, output, timing and proof](SIE_EXECUTION_PROOF.md).
This is real provider execution, distinct from mock tests, but not an
authenticated whole-app test or a production rollout. Main and owner AI
controls were not changed; further work waits for submission feedback.

## Production verification

### Earlier staging evidence: Suanpower GST request

- **Workflow:** Index reviewed public company context in staging, include a
  separate task prompt, request one GSTIN answer, then stop.
- **Input:** Suan Power Industries website observations and official GST-search
  guidance; no private invoices or financial records.
- **Output:** GSTIN **unknown / not found in the checked sources**. The single
  SIE attempt returned **HTTP 404 with no model answer**; do not describe the
  local not-found finding as a successful SIE response.
- **Proof:** [Trial report](SIE_GST_TRIAL_REPORT.md), including the sanitized
  request record, requested model, offline tests and evidence limitations.
- **Costs:** Dollar usage and debited credits are **unknown**, not verified zero.
- **Current limits:** 7-second request deadline and independent 10-second
  provider-worker stop; no web search or automatic retry. Loading a pending
  prompt does not submit it; a later manual run is a new potentially billable
  request. [Details](STAGING_SIE_REQUEST_LIMITS.md).

This evidence concerns isolated staging, not a production rollout or a verified
GST registry result. Main and its dependency graph were not changed.

- Public app: https://ai-money-maker-100.replit.app/
- Checked: December 3, 2026.
- Replit reports a public autoscale deployment with a successful build.
- A live request to the homepage returned HTTP 200 and the page title `Ai Money Maker`.
- Production telemetry for December 1, 21:58 UTC through December 2, 21:58 UTC showed 46 requests, one 4xx, and no 5xx datapoints. Logs recorded brief `/api` health-check 500s during startup, followed by the server listening and successful health-check/application requests.
- The logs also included Google credentials deprecation and PostgreSQL SSL-mode warnings. These should be reviewed; this check does not establish that every app feature works.
- Historical FraudGuard probes: earlier development attempts returned HTTP 403, a production-targeted wrapper probe returned HTTP 404 for `/api/v2/events`, and December 3 wrapper attempts returned HTTP 307 before receiver authentication. The recorded development counter at that time was 8/10; this is not a current counter reading. No live SIE model request was made.
- **December 5 synthetic anomaly update:** three separately approved workspace-backend trials to production `/api/v2/anomalies` returned **503, 503, then 202 (`accepted: true`)**. No AI/provider calls or automatic retries occurred. [All reports and conclusion](docs/fraudguard/2026-12-05/README.md).
- The receiver agent's committed report confirms FraudGuard was subsequently paused. Keep AI Money Maker's automatic sender gateway **OFF**. Storage, company-dashboard attribution and the published runtime's ordinary SDK path remain unverified. Historical development host/path mismatches above do not describe the accepted one-minute trial.

This is a deployment/availability check, not proof of live SIE extraction, WhatsApp delivery, or every workflow. Mock test results are synthetic and must not be presented as live provider activity.

## Current public-source update

See [PUBLIC_UPDATE.md](PUBLIC_UPDATE.md) for the December 5, 2026 work summary and Bifrost safety status. **The local anomaly window is 60 seconds.** A separately approved manual trial achieved HTTP 202 from the production receiver; it did not exercise the ordinary SDK pipeline or the published AI Money Maker server. [Trial evidence and limitations](docs/fraudguard/2026-12-05/README.md). Normal remote delivery remains disconnected/paused. This documentation publication does not enable sending or deploy either app.

## What the app does

- Owners can enter invoices manually or use SIE to extract fields from invoice notes, images, and PDFs when their AI controls and credentials allow it.
- Extracted fields remain reviewable before an invoice is saved.
- Owners can manage social-message intake and department manager reports; AI summaries and proposed questions remain suggestions for owner review.
- WhatsApp sends and AI calling stay paused unless their required permissions, credentials, and provider setup are present.
- Each owner supplies their own SIE API key. AI has an owner-controlled PIN-protected switch, short active window, hard stop, and per-owner request limit.
- Optional FraudGuard monitoring uses owner-level **60-second** aggregates after SIE returns: call count and provider-reported input/output token totals. A call-volume signal requires at least 5 calls in the window and 3× the owner's median active-window baseline from the prior 7 days. A token signal requires at least 10,000 reported tokens and 3× baseline; missing usage is never estimated. Prompts, responses, credentials, and individual call rows are not stored. Alerts are suppressed for 15 minutes and aggregate windows expire after 30 days.
- SIE runs directly and its result/error is returned unchanged. Monitoring and database writes are asynchronous and fail-open. When the global gate is off, SIE bypasses the monitor entirely with no FraudGuard database lookup, SDK import, or network request. The receiver accepted a manual one-minute anomaly summary, but ordinary app delivery remains paused/disconnected. Keep the global gate off. The SDK guard policies are not proven by the manual trial; see the report for its separate 2-second abort, 3-second backup and explicit pacing exceptions.
- Configured workspace credentials were used in the accepted request; this does not verify the published runtime's credentials or tenant attribution. Publishing these reports makes no AI request, sends no event, changes no secret and does not deploy.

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

## Protected AI Boss staging

The separate [staging source](artifacts/aimm-staging/README.md) now includes a
private Boss workspace at `/aimm-staging/boss/`. This does **not** promote or
replace Main. Separate owner sign-ins protect business records; the old synthetic
desk does not grant access to private data.

Working local workflows cover five managers and consented contact details,
10:00 IST report drafts, reminders after manually confirmed delivery plus 15
minutes, reviewed business evidence, source retrieval, action plans, bounded
two-hour Sales checkpoints, INR finance evidence and owner-reviewed loss briefs.
Core/Royal settings are persisted per owner.

Paid AI defaults OFF behind an operator gate and zero owner daily budget. The
prepared Superlinked SIE adapter needs the owner's key, explicit budget and PIN,
uses a two-minute window and one-shot request, and has no retry or fallback.
This new workspace sends no WhatsApp messages, calls or FraudGuard events.
No new model has been trained and no live Boss model result is claimed.

- [Boss guide](AI_BOSS_GUIDE.md)
- [Product policy, not retrieval/training data](AI_BOSS_POLICY.txt)
- [Private knowledge-entry format and fictional examples](AI_BOSS_RAG_KNOWLEDGE.txt)
- [Fictional retrieval acceptance cases](AI_BOSS_RAG_PRACTICE.txt)
- [Operation, stop and recovery runbook](BOSS_STAGING_RUNBOOK.md)
- [Verification evidence and limitations](BOSS_STAGING_VERIFICATION.md)

To run the staging source in an installed workspace:

```sh
pnpm install
pnpm run typecheck:libs
pnpm --filter @workspace/aimm-staging run dev
```

Use the existing managed staging workflow in Replit. The current static production
setting alone cannot host its private backend. Persistent deployment, backups,
communication providers and any live SIE test require separate review/approval.
