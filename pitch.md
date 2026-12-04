# Ai Money Maker — hackathon pitch

## Event

- **Hackathon:** Infer-a-thon with Superlinked
- **Track:** Agentic Businesses in India
- **Organizers:** Geek Room and Superlinked
- **Official event page:** https://www.geekroom.co.in/event/infer-a-thon

## Project

- **App:** Ai-Money Maker
- **Team:** aimm
- **Model:** Multi-tenant SaaS concept
- **Demo:** https://ai-money-maker-100.replit.app
- **Team members:** Aniket Mohite, Anup Mohite, Kavya R, and Sham Ratan Mohite

## Workflow, Input, Action, Proof

**Workflow:** A business owner coordinates daily finance and team follow-ups, often manually.

**Input:** Invoice photos, PDFs, pasted notes, opted-in messages, manager reports, and consented audio uploads.

**Action:** When the signed-in owner's AI controls are enabled, Superlinked SIE extracts or summarizes submitted material and prepares reviewable drafts or suggestions.

**Proof:** Owners can compare results with their source and decide before approval. The test report labels mock evidence clearly and does not claim live model accuracy.

## Demo path

### Superlinked SIE execution

Finance uses `zai-org/GLM-OCR`, `docling`, and `urchade/gliner_multi-v2.1` through SIE `extract`. Speech uses `nvidia/parakeet-tdt-0.6b-v3` by default. `Qwen/Qwen3-4B-Instruct-2507` runs through SIE `chatCompletions` for Business, Marketing, and Companion analysis. These are implemented call paths, not a claim that a live demo passed. See [model-to-workflow source mapping](SIE_MODELS.md).

1. Provide a sample invoice image or PDF.
2. Show the language candidates and extracted draft.
3. Compare the draft with the original and correct a field.
4. Show an example manager report summary and suggested follow-up.
5. Explain where owner approval is required before an external message.

Use synthetic or authorized sample data. Label mock content. Do not send messages or place calls during a mock demo.

## What this pitch does not claim

- No benchmarked multilingual OCR accuracy is available in the current test report.
- Mock outputs are not live SIE results.
- The app does not file GST or verify payments.
- Automatic phone or WhatsApp call recording is not available in this web app.
- Provider messages and AI calls are not demonstrated as live unless separately verified with approved credentials and consent.
