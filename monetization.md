# Monetization plan

**Status: proposal only.** Ai Money Maker is intended as a multi-tenant SaaS product. The app does not currently implement checkout, subscriptions, or payment collection.

## Proposed model

Consider a recurring subscription per business workspace, with plan differences based on operational needs such as team access, workflow volume, and support. Do not publish prices until provider costs, customer needs, and support requirements have been validated.

Potential plan dimensions to evaluate:

- Number of owner and manager accounts
- Monthly AI request allowance
- Optional channel connections and automation volume
- Data retention and export options
- Support and onboarding needs

These are planning dimensions, not existing paid features.

## Cost and pricing checks

Superlinked SIE is the implemented inference service. Cost accounting should distinguish OCR (`zai-org/GLM-OCR`, `docling`), invoice entity extraction (`urchade/gliner_multi-v2.1`), default speech transcription (`nvidia/parakeet-tdt-0.6b-v3`), and text analysis (`Qwen/Qwen3-4B-Instruct-2507`). See [execution mapping](SIE_MODELS.md). A document or audio workflow may use multiple provider requests. No pricing or live usage measurement is implied by this list.

Before setting prices, measure:

- SIE provider costs per completed workflow and per owner
- Messaging and storage costs for each enabled integration
- Infrastructure, support, and operational costs
- The cost of rate limits, retries, and abuse prevention

Set transparent limits and give owners clear controls before any provider usage incurs a charge.

## Trust requirements

- Keep each business's data and provider credentials isolated.
- Let each owner supply and control their own SIE key where required.
- Do not sell business messages, invoices, financial information, or voice recordings.
- Do not infer or sell sensitive personal or employee attributes.
- Obtain explicit consent for messages and calls; require owner approval for outbound actions.
- Provide a clear way to stop AI and pause integrations.

## Current product limits

- No subscription billing or checkout is represented as active.
- Payment status is owner-reported; the app does not verify payment.
- The app does not file GST or initiate transfers.
- WhatsApp sending and AI calling remain paused unless their provider requirements are configured.
