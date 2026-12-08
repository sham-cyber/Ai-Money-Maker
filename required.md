# Main AI, SIE, vectors, and test guide

This guide applies to the public Main React/Express/PostgreSQL application. It
does not configure the isolated staging app or the private repository. Main uses
retrieval-augmented generation (RAG); saving chunks and vectors does not train
or fine-tune a model.

## 1. Configure the owner AI safely

1. Add the owner's own SIE API key in **Owner → API settings**. The server
   stores it through the encrypted owner-credential flow. Never put a key in
   source code, a browser request, a public document, or a Git commit.
2. Turn on the AI master switch with the owner's PIN. The current code requires
   a saved SIE key, keeps the normal AI window for 2 minutes, and applies a
   3-minute hard stop.
3. Turn on the Business SIE analysis switch for Business AI features. Both
   switches, an authenticated owner, and the owner's key must be present for a
   provider request.
4. The shared per-owner allowance is four SIE requests per IST calendar date.
   A separate absolute backup stop is set at six requests per IST date. The
   owner dashboard shows the remaining normal allowance and midnight IST reset.

The server uses the owner's key only for SIE calls. Do not log or print the key,
include it in request bodies, or send it from React. Use a separate owner-scoped
key for each tenant.

## 2. Model and API map

| Job | Model | SIE API path | Current behavior |
| --- | --- | --- | --- |
| RAG embeddings | `BAAI/bge-m3` | `POST /v1/encode/:model` | Encodes the question and uncached shared workflow chunks. Product indexing is a separate, owner-approved Encode request. |
| Local retrieval | No provider model | In-process cosine similarity | Deduplicates text and keeps at most five candidates. A best cosine score below `0.35` returns a safe fallback without Score or Generate. |
| RAG reranking | `BAAI/bge-reranker-v2-m3` | `POST /v1/score/:model` | Reranks the cosine candidates. The top three chunks may be sent to Generate. |
| RAG answer | `Qwen/Qwen3.5-4B` | `POST /v1/generate/Qwen__Qwen3.5-4B` | Uses `max_new_tokens: 50`, `temperature: 0.1`, and `top_p: 0.9`. |
| Supervisor review | `Qwen/Qwen3.5-4B` | `POST /v1/chat/completions` | One selected report; dynamic question/evidence content is conservatively limited to 50 UTF-8 bytes, and generation is capped at 50 tokens. Output is a recommendation, not an action. |
| Boss review | `Qwen/Qwen3.5-4B` | `POST /v1/chat/completions` | Runs only after a cited negative Supervisor finding; dynamic evidence content is limited to 50 UTF-8 bytes and generation to 50 tokens. |

The model IDs are intentionally unchanged. The documented SIE Generate API
does not list a repetition-penalty parameter, so Main does not send one. See
[`SIE_MODELS.md`](SIE_MODELS.md) for other model call sites, including invoice
OCR, field extraction, and speech processing. A model listed in source is not
proof of a live successful request or accuracy.

## 3. Request limits and stop behavior

- RAG and Supervisor/Boss SIE requests use a 7-second timeout and a 10-second
  backup abort. Existing invoice, social, and audio flows retain their
  operation-specific longer SDK timeouts.
- A failed or timed-out request is not retried and does not switch to another
  model.
- The normal RAG path reserves three owner-quota slots before any provider
  request, so it cannot start if the full pipeline does not fit the allowance.
- A low-similarity fallback sends only the Encode request, but the existing
  atomic guard still reserves three slots. The UI shows actual requests sent
  separately from slots reserved.
- Product indexing reserves one slot, only after the owner explicitly selects
  the indexing option. Saving or editing product details without that selection
  does not call SIE.
- Supervisor runs before Boss. Positive or uncertain findings do not call Boss.
  A cited negative finding can trigger one separate Boss request if quota
  remains. The report-review UI accepts one report per request so the
  conservative input bound does not silently drop additional selected reports.
  A per-owner operation lock prevents overlapping Business RAG, Supervisor,
  Boss, and product-index requests in one running server process.
- The 50-byte evidence cap is a conservative upper bound for the dynamic
  text sent to the model, not a Qwen tokenizer measurement. Fixed system
  instructions and chat framing add provider input tokens. The short excerpt
  may omit report details, so incomplete evidence must be treated as uncertain.
- An AI stop prevents new requests. A request already accepted by SIE cannot be
  recalled.

Provider billing depends on the owner's SIE account and current plan. The
application does not promise free usage or a fixed monetary cost.

## 4. Vector storage and ownership

- The source corpus contains 100 reviewed workflow statements grouped into
  36 retrieval chunks. Keep the versioned JSONL source in Git; do not regenerate
  repeated text merely to reach a row target.
- Shared workflow vectors are stored in PostgreSQL JSONB, keyed by embedding
  model and SHA-256 content hash. On first approved use, missing workflow
  vectors are encoded and cached; later requests reuse matching model/hash rows.
- Each owner can keep up to 1,000 product records. Product vectors are stored
  separately by authenticated owner, product, and embedding model. Product
  text is hashed; unchanged text skips Encode and changed text invalidates the
  prior vector.
- Derive the tenant ID from the signed-in Clerk session. Never accept a tenant
  ID from the browser as authorization. Filter every product query, cache
  lookup, update, and delete by that authenticated owner.
- Questions and private owner-Q&A vectors remain transient. Do not save
  prompts, generated answers, or another tenant's product data in the shared
  vector cache.
- Development and production databases are separate. Publishing code does not
  copy development product records or vectors into production. Apply the
  matching schema to the target database, then populate its vectors through
  the approved app flow.

## 5. Safe testing procedure

### Local checks (no SIE key or provider request needed)

Run these from the public Main repository:

```sh
pnpm run typecheck
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/api-server build
PORT=5000 BASE_PATH=/ pnpm --filter @workspace/invoice-followup build
```

The API tests use mocked SIE responses. They cover model paths, output limits,
safe low-similarity fallback, duplicate suppression, owner scoping, and request
guards. Passing mocked tests does not prove live SIE connectivity, billing, or
model accuracy.

### Optional owner-approved live check

Only run a live check after the owner explicitly approves the exact action.
Use a non-sensitive question and test product data; confirm both AI switches,
the owner's SIE key, and remaining daily IST allowance first. Keep the request
count visible, do not retry, and stop after that single operation. A normal RAG
answer can make three SIE requests; product indexing makes one. Do not use
production company data for a connectivity test.

Record the model, API step, sanitized HTTP outcome, elapsed time, actual
requests sent, quota slots reserved, and whether the result was generated or a
safe fallback. Never record a key, prompt containing private data, or an
unverified business conclusion as live proof.
