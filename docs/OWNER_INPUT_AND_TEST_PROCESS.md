# Main owner input and test process

This guide covers the public Main React/Express app. It does not include the
isolated staging app or the private repository.

## Owner message fields

| Main screen | Owner input | Server behavior |
| --- | --- | --- |
| `/business/boss` — local business guidance | Question | Normalized and limited to 30 words before local retrieval. |
| `/business/boss` — Supervisor review | Short review question | Normalized and limited to 30 words; the existing UI also limits this field to 20 characters. |
| `/business` — manager follow-up | Owner-approved question | Normalized and limited to 30 words. Sending still requires owner approval. |
| Companion — bank notification | Pasted notification text | Normalized and limited to 30 words on the bank-message route. |
| `/business/boss` — private owner Q&A | Question and checked answer | Normalized. The existing combined Q&A limit remains 100 characters; question text also has the 30-word limit. |

The request guard applies the word limit to message-like `body`, `content`,
`context`, `message`, `messageText`, `question`, and `reply` fields in API
request bodies and query strings. It also applies the same limit to `sourceText`
on the Companion bank-message route. An over-limit message is rejected with
HTTP 400; the server does not silently truncate it.

Other request-body and query strings are Unicode-normalized, trimmed, and
cleaned of control characters. Newlines are preserved. Credential-like fields
are left byte-for-byte unchanged so passwords, PINs, tokens, and signatures
are not corrupted. Webhook signatures remain intact because webhook handlers
run before the general request guard.

## Limits to know

- Write requests: 60 per authenticated owner per minute.
- Read requests with query or body input: 120 per authenticated owner per minute.
- Owner API password and AI PIN: five failed attempts trigger a 15-minute lockout.
- JSON and URL-encoded request bodies: up to 8 MB.
- Invoice/document uploads: existing 5 MB limit.
- Voice recordings: existing 20 MB limit.

The general request counters are in process memory. They reset when the API
process restarts and are not shared between multiple API instances. Credential
lockouts remain stored per owner in PostgreSQL. Do not test rate limits or
lockouts against the production owner account.

## Automated test process

Run from the public Main repository:

```sh
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/api-server typecheck
pnpm --filter @workspace/api-server build
pnpm --filter @workspace/invoice-followup typecheck
PORT=5000 BASE_PATH=/ pnpm --filter @workspace/invoice-followup build
```

The API test command includes both service tests and API input-guard tests.
Those tests use local fixtures and mocked AI clients. They do not send a live
SIE request, consume provider credits, use real business data, or verify live
WhatsApp delivery. Credential-lockout unit tests verify the five-failure and
15-minute policy; they do not attempt to lock a real account.

## Safe manual checks

Use a non-production test owner and synthetic text only:

1. Enter a message containing 30 whitespace-separated words. Confirm the
   request can continue.
2. Enter 31 words in a message field. Confirm the API returns HTTP 400 and
   reports the 30-word limit.
3. Include an accented character, tabs, and control bytes in a test string.
   Confirm Unicode is preserved, tabs become spaces, and control bytes are
   removed. Do not put credentials in message fields.
4. Use the automated limiter tests for the 60-write and 120-input-read
   boundaries. Do not generate a burst against production.
5. Use the automated credential-policy tests for lockout behavior. Do not
   intentionally lock the owner's production password or PIN.
6. Validate upload boundaries with synthetic files in a test environment:
   documents up to 5 MB and voice recordings up to 20 MB should pass the size
   checks; larger files should be rejected before any provider call.

The configured Main preview currently serves Vite. A successful page load
alone does not verify API routes; check the API server separately before
claiming a live end-to-end result.
