# Release checklist

Current source-update status: [PUBLIC_UPDATE.md](PUBLIC_UPDATE.md). Bifrost/FraudGuard delivery remains disabled and is not end-to-end verified; a source push is not approval to deploy or enable it.

Use this checklist before publishing a new Ai Money Maker release. A successful deployment does not by itself prove every protected workflow or provider integration works.

## Before release

- [ ] Confirm the change belongs to Ai Money Maker.
- [ ] Review the intended Git repository and branch before pushing.
- [ ] Confirm no credentials, private business data, or unapproved personal images are included.
- [ ] Run the relevant automated tests, typecheck, and production builds.
- [ ] Update [Verification.md](verification.md) only with checks that actually ran.
- [ ] Confirm mock examples are labeled and are not described as live AI output.
- [ ] Check the **Superlinked SIE** model names and workflow mapping in [SIE_MODELS.md](SIE_MODELS.md) against the execution code; distinguish implemented calls from live verification.
- [ ] Check AI-off, owner approval, consent, and provider-paused behavior.
- [ ] Review database changes for backward compatibility and data loss before applying them.

## Publish

- Publish only after the owner approves the exact target repository and production action.
- Keep secrets in Replit Secrets or the encrypted owner settings; never commit secret values.
- Do not enable messaging, calls, or paid provider use without required credentials, consent, and approval.

## After release

- Confirm the public app responds successfully.
- Review workflow and application logs for errors.
- Verify critical owner controls and private routes with an authenticated test account where available.
- Record the date, environment, checks, and unresolved limitations.
- If a provider integration is not verified, leave it paused and say so.
