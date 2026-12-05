# Ai-Money Maker — AI Boss, Core / Royal and RAG

## Status: offline staging preview and knowledge draft

This package describes the owner's requested workflow. It does not train a model, execute RAG against private reports, enable an autonomous agent, generate audio or make a call.

The Core / Royal selector in **isolated staging** saves a browser-only preview preference and shows a deterministic routing plan. It is not an owner-account subscription, server-side routing setting or live model switch. Main is unchanged. No paid provider, SIE, FraudGuard event, schedule or message is started by this work.

## What Boss means

**Boss is a supervising/fallback AI role, not the company owner and not necessarily a separate trained model.**

- **Core:** task-specific small model first; retain good results. A confirmed eligible failure can lead to at most one Boss fallback, only with approved budget, remaining allowance and valid authorization.
- **Royal:** proposed Boss-first analysis for fuller coordination. This is a product mode name, not a price plan or a guarantee of better answers.
- A permission error, missing key, safety block or exhausted quota must **not** trigger fallback.
- A timeout must not start a second concurrent request; confirm cancellation first.
- In a future implementation, the backend must reserve allowance and enforce the one-fallback rule. The preview merely calculates a plan; it makes no requests.

No new Core or Boss provider model has been chosen or connected. The existing app's configured text model is `Qwen/Qwen3-4B-Instruct-2507`. Its current public SIE catalogue page says “Not on Serverless (run in your cloud)”; confirm account and endpoint availability before use. Do not silently change models, reserve hosting or incur charges.

## The owner's intended working day

1. **10:00 IST:** the Boss system requests reports from Finance, Sales, HR, Production and Marketing using configured manager assignments.
2. **10:15:** remind only the missing manager, and only when the original request was confirmed. A reply cancels an unsent reminder.
3. **Review:** retrieve that company's approved reports and supporting records; compare the same reporting periods and cite the evidence.
4. **Ask:** prepare a neutral explanation request for the relevant manager. The operational discussion is with the AI Boss, not routinely with the owner.
5. **Reason:** examine materials, manpower, production, orders and sales before proposing a cause and solution.
6. **Act within authority:** produce a plan containing issue, evidence, proposed action, responsible manager, deadline and measurable recovery criterion. Existing external-send approval remains in force.
7. **Track:** if reviewed evidence indicates a sales problem, propose a report every two hours during approved working hours until a defined recovery criterion or stop condition is met.
8. **Escalate:** the company owner decides losses, profit below an agreed floor and other exceptions outside delegated authority.

**Turnover is not profit.** Rising sales may still accompany losses. Review revenue and relevant costs before labelling the business profitable or loss-making. Use percentage change only for comparable periods; if the baseline is zero or missing, report that a normal percentage is undefined rather than inventing one.

## Where RAG fits — and where it does not

`AI_BOSS_RAG.jsonl` has 12 line-delimited JSON policy records with `id`, `source`, `scope` and `text`. These are reference chunks for a future retrieval system, **not SIE training-upload examples**.

A future flow is:

**Authenticated company → filtered approved records → retrieve relevant facts/rules → specialist or Boss model → structured proposal with source references → permission gate → approved tool action.**

RAG supplies evidence. A scheduler supplies the clock. A bounded workflow/state machine tracks replies and deadlines. A tool layer enforces consent, authorization and deduplication. A language model alone must not be responsible for remembering the time, keeping itself alive or deciding its own authority.

The current preview does not ingest or search this JSONL file and does not access company reports. It demonstrates routing only.

## Fictional walkthrough, not a live test

At 10:00 all five managers are requested to report. Four reply. At 10:15 the one missing manager gets a proposed reminder.

The reviewed reports later show available material and staffing but fewer sales orders than expected. The Boss drafts a question for Sales rather than blaming Production. Sales explains that several quotes await customer confirmation. The Boss proposes a manager-owned follow-up plan using only opted-in channels.

If the owner later approves a 12:00–18:00 sales-monitoring window, two-hour checkpoints could be 12:00, 14:00 and 16:00. Stop new requests at 18:00, earlier verified recovery, an owner stop or the configured action cap. These times illustrate future scheduling; no scheduler was created or enabled here.

If reviewed costs indicate loss or profit below the owner's agreed floor, escalate with evidence and options. Until that floor and the delegation rules are configured, do not claim fully autonomous decision-making is authorized.

## Unresolved settings — fail closed

Before live automation, agree:

- Core and Boss model identifiers, endpoint availability and spending limits.
- Profit definition, threshold, accounting period and data freshness.
- Business days/hours and the exact two-hour monitoring start, end, maximum cycles and recovery criterion.
- What routine questions the Boss may send under standing consent, and which need individual owner approval.
- Recipient opt-in, approved templates, manager assignments and reliable reply/delivery tracking.
- A dedicated human escalation destination and an audit trail; operational problems cannot be silently hidden from humans because no loss threshold is configured.

No spending, payment, employment or sensitive personnel decisions are delegated by this document. Do not assign honesty scores or diagnose stress from a manager's voice.

## Text-to-speech now; calling provider later

Prepare spoken text as a draft. A configured TTS service would convert it to audio. The calling provider and its media adapter will be added later; this work does not select or connect one.

The browser may host a conversation UI and play audio; it must not contain provider secrets. API credentials belong in the authenticated encrypted server vault, not JavaScript, browser storage or this public file. Browser speech support varies and is not a telephone call.

## Cost and existing stop rules

Neither Core nor Royal is guaranteed free. Fine-tuning is unnecessary for this first version. RAG can begin with ordinary company-filtered database search instead of paid embeddings or a separate vector database.

The owner's separate AI PIN, two-minute active window, three-minute failsafe, missing-key shutdown and shared five-request-per-hour provider allowance remain unchanged. A failed specialist plus one Boss fallback consumes two actual requests, not one. Scheduled checks must not turn AI back on or bypass a quota. Use deterministic reminders or leave work queued while AI is off.

The FraudGuard gate remains separate and unchanged. Selecting Core or Royal cannot enable telemetry, approve a test event, connect an SDK or alter any receiver switch.

## Verification for this package

Offline assertions check specialist-first selection, retaining success, eligible fallback planning, Royal-first planning, missing authorization, exhausted allowance, missing budget, security blocks and timeout handling. They do not execute a model or prove live fallback, task accuracy, voice output or telephony.

The RAG file is checked for valid JSON on every line and unique record IDs. All content is product policy or explicitly fictional; no company records or credentials are included.

## Publication

These files can be reviewed publicly as **proposed architecture and offline demonstration**, not as proof of a deployed autonomous Boss. Keep Main and live integrations unchanged until separately approved. Preparing a local documentation commit does not make it visible on GitHub; a separately approved push is required.
