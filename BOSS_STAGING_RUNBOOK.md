# Protected Boss staging runbook

## Open and set up

1. Run the existing **Ai Money Maker — Staging** workflow.
2. Open `/aimm-staging/boss/` in the workspace preview; choose private sign-in.
   Do not use the old synthetic desk for actual company information.
3. Each business uses a separate owner account. These accounts use the workspace's
   existing managed Clerk tenant, but private Boss records have separate storage.
4. Save business name, Core/Royal preference, working days/hours and a cycle cap.
   Leave scheduling off until the manager list and consent are correct.
5. Add the five managers, then reviewed source records and manager reports.
6. Use local Search, finance evidence, plans, sales watches and loss briefs.

## Daily operation

The server must be running at 10:00 IST for daily drafts. There is no guarantee
that a sleeping development workspace will run a 24-hour business schedule.
The local 30-second draft clock performs no external sends or model requests.
There are no catch-up batches after a missed 10:00 minute.

Outbox statuses are **draft → approved → manual delivery recorded**, or cancelled.
Approval alone is not delivery. Record delivery only after you actually deliver
the text yourself; no provider delivery/read status is being verified.
The reminder delay starts at that recorded delivery time.

## AI setup is not permission to spend

Operator execution approval defaults off. The owner daily request cap defaults
to zero. Saving credentials, selecting Royal or enabling report scheduling does
not enable AI or change the operator gate.

The vault accepts only this owner's SIE key, exact model ID and separate PIN.
Saved secrets cannot be read back. Model availability and prices must be checked
for that owner's SIE account before any approved live test; this report does not
claim a particular account/model is available or free.

The prepared one-shot adapter targets Superlinked SIE's
`https://api.superlinked.com/v1/chat/completions`; it never uses Main's workspace
SIE key, an arbitrary URL, redirects, SDK retry loops or a fallback model.

Before changing `STAGING_BOSS_AI_EXECUTION_APPROVED`, obtain explicit approval for
the exact live test, model, account and maximum request budget. Do not change the
flag, secrets or deployment as part of reading this guide. Even with approval,
the owner must save their key, set a nonzero daily cap and explicitly enter the PIN.

## Stop and deletion

- **Turn AI off:** close this owner's two-minute window and cancel its local worker.
- **Emergency stop:** also turn scheduling off, cancel outstanding drafts/approvals
  and stop Sales watches. It does not alter another owner's records.
- **Delete vault key:** stop the worker, close the AI window, delete the encrypted
  key and PIN hash; no shared-key fallback is allowed.
- **Sign out:** await a successful server emergency stop, then sign out of Clerk.
  If the stop fails, sign-out stays blocked rather than falsely claiming success.
- **Server restart:** closes all private AI sessions, marks unfinished analyses
  failed, and never retries them.

A request already received by SIE can still be charged even after cancellation.
Stopping a local worker cannot undo a payment, a manually delivered message, or
a request already processed by an external provider.

## Storage and backup

The staging PGlite database is under `.local/aimm-staging-data/`.
Public auth metadata and the independent vault key are under
`.local/aimm-boss-private/`. Both are ignored by Git.

Keep the database and vault key together in an access-controlled backup before
using important business records. Do not export them to the public repository or
commit a backup. Losing the vault key makes saved provider credentials unreadable.
This work does not create a production backup service or retention policy.

## What still needs separate setup

- Approved live SIE connectivity/output verification; none is included in offline tests.
- Actual WhatsApp delivery, signed inbound webhooks, provider TTS and calling.
- Business authorization/retention rules, verified source accounting, and any tax filing.
- A persistent server deployment and backup/restore review before promotion from staging.

The existing artifact's production target is static and cannot run the private
backend by itself. Do not publish it as though it were a deployed autonomous
business system. Main and FraudGuard are unchanged and remain outside this release.

## Reproduce offline checks

```sh
pnpm --filter @workspace/aimm-staging-api-server run test:boss
pnpm --filter @workspace/aimm-staging run typecheck
pnpm --filter @workspace/aimm-staging-api-server run typecheck:safety
pnpm --filter @workspace/aimm-staging-api-server run test:isolation
pnpm --filter @workspace/aimm-staging-api-server run test:website
```

Isolation checks require the staging workflow to be running. Tests use synthetic
records or an in-memory database, not Main's business data, and make no SIE calls.
