# Protected AI Boss staging — verification

Date: **5 December 2026**. Scope: the isolated staging workspace and a scoped,
local public-repository source export. Main was not promoted or deployed.

## Result

The private staging workspace works for authenticated local business operations.
**33 automated assertions/tests passed**, both staging type checks passed, the
frontend build passed, and one real-Clerk browser journey passed.

Paid AI execution remained OFF. No Superlinked SIE model, WhatsApp, telephony,
provider TTS or FraudGuard event was exercised. This report is not live AI
accuracy, autonomous business operation, payment verification or production proof.

## Automated checks

| Check | Result | What it establishes |
| --- | --- | --- |
| Boss engine, storage and safeguards | 13/13 passed | Scheduling/deduplication, delivery-based reminders, consent, Sales pacing/recovery, loss evidence, reviewed retrieval, owner isolation, rollback and disk reopen, encrypted vault/PIN, AI allowances, signed-token checks and IST date rollover |
| Core/Royal policy routing | 6/6 passed | Boss used directly; failures stop; no automatic retry/fallback; authorization and evidence rules |
| Existing staging isolation | 10/10 passed | Legacy provider operations blocked, no-egress enforcement, separate staging records, FraudGuard preparation remains non-sending |
| Navigation regression checks | 4/4 passed | Business/department return destinations and error recovery remain within staging |
| Frontend TypeScript | Passed | Staging frontend contracts and components compile |
| Server safety TypeScript | Passed | Private backend and safety contracts compile |
| Frontend build | Passed | Staging frontend bundles with its base path |

The storage test uses a temporary synthetic database, closes it, reopens it and
checks the saved row. It never opens Main's database. Authentication unit tests
use locally generated test keys; they do not forge a runtime application login.

## Running-server checks

- Public session metadata returned `configured: true`, `authenticated: false`,
  `aiEnabled: false`, `aiExecutionApproved: false`, `externalDelivery: "disabled"`.
- An unsigned request to the private workspace returned **HTTP 401**.
- The rejection explicitly states the shared test identity grants no access.
- The staging workflow restarted and served successfully.
- A screenshot confirmed the protected landing page renders without app errors.
  The normal Clerk development-key warning is not production-auth approval.

## Browser evidence: one owner journey

A newly created synthetic Clerk owner was used, not an existing business owner.
No test-login bypass was added to the app. The journey verified:

1. Anonymous private access is refused.
2. Real Clerk sign-in loads the protected workspace with AI/key/PIN OFF/unconfigured.
3. A unique synthetic business name and Royal mode save; daily AI cap remains
   zero and scheduling remains off.
4. A synthetic reviewed Sales business record saves with the business-record
   attestation, not a policy/training classification.
5. After reload, the business name, mode and source persist.
6. Free local search returns the saved source with **model called: no**.
7. Analysis shows the operator gate closed and no AI-on/Analyse action.
8. Confirmed emergency stop succeeds and is recorded in the audit log.
9. Stop-and-sign-out returns to the landing page; private API access is again 401
   and the signed-out page no longer displays the private business name.

One earlier browser click reported a stale snapshot while development hot
updates were occurring; it did not write a record. Re-entering and saving worked,
then persisted across reload. The precise cause was not established. No app
error or failed API request was observed by the tester; no formal packet capture
was made. Avoid editing/reloading the development app during unsaved entry.

Synthetic records created by this browser check remain only in that test
account's private staging table. No real business records or provider keys were
entered.

## Public-source preparation

The intended publication target is the existing public **sham-cyber/Ai-Money-Maker**
repository. The mixed workspace history is not the publication source.

- Export only the Ai Money Maker staging source, public documentation and
  explicitly fictional knowledge/practice material.
- Exclude runtime databases, vault keys, auth cache, `.local/`, node_modules,
  generated bundles, screenshots, unrelated apps and credentials.
- Match the public app's existing React dependency in the exported staging
  package; do not upgrade Main to accommodate staging.
- Preserve the existing public Main package/dependency graph while adding the
  staging package.
- Keep the unrelated pre-existing LICENSE working change outside this commit.

The public export also passes shared-library type checking, both staging type
checks and a frontend build. No GitHub push or deployment is performed here.

## What was deliberately not verified

- A real SIE request, account/model availability, prices, response quality or
  cancellation of a request already processed by a provider.
- Live provider timing: two-minute/three-minute code boundaries and quotas are
  checked offline, not by spending credits on an intentionally slow model call.
- WhatsApp delivery/read receipts, signed inbound manager messages, telephone
  calling, provider TTS, voice measurements or FraudGuard receiver behavior.
- A two-account browser test: owner isolation is covered at repository/API-contract
  level, while the browser journey uses one new synthetic owner.
- A continuously running production schedule, production backup/restore,
  production authentication, business accounting accuracy or tax filing.

## Before actual business deployment

Keep execution paused until model/account costs, persistent server hosting,
backup/restore, authentication and communications are separately reviewed.
The current static artifact production setting cannot host the private backend.
Any live test needs new, explicit approval; this report is not that approval.
