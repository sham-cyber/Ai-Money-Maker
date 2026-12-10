Workflow: Indian small businesses coordinate finance and department work across scattered paperwork and messages.
Input: Invoice images/PDFs and pasted text, social messages for review, and manager-submitted daily reports.
Action: With the owner’s AI switch enabled, Superlinked SIE extracts invoice fields and drafts summaries or suggestions for owner review.
Proof: A separately approved SIE operator trial returned HTTP 200 with recorded tokens and timing; mock tests remain separate.

# Ai-Money-Maker

Ai-Money-Maker is an AI-assisted business hub for Indian small businesses. It brings finance, marketing, calling, and manager-report workflows into one owner-controlled app. Invoice management is one Finance workflow, not the product’s overall goal.

**Product attribution:** Ai-Money-Maker is the original product conceived and developed by Sham Mohite for AshaRatna Tech. The repository’s Apache License 2.0 and copyright notice in [LICENSE](LICENSE) remain unchanged; this attribution does not alter those terms.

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
- A live request to the homepage returned HTTP 200 and the page title `Ai-Money-Maker`.
- Production telemetry for December 1, 21:58 UTC through December 2, 21:58 UTC showed 46 requests, one 4xx, and no 5xx datapoints. Logs recorded brief `/api` health-check 500s during startup, followed by the server listening and successful health-check/application requests.
- The logs also included Google credentials deprecation and PostgreSQL SSL-mode warnings. These should be reviewed; this check does not establish that every app feature works.
- Historical FraudGuard probes: earlier development attempts returned HTTP 403, a production-targeted wrapper probe returned HTTP 404 for `/api/v2/events`, and December 3 wrapper attempts returned HTTP 307 before receiver authentication. The recorded development counter at that time was 8/10; this is not a current counter reading. No live SIE model request was made.
- **December 5 synthetic anomaly update:** three separately approved workspace-backend trials to production `/api/v2/anomalies` returned **503, 503, then 202 (`accepted: true`)**. No AI/provider calls or automatic retries occurred. [All reports and conclusion](docs/fraudguard/2026-12-05/README.md).
- The receiver agent's committed report confirms FraudGuard was subsequently paused. Keep Ai-Money-Maker's automatic sender gateway **OFF**. Storage, company-dashboard attribution and the published runtime's ordinary SDK path remain unverified. Historical development host/path mismatches above do not describe the accepted one-minute trial.

This is a deployment/availability check, not proof of live SIE extraction, WhatsApp delivery, or every workflow. Mock test results are synthetic and must not be presented as live provider activity.

## Current public-source update

See [PUBLIC_UPDATE.md](PUBLIC_UPDATE.md) for the December 5, 2026 work summary and Bifrost safety status. **The local anomaly window is 60 seconds.** A separately approved manual trial achieved HTTP 202 from the production receiver; it did not exercise the ordinary SDK pipeline or the published Ai-Money-Maker server. [Trial evidence and limitations](docs/fraudguard/2026-12-05/README.md). Normal remote delivery remains disconnected/paused. This documentation publication does not enable sending or deploy either app.

See [docs/whatsapp.md](docs/whatsapp.md) for the customer inbox setup, safety rules, and live Meta verification checklist.

## What the app does

- Owners can enter invoices manually or use SIE to extract fields from invoice notes, images, and PDFs when their AI controls and credentials allow it.
- Extracted fields remain reviewable before an invoice is saved.
- Owners can manage social-message intake and department manager reports; AI summaries and proposed questions remain suggestions for owner review.
- WhatsApp sends and AI calling stay paused unless their required permissions, credentials, and provider setup are present.
- Each owner supplies their own SIE API key. AI has an owner-controlled PIN-protected switch, short active window, hard stop, and per-owner request limit.
- Optional FraudGuard monitoring uses owner-level **60-second** aggregates after SIE returns: call count and provider-reported input/output token totals. A call-volume signal requires at least 5 calls in the window and 3× the owner's median active-window baseline from the prior 7 days. A token signal requires at least 10,000 reported tokens and 3× baseline; missing usage is never estimated. Prompts, responses, credentials, and individual call rows are not stored. Alerts are suppressed for 15 minutes and aggregate windows expire after 30 days.
- SIE runs directly and its result/error is returned unchanged. Monitoring and database writes are asynchronous and fail-open. When the global gate is off, SIE bypasses the monitor entirely with no FraudGuard database lookup, SDK import, or network request. The receiver accepted a manual one-minute anomaly summary, but ordinary app delivery remains paused/disconnected. Keep the global gate off. The SDK guard policies are not proven by the manual trial; see the report for its separate 2-second abort, 3-second backup and explicit pacing exceptions.
- Configured workspace credentials were used in the accepted request; this does not verify the published runtime's credentials or tenant attribution. Publishing these reports makes no AI request, sends no event, changes no secret and does not deploy.

