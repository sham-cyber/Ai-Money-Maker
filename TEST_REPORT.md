# Ai Money Maker Test Report

Generated: 2026-12-02T18:45:22.442Z

## Summary

- Page routes checked: 19/19 returned a successful SPA shell response.
- Mock scenarios simulated: 19; SIE calls: 0; external side effects: 0; records changed: 0.
- API test cases reported by Node: 47.
- Build/typecheck commands passed: 5/5.
- API health: PASS (HTTP 200).

## Test modes

### Mock workflow test — simulated

The 19 sample scenarios below validate the per-page workflow/input/action/proof format and verify that the mock runner makes no SIE calls, sends no messages or calls, and changes no records. The mock outputs are fixtures, not live AI results or proof of model accuracy.

### Live Superlinked SIE connectivity check — not run

Documentation note: the implemented model paths use `zai-org/GLM-OCR`, `docling`, `urchade/gliner_multi-v2.1`, default speech model `nvidia/parakeet-tdt-0.6b-v3`, and `Qwen/Qwen3-4B-Instruct-2507`. [SIE_MODELS.md](SIE_MODELS.md) maps each to its Superlinked SIE method, source file, and workflow. This note does not change the recorded test results or mean any model was executed during the mock run.

No live SIE request was made. It requires an authenticated owner, that owner's saved SIE key, the owner-controlled AI switch enabled with the PIN, and an explicit owner action. This report does not use a workspace-wide SIE key or claim a live model response.

## Automated checks

### Mock scenario contract tests: PASS

Command: `node --test scripts/test-report/mock-scenarios.test.mjs`

Exit code: 0

### API service tests: PASS

Command: `pnpm --filter @workspace/api-server test`

Exit code: 0

### Workspace typecheck: PASS

Command: `pnpm run typecheck`

Exit code: 0

### Ai Money Maker production build: PASS

Command: `pnpm --filter @workspace/invoice-followup run build`

Exit code: 0

### API server production build: PASS

Command: `pnpm --filter @workspace/api-server run build`

Exit code: 0

## Page-by-page mock scenarios

### 1. Public landing (`/`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: A visitor chooses a business department.
- Input: Visitor opens the home page and taps Finance.
- Action: Show the business hub and route Finance to sign-in before private records open.
- Proof/result: Department tab is present; no private data or AI call is made.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: public route shell checked; no account or external action was used.

### 2. Sign in (`/sign-in`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: An existing owner starts a secure session.
- Input: Synthetic owner opens the sign-in page.
- Action: Show the Clerk sign-in screen without creating a session in the mock run.
- Proof/result: Sign-in route shell loads; no test credentials are used.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: public route shell checked; no account or external action was used.

### 3. Sign up (`/sign-up`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: A new owner starts account setup.
- Input: Synthetic new owner opens the sign-up page.
- Action: Show the Clerk sign-up screen without creating an account in the mock run.
- Proof/result: Sign-up route shell loads; no account is created.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: public route shell checked; no account or external action was used.

