# Contributing to Ai Money Maker

Thanks for helping improve Ai Money Maker, an AI-assisted business hub for Indian small businesses.

## Scope

- Changes in this repository should belong to Ai Money Maker.
- Prefer small changes with a clear user-facing outcome.
- Do not add claims about live AI, messaging, call recording, payment verification, or GST filing unless the behavior has been implemented and verified.

## Local setup

Requirements: Node.js 24, pnpm, and PostgreSQL.

```sh
pnpm install
pnpm --filter @workspace/api-server run dev
pnpm --filter @workspace/invoice-followup run dev
```

See [Runbook.md](Runbook.md) for test commands and integration setup.

## Contribution rules

- Use **Superlinked SIE** in prose for the inference service; preserve exact package, API, environment-variable, and model identifiers.
- Keep [SIE_MODELS.md](SIE_MODELS.md) and the README aligned with actual `extract` and `chatCompletions` call sites. Do not claim `encode`, `score`, or successful live execution unless implemented and evidenced.

- Never commit API keys, tokens, passwords, session cookies, private customer information, or real invoice data.
- Keep provider credentials in Replit Secrets or the owner's encrypted API settings; never expose them to browser code.
- Use clearly labeled synthetic data in tests and screenshots.
- Tests and mock scenarios must not send real WhatsApp messages, place calls, or change real business records.
- Preserve owner review before saving extracted invoice data or sending follow-up messages.
- Keep accessibility, owner-specific data isolation, consent, and emergency AI-off behavior intact.
- Changes to API contracts must update the OpenAPI specification and generated client code using the documented code-generation workflow.

## Before proposing a change

1. Describe the user problem and the expected result.
2. Identify affected pages, APIs, and data.
3. State whether the change uses live providers or mocks.
4. List the checks run and any checks not run.

## Before merging

Run checks that apply to the change:

```sh
pnpm run typecheck
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/invoice-followup run build
pnpm --filter @workspace/api-server run build
pnpm test:report
```

Do not claim a check passed unless its command completed successfully. The test report's mock results are not evidence of live provider behavior.

## License

Contributions are subject to the repository's [Apache License 2.0](LICENSE), unless a separate written agreement applies.
