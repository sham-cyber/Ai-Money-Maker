# Pitch presentation guide

The editable nine-slide deck is the **Ai Money Maker Pitch** slides artifact in this Replit workspace. The current project source for the deck is under `artifacts/ai-money-maker-pitch/`.

## Slide sequence

1. **Ai-Money Maker** — app, event track, team, and demo URL
2. **The job** — Workflow, Input, Action, and Proof
3. **Mixed formats** — invoices, messages, manager reports, and consented audio
4. **Agent workflow** — source-preserving intake through owner review
5. **Finance** — multilingual invoice capture and its boundaries
6. **Business reports** — scheduled reports, analysis, and approved follow-up
7. **Owner controls** — per-owner SIE key, AI PIN, time window, and usage limit
8. **Proof** — mock coverage, automated checks, and what has not been verified
9. **Team aimm** — team members, demo URL, and proposed demo sequence

## Presenter guidance

Name the inference service **Superlinked SIE**. The implemented models are `zai-org/GLM-OCR` for images, `docling` for PDFs, `urchade/gliner_multi-v2.1` for invoice fields, `nvidia/parakeet-tdt-0.6b-v3` for speech by default, and `Qwen/Qwen3-4B-Instruct-2507` for text analysis. Refer to [execution methods and source locations](SIE_MODELS.md). Do not describe this source inspection or existing mock runs as live execution proof.

- Lead with the business workflow, not a list of AI features.
- Make the owner-review step visible in the invoice and messaging examples.
- Distinguish implemented workflows from integrations that remain paused.
- When presenting test figures, call them mock or automated checks as described in [Verification](verification.md).
- Do not describe illustrative analytics or mock scenarios as measured business outcomes.

## Demo preparation

Use a non-sensitive sample invoice. If live SIE is unavailable, show the labeled mock workflow and state that the live model request was not run. Never expose API keys, customer details, or credentials on screen.
