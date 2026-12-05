# FraudGuard staging: preparation only

No external request is authorized or made by this setup. Main is unchanged.
AI, wrappers, scheduled sends, FraudGuard initialization, and outbound connections
remain disabled. Do not publish the shared synthetic staging test desk.

## Where to look

In the workspace staging app, enter the synthetic test session, then open
**Owner → API settings & PIN → FraudGuard test preparation**.
Refresh reads local state only. **Run offline safety proof** uses in-memory
fixtures and saves its result locally; it never contacts FraudGuard or SIE.
The proof is also saved in `.local/aimm-staging-checks/offline-proof.json`.

## Dedicated secrets, not Main's keys

Only these dedicated names are passed to the staging process:

| Secret name | Expected content |
| --- | --- |
| `STAGING_FRAUDGUARD_RECEIVER_URL` | Approved receiver's HTTPS base, or its exact anomaly endpoint |
| `STAGING_FRAUDGUARD_CLIENT_KEY` | A separate staging company's **sender key**, not the admin token |
| `STAGING_FRAUDGUARD_PROFILE_HMAC_KEY` | Separate staging HMAC secret for pseudonymous profile references |

Store values in Replit Secrets, preferably scoped to development, and restart
only the staging workflow afterward. Do not replace Main's `FRAUDGUARD_*`
settings. Presence is not proof that a key is valid. No values are returned to
the browser. This change does not add, copy, rotate or remove any secrets.

The pinned production host is `bifrost-fraud-detection-plugin.replit.app`.
The configuration accepts only HTTPS, without credentials, query strings,
fragments, alternate hosts or unexpected paths. Trailing slashes are normalized.
Health path: `/api/v2/healthz`. Anomaly path: `/api/v2/anomalies`.
Legacy `/api/v2/events` is rejected. No redirect is followed because no network
transport is connected at all.

## What the offline proof establishes

- No approval means zero attempts.
- An approval is consumed before a simulated attempt and cannot be reused,
  including after failure or on another date.
- A 2-second primary abort signal and a 3-second backup waiting limit.
- Ten counted attempts per **Asia/Kolkata calendar date**, with 2h24m pacing,
  plus the backup stop at 15 attempts. Failed attempts also consume a slot.
- No receiver request, provider call or real usage-counter change.

These are deterministic policy/fixture checks, **not a live receiver test**.
There is no web sending route, remote health proxy or approval endpoint.
A separate operator tool is built as `dist/fraudguard-operator.mjs` but is never
run at startup or imported by the app. It implements atomic, file-locked
permission consumption and IST-date counters before network contact, and
destroys the HTTPS request at the 2-second limit with an independent 3-second
backup. Its live network behavior is untested. It refuses redirects and ignores
the shared Main credential names.
A timeout cannot retract an event that a receiver already accepted; never retry
an uncertain attempt.

## Later steps require separate approval

1. Authorize one GET-only check through the protected, operator-only tool to
   the pinned HTTPS health route. Use a strict deadline and refuse redirects.
2. Confirm receiver deployment/version, intended company, active sender key,
   enabled ingestion and room for one anomaly. Health alone proves none of these.
3. Issue a unique single-use approval identifier for the operator tool. Its
   persistent ledger consumes permission atomically **before** contact.
   Keep the normal app gate off.
4. Only after another explicit approval, send exactly one synthetic 60-second,
   metadata-only anomaly summary. Do not run SIE/Tavily or send wrapper outcomes.
5. Disable afterward regardless of success/failure; no retries. Record sanitized
   URL/path, HTTP status, bounded redacted response text and request ID. Confirm
   the company's dashboard event count before claiming end-to-end success.

Public deployment is a separate decision: current staging uses a shared synthetic
identity and workspace-local data. It is not secured for public operation.

## Locked operator interface — do not run without fresh approval

The tool refuses to run unless it receives `--explicit-operator-approval`,
`--approval-id` with a fresh 16–100 character identifier, and exactly one action:
`--get-health-only` or `--one-synthetic-anomaly`.

An event additionally requires `--receiver-readiness-file` pointing to an
operator-reviewed JSON record with `host`, `checkedAt` (within 15 minutes),
`contract60Seconds: true`, `enabled: true`, `senderKeyVerified: true`,
`companyVerified: true` and `remainingEvents` of at least one.
This is an explicit operator attestation, not an automatic receiver check.
Do not create such a record from health status alone.

No authorization record or readiness file is created by this change.
Neither startup, page views, added secrets nor the offline proof runs the tool.
Consumed permissions, including failures, remain consumed after restart and on
the next date. Stale/corrupt locks or ledgers stop the tool without retrying.
The tool saves sanitized results to
`.local/aimm-staging-checks/last-operator-result.json`. It intentionally omits raw
response bodies and credentials and never claims dashboard verification.
