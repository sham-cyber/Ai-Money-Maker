Workflow: Prepare Suan Power Industries' public company context in staging, then request one source-backed GSTIN answer and stop.
Input: Two local public-evidence chunks, an explicit GST-return prompt, and the requested Qwen model; no private financial records.
Output: GSTIN remains unknown. Local source checking found no GSTIN; the SIE attempt returned HTTP 404 and no model answer.
Proof: The sanitized JSON records one attempt, zero retries, HTTP 404, a stopped state and a request hash; offline tests cover the later 7/10-second guards.

# Superlinked SIE — Suanpower one-answer staging trial

**Evidence limit:** “GSTIN not found in supplied sources” is the local research
finding, not a generated SIE answer. The model returned no usable answer.
This does not show that the business lacks GST registration, that its GSTIN is
invalid, or that an official GST lookup succeeded. Profit/loss also remains unknown.

## Attached evidence

- [Sanitized attempt record](AI%20training%20prompt%20in%20rag/SIE_GST_TRIAL_REPORT.json)
- [Public-source check](AI%20training%20prompt%20in%20rag/evidence/01_Suanpower_GST_finance_check.txt)
- [Searchable local index](AI%20training%20prompt%20in%20rag/index/step_01_suanpower.json)
- [One-answer prompt](AI%20training%20prompt%20in%20rag/prompts/02_GST_return_once.txt)
- [Current staging request limits](STAGING_SIE_REQUEST_LIMITS.md)

- Trigger: explicit owner request; isolated operator command, not a public endpoint.
- Command: `node artifacts/aimm-staging/server/boss/gst-once.mjs --approved-one-operator-call`
- Date: 2026-12-05T16:59:52.438Z
- Model requested: `Qwen/Qwen3-4B-Instruct-2507`
- Target: https://api.superlinked.com/v1/chat/completions
- HTTP: 404; outcome: http_rejected_no_retry.
- Requests attempted: 1; retries: 0; stopped: true; timeout: 30 seconds; output cap: 128 tokens.
- Provider-reported input/output tokens: unknown / unknown.
- Provider-reported credits: unknown.
- **Dollars used: unknown.** No USD charge or verified credit-to-USD rate was available; this is not a claim of zero cost.
- Answer: No validated model answer.
- RAG: local public-evidence chunks plus separate prompt instructions; no fine-tuning.
- Missing GSTIN is not evidence of missing registration. No authenticated GST registry lookup was performed.
- Main, tenant keys/PINs, owner AI gates, private records and FraudGuard were not accessed or changed.

A durable local lock prevents rerunning this trial, even after a failure. No automatic next call is scheduled.
See `AI training prompt in rag/SIE_GST_TRIAL_REPORT.json` for sanitized evidence.

## Subsequent safety update — no additional live request

Staging now applies a 7-second request deadline and an independent 10-second
provider-worker stop. The original trial above retains its historical settings.
Five focused offline tests passed, including a real ten-second child-process
stop with no provider message or network request. Nineteen existing Boss tests
and both frontend/server typechecks also passed.

The signed-in Analysis screen now supports Step 1 evidence indexing and a
separate editable prompt. A completed answer or provider failure closes AI.
A failed question can be loaded for a later explicit manual attempt; that is
a new potentially billable request, never an automatic retry.

The signed-in screen was typechecked but not visually verified; the protected
landing screen rendered, and an unauthenticated analysis request returned 401.
Main remains unchanged. No additional SIE request, web search, deployment or
public Git push accompanied this safety update.
