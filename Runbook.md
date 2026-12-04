# Operations runbook

## Requirements

Inference uses **Superlinked SIE** via `@superlinked/sie-sdk`: `zai-org/GLM-OCR` for image OCR, `docling` for PDF OCR, `urchade/gliner_multi-v2.1` for invoice fields, `nvidia/parakeet-tdt-0.6b-v3` for default transcription, and `Qwen/Qwen3-4B-Instruct-2507` for text analysis. See [model execution and configuration details](SIE_MODELS.md). Source inspection does not verify a live provider request. Keep AI and FraudGuard disabled during unapproved checks.

- Node.js 24
- pnpm
- PostgreSQL configured through `DATABASE_URL`

Never place secret values in this file, source code, screenshots, or Git.

## Start the app locally

```sh
pnpm install
pnpm --filter @workspace/api-server run dev
pnpm --filter @workspace/invoice-followup run dev
```

The API server and web app are separate managed workflows in Replit. Use the configured workflows rather than starting duplicate services.

## Routine checks

```sh
pnpm run typecheck
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/invoice-followup run build
pnpm --filter @workspace/api-server run build
pnpm test:report
```

The test report writes `TEST_REPORT.md` and `generated-artifacts/test.pdf`. The mock scenarios make no SIE calls and do not send messages, place calls, or change business records.

## AI controls

- AI starts off.
- Each owner uses their own SIE key in the authenticated Owner API settings page.
- The AI switch requires the separate owner PIN.
- An AI session lasts up to two minutes and has a three-minute hard-stop failsafe.
- SIE calls are limited to five provider requests per owner per hour.
- Removing an owner's SIE key disables that owner's AI; manual workflows remain available.

If AI behavior is unexpected, turn the AI switch off first. Check configuration status and logs without exposing key values. Do not substitute a workspace-wide SIE key for an owner's key.

## Messaging and calling

- WhatsApp sends remain paused until the owner's credentials, required approved templates, and recorded consent are available.
- Welcome messages and manager reports use approved templates and configured schedules.
- AI call tasks remain paused until the required Meta calling and voice-media service is configured; do not report a simulated call as successful.
- This web app does not automatically record incoming phone or WhatsApp calls.

If delivery is uncertain, inspect existing status and logs before retrying. Do not send a test event or provider message without explicit approval.

## Database changes

Use `pnpm --filter @workspace/db run push` for the development database only. Review production schema changes and receive approval before applying them to production.
