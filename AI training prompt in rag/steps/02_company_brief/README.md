Workflow: Create a source-grounded Suan Power Industries GST/company brief and stop.
Input: Saved public-company observations, the GST evidence check and a human task prompt.
Output: One brief aiming for 250 words, never exceeding 250; missing identifiers and financial facts stay unknown.
Proof: index.json, request.json and result.json record the source hashes, requested model, request outcome and limits.

# Step 2 — indexing, prompt and one operator request

Recorded outcome: the approved request returned HTTP 404 with provider code
`model_not_found`, then stopped. No AI-generated 250-word brief was produced.
The requested model was `Qwen/Qwen3-4B-Instruct-2507`; its presence in source
examples does not establish current availability on this SIE account.

Read-only follow-up: `GET /v1/models` returned HTTP 200. The previously requested
model is not listed; `Qwen/Qwen3.5-4B` is listed as available. See
[model-list.md](model-list.md) and [model-list.json](model-list.json).
This follow-up performed no inference, selected no model and changed no AI
configuration. Catalog availability is not proof of execution or a price quote.

1. Prepare without spending SIE credits:
   `node "AI training prompt in rag/steps/02_company_brief/prepare.mjs"`
2. Only after an explicit new owner-approved call:
   `node "AI training prompt in rag/steps/02_company_brief/run-once.mjs" --approved-one-operator-call`
3. Read `result.md` and `result.json`. Stop; do not retry automatically.
4. Offline answer checks:
   `node --test "AI training prompt in rag/steps/02_company_brief/validate.test.mjs"`

This uses the configured operator SIE secret for this one approved public-data
task only. It does not access tenant keys, bypass an app account, change owner
AI gates, or supply a shared fallback to app users. It is not fine-tuning and is
not proof of authenticated app ingestion. No private financial data is indexed.

The separate durable Step 2 lock prevents repeating the request even if it
fails. A 7-second parent timeout and isolated 10-second worker stop apply.
No site is searched and no sheet/message is changed. Dollars used remain
unknown unless verified by provider billing; neither the stated promotional
balance nor the absence of usage metadata establishes a zero charge.