## Languages

Public Main offers English and Hindi interface controls from the landing page and
signed-in app header. Each browser remembers its own selection. Navigation,
forms, Clerk sign-in/sign-up, dates, numbers, and INR display follow the selected
locale. User-entered records and source documents remain in their original
language; invoice OCR language selection stays separate. Switching the interface
language makes no SIE or other provider request.

## Superlinked SIE models and where they execute

The backend uses `SIEClient` from `@superlinked/sie-sdk`. The implemented calls are:

| Model / pipeline | SIE execution | App workflow |
| --- | --- | --- |
| `zai-org/GLM-OCR` | `extract` | Finance invoice/receipt image OCR |
| `docling` | `extract`, OCR profile | Finance invoice PDF text recognition |
| `urchade/gliner_multi-v2.1` | `extract` | Invoice entity and field extraction from text |
| `nvidia/parakeet-tdt-0.6b-v3` | `extract` | Invoice voice notes, Companion recordings, and Business manager voice transcription |
| `Qwen/Qwen3-4B-Instruct-2507` | `chatCompletions` via SIE SDK | Marketing inquiry summaries; Companion suggestions, bank messages, and transcript review |
| `BAAI/bge-m3` → `BAAI/bge-reranker-v2-m3` → `Qwen/Qwen3.5-4B` | SIE `encode` → local cosine similarity → SIE `score` → SIE `generate` | Main owner-approved workflow and owner-product RAG; three requests on a full answer, one request on low-similarity fallback |
| `Qwen/Qwen3.5-4B` | SIE `chat/completions` | Main Supervisor review, then an optional second Boss review after a cited negative finding |

Supervisor report review uses local weighted keyword retrieval; that local search makes no SIE request. The separate knowledge-answer action uses SIE Encode (`BAAI/bge-m3`), local cosine similarity, SIE Score (`BAAI/bge-reranker-v2-m3`), and SIE Generate (`Qwen/Qwen3.5-4B`). Shared workflow vectors are stored in PostgreSQL JSONB by model and exact content hash. An owner can save products privately and separately approve one SIE Encode request to index a changed product; product vectors are scoped to the authenticated owner. User questions and private Q&A vectors remain transient. See [Superlinked SIE implementation details](SIE_MODELS.md) for source links, audio-model overrides, and request paths. Each SIE request has a seven-second deadline, a ten-second backup stop, and no automatic retry. Stored mock evidence is **not** a live model execution or accuracy benchmark. AI still requires the owner's key, PIN-controlled activation, and request allowance.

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

See [Owner input and test process](docs/OWNER_INPUT_AND_TEST_PROCESS.md) for
message-field limits, request-rate controls, upload sizes, and safe test steps.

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

## Partnerships and sponsorships

Partnerships and sponsorships are welcomed with AshaRatna Tech — contact us to collaborate.

## Fail Open SIE SDK — private project

Fail Open SIE SDK (`@sham-cyber/fail-open-sie-sdk`) is a separate proprietary,
server-side package developed by Sham Mohite, Anup Mohite, and Aniket Mohite.
It is maintained in a private repository and published as a private GitHub
Package. It is not included in this public Main application, which has its own
server-side SIE implementation.

- Private source: https://github.com/sham-cyber/SIE
- Private package, version 0.1.0: https://github.com/users/sham-cyber/packages/npm/package/fail-open-sie-sdk
- Partnerships and sponsorships: https://asharatnatech.com

**Licensing status:** Commercial licensing, live Stripe checkout, and customer
package-access setup are pending. The package remains private and is not
self-service.

## License

This project is licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE).

## Supervisor and Boss in Main

The protected **Supervisor & Boss** workspace is part of Main at
`/business/boss`. It uses Main’s existing Clerk sign-in, PostgreSQL database,
owner-scoped SIE key, AI PIN, AI master switch, Business SIE analysis switch,
and per-owner hourly request allowance. AI is off by default. The owner selects
and confirms received reports before a request; the selected report text is sent
to Superlinked SIE only after those gates pass. Saving a short owner-written Q&A
does not call SIE; each Q&A is stored only for that owner and must be explicitly
approved before saving.

