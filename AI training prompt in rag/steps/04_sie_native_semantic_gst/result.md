# SIE-native GST retrieval comparison — 2026-12-07

Workflow: Compare lexical retrieval with SIE semantic encoding, reranking, and GSTIN extraction.
Input: Same GST question and two saved public-source chunks; no private records or new web search.
Action: One encode, one score, and one extract request, run in parallel; no chat generation or retries.
Proof: All three returned HTTP 200; total local pipeline time 1505 ms; stopped: true.

## Models and per-operation results

| Operation | HTTP | Response time | Input tokens | Credits |
| --- | ---: | ---: | ---: | ---: |
| semantic_search_encode | 200 | 899 ms | 149 | 1 |
| rerank_score | 200 | 916 ms | 296 | 1 |
| gstin_extract | 200 | 899 ms | 130 | 2 |

Total provider-reported input tokens: **575**. Output tokens: **not reported**. Credits: **4**. USD cost is **unknown**; no verified credit-to-dollar conversion is available.

## Same-question ranking comparison

- Lexical baseline: suanpower-step1-gst (12 matching terms) → suanpower-step1-finance (10 matching terms).
- SIE embedding cosine: suanpower-step1-gst (0.703) → suanpower-step1-finance (0.588).
- SIE reranker: suanpower-step1-gst (0.998) → suanpower-step1-finance (0.013).

Both semantic methods ranked the GST evidence chunk first, matching the local lexical baseline. The reranker separated the GST chunk strongly from the finance chunk; cosine similarity also placed it first. This is one two-document comparison, not an accuracy benchmark.

## GST extraction result

**No GSTIN found in the checked evidence.** The extractor labeled ordinary text (“GST” and “GSTIN”) as GSTIN candidates, but none was a valid GSTIN present verbatim in the source, so all were rejected. This means no GSTIN was established from these indexed pages; it does not establish that the company is unregistered. No official GST registry lookup was made.

## Safety and rate-limit notes

- Preflight was a separate read-only GET /v1/models: HTTP 200; zero inference calls.
- The comparison used three provider requests (3 of the local 5/hour and 10/IST-date caps), reserved persistently before sending. The preflight GET is not an inference and is outside that three-operation count.
- Parent stop: 7 seconds; independent worker stop: 10 seconds; retries: 0. Measured total: 1505 ms.
- The per-app owner quota is not verified by this operator-side test. It used the configured workspace SIE key, not a signed-in owner's vault key. Main, app AI settings, private records, FraudGuard and deployment were unchanged.
- The report contains only rankings, validated candidates, timings and usage metadata; raw embedding vectors and credentials are not retained.
