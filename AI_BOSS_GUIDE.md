# Ai-Money Maker — protected AI Boss staging

## What is built

This is a working, private staging workspace intended for real business use,
not a trained model or a claim of production readiness. Open
`/aimm-staging/boss/` in the workspace preview. Main is unchanged.

The shared, synthetic staging desk still exists separately. Its synthetic
identity cannot access private Boss records. Private Boss uses verified Clerk
session cookies and a separate owner-scoped table in staging's local database.
The two owners must use separate sign-ins; no client-supplied owner ID is accepted.

## Working workflows

- Save five managers: Finance, Sales, HR, Production and Marketing, with consent.
- Opt into local scheduling on selected working days/hours.
- At 10:00 IST, prepare one daily-report **draft** for each consenting manager.
  No late catch-up flood is generated if the server was stopped at 10:00.
- Approve a draft, deliver it yourself, then record manual delivery. This is not
  a claim of a WhatsApp send or delivery receipt.
- Prepare one reminder only after a confirmed manual delivery has been recorded
  for at least 15 minutes and the report is still missing. A later report cancels
  an outstanding reminder.
- Store reviewed evidence and appended manager-report revisions privately.
- Search those sources locally, without a model, embeddings or a provider bill.
- Save INR financial evidence in integer paise; calculate reported profit/loss.
  Incomplete or unreviewed figures are not verified financial health.
- Propose, approve and resolve source-backed action plans.
- Start a consented, same-day Sales watch; create a checkpoint draft at most once
  every two hours, bounded by working hours, the daily end time and cycle cap.
  Stop at recovery, withdrawn consent, expiry or an explicit stop.
- For reviewed, cost-complete negative-profit evidence only, prepare a loss brief
  with causes, recovery options, responsible manager, deadline and decision needed.
  Submit it and record the owner's decision. Falling turnover or low positive
  profit does not automatically escalate to the owner.

## Boss, Core and Royal

Boss is the operational AI role, not a fallback and not the legal business owner.
Core requests a concise answer; Royal allows a fuller answer. Both use the owner's
explicitly configured Boss model and the same limits. Neither mode changes model
automatically, retries on failure, initiates a call or authorizes money movement.
The mode is stored server-side per owner, not as an untrusted browser preference.

## Paid AI is prepared but OFF

The default operator gate is OFF and the default owner daily request budget is
zero. No model runs on page load, while saving reports, or from the draft clock.
An owner cannot override the operator gate by pressing a button or entering a PIN.

The guarded adapter is prepared for a separately approved live test:

1. An operator must separately approve execution; no such approval is made by
   this build. The configured model must be available in that owner's SIE account.
2. The authenticated owner saves their own Superlinked SIE key, model ID and a
   separate 4–8 digit AI PIN. There is no shared workspace-key fallback.
3. The owner approves a daily request budget, then explicitly enters their PIN
   to open a two-minute AI window. The three-minute ceiling is only a failsafe,
   never an additional minute of use.
4. Each explicitly requested analysis reserves one persisted request allowance:
   at most five per rolling hour and the owner's cap per IST calendar date.
5. A single-purpose worker makes at most one HTTPS model request. It does not use
   the SDK's automatic capacity retries, follow redirects, invoke tools, emit
   FraudGuard events or select a fallback model.
6. Only matching reviewed sources are supplied. The answer must pass JSON,
   source-ID and word checks before being stored as a proposal for review.
7. Timeout, invalid output or provider failure stops AI without retry. Stop,
   key replacement, key deletion and sign-out close the window and cancel the
   local request. A server restart never resumes a session or replays a request.

Cancellation cannot reverse a provider charge for a request already received.
Request/token limits are not a guaranteed currency budget or a free-plan promise.
No live provider request or model-accuracy validation is authorized by this build.

## Credentials and isolation

Private credentials are encrypted with AES-256-GCM using an independent local
staging vault key; PINs use salted scrypt. Neither saved key nor PIN/hash is
returned by the workspace API. Auth verification uses cached public Clerk keys,
not Main's Clerk secret or a synthetic-user shortcut. The cache refreshes using
public authentication metadata; it sends no business report or provider key.

Private data and the vault master key live under ignored `.local/` directories.
They must not be committed, copied into the public export, or treated as a
durable production backup. Workspace administrators with filesystem access can
administer this data; encryption does not hide it from the server operator.

## Policy is not knowledge or training

`AI_BOSS_POLICY.txt` contains product rules and limits. It is not training data,
retrieval knowledge, an embedding corpus, or a file to upload to an SIE dashboard.
The former policy-labelled JSONL file has been replaced with this policy text.

`AI_BOSS_RAG_KNOWLEDGE.txt` explains the private business-record format and includes
explicitly fictional examples suitable for learning the entry process.
`AI_BOSS_RAG_PRACTICE.txt` contains fictional retrieval acceptance cases, not a
trained model. No model has been trained, fine-tuned or uploaded by these files.

The actual retrieval path reads only the signed-in owner's reviewed business
records and latest reviewed report revisions from the private table. It does not
scan the repository, load policy files, mix owners, or automatically index examples.

## Voice and communication boundaries

Browser read-aloud starts only on a click and can be stopped. Availability depends
on the browser/device's speech implementation; it is not a phone call or a guarantee
of offline speech. No telephony provider is connected. WhatsApp delivery, webhook
intake, calling, provider TTS and FraudGuard remain disconnected from this new
private Boss workspace. Existing Main integrations are not changed.

## Verification and release

See `BOSS_STAGING_VERIFICATION.md` for the actual checks and remaining limits, and
`BOSS_STAGING_RUNBOOK.md` for setup, stop and recovery instructions.

This remains workspace staging. Its existing static production configuration is
not a deployment of the private backend. A separately reviewed persistent server,
backups, delivery integration and explicitly approved live provider verification
are needed before any promotion. A local public-source commit is not a GitHub
push or a deployment.
