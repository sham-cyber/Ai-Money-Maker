# Owner DP answer saving and byte-savings estimate

This guide describes the **Fixed / Saving** answer controls in Main's
Supervisor & Boss owner workspace. The feature is an owner-scoped answer
dictionary (DP), not model training or fine-tuning.

## What the two modes do

### Fixed

- Checks only this authenticated owner's saved answers.
- A hit requires the same normalized question and the same current workflow,
  owner Q&A, and product source snapshot.
- Only answers marked **OK** can be reused.
- Returns the exact saved sentence, or the fixed no-guess fallback.
- Makes no SIE request.

### Saving

1. Checks the owner's DP for the exact question and current source snapshot.
2. On a hit, the answer API returns the numeric DP code only. The client resolves
   that code against the same owner's dictionary and displays the stored
   sentence. The SIE pipeline is skipped.
3. On a miss, Saving requires explicit approval for the existing three-call
   Encode → local cosine retrieval → Score → Generate pipeline, plus the
   owner's existing AI switches, credential, and quota.
4. The first generated sentence is saved immediately as an exact
   code-to-sentence entry. The answer API returns the code, and the client
   decodes the sentence from the DP for display.
5. The owner rates the result **OK** or **Not OK**. The answer stays visible
   until a rating is saved. OK entries can be reused; Not OK entries remain in
   the private study table but are excluded from reuse.

The first seed still requires a normal model-generated sentence, so it does not
save SIE output tokens. The savings occur on later exact DP hits: the application
returns a short code and makes zero SIE calls. A question or source-content
change is a cache miss, not a reason to reuse stale text. Failed saves,
unmapped codes, low similarity, and rejected answers do not trigger an
unapproved retry; the app uses its fixed fallback.

## What is stored

- Each successful generated answer is saved under a numeric code with its exact
  sentence, owner, question fingerprint, source fingerprint, answer hash,
  review status, and creation time.
- Entries and usage metrics are filtered by the authenticated owner. The
  browser cannot choose an owner ID to access another tenant's dictionary.
- Entries do not expire.
- The DP stores generated answer sentences only. The shared workflow chunks
  remain in the existing RAG/vector index and are not duplicated as DP codes.
- User questions and private Q&A vectors remain transient; this feature does not
  add another SIE Encode request.

## Savings box and calculation

The owner page keeps the cumulative box visible in both modes: green when
**Saving** is selected and red when **Fixed** is selected. The historical totals
do not reset when the owner changes modes.

For each DP code reuse, the application compares the exact saved answer with the
numeric code:

```text
answer bytes saved = max(0, UTF-8 bytes in saved sentence - UTF-8 bytes in code)
approximate output-token equivalent = floor(cumulative answer bytes saved / 4)
SIE requests skipped = DP code reuse hits × 3
```

The byte total and reuse count persist per owner. The token equivalent is a
rough display estimate, not the SIE provider's tokenizer output, reported
usage, or billed token count. It does not include prompt/input tokens, JSON and
HTTP framing, or a DP lookup needed when a code is not already in the client's
recently loaded dictionary. First-time seeds are not counted as saved output.
The SIE request count is exact for this feature's three-request pipeline, but
it describes requests skipped compared with rerunning that pipeline; it is not
a monetary-savings claim.

## Testing and operational limits

Local checks use mocked provider responses and do not spend SIE credits:

```sh
pnpm run typecheck:libs
pnpm --filter @workspace/api-server typecheck
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/api-server build
pnpm --filter @workspace/invoice-followup typecheck
PORT=5000 BASE_PATH=/ pnpm --filter @workspace/invoice-followup build
```

Passing these checks does not prove live SIE accuracy, provider billing, or the
signed-in owner screen. A live first-time seed still needs an owner-approved
three-request allowance. Exact DP reuse, local decoding, rating, and metric
display make no SIE request.
