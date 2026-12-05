# Public app update — December 5, 2026

## Latest synthetic trial evidence and stop state

See [all three sender reports, receiver follow-up and conclusion](docs/fraudguard/2026-12-05/README.md).
Three approved manual workspace-backend attempts returned **503, 503, then 202**.
The accepted response echoed the synthetic event ID and returned `accepted: true`,
`sender_reported` and `observe_only`. No AI/provider call or automatic retry occurred.
FraudGuard's committed receiver report says production ingestion was then disabled
and verified paused. Keep AI Money Maker's automatic sender gate OFF.
No more event is authorized. Durable storage, company-dashboard attribution,
published runtime delivery and the ordinary SDK path remain unverified.
This is HTTP connection/contract evidence, not a live model or anomaly-quality test.

## Included work

### Submission checkpoint: real SIE execution and isolated staging

- One approved `Qwen/Qwen3.5-4B` operator request returned HTTP 200 in 4.346
  seconds: 838 input tokens, 302 output tokens, 72 reported credits; USD cost
  unknown. A 106-word brief returned and the process stopped without retry.
- [Complete workflow, input, output and proof](SIE_EXECUTION_PROOF.md), including
  the earlier model rejection and separately approved read-only catalog check.
- Isolated staging includes a protected Manual/Search company-assistant panel:
  human-supplied exact HTTPS page only, department-scoped draft evidence,
  seven-second parent limit and ten-second backup. No autonomous web crawling.
- No Main promotion, live FraudGuard event, secret change or deployment forms
  part of this checkpoint. Source and sanitized evidence are prepared for
  submission; further development waits for the owner's instruction.

- Ai Money Maker business hub, department workflows, owner controls, and per-owner encrypted provider credentials.
- Finance invoice/document extraction, multilingual review hints, and owner-approved drafts.
- Marketing/social intake, manager reporting, and consent-based voice review paths.
- Hackathon documentation, Apache 2.0 licensing, contributors, permission statement, and existing mock-test evidence.
- Superlinked SIE model names, execution methods, and source locations in [SIE_MODELS.md](SIE_MODELS.md).
- Bifrost/FraudGuard local anomaly aggregation, metadata-only payload builder, and sender guard policies.

## Bifrost/FraudGuard source wiring: prepared and disabled

Local anomaly aggregation now uses fixed **60-second windows**. Call-velocity detection requires at least 5 calls and 3× the owner's prior active-window median; token-volume detection requires at least 10,000 provider-reported tokens and 3× the prior median. Without a positive baseline, no anomaly is emitted. Repeat signals are suppressed for 15 minutes.

The payload builder targets `POST /api/v2/anomalies` with `window_seconds: 60` and `source_app: "ai_money_maker"`. It includes metadata only, never prompts, responses, credentials, or user content. **The builder is not yet wired to remote delivery.** The SIE path does not emit per-call start/completion/failure events. The status remains `paused_contract`.

Sender policies retain a 2-second minimum gap, a 3-second request timeout, a maximum of 10 admitted events per Asia/Kolkata calendar date, evenly paced at 2 hours 24 minutes, and a backup stop at 15 admission attempts. Early events are dropped, not queued. These delivery guards remain dormant while sending is disconnected; they are not proof that the new anomaly sender has passed an end-to-end test.

The earlier source update preceded the receiver deployment. The later manual trial established HTTP acceptance of the one-minute payload, but did not wire ordinary remote delivery. The receiver switch does not control Ai Money Maker's sender gate. Keep `FRAUDGUARD_ENABLED` off. Tenant/company mapping and the deployed app's credentials and SDK path still need verification before normal delivery can be enabled.

## Safety and evidence

### Checks performed for this source update

- 69 of 69 API unit tests passed using local fixtures/mocks.
- Public-export OpenAPI code generation and shared-library typecheck passed.
- Public-export API and app TypeScript checks passed.
- The export was checked for excluded private-app source paths and common credential patterns; none were found by those checks.
- Those earlier source checks made no live SIE request or real FraudGuard event. The separately approved manual HTTP trials are documented above; they do not establish deployed billing safety or ordinary SDK delivery.

- No live SIE request or FraudGuard event is authorized by this update.
- No receiver is enabled, key rotated, or secret value published.
- A public source-code update is not a production deployment.
- The existing report is historical mock evidence, not a new live test or model-accuracy benchmark.
- Do not enable delivery or repeat the completed trials. The next evidence gap is read-only verification of the accepted event's storage and company mapping. Any later send requires separate approval.

See [verification.md](verification.md) for verification limits and [Runbook.md](Runbook.md) for owner controls.
