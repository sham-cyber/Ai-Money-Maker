# Superlinked SIE — implemented models and execution paths

Ai Money Maker calls **Superlinked SIE** from its Node.js backend. Existing features use `SIEClient` from `@superlinked/sie-sdk`. The Main owner-triggered workflow RAG uses Superlinked's server-side REST endpoints for Encode, Score, and Generate; Supervisor/Boss review uses a separate SIE chat request. These are source-configured provider paths, not proof of live availability. Execution requires the signed-in owner's saved SIE key, enabled AI controls, explicit confirmation for workflow RAG, and available request allowance.

For the current guarded-trial limits and settings, see [SUPERLINK_MODEL_SETTINGS_TRIAL.md](SUPERLINK_MODEL_SETTINGS_TRIAL.md). That guide records configuration only and does not authorize a live request.

## Live execution evidence — December 5, 2026

The separately approved staging operator runner requested **`Qwen/Qwen3.5-4B`**
through `POST /v1/chat/completions`: HTTP 200, 838 input tokens, 302 output
tokens, 72 provider-reported credits, 4.346 seconds total local reply wait.
The result was one 106-word public-evidence brief, then stop; no retry.
USD cost and provider-only compute time were not supplied.
See [execution proof](SIE_EXECUTION_PROOF.md) for raw sanitized evidence,
source hashes and timing definitions. This runner uses one raw HTTPS request
with explicit operator approval, not an app-wide credential fallback.

The older `Qwen/Qwen3-4B-Instruct-2507` identifier remains in source defaults,
but was absent from the checked catalog and returned `model_not_found` in the
recorded trial. Do not assume those existing defaults are currently available.
No Main model selection was silently changed.

## Source-configured models (not all live-verified)

| Model or pipeline identifier | Superlinked SIE method | Where it is used | Server implementation |
| --- | --- | --- | --- |
| `BAAI/bge-m3` | `POST /v1/encode/:model` | Main workflow RAG: encode the question and any uncached workflow text; separately index a product only after explicit approval | [`business-knowledge-ai.ts`](artifacts/api-server/src/services/business-knowledge-ai.ts) |
| `BAAI/bge-reranker-v2-m3` | `POST /v1/score/:model` | Main workflow RAG: rerank at most five deduplicated cosine candidates from shared policy, owner-approved Q&A, and that owner's indexed products | [`business-knowledge-ai.ts`](artifacts/api-server/src/services/business-knowledge-ai.ts) |
| `Qwen/Qwen3.5-4B` | `POST /v1/generate/:model` | Main workflow RAG: generate from the top three reranked chunks, capped at 50 tokens; temperature 0.1 and top-p 0.9 | [`business-knowledge-ai.ts`](artifacts/api-server/src/services/business-knowledge-ai.ts) |
| `zai-org/GLM-OCR` | `client.extract(...)` | Finance: read text from uploaded invoice or receipt images before field extraction | [`invoice-followup-sie.ts`](artifacts/api-server/src/services/invoice-followup-sie.ts) |
| `docling` | `client.extract(...)` with the OCR profile | Finance: read uploaded invoice PDFs before field extraction. `docling` is the configured document-processing pipeline identifier. | [`invoice-followup-sie.ts`](artifacts/api-server/src/services/invoice-followup-sie.ts) |
| `urchade/gliner_multi-v2.1` | `client.extract(...)` with invoice field labels and threshold `0.25` | Finance: extract structured invoice entities from pasted text or recognized document text for owner review | [`invoice-followup-sie.ts`](artifacts/api-server/src/services/invoice-followup-sie.ts) |
| `nvidia/parakeet-tdt-0.6b-v3` | `client.extract(...)` with audio input | Finance voice-note transcription; Companion consented recording transcription; Business consented manager voice transcription | [`invoice-followup-sie.ts`](artifacts/api-server/src/services/invoice-followup-sie.ts), [`ai-companion-sie.ts`](artifacts/api-server/src/services/ai-companion-sie.ts), [`business-report-sie.ts`](artifacts/api-server/src/services/business-report-sie.ts) |
| `Qwen/Qwen3-4B-Instruct-2507` | `client.chatCompletions(...)` | Marketing: social inquiry summaries and intent suggestions. Business: manager report analysis and follow-up reply review. Companion: suggestions, bank-message extraction, and recording transcript review. | [`social-inquiry-sie.ts`](artifacts/api-server/src/services/social-inquiry-sie.ts), [`business-report-sie.ts`](artifacts/api-server/src/services/business-report-sie.ts), [`ai-companion-sie.ts`](artifacts/api-server/src/services/ai-companion-sie.ts) |
| `Qwen/Qwen3.5-4B` | SIE `chat/completions` | Main: Supervisor then, only when indicated, Boss. Each request has a conservative 50-byte dynamic input bound and `max_completion_tokens: 50`; fixed system instructions are additional provider input. Supervisor review uses one selected report. | [`business-agent-ai.ts`](artifacts/api-server/src/services/business-agent-ai.ts) |

