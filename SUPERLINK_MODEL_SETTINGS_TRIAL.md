# Superlinked SIE model settings for a guarded trial

This guide records the settings used by the public Main app. It is a setup
reference, not permission to make a live SIE request. No live model request was
made while preparing this document. A live request may consume the owner's SIE
quota or credits.

## Models in the app

| Model | App use |
|---|---|
| `BAAI/bge-m3` | Encode workflow questions and shared workflow text into vectors; encode owner products only after the owner approves indexing |
| `BAAI/bge-reranker-v2-m3` | Score and rerank workflow and product candidates |
| `Qwen/Qwen3.5-4B` | Generate workflow answers; run Supervisor review and, only after a cited negative Supervisor finding, a separate Boss review |
| `Qwen/Qwen3-4B-Instruct-2507` | Existing marketing, manager-report, and AI-companion text tasks |
| `urchade/gliner_multi-v2.1` | Extract invoice fields for owner review |
| `nvidia/parakeet-tdt-0.6b-v3` | Transcribe supported audio for review |

The full call-site list is in [SIE_MODELS.md](SIE_MODELS.md).

## Supervisor and Boss trial settings

- **Model:** `Qwen/Qwen3.5-4B`
- **Generation:** `max_completion_tokens: 50`, temperature `0`
- **Dynamic input:** at most 50 UTF-8 bytes; one report is selected per review
- **Input-count limitation:** the 50-byte limit is a conservative bound on the
  dynamic question/evidence text, not a tokenizer measurement of the complete
  request. System instructions and chat framing add input tokens.
- **Evidence handling:** longer report details may be omitted. Treat incomplete
  or conflicting evidence as uncertain; review the source report before acting.
- **Sequence:** Supervisor runs first. Boss runs only after a cited negative
  finding that needs intervention and only if the shared quota permits another
  request. A positive or uncertain Supervisor result does not start Boss.
- **Timeout:** 7 seconds, with a 10-second backup abort. No retry or model
  fallback.
- **Authority:** outputs are recommendations only. They do not send messages,
  approve bills, spend money, file GST, or make employment decisions.

## Shared owner quota and switches

- The normal allowance is **220 SIE request slots per owner per IST calendar date**, shared by every model and feature.
- The absolute backup stop is **250 request slots**. The normal 220-slot limit blocks first.
- Workflow RAG questions have a **9-slot daily limit / 12-slot backup stop**. Each question reserves three model slots: Encode, Score, and Generate, so the normal cap allows three complete questions per IST date.
- Supervisor reviews have a **3-slot daily limit / 4-slot backup stop**. The fourth review is rate-limited.
- Boss reviews have a **3-slot daily limit / 6-slot backup stop**. The fourth review is rate-limited; the higher backup stop is a secondary safety ceiling, not extra normal capacity.
- OCR/extraction has a **55-slot daily limit / 60-slot backup stop**.
- Voice has a **22-slot daily limit / 25-slot backup stop**.
- Model and category counters appear on the signed-in Supervisor and Boss page. They count quota reservations, including failed attempts and steps reserved before a multi-request operation begins. This is intentionally conservative; it is not a provider billing report.
- The global owner control shows the remaining allowance and midnight IST reset.
- These are owner-wide SIE call limits. Team members do not have separate AI identities or a member-to-Boss request route in the current app, so per-member quotas are not active. Supervisor runs first; Boss runs only after the existing cited-negative check.
- Text review timeouts are 7 seconds with a 10-second backup stop. OCR uses 30/40 seconds. Voice uses 20/35 seconds. The SDK primary timeout and app-level backup stop do not retry requests.
- Before a live trial, verify owner sign-in, the owner AI PIN, the AI master
  switch, the Business SIE analysis switch, the owner's saved SIE credential,
  and the displayed remaining quota.
- A low-similarity RAG fallback may send fewer requests but does not return
  unused reserved slots during that operation.
- One per-owner operation lock prevents overlapping workflow RAG, Supervisor,
  Boss, and product-index requests in one running server process.

For a live trial, the owner must approve the exact operation first. Use one
non-sensitive report or test item, observe the request count, and stop after
that operation. Do not retry. This guide does not authorize a live request.

See [required.md](required.md) for the broader request and stop rules.
