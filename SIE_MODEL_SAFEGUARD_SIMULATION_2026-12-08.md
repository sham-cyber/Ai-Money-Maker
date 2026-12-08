# Main SIE Model Safeguard Simulation

**Date:** 2026-12-08
**Target:** Public Main only
**Method:** Offline simulations using mocked HTTP/SIE clients and fake timers

## Result

The Main API test suite now passes **120 tests**, including the input-guard
and credential-lockout checks. The original SIE timeout simulation passed 108;
a later cap update is recorded below. These simulations did not call
Superlinked SIE, FraudGuard, WhatsApp, or any other external provider. They did
not use real company data or consume provider credits.

The simulations verified request payloads and stop behavior for the model
workflows below. Timers were advanced in-process; tests did not wait for the
configured real-world durations.

| Main workflow and models | Primary timeout | Application backup stop | Offline check |
|---|---:|---:|---|
| Supervisor and conditional Boss — `Qwen/Qwen3.5-4B` | 7 sec | 10 sec | Primary aborts; backup returns even if a mocked transport ignores abort; Boss remains conditional on a cited negative finding. |
| Workflow RAG — `BAAI/bge-m3`, `BAAI/bge-reranker-v2-m3`, `Qwen/Qwen3.5-4B` | 7 sec per request | 10 sec per request | Encode/Score/Generate pipeline and stop conditions simulated with mocked HTTP; three quota slots are reserved atomically. Generate remains capped at 50 tokens. |
| Product vector indexing — `BAAI/bge-m3` | 7 sec | 10 sec | Mocked Encode and a hung Encode both tested; indexing remains owner-approved. |
| Invoice text/image/PDF — `zai-org/GLM-OCR`, `docling`, `urchade/gliner_multi-v2.1` | 30 sec | 40 sec | Mocked text extraction and PDF OCR stop at the application backup; the SIE client closes. |
| Invoice audio transcription — `nvidia/parakeet-tdt-0.6b-v3` plus field extraction | 20 sec | 35 sec | Mocked audio request stops at the application backup; the SIE client closes. |
| Manager report and reply review — `Qwen/Qwen3-4B-Instruct-2507` | 7 sec | 10 sec | Both paths simulated with a non-returning mock; no provider request or retry. Output request cap is 50 tokens. |
| Business voice transcription — `nvidia/parakeet-tdt-0.6b-v3` | 20 sec | 35 sec | Hung mocked request stops; the SIE client closes. |
| Companion call recording — `nvidia/parakeet-tdt-0.6b-v3` then `Qwen/Qwen3-4B-Instruct-2507` | 20 sec | 35 sec for the wrapped operation | Mocked transcription/review path stops and closes the client. Generation is now capped at 100 tokens. |
| Companion suggestion and bank-message extraction — `Qwen/Qwen3-4B-Instruct-2507` | 90 sec | 105 sec | Both mocked operations hit the backup stop and close the client. Suggestion is capped at 100 tokens; bank-message extraction is now capped at 30 tokens. |
| Social inquiry summary — `Qwen/Qwen3-4B-Instruct-2507` | 120 sec | 135 sec | Independent application backup stop; mocked hung request stops and closes the client. Generation is now capped at 100 tokens. |

## Safeguard findings

- The fetch-based Supervisor/Boss and RAG clients previously relied on abort
  support alone. They now also race each request against an independent
  application backup stop, so a transport that ignores the abort signal cannot
  keep the calling operation pending indefinitely.
- Social inquiry previously had a 120-second SDK timeout without its own
  application backup. It now has a 135-second backup stop. Its 120/135-second
  timing is intentionally reported as configured; this change did not
  harmonize it with the shorter 7/10-second review paths.
- AI Companion text tasks use 90/105 seconds. The invoice, voice, review, and
  RAG timings are listed separately because they have different configured
  limits.
- Generation limits are not uniform across the app. Supervisor/Boss and the
  knowledge answer use 50 tokens; Companion and Social Inquiry use their
  separate limits shown above. Companion call review, Companion suggestions,
  and Social Inquiry use 100-token caps; bank-message extraction uses 30. A 50-byte Supervisor/Boss evidence excerpt is
  a byte bound, not a token measurement.
- The owner AI switch and request timers are separate safeguards. Routes check
  the owner switch before starting a provider request, but the current switch
  does **not** abort a provider request that has already started. The per-call
  primary timeout and backup stop remain the in-flight bounds.
- The owner-wide IST daily request ledger remains separate from per-call
  timeouts: 220 normal / 250 absolute shared slots; Supervisor 3/4, Boss 3/6,
  owner workflow questions 9/12 (three full questions at three slots each),
  OCR 55/60, and voice 22/25. These count reservations, not provider billing.

## Validation

- Main API tests after input safeguards: **120 passed, 0 failed**.
- Follow-up cap checks verify Companion call review, Companion suggestions, and Social Inquiry at 100 tokens, plus bank-message extraction at 30.
- Main API TypeScript check: passed.
- Main frontend TypeScript check: passed.
- Simulated provider errors were terminal; tests observed no retry.
- No real model inference, event, deployment, or production data access was
  performed.

## Limits of this report

Mocked requests establish local timeout, backup-stop, sequencing, and quota
behavior only. They do not prove provider availability, provider-side
cancellation, model accuracy, production credentials, billing, or end-to-end
behavior in a signed-in deployed session.
