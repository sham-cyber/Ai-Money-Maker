# Infer-a-thon project submission

## Event and track

- **Event:** Infer-a-thon with Superlinked
- **Organizers:** Geek Room × Superlinked
- **Track:** Agentic Businesses in India
- **Official event details:** https://www.geekroom.co.in/event/infer-a-thon

## Project details

- **Name:** Ai-Money Maker
- **Team:** aimm
- **Team members:** Aniket Mohite, Anup Mohite, Kavya R, and Sham Ratan Mohite
- **Product model:** Multi-tenant SaaS concept
- **Website:** https://ai-money-maker-100.replit.app
- **Intended public source repository:** https://github.com/sham-cyber/Ai-Money-Maker

## Project summary

Ai-Money Maker is an owner-controlled AI business hub for Indian small businesses. It is designed to turn mixed business inputs—invoice images and PDFs, pasted notes, opted-in messages, manager reports, and consented audio uploads—into reviewable drafts and follow-up suggestions.

Superlinked SIE is used for server-side extraction and analysis when an authenticated owner has supplied their own SIE key and enabled AI. Results remain reviewable; external messages and important actions require configured provider access, consent, and owner approval.

## Superlinked SIE models implemented

- `zai-org/GLM-OCR`: invoice/receipt image OCR through `extract`.
- `docling`: invoice PDF OCR through `extract`.
- `urchade/gliner_multi-v2.1`: invoice entity extraction through `extract`.
- `nvidia/parakeet-tdt-0.6b-v3`: default audio transcription through `extract`.
- `Qwen/Qwen3-4B-Instruct-2507`: Marketing, Business, and Companion analysis through `chatCompletions`.

See [source-level model mapping](SIE_MODELS.md). This backend does not call SIE `encode` or `score`. Implemented integration is distinct from live verification: existing mock runs did not invoke these models.

## Evidence

### Live Superlinked SIE proof — December 5, 2026

One explicitly approved staging operator request to `Qwen/Qwen3.5-4B`
returned HTTP 200 in **4.346 seconds**, with **838 input tokens / 302 output
tokens** and a 106-word brief. SIE reported 72 credits; verified USD cost
was not supplied. GSTIN and financial condition remained unknown. The request
stopped without retry or new website search. This is not proof of every
authenticated workflow or a production rollout.

[Workflow, input, output and raw evidence](SIE_EXECUTION_PROOF.md).

### Earlier mock coverage

The stored test report dated December 2, 2026 records:

- 19 of 19 page routes returned a successful SPA shell response.
- 19 mock scenarios ran with zero SIE calls, zero external side effects, and zero record changes.
- 47 API test cases were reported.
- Five of five build/typecheck commands passed.

These checks do not prove live SIE accuracy or live WhatsApp delivery. See [Verification](verification.md).

## License and republishing

The repository contains an Apache License 2.0 `LICENSE` file. The project README includes the required permission line:

> Superlinked has permission to republish this project as an example.

