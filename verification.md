# Verification record

## Live SIE operator evidence — December 5, 2026

The approved `Qwen/Qwen3.5-4B` request returned HTTP 200 in 4,346 ms, reporting
838 input tokens, 302 output tokens and 72 credits. Verified USD cost and pure
model compute time were not supplied. One 106-word brief was returned; GSTIN
and profit/loss remained unknown. The request stopped with zero retries.
[Sanitized execution proof, source hashes and timing](SIE_EXECUTION_PROOF.md).
This is a public-evidence operator trial, not a whole-app authenticated test.

Current source-update and Bifrost limitations are recorded in [PUBLIC_UPDATE.md](PUBLIC_UPDATE.md). The one-minute contract builder alone is not proof of delivery. A separate manual synthetic request achieved receiver HTTP acceptance as recorded below; that FraudGuard trial made no AI/provider call.

This document separates automated mock coverage from live provider checks. Update the dated evidence when new checks actually run.

## December 5 FraudGuard synthetic connection evidence

- [Full sender reports, attributed receiver follow-up and conclusion](docs/fraudguard/2026-12-05/README.md).
- Three independently approved workspace-backend attempts: two HTTP 503 `receiver_disabled` responses and one HTTP 202 `accepted: true`.
- The accepted payload was a fictional 60-second `call_velocity` summary; `sie` was a metadata label, not a provider request.
- Zero AI/provider calls and zero automatic retries. Automatic sender gateway remained OFF.
- FraudGuard's committed follow-up records that its production receiver was subsequently turned OFF and verified paused.
- HTTP acceptance and the echoed event ID are established. Durable storage, company attribution, dashboard display, published-server delivery and the ordinary SDK pipeline remain unverified.
- These reports do not amend mock-test counts or establish live AI accuracy. Publishing them does not authorize another event, deployment or switch change.

## Superlinked SIE implementation evidence

Source inspection identifies actual `@superlinked/sie-sdk` calls to `extract` using `zai-org/GLM-OCR`, `docling`, `urchade/gliner_multi-v2.1`, and default speech model `nvidia/parakeet-tdt-0.6b-v3`; `chatCompletions` uses `Qwen/Qwen3-4B-Instruct-2507`. See [model and workflow mapping](SIE_MODELS.md). There are no SIE `encode` or `score` calls in the app backend. This is implementation evidence only, not a new live run, accuracy result, or proof of availability.

## Stored test report

Source: [`TEST_REPORT.md`](TEST_REPORT.md), generated December 2, 2026.

- Page routes: 19/19 returned a successful SPA shell response.
- Mock scenarios: 19 simulated.
- SIE calls during mock scenarios: 0.
- External side effects during mock scenarios: 0.
- Business records changed during mock scenarios: 0.
- API test cases reported: 47.
- Build/typecheck commands recorded as passed: 5/5.
- API health check: HTTP 200.

The report states that protected authenticated interactions were not run in the mock browser session and that live SIE connectivity was not tested.

## What this evidence supports

- The listed routes served the application's SPA shell during the route smoke check.
- The mock runner followed its no-provider/no-side-effect contract.
- The recorded test, typecheck, and build commands passed at the time recorded.

## What it does not support

- It does not prove SIE extraction quality, multilingual OCR accuracy, or a live SIE model response.
- It does not prove live WhatsApp, Telegram, Instagram, YouTube, phone, or payment activity.
- It does not prove every protected page's authenticated interactions.
- Mock fixture values are examples, not customer outcomes or production analytics.

## Separate production check

The project README records a December 3, 2026 availability check: the published homepage returned HTTP 200. It explicitly does not claim that this confirms live SIE extraction, WhatsApp delivery, or every workflow.

## Re-run checks

```sh
pnpm test:report
pnpm run typecheck
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/invoice-followup run build
pnpm --filter @workspace/api-server run build
```

For a live SIE check, use an authenticated owner account, that owner's saved SIE key, the owner-controlled AI switch and PIN, and an explicit owner action. Use a non-sensitive sample and record the result separately from mock evidence. Never include provider credentials or private source data in the report.
