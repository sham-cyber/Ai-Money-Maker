# Ai Money Maker — isolated workspace staging

The public export matches the public app's React 19.1.4 dependency so shared
React Query hooks use the same React runtime. It does not upgrade Main.

Main remains the existing Ai Money Maker app at `/`. This copy is workspace-only
at `/aimm-staging/`; it has not been published or pushed to Git.

- A separate embedded PostgreSQL-compatible PGlite database stores test records
  under `.local/aimm-staging-data`. No Main business records, provider secrets, or DB connection
  are copied or used. Restarting staging preserves test records.
- The original `/aimm-staging/` desk is a **shared synthetic test desk**, not a second production tenant/auth
  system. Entering the clearly labeled test session never signs into Main.
  Do not enter personal data, real customer information, or provider keys.
- The child process receives no Main application credentials. Dedicated
  `STAGING_FRAUDGUARD_*` settings may be inspected for presence only, never used
  for network access. Outbound fetch and
  outbound socket connections are blocked. AI and FraudGuard remain off even if
  workspace secrets change.
- A server allowlist permits manual record workflows only. Extraction, credential
  writes, external account connection, webhooks and message sending are blocked.
- Reminder, welcome-message and manager-report schedulers are never started.
  Scheduling records is test-only and cannot send a message or place a call.
- No staging service worker or PWA installation is registered.
- This is a point-in-time source snapshot, not an automatic Main-to-staging sync.
  Future experimental changes belong here first; Main is not changed automatically.

Start with the managed `artifacts/aimm-staging: web` workflow.
`pnpm --filter @workspace/aimm-staging test:isolation` runs local safety tests only.
The production static-build setting is not a supported staging deployment:
publishing requires a separate security/deployment decision and is not authorized.

## Private Boss workspace

Open `/aimm-staging/boss/`, or use the **Private Boss workspace** link.
This new entry uses real, cookie-based Clerk authentication and owner-scoped
private storage; the synthetic test identity cannot access it. It uses the
existing public Clerk configuration, but not Main's server secret or business DB.

Settings, manager contacts/consent, reviewed records, report revisions, local
retrieval, action drafts, manually confirmed delivery, finance evidence, plans,
Sales watches and owner loss decisions are saved in a separate private table.
Core/Royal settings are persisted per owner.

Paid AI defaults OFF behind a separate operator gate and zero daily budget.
The prepared one-shot SIE adapter requires operator approval, the owner's key,
budget, PIN and an unexpired two-minute window. It permits no retry or fallback.
Deleting the key or stopping/signing out closes the session. No external messaging,
calling or FraudGuard path is connected to private Boss.

See [the Boss guide](../../AI_BOSS_GUIDE.md) and
[the runbook](../../BOSS_STAGING_RUNBOOK.md). Product policy is separate from
private business knowledge and is never automatically indexed or used for training.

## FraudGuard connection-check preparation

Owner → API settings & PIN includes local configuration status and an offline
safety proof. Live GET and event sending remain locked; no external transport
or approval endpoint is exposed to the app. A separate, approval-locked operator
command is built but never run automatically. See [FRAUDGUARD_STAGING.md](FRAUDGUARD_STAGING.md)
for dedicated secret names, limits and approval steps. The mock policy proof
does not verify a receiver, a sender key, or live durable send counters.
