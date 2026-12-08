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

- The normal allowance is **4 SIE requests per owner per IST calendar date**.
- A separate backup hard stop is **6 requests per IST date**. The normal
  four-request limit blocks first.
- The signed-in owner screen shows the remaining daily allowance and its
  midnight IST reset.
- Before a live trial, verify owner sign-in, the owner AI PIN, the AI master
  switch, the Business SIE analysis switch, the owner's saved SIE credential,
  and the displayed remaining quota.
- The workflow RAG answer reserves three quota slots before it starts. A
  low-similarity fallback may send fewer requests but does not return the
  unused reservation during that operation.
- One per-owner operation lock prevents overlapping workflow RAG, Supervisor,
  Boss, and product-index requests in one running server process.

For a live trial, the owner must approve the exact operation first. Use one
non-sensitive report or test item, observe the request count, and stop after
that operation. Do not retry. This guide does not authorize a live request.

See [required.md](required.md) for the broader request and stop rules.
