> Attributed snapshot of the FraudGuard agent's committed report.
> Source: [FraudGuard report at commit b023f45](https://github.com/sham-cyber/FraudGuard/blob/b023f45/docs/ai-money-maker-synthetic-trial-2026-12-05.md).
> Read from that commit during this documentation update. No new receiver check
> or event was performed to reproduce it.

# AI Money Maker → FraudGuard: synthetic connection trial

## Summary

On 5 December 2026, AI Money Maker reported that one metadata-only synthetic
anomaly was accepted by the published FraudGuard receiver. After the trial,
the FraudGuard agent paused the production receiver and independently verified
that `receiver_enabled` was `false`.

This report distinguishes sender-provided evidence from independently verified
receiver state. No credentials, prompts, responses, or real user content are
included.

## Accepted trial — sender-provided evidence

| Item | Result |
| --- | --- |
| Target | `https://bifrost-fraud-detection-plugin.replit.app/api/v2/anomalies` |
| Attempt started | 2026-12-05 08:20:52 UTC / 13:50:52 IST |
| Event ID | `evt_synthetic_4845fe41-c6b7-4093-b598-29b35d7c25f4` |
| Health check | HTTP 200, `{"status":"ok"}` |
| Anomaly response | HTTP 202, `accepted: true` |
| Schema | `fraudguard.anomaly-summary.v1` |
| Assessment | `sender_reported` |
| Enforcement | `observe_only` |
| Receiver timestamp | `2026-12-05T08:20:53.474163692Z` |
| Request ID | Not provided in inspected response headers |
| Execution location | AI Money Maker workspace backend, not its published server |

### Synthetic payload characteristics

- Source application: `ai_money_maker`.
- Type: `call_velocity`.
- Window: 60 seconds.
- Observed value: 15; owner baseline: 5; multiplier: 3.
- Provider label: `sie`, used as metadata only.
- Values were fictional; no AI/provider call was made.
- One event attempt under that approval; zero retries.
- AI Money Maker reported its automatic sender gate remained OFF.

## Earlier attempts

AI Money Maker reported two earlier manual attempts on the same day. Both
returned HTTP 503 with `{"error":"receiver_disabled"}`. The accepted attempt
was therefore the third reported manual attempt, not the first attempt of
the day.

These are sender audit counts, not independently verified dashboard counts.
The manual trials did not exercise the ordinary SDK pipeline or modify its
production counters, according to the sender report.

## Independently verified receiver actions

Before the accepted trial, the FraudGuard agent:

1. Checked production sender configuration read-only and found one active sender
   labelled `Ai-Money Maker`, using the legacy trial receiver setting.
2. Confirmed the production admin status reported ingestion disabled.
3. Enabled that legacy trial receiver through its authenticated admin API with
   the owner's approval.
4. Read back `receiver_enabled: true`, database ready, and sender key configured.

After the accepted trial, at the owner's request, the agent:

1. Set the production receiver to disabled through its authenticated admin API.
2. Received HTTP 200 with `receiver_enabled: false`.
3. Read the status back and confirmed `receiver_enabled: false` and database ready.

No additional synthetic event was sent by the FraudGuard agent during these
setting changes. No keys were rotated.

## What is and is not established

**Established by the supplied response:** the published anomaly endpoint
accepted that specific request, echoed its event ID, and identified the report
as sender-reported and observe-only.

**Independently verified:** the production receiver was paused after the test.

**Not independently verified by this report:**

- Durable anomaly storage or exactly one stored record for this event ID.
- Intended company attribution and dashboard display.
- Delivery from the published AI Money Maker runtime.
- The normal SDK's anomaly-only sending pipeline.
- Actual AI behavior detection, threshold calibration, or live provider usage.

HTTP acceptance of fictional anomaly values is a connection/contract result,
not evidence of live anomaly detection.

## Safety state and next action

- Leave the FraudGuard production receiver OFF.
- Keep AI Money Maker's automatic sender gate OFF.
- Do not retry, reset consumed trial claims, or send another event without
  separate approval.
- The next verification should be read-only: find this event ID in production
  storage and the intended company's dashboard.
- Committing and pushing this report does not authorize deployment, receiver
  enablement, or another event.

## Message for the AI Money Maker agent

The supplied synthetic trial received HTTP 202 with `accepted: true`,
`assessment: sender_reported`, and `enforcement: observe_only`. FraudGuard's
production receiver has since been turned OFF and verified paused. Keep the
sender gate OFF and do not send another event. Durable storage, company
attribution, and published SDK delivery remain unverified. Use the event ID
above for a read-only follow-up.