Supervisor reviews first. It returns a cited positive, negative, or uncertain
finding and recommendations. Boss receives a second SIE chat request only when
Supervisor returns an evidence-backed negative finding requiring intervention
and the owner still has quota. Local weighted keyword retrieval for Supervisor
searches 36 source-linked workflow chunks and up to 100 owner-private Q&As.
Q&A entries are limited to 100 characters including their labels. That local
retrieval uses no provider or embedding request. Supervisor uses one SIE
request; Boss may add one more.
Each request stops at 7 seconds with a 10-second
backup stop, with no automatic retries or fallback model. Each direction is
capped at 250 words. The result is stored with the authenticated owner and source
report IDs and retrieved chunk IDs. The BusinessBoss review surface remains
app-only. A separate signed-in WhatsApp customer inbox stores messages received
through the verified Meta webhook and allows manual text replies only inside the
customer-initiated 24-hour window. It blocks replies after STOP and does not send
automatically. OwnerInbox remains private in-app messaging and is never forwarded
to WhatsApp. Live messaging stays unavailable until the owner configures Meta
credentials, the WhatsApp number connection, and webhook verification.
A request accepted by SIE cannot be recalled; turning AI off blocks new requests
but does not undo a provider request already received.

The separate **Ask about your business workflow** action first previews local
keyword matches from those 36 workflow chunks, the signed-in owner's approved
Q&As, and the owner's product catalog. This preview works without SIE and uses
no credits. After the owner confirms, the server encodes the question and any
missing workflow chunks; saved workflow vectors are reused from PostgreSQL.
Product vectors are considered only for the authenticated owner and only after
that product has been explicitly indexed. The server deduplicates matching
content, keeps at most five cosine candidates, and returns a safe fallback when
the best cosine similarity is below 0.35; that fallback stops after Encode.
Otherwise it sends the candidates to SIE Score and the top three to SIE
Generate. The server reserves three owner-quota slots before any provider
request to prevent a partial pipeline; the UI distinguishes requests actually
sent from quota slots reserved. The owner quota is 220 SIE request slots per
IST calendar date with a 250-slot absolute stop, shared across all models.
Owner workflow questions stop at 9 slots (12 backup), which permits three
complete three-request answers per IST date. Supervisor and Boss each allow
three model requests; request four is blocked (backup stops: Supervisor 4,
Boss 6). OCR stops at 55 (60 backup), and voice at 22 (25 backup). The
signed-in Supervisor and Boss page shows daily model and category reservation
counts. These are owner-wide limits: the current app does not authenticate team
members as separate AI requesters, so it cannot apply a separate quota to each
manager. Product indexing is a separate, explicitly approved single Encode
request. User questions and private Q&A vectors are never persisted.
The 100 short workflow statements are grouped into 30 retrieval chunks with at
least 25 words each; six core chunks are already longer. Each owner can save up
to 1,000 products. Manager reports are never sent by this action. SIE Generate
is capped at 50 new tokens (approximately 38 words), with temperature 0.1 and
top-p 0.9. The answer is not saved as company evidence.
Saving mode auto-saves exact owner-scoped answers under DP codes, decodes repeat-code hits locally with no SIE request, and shows byte savings plus an approximate (not provider-reported) token equivalent; source workflow chunks remain in RAG. See [DP answer-saving details](docs/ANSWER_DP_TOKEN_SAVING.md).

Main’s workflow RAG is a separate `workflow_policy` index, not company facts.
It guides report review and the India GST/bill workflow. A missing GSTIN is
unknown—not proof of non-registration. GST must be checked against an official
human-approved source. The confirmed limits are advisory in the workflow text:
each bill below INR 10,000, one clearance per company per IST date, and a
same-date cumulative total below INR 10,000. Main does **not** enforce bill
clearance, payment, or GST filing through this feature.

The isolated [staging app](artifacts/aimm-staging/README.md) remains a test copy;
it is not imported as Main’s app shell or database. Its synthetic identity,
PGlite storage, blocked-egress harness, and staging-only labels stay out of
Main. The staging runbook and verification notes describe that separate test
environment only.

- [Isolated staging Boss guide](AI_BOSS_GUIDE.md)
- [Product policy, not training data](AI_BOSS_POLICY.txt)
- [Private knowledge-entry format and fictional examples](AI_BOSS_RAG_KNOWLEDGE.txt)
- [Fictional retrieval acceptance cases](AI_BOSS_RAG_PRACTICE.txt)
- [Main workflow-policy chunks](artifacts/invoice-followup/rag/business-flow-chunks.jsonl)
- [Additional local workflow chunks](artifacts/invoice-followup/rag/business-flow-100-chunks.jsonl)
- [Staging operation and verification notes](artifacts/aimm-staging/BOSS_STAGING_RUNBOOK.md)