### 4. Owner dashboard (`/dashboard`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner reviews AI status and recent business activity.
- Input: Mock state: AI off, five calls per hour available, no private records.
- Action: Show owner controls, time limits, and empty-state guidance.
- Proof/result: AI remains off; no SIE call or record mutation is simulated.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 5. Business reports (`/business`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner reviews manager reports against business evidence.
- Input: Mock production report: 82% of target; mock turnover change: +8%.
- Action: Prepare an owner-review summary and identify a follow-up question.
- Proof/result: Summary is marked mock; no manager message or call is sent.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 6. HR manager reports (`/business/hr`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner checks the HR manager's daily update.
- Input: Mock report: attendance is complete; one staffing issue needs review.
- Action: Filter the report view to HR and prepare a review note.
- Proof/result: Only the HR scenario is shown; no employee message is sent.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 7. Production manager reports (`/business/production`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner checks production output and blockers.
- Input: Mock report: output 82% of target; one machine delay reported.
- Action: Summarize the production update and flag the reported delay.
- Proof/result: The result preserves the source figures and is marked mock.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 8. Sales manager reports (`/business/sales`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner checks sales activity and unresolved leads.
- Input: Mock report: 12 follow-ups completed; 2 prospects need review.
- Action: Filter to Sales and prepare a concise owner-review summary.
- Proof/result: Sales-only view is expected; no prospect is contacted.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 9. Scrap (`/department/scrap`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner opens the planned Scrap department.
- Input: Owner taps Scrap from the business hub.
- Action: Show the coming-soon state without estimating inventory or value.
- Proof/result: No scrap record or valuation is created.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 10. Finance invoices (`/invoices`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner reviews invoice status.
- Input: Mock list: one draft invoice and one scheduled reminder.
- Action: Display status labels and let the owner open a record.
- Proof/result: Mock rows are not persisted; no reminder is sent.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 11. Invoice capture (`/invoices/new`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner captures an invoice, checks its language hint, and reviews extracted fields.
- Input: Mock OCR text uses Devanagari and could be Hindi or Marathi.
- Action: Show both language candidates; the owner may select Marathi and re-run field extraction.
- Proof/result: The override guides extraction while the source text stays available; this mock does not measure OCR accuracy or save an invoice.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 12. Invoice detail (`/invoices/1`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner reviews a draft before approval.
- Input: Mock draft: invoice 104 with a customer and total amount.
- Action: Show a review state and available owner decisions.
- Proof/result: No approval, payment status, or reminder is persisted.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 13. Calling schedule (`/calls`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner schedules a contact follow-up.
- Input: Mock contact has explicit call consent and a time selected.
- Action: Prepare a manual call task; keep AI calling paused.
- Proof/result: No phone or WhatsApp call is placed.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 14. Welcome messages (`/welcome-messages`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner schedules a welcome for an opted-in contact.
- Input: Mock contact consent, approved template, and scheduled time.
- Action: Show a simulated queued/delivered/read status sequence.
- Proof/result: Every status is labelled mock; no message is sent.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 15. Business settings (`/settings`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner checks integration readiness.
- Input: Mock state: WhatsApp provider credentials and template are absent.
- Action: Show paused setup and required next steps.
- Proof/result: No send is attempted and no credentials are exposed.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 16. Owner API settings (`/owner/api-settings`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner manages private provider credentials and AI controls.
- Input: Mock state: SIE key absent, AI off, API vault locked.
- Action: Show only configured/not-configured indicators.
- Proof/result: No key is read, written, or returned; no SIE request is sent.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 17. Social inquiries (`/social-inquiries`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner reviews a message imported from a connected channel.
- Input: Mock public comment asks for product availability.
- Action: Prepare a review-only intent suggestion and preserve the original.
- Proof/result: No reply or unsolicited follow-up is sent.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 18. AI companion (`/companion`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: The owner reviews a personal business-day suggestion or bank alert.
- Input: Mock bank alert: debit ₹500; no account or real transaction details.
- Action: Prepare an unconfirmed transaction proposal for owner review.
- Proof/result: No transfer, investment action, or real SIE call occurs.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: route shell only; authenticated interaction was not run in this browser session.

### 19. Not found (`/test-route-that-does-not-exist`)

- Route smoke: **PASS** — HTTP 200; SPA route shell pass.
- Workflow: A visitor opens an unknown route.
- Input: Request for a non-existent page.
- Action: Show the not-found screen and a path back to the app.
- Proof/result: No data request or external action is triggered.
- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.
- Coverage note: public route shell checked; no account or external action was used.

## Limits of this report

- Route smoke checks confirm the app serves its SPA shell; they do not prove each protected screen's authenticated interaction.
- Mock scenarios are deterministic examples. They do not call SIE and must not be presented as live AI output.
- Live WhatsApp, Telegram, Instagram, YouTube, phone-call, payment, and SIE provider effects were not triggered by the mock run.
- API health is checked separately from the managed workflow state; review workflow logs before treating this as deployment-ready.
