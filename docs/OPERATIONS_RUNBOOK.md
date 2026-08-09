# Operations Runbook

This runbook provides safe operational procedures for PharmDIQ during local development and pre-staging readiness.

It does not include deployment instructions except where explicitly marked as future and approval-gated.

## Local Validation Commands

Run:

```bash
pnpm prisma generate
pnpm typecheck
pnpm lint
pnpm test
pnpm build
git diff --check
```

Run a lightweight touched-file secret scan before review when possible.

## CI Troubleshooting

If GitHub Actions fails:

1. Open the failed workflow run.
2. Identify the failing gate.
3. Reproduce locally using the same command.
4. Confirm no secrets are printed in logs.
5. Fix locally.
6. Rerun validation before pushing.

CI validates build quality only. It does not deploy or monitor runtime behavior.

## Build Failure Triage

1. Run `pnpm build`.
2. Check TypeScript and Next.js route errors.
3. Confirm environment-dependent code has safe placeholder or mock behavior.
4. Confirm no live provider call is required.
5. Re-run `pnpm typecheck` after changes.

## Test Failure Triage

1. Run `pnpm test`.
2. Identify whether the failure is unit, integration, or e2e workflow.
3. Confirm mock providers and deterministic fixtures are used.
4. Confirm no Task records, Source Records, review queues, Outlook, Microsoft Graph, or AI providers are mutated.
5. Fix the smallest failing boundary.

## OAuth Configuration Troubleshooting

Check:

- `MICROSOFT_CLIENT_ID`
- `MICROSOFT_CLIENT_SECRET`
- `MICROSOFT_TENANT_ID`
- `MICROSOFT_REDIRECT_URI`
- `MICROSOFT_SCOPES`

Live tenant validation is not approved in this subfeature. Use placeholder or mock behavior unless a later phase explicitly authorizes live testing.

## Microsoft Graph Mock Versus Live Boundary

Mock mode is safe for local and CI validation.

Live Microsoft Graph requires:

- Approved test tenant.
- Approved read-only scopes.
- Encrypted credential storage.
- Monitoring plan.
- No-mutation verification.
- Explicit user approval.

## AI Provider Mock Versus Live Boundary

Mock AI provider is the only approved mode for current validation.

Live AI requires:

- Approved provider and model.
- Secret storage plan.
- Redaction review.
- Cost controls.
- Monitoring.
- Human review workflow.
- Explicit user approval.

## Environment Variable Review

Use `docs/ENVIRONMENT_VARIABLES.md`.

Never place real secrets in source control, documentation, tests, frontend props, or logs.

## Secret Exposure Response

If a secret may have been exposed:

1. Stop the current operation.
2. Do not copy the secret into issue trackers or chat.
3. Rotate or revoke the credential.
4. Review logs and touched files.
5. Document the incident with redacted values only.
6. Add a regression test or redaction rule if needed.

## Health Check Review

Use:

- `/api/health`
- `/admin/health`

Health output must contain only safe status values and messages. It must not include secrets, raw logs, mailbox contents, provider payloads, or prompt text.

## Rollback Reference

See `docs/ROLLBACK_PLAN.md`.

Rollback is drafted only and has not been validated.

## Escalation Placeholder

Future operations planning should assign:

- Release owner.
- Engineering lead.
- Security lead.
- Operations lead.
- Product owner.

No real client contacts are included in this runbook.
