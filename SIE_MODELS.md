# Superlinked SIE — implemented models and execution paths

Ai Money Maker calls **Superlinked SIE** from its Node.js backend using `SIEClient` from `@superlinked/sie-sdk`. These are implemented provider call paths, not merely planned integrations. Execution requires the signed-in owner's saved SIE key, enabled AI controls, and available request allowance.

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
| `zai-org/GLM-OCR` | `client.extract(...)` | Finance: read text from uploaded invoice or receipt images before field extraction | [`invoice-followup-sie.ts`](artifacts/api-server/src/services/invoice-followup-sie.ts) |
| `docling` | `client.extract(...)` with the OCR profile | Finance: read uploaded invoice PDFs before field extraction. `docling` is the configured document-processing pipeline identifier. | [`invoice-followup-sie.ts`](artifacts/api-server/src/services/invoice-followup-sie.ts) |
| `urchade/gliner_multi-v2.1` | `client.extract(...)` with invoice field labels and threshold `0.25` | Finance: extract structured invoice entities from pasted text or recognized document text for owner review | [`invoice-followup-sie.ts`](artifacts/api-server/src/services/invoice-followup-sie.ts) |
| `nvidia/parakeet-tdt-0.6b-v3` | `client.extract(...)` with audio input | Finance voice-note transcription; Companion consented recording transcription; Business consented manager voice transcription | [`invoice-followup-sie.ts`](artifacts/api-server/src/services/invoice-followup-sie.ts), [`ai-companion-sie.ts`](artifacts/api-server/src/services/ai-companion-sie.ts), [`business-report-sie.ts`](artifacts/api-server/src/services/business-report-sie.ts) |
| `Qwen/Qwen3-4B-Instruct-2507` | `client.chatCompletions(...)` | Marketing: social inquiry summaries and intent suggestions. Business: manager report analysis and follow-up reply review. Companion: suggestions, bank-message extraction, and recording transcript review. | [`social-inquiry-sie.ts`](artifacts/api-server/src/services/social-inquiry-sie.ts), [`business-report-sie.ts`](artifacts/api-server/src/services/business-report-sie.ts), [`ai-companion-sie.ts`](artifacts/api-server/src/services/ai-companion-sie.ts) |

The speech identifier above is the code default. `SIE_AUDIO_TRANSCRIPTION_MODEL` can override invoice audio transcription; `SIE_CALL_TRANSCRIPTION_MODEL` can override Companion and Business transcription. No runtime override was read or changed for this documentation update.

## Implemented execution versus proof

- Image/PDF workflow: Superlinked SIE OCR → Superlinked SIE entity extraction → reviewable invoice draft. These are separate provider requests.
- Audio workflow: Superlinked SIE transcription → the relevant review or extraction step. Compound workflows can consume multiple provider requests.
- Text analysis uses Superlinked SIE chat completions directly; this backend does not currently call SIE `encode` or `score`.
- Model outputs are suggestions or drafts, not verified payments, tax filings, medical advice, or proof of deception.
- The existing mock report records **zero SIE calls**. Mock fixtures prove neither live connectivity nor model accuracy. Listing a model here confirms its call site in source, not a successful live run.
- This documentation update made no SIE request, FraudGuard event, secret change, deployment, or Git push. It does not enable either sender or AI controls.

See [TEST_REPORT.md](TEST_REPORT.md) and [verification.md](verification.md) for recorded evidence and its limits.
