AI MONEY MAKER — STEP-BY-STEP COMPANY RAG PREPARATION

Step 1 saved: Suanpower public GST/finance availability check and first prompt.
Next: obtain the company's GSTIN and select the financial year.
Later: verify registration and analyse owner-reviewed financial statements.

evidence/ contains sourced observations with explicit verification limits.
prompts/ contains instructions, NOT business facts or retrieval evidence.
Do not index the prompts as company knowledge or upload them as model training.
No model has been trained. Indexing alone does not run SIE or ingest a private account.

Step 1 local index: index/step_01_suanpower.json.
Rebuild/check using: node "AI training prompt in rag/index_step1.mjs"
Only two public-source evidence chunks are indexed; prompts are excluded.
This is a local research index, NOT ingestion into an authenticated app account.
The authenticated app still requires the operator gate, owner key/PIN and budget.
One separately approved operator trial used only public indexed evidence and
the configured operator SIE secret, never as a shared app-user fallback.
It returned HTTP 404, no GSTIN answer, and stopped without a retry.
See SIE_GST_TRIAL_REPORT.md at workspace root and the JSON report in this folder.

STAGING WORKFLOW
Sign in to the Boss workspace, open Analysis, review the displayed source limits,
then select "Index Step 1 and load prompt". This saves reviewed evidence in that
owner's RAG collection and loads editable task instructions separately.
Instructions ARE sent to SIE with the question; they are not company facts.
Only "Analyse" can request inference, after the existing owner controls pass.
Successful answer or provider failure closes AI. Limits are 7 seconds per
request and 10 seconds for the isolated worker backup. No automatic retry or
web search. A saved pending prompt can be loaded for a separate manual run.

Use real company records for this business exercise, not invented Sales figures.
Keep Suanpower and Asharatna Tech records separate; start with Suanpower only.
Do not commit private invoices, GST documents or financial records to public Git.
