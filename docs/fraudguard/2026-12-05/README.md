# AI Money Maker → FraudGuard: synthetic trial reports and conclusion

Date: **5 December 2026**. This is a documentation record, not permission to send.

## Conclusion

The production FraudGuard anomaly endpoint accepted the third independently
approved manual trial with **HTTP 202**, `accepted: true`,
`assessment: "sender_reported"` and `enforcement: "observe_only"`.
The two earlier trials returned **HTTP 503**, `receiver_disabled`.

All three trials ran from the **AI Money Maker workspace backend using Main's
configured credentials**, not from the published AI Money Maker server. They
did not exercise the ordinary SDK pipeline. Each authorization permitted one
attempt with no automatic retry; the later approvals were explicit pacing
exceptions. No AI/provider request was made. The `sie` provider label and
15/5/3 usage values were fictional metadata, not measured AI activity.

**Final recorded safety state:** the workspace automatic sender gateway stayed
OFF throughout. FraudGuard's committed receiver-side report says its production
receiver was subsequently turned OFF and verified paused. Keep both OFF.
No further event, enablement, retry, key change or deployment is authorized.
The receiver's pause is attributed to its agent's published record, not a new
authenticated receiver check from this repository.

## All three sender reports

Each linked report includes the sanitized machine-readable audit record.

| Trial | Start UTC | Start IST | Health GET | Anomaly POST | Full report |
| --- | --- | --- | --- | --- | --- |
| 1 | 07:42:59 | 13:12:59 | 200 | 503 `receiver_disabled` | [First trial](01-receiver-disabled.txt) |
| 2 | 08:06:36 | 13:36:36 | 200 | 503 `receiver_disabled` | [Approved pacing exception](02-receiver-disabled-pacing-exception.txt) |
| 3 | 08:20:52 | 13:50:52 | 200 | 202 `accepted: true` | [Accepted trial](03-receiver-accepted-202.txt) |

- Health target: `https://bifrost-fraud-detection-plugin.replit.app/api/v2/healthz`.
- Event target: `https://bifrost-fraud-detection-plugin.replit.app/api/v2/anomalies`.
- Contract: `fraudguard.anomaly-summary.v1`, `window_seconds: 60`.
- Accepted event: `evt_synthetic_4845fe41-c6b7-4093-b598-29b35d7c25f4`.
- Receiver timestamp: `2026-12-05T08:20:53.474163692Z`.
- Request ID: none supplied in the inspected response headers.

## Receiver-side report

The linked receiver report was read from FraudGuard commit `b023f45`. Its
independently verified actions are distinguished from sender-provided evidence.

- [Local attributed copy](04-receiver-followup.md).
- [Pinned FraudGuard report](https://github.com/sham-cyber/FraudGuard/blob/b023f45/docs/ai-money-maker-synthetic-trial-2026-12-05.md).

The seven earlier commits mentioned by the receiver agent belong to FraudGuard's
repository history. They are not imported into AI Money Maker by this update.

## What is established

- The production anomaly endpoint responded and accepted the specific third
  request made with the configured workspace credentials.
- Its response echoed the unique event ID and the one-minute anomaly fields.
- Receiver acceptance was explicitly sender-reported and observe-only, not a
  fraud verdict or a command blocking SIE.
- The first two attempts did not achieve HTTP acceptance.
- The manual audit records show **three attempts, one HTTP acceptance, zero
  retries and zero AI/provider calls**.

## What remains unverified

- Durable storage and exactly one stored record for the accepted event ID.
- Correct company attribution and company-dashboard display.
- Delivery from the published AI Money Maker runtime.
- The ordinary SDK's anomaly-only delivery path and its production counters.
- Live AI accuracy, anomaly-detection quality, threshold calibration or savings.

These operator audit counts are not receiver database/dashboard counts.
The manual tools did not increment the ordinary SDK's production counters.
The 2-second abort and 3-second backup were configured for the trial transport;
successful responses within the deadline do not test timeout activation.
Manual single-use claims are preserved, not reset or reused.

## Read-only follow-up only

The appropriate next check is to locate the accepted event ID in FraudGuard's
production storage and intended company's dashboard, without another POST or
switch change. Keep the receiver and automatic sender gateway OFF.

This publication adds reports and evidence qualifications only. It does not
wire or enable the normal sender, publish a live sending endpoint, deploy an
app, expose credentials, or turn mock scenarios into live model evidence.
