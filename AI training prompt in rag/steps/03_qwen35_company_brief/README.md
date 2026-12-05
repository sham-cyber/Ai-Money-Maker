Workflow: Run the one explicitly approved Qwen3.5-4B company-brief request, record response time and stop.
Input: The previous step's saved public evidence, source hashes and 250-word prompt; no new web search.
Output: A source-grounded brief if SIE answers within the limits; otherwise an honest failure/timeout report.
Proof: request.json, index.json and result.json retain model, sources, timing, HTTP outcome and stop state.

# Step 3 — approved Qwen3.5-4B inference and timing

**Recorded result:** HTTP 200, one completed answer in **4,346 ms** overall.
Response headers arrived at 4,174 ms and the full body at 4,176 ms, measured
inside the worker. The brief was **106 words**, within the approved 250-word
maximum. GSTIN and financial condition remained explicitly unknown.
SIE reported 838 input tokens, 302 output tokens and 72 credits. No verified
credit-to-dollar conversion or remaining wallet balance was supplied.
The request stopped; no retry, search, fallback or second inference occurred.

See [result.md](result.md), [result.json](result.json) and [timing.md](timing.md).

Prepare: `node "AI training prompt in rag/steps/03_qwen35_company_brief/prepare.mjs"`

Approved one-shot command:
`node "AI training prompt in rag/steps/03_qwen35_company_brief/run-once.mjs" --approved-one-operator-call`

The earlier failed request and its lock are preserved. This request has its own
durable one-shot lock and cannot automatically retry or switch models.

Timing records distinguish total local response wait from time to response
headers and full response body, when returned. If the seven-second parent
deadline fires, the provider's eventual completion time and billing are unknown.
The separate child worker retains a ten-second backup stop.

One sample is not enough to establish a reliable completion-time distribution
or safe throughput. Do not automatically change timeouts, daily caps or hourly
request limits based on it. Aborting the local request cannot guarantee that
the remote provider cancels computation or does not charge.

No app-user vault, AI gate, private business record, FraudGuard sender, public
Git repository or published app is changed by this operator trial.
