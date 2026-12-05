# Ai-Money Maker — AI Boss, Core / Royal and RAG

## Status: offline staging preview and knowledge draft

This package describes the owner's requested workflow. It does not train a model, execute RAG against private reports, enable an autonomous agent, generate audio or make a call.

The Core / Royal selector in **isolated staging** saves a browser-only preview preference and shows a deterministic routing plan. It is not an owner-account subscription, server-side routing setting or live model switch. Main is unchanged. No paid provider, SIE, FraudGuard event, schedule or message is started by this work.

## What Boss means

**Boss is the operational AI role, not the company owner. Fallback is removed for now.**

- **Core:** concise Boss analysis, intended to reduce usage.
- **Royal:** fuller Boss analysis under exactly the same strict safeguards. This is a product mode name, not a subscription purchase or guarantee of better answers.
- Both modes plan at most one authorized Boss request per operation. They do not switch to another model.
- Every failure stops the operation: no automatic retry, fallback, overlapping request or silent second model.
- Missing keys, AI-off state, missing spending approval or exhausted allowance block work. No mode can override these controls.
- These are offline planning rules. A future backend dispatcher must enforce the single-request limit and disable hidden SDK retries before any live claim can be made.

No new Core or Boss provider model has been chosen or connected. The existing app's configured text model is `Qwen/Qwen3-4B-Instruct-2507`. Its current public SIE catalogue page says “Not on Serverless (run in your cloud)”; confirm account and endpoint availability before use. Do not silently change models, reserve hosting or incur charges.

## The owner's intended working day

1. **10:00 IST:** the Boss system requests reports from Finance, Sales, HR, Production and Marketing using configured manager assignments.
2. **10:15:** remind only the missing manager, and only when the original request was confirmed. A reply cancels an unsent reminder.
3. **Review:** retrieve that company's approved reports and supporting records; compare the same reporting periods and cite the evidence.
4. **Ask:** prepare a neutral explanation request for the relevant manager. The operational discussion is with the AI Boss, not routinely with the owner.
5. **Reason:** examine materials, manpower, production, orders and sales before proposing a cause and solution.
6. **Act within authority:** produce a plan containing issue, evidence, proposed action, responsible manager, deadline and measurable recovery criterion. Existing external-send approval remains in force.
7. **Track:** if reviewed evidence indicates a sales problem, propose a report every two hours during approved working hours until a defined recovery criterion or stop condition is met.
8. **Escalate a confirmed loss:** the Boss brings evidence and a recovery proposal to the owner, who decides the response. Low positive profit or reduced turnover alone is not this escalation trigger. Consent, security blocks and approval requirements remain independent.

**Turnover is not profit.** Rising sales may still accompany losses. Review revenue and relevant costs before labelling the business profitable or loss-making. Use percentage change only for comparable periods; if the baseline is zero or missing, report that a normal percentage is undefined rather than inventing one.

## Where RAG fits — and where it does not

`AI_BOSS_RAG.jsonl` has 12 line-delimited JSON policy records with `id`, `source`, `scope` and `text`. These are reference chunks for a future retrieval system, **not SIE training-upload examples**.

A future flow is:

**Authenticated company → filtered approved records → retrieve relevant facts/rules → one approved Boss request → structured proposal with source references → permission gate → approved tool action.**

RAG supplies evidence. A scheduler supplies the clock. A bounded workflow/state machine tracks replies and deadlines. A tool layer enforces consent, authorization and deduplication. A language model alone must not be responsible for remembering the time, keeping itself alive or deciding its own authority.

The current preview does not ingest or search this JSONL file and does not access company reports. It demonstrates routing only.

## Fictional walkthrough, not a live test

At 10:00 all five managers are requested to report. Four reply. At 10:15 the one missing manager gets a proposed reminder.

The reviewed reports later show available material and staffing but fewer sales orders than expected. The Boss drafts a question for Sales rather than blaming Production. Sales explains that several quotes await customer confirmation. The Boss proposes a manager-owned follow-up plan using only opted-in channels.

If the owner later approves a 12:00–18:00 sales-monitoring window, two-hour checkpoints could be 12:00, 14:00 and 16:00. Stop new requests at 18:00, earlier verified recovery, an owner stop or the configured action cap. These times illustrate future scheduling; no scheduler was created or enabled here.

If reviewed revenue is below complete reviewed costs for the same period and currency, Boss must prepare a loss brief with source references, possible causes, uncertainties, recovery options and estimated costs, responsible manager, review deadline and the owner's requested decision. Reduced but positive profit is not a loss.

The offline financial guard uses integer minor units (such as paise), reviewed source references, matching period/currency, confirmed cost completeness and freshness. Missing or inconsistent evidence is **unverified**: pause financial decisions and request review, without calling it profit, loss or a healthy business. No preview result authorizes spending or sends an owner notification.

## Unresolved settings — fail closed

Before live automation, agree:

- The Boss model identifier, endpoint availability and spending limits; Core/Royal depth settings must not introduce a second model call.
- Complete cost definition, accounting period, reconciliation and data-freshness rules. A confirmed negative result is the loss trigger; no low-profit threshold is added.
- Business days/hours and the exact two-hour monitoring start, end, maximum cycles and recovery criterion.
- What routine questions the Boss may send under standing consent, and which need individual owner approval.
- Recipient opt-in, approved templates, manager assignments and reliable reply/delivery tracking.
- A dedicated owner destination for confirmed loss briefs and an audit trail; unverified evidence must be visible as a review-needed condition, not hidden or labelled healthy.

No spending, payment, employment or sensitive personnel decisions are delegated by this document. Do not assign honesty scores or diagnose stress from a manager's voice.

## Text-to-speech now; calling provider later

Prepare spoken text as a draft. A configured TTS service would convert it to audio. The calling provider and its media adapter will be added later; this work does not select or connect one.

The browser may host a conversation UI and play audio; it must not contain provider secrets. API credentials belong in the authenticated encrypted server vault, not JavaScript, browser storage or this public file. Browser speech support varies and is not a telephone call.

## Cost and existing stop rules

Neither Core nor Royal is guaranteed free. Fine-tuning is unnecessary for this first version. RAG can begin with ordinary company-filtered database search instead of paid embeddings or a separate vector database.

The owner's separate AI PIN, two-minute active window, three-minute failsafe, missing-key shutdown and shared five-request-per-hour provider allowance remain unchanged. Each operation plans no more than one Boss request; all failures stop without another model or retry. Existing compound extraction workflows are not changed by this offline Boss preview. Scheduled checks must not turn AI back on or bypass a quota. Use deterministic reminders or leave work queued while AI is off.

The FraudGuard gate remains separate and unchanged. Selecting Core or Royal cannot enable telemetry, approve a test event, connect an SDK or alter any receiver switch.

## Verification for this package

Offline assertions check both modes use Boss directly, retaining success without a second call, stopping all failures, authorization, integer request allowance, spending approval, and security/timeout handling. Financial assertions check confirmed loss requires an owner recovery brief, profit/break-even do not, and incomplete or mismatched evidence blocks decisions. They do not execute a model or prove live server enforcement, accounting accuracy, voice output or telephony.

The RAG file is checked for valid JSON on every line and unique record IDs. All content is product policy or explicitly fictional; no company records or credentials are included.

## Publication

These files can be reviewed publicly as **proposed architecture and offline demonstration**, not as proof of a deployed autonomous Boss. Keep Main and live integrations unchanged until separately approved. Preparing a local documentation commit does not make it visible on GitHub; a separately approved push is required.
