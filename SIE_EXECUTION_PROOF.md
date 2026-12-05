Workflow: Index saved public company evidence, include the task prompt, request one brief from Superlinked SIE, then stop.
Input: Three public-source Suan Power Industries chunks; no private accounts, new website search or business-record changes.
Output: One 106-word brief, within the approved 250-word maximum; GSTIN and financial condition explicitly unknown.
Proof: HTTP 200, recorded token usage and response timings, one approved provider attempt, zero retries, and stopped state.

# Superlinked SIE execution proof — December 5, 2026

## Actual request and measured result

| Evidence | Recorded value |
| --- | --- |
| Model requested | `Qwen/Qwen3.5-4B` |
| Request started, UTC | `2026-12-05T18:03:32.298Z` |
| Request started, IST | December 5, 2026, 23:33:32.298 |
| Official HTTPS endpoint | `https://api.superlinked.com/v1/chat/completions` |
| HTTP status / outcome | **200 / completed_one_answer** |
| Input tokens, provider-reported | **838** |
| Output tokens, provider-reported | **302** |
| Total tokens, calculated | **1,140** |
| Provider-reported credits | **72** |
| Verified USD cost / remaining wallet balance | **Not supplied; unknown, not verified zero** |
| Overall local response wait | **4,346 ms / 4.346 seconds** |
| Time to response headers, inside worker | **4,174 ms** |
| Time to full response body, inside worker | **4,176 ms** |
| Provider-only compute / first-generated-token time | **Not supplied; not independently measured** |
| Request deadline / independent backup | **7 seconds / 10 seconds** |
| Provider attempts / automatic retries | **1 / 0** |
| Brief length / approved maximum | **106 / 250 words** |
| GSTIN / financial status | **null / unknown** |
| Stopped after response | **true** |

Token counts are usage evidence, not credentials. No API key, authorization
token, private business record or secret value is included. Provider credits
must not be treated as dollars without a verified conversion.

## Reproducible evidence files

- [Sanitized result and exact model output](AI%20training%20prompt%20in%20rag/steps/03_qwen35_company_brief/result.json)
- [Readable execution report](AI%20training%20prompt%20in%20rag/steps/03_qwen35_company_brief/result.md)
- [Company brief](AI%20training%20prompt%20in%20rag/steps/03_qwen35_company_brief/brief.txt)
- [Timing definitions and recommendation](AI%20training%20prompt%20in%20rag/steps/03_qwen35_company_brief/timing.md)
- [Public-source index, hashes and retrieved chunks](AI%20training%20prompt%20in%20rag/steps/03_qwen35_company_brief/index.json)
- [Saved prompt and model request](AI%20training%20prompt%20in%20rag/steps/03_qwen35_company_brief/request.json)
- [One-shot runner](AI%20training%20prompt%20in%20rag/steps/03_qwen35_company_brief/run-once.mjs)

Earlier attempts remain recorded, not rewritten as successes:
[Step 2 rejection](AI%20training%20prompt%20in%20rag/steps/02_company_brief/result.json)
was HTTP 404 `model_not_found`. One separately approved
[read-only catalog check](AI%20training%20prompt%20in%20rag/steps/02_company_brief/model-list.json)
returned HTTP 200 with 55 models; the old requested model was absent and
`Qwen/Qwen3.5-4B` was listed. The successful request above required a new,
explicit approval; it was not an automatic retry or fallback.

## What this proves—and what it does not

This was an explicitly approved **operator trial using saved public data**, not
an authenticated end-to-end test of every app page or a shared credential
fallback for app users. The normal application still requires each owner's
own key, PIN, permitted AI session and request allowance.

It proves that the named SIE request returned a structured company brief and
reported usage within the local deadline. Schema, source IDs, GSTIN support
and word-limit checks passed. Website claims are not audited financial facts;
no GST registration or profit/loss figure was established.

The 4.346-second measurement includes worker startup, networking, server wait,
response receipt and local validation. It is **not pure model execution time**.
The two-millisecond body-transfer interval is not token-generation duration.
Keep the existing 7/10-second stops: one sample does not establish latency
percentiles or justify raising hourly/daily request caps.

No autonomous web search, message, phone call, FraudGuard event, private-record
update, secret change, switch activation or deployment occurred in this trial.
Main was not promoted or changed. A local abort cannot guarantee that a remote
provider cancels computation or does not charge.

## Submission checkpoint

The exported public source passed frontend typecheck, safety/server typecheck
(`tsconfig.safety.json` includes the Boss server), 19 Boss tests, 9 website
intake tests, 4 brief-validation tests, and the staging production build.
These **32 offline tests** made no additional live SIE request. The build
completed with non-blocking dependency sourcemap/comment and bundle-size
warnings. The signed-in interface was not browser-tested in this publication
pass. Main source, its dependency graph and existing license edits were
excluded from this scoped commit.

This report records completed work for review. Publishing its source and
evidence does not authorize additional inference, a deployment, or enabling
AI or FraudGuard. Further development is paused pending the owner's next
instruction after submission feedback.
