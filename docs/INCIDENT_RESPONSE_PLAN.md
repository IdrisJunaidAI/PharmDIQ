# Incident Response Plan

This is a draft incident response plan for PharmDIQ's pre-staging operational foundation.

No production infrastructure details, real client contacts, or real secrets are included.

## Severity Levels

| Severity | Description | Examples |
| --- | --- | --- |
| SEV-1 | Critical security, data exposure, or production-blocking event | Secret exposure, token leak, unauthorized external mutation |
| SEV-2 | High operational impact | CI blocked on main, health endpoint unsafe, critical tests failing |
| SEV-3 | Moderate degradation | Non-critical workflow failure, documentation mismatch, degraded health status |
| SEV-4 | Low impact | Minor documentation issue, local-only setup confusion |

## Security Incident Examples

- Secret committed to the repository.
- Authorization header appears in logs.
- Database URL appears in health output.
- Raw provider payload appears in audit or logs.
- OAuth token appears in a test fixture.

## Operational Incident Examples

- CI validation fails.
- Build fails.
- Health endpoint returns unsafe or malformed output.
- Mock provider boundaries regress.
- Rollback procedure is unclear during a failed release rehearsal.

## Data Exposure Incident Examples

- Mailbox body appears in a log event.
- Raw Microsoft Graph payload appears in an API response.
- Prompt text containing credential-like content is emitted.
- Sensitive metadata appears in health output.

## Secret Exposure Response

1. Stop the operation that exposed the secret.
2. Preserve evidence without copying the secret.
3. Revoke or rotate the affected credential.
4. Search touched files and logs for additional exposure.
5. Add or update a redaction test.
6. Document the incident using redacted values only.

## Provider Outage Response

Current live providers are not connected.

Future provider outage response should:

1. Confirm provider status through official channels.
2. Keep external mutations disabled unless separately approved.
3. Fall back to mock or degraded read-only behavior when safe.
4. Record the outage with request and correlation IDs only.

## Failed Build Response

1. Re-run `pnpm build`.
2. Run `pnpm typecheck`.
3. Inspect route, rendering, and environment assumptions.
4. Confirm no deployment has occurred.
5. Fix and re-run the full validation gate.

## Failed CI Response

1. Open the GitHub Actions run.
2. Identify the failing gate.
3. Reproduce locally.
4. Confirm CI did not require secrets or live providers.
5. Fix and re-run.

## Failed Health Check Response

1. Query `/api/health`.
2. Review `/admin/health`.
3. Confirm output is safe.
4. Identify missing, placeholder, unavailable, or degraded component.
5. Update configuration or code only within an approved subfeature.

## Communication Plan Placeholder

Future deployment planning should define:

- Internal response channel.
- Incident commander.
- Security owner.
- Engineering owner.
- Product owner.
- Client notification owner if applicable.
- Update cadence.

## Containment Steps

- Disable unsafe workflow path if possible.
- Revoke exposed credentials.
- Keep live provider usage blocked.
- Prevent external mutation.
- Preserve safe audit and log references.

## Recovery Steps

- Apply fix.
- Rotate credentials if needed.
- Re-run validation.
- Confirm health endpoint safety.
- Confirm no external system mutation occurred.
- Complete post-incident review.

## Post-Incident Review

Post-incident review should capture:

- Timeline.
- Root cause.
- Affected systems.
- Evidence IDs.
- Secret exposure determination.
- Corrective actions.
- Preventive tests.
- Documentation updates.
