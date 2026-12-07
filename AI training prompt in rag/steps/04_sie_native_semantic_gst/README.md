Workflow: Compare the existing lexical GST evidence search with SIE-native semantic search, reranking, and extraction.
Input: The identical saved GST question and two public Suan Power source chunks.
Action: Encode with BAAI/bge-m3, rerank with Qwen/Qwen3-Reranker-0.6B, and extract literal GSTIN candidates with urchade/gliner_multi-v2.1.
Proof: Compare lexical, cosine, and reranker ordering; accept a GSTIN only if it is a valid exact substring of its cited source.

# SIE-native GST comparison — isolated staging

This experiment does not call Replit AI or generate a new answer with a chat
model. It uses SIE's native `encode`, `score`, and `extract` routes, using the
official SDK's MessagePack wire helpers. The requests are deliberately sent
once each without the SDK retry wrapper.

## Steps

1. Prepare the fixed question and saved public source index (no network call):
   `node "AI training prompt in rag/steps/04_sie_native_semantic_gst/prepare.mjs"`
2. Review `request.json`.
3. Only after approving the three provider requests, run:
   `node "AI training prompt in rag/steps/04_sie_native_semantic_gst/run-once.mjs" --approved-one-comparison`
4. Review `result.md` and per-model metadata in `result.json`.

## Safeguards and interpretation

- Same question and source documents feed the lexical baseline and all SIE
  operations. Encoding and reranking produce separate rankings; extraction
  reports literal candidates only.
- One request per SIE operation (3 total), in parallel; no chat generation,
  retry, fallback, new web search, or official GST registry query.
- One durable run per IST calendar date; local operator cap of 5 requests per
  hour and 10 per IST date. These local counters do not read or prove an
  authenticated owner's app allowance.
- Parent stops at 7 seconds; worker has an independent 10-second stop.
- Workspace operator SIE key is passed only to the isolated server-side worker.
  It is never a shared app-user credential. This does not verify the signed-in
  owner's vault path.
- Three calls may consume credits. USD cost is unknown unless SIE reports a
  charge and a verified conversion is available. Aborting locally cannot prove
  the service stopped computation.
- No GSTIN in supplied evidence means “not found in checked sources,” not
  “unregistered.” A candidate must be an exact source substring and pass the
  GSTIN format check.

Offline helper tests:
`node --test "AI training prompt in rag/steps/04_sie_native_semantic_gst/semantic.test.mjs"`