The speech identifier above is the code default. `SIE_AUDIO_TRANSCRIPTION_MODEL` can override invoice audio transcription; `SIE_CALL_TRANSCRIPTION_MODEL` can override Companion and Business transcription. No runtime override was read or changed for this documentation update.

## Implemented execution versus proof

- Image/PDF workflow: Superlinked SIE OCR → Superlinked SIE entity extraction → reviewable invoice draft. These are separate provider requests.
- Audio workflow: Superlinked SIE transcription → the relevant review or extraction step. Compound workflows can consume multiple provider requests.
- Supervisor's local retrieval uses weighted keyword matching without a provider request. The owner-triggered workflow RAG encodes the question and any uncached workflow chunks, ranks cached workflow and owner-scoped product vectors by cosine similarity, deduplicates matching text, and retains at most five candidates. If the best cosine similarity is below 0.35, it returns a safe fallback after Encode without calling Score or Generate. Otherwise, it reranks with SIE Score and sends up to three chunks to SIE Generate. The 0.35 cutoff is a conservative heuristic, not a measured quality benchmark.
- The 100 compact workflow statements are grouped into 30 chunks of at least 25 words; six core chunks are already longer. Shared workflow vectors are persisted in PostgreSQL JSONB, keyed by embedding model and SHA-256 content hash. Each owner may save up to 1,000 product records; product vectors are stored separately by owner, product, and embedding model. A product is encoded only when the owner explicitly selects indexing; unchanged text skips Encode. Questions and private Q&A vectors are never persisted. One approved workflow answer reserves three SIE requests, and one approved product indexing action reserves one. Manager reports are excluded from this workflow-answer action.
- Workflow answers have no 250-word input/output guard. SIE Generate uses `max_new_tokens: 50`, `temperature: 0.1`, and `top_p: 0.9`. The documented SIE generate API does not list a repetition-penalty parameter, so Main does not send one.
- Supervisor and Boss share a four-request allowance per IST calendar date, with a separate six-request absolute backup stop. The signed-in dashboard shows the remaining daily allowance and midnight IST reset. Normal RAG still reserves three quota slots before starting; a low-similarity fallback sends one request but keeps the three-slot reservation.
- Supervisor and Boss each stop at 7 seconds with the 10-second backup abort and no retry. Their dynamic input is limited to 50 UTF-8 bytes, which is a conservative byte-level upper bound rather than an exact model-token count; fixed system instructions and chat framing add input tokens. Both generation requests use a 50-token maximum. A report-review request accepts one selected report because the input excerpt is intentionally short.
- Main workflow RAG and Supervisor/Boss paths have not been live-tested end-to-end from the authenticated Main app. Tests use mocked responses only.
- Model outputs are suggestions or drafts, not verified payments, tax filings, medical advice, or proof of deception.
- The existing mock report records **zero SIE calls**. Mock fixtures prove neither live connectivity nor model accuracy. Listing a model here confirms its call site in source, not a successful live run.
- The HTTP request shapes follow the [Superlinked SIE API reference](https://superlinked.com/docs/reference/api), [reranker model list](https://superlinked.com/docs/score/models), and [Qwen3.5-4B model page](https://superlinked.com/models/qwen-qwen3-5-4b).
- This documentation update made no SIE request, FraudGuard event, secret change, deployment, or Git push. It does not enable either sender or AI controls.

See [TEST_REPORT.md](TEST_REPORT.md) and [verification.md](verification.md) for recorded evidence and its limits.
