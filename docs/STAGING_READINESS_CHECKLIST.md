# Staging Readiness Checklist

This checklist defines what must be true before PharmDIQ can be deployed to a staging environment.

No staging environment was created by this review.

## Application Build

- [x] `pnpm prisma generate` passes locally.
- [x] `pnpm typecheck` passes locally.
- [x] `pnpm lint` passes locally.
- [x] `pnpm test` passes locally.
- [x] `pnpm build` passes locally.
- [x] `git diff --check` passes locally.

## CI Validation

- [x] GitHub Actions workflow exists.
- [x] Pull request validation is configured.
- [x] Push validation for `main` is configured.
- [x] Push validation for `feature/phase-2-microsoft-graph` is configured.
- [ ] Required branch protection rules are configured in GitHub settings.
- [ ] CI has passed on the reviewed pull request or branch in GitHub.

## Environment Variables

- [x] Environment variable inventory exists.
- [ ] Staging `APP_BASE_URL` is assigned.
- [ ] Staging `DATABASE_URL` is provisioned.
- [ ] Staging Microsoft OAuth values are provisioned if live tenant testing is approved.
- [ ] Staging AI provider values are provisioned if live AI testing is approved.
- [ ] Staging cron secret is provisioned if scheduled jobs are enabled.

## Secrets

- [ ] Approved secret manager is selected.
- [ ] Staging-only secrets are created.
- [ ] Secret access policy is reviewed.
- [ ] Secret rotation procedure is documented.
- [ ] No production secrets are used in staging.

## Database

- [ ] Staging PostgreSQL database is provisioned.
- [ ] Migration strategy is approved.
- [ ] Backup and restore process is documented.
- [ ] Migration rehearsal is completed.
- [ ] Rollback or roll-forward plan is approved.

## Microsoft Entra ID

- [ ] Test tenant or test mailbox is approved.
- [ ] Staging app registration is approved.
- [ ] Read-only scopes are approved.
- [ ] Write scopes remain blocked.
- [ ] Token storage approach is reviewed.

## OAuth Redirect URI

- [ ] Staging URL is known.
- [ ] Staging callback URL is registered in Microsoft Entra ID.
- [ ] Redirect URI matches `MICROSOFT_REDIRECT_URI`.

## Mock Provider Mode

- [x] AI Gateway defaults to mock mode.
- [x] Outlook retrieval defaults to mock mode.
- [ ] Staging explicitly confirms mock mode unless live testing is approved.

## Test Tenant

- [ ] Test tenant or test account exists.
- [ ] Test mailbox contains only approved non-sensitive test data.
- [ ] Live-provider testing plan is approved.

## Staging URL

- [ ] Staging URL is selected.
- [ ] DNS or platform route is configured.
- [ ] HTTPS is configured.

## Health Check

- [x] `/api/health` exists.
- [x] `/admin/health` exists.
- [ ] Staging health endpoint is reachable.
- [ ] Health output is reviewed for safe status values.

## Smoke Tests

- [ ] Dashboard loads in staging.
- [ ] Health endpoint returns safe statuses.
- [ ] CI build artifact or deployment output is validated.
- [ ] Mock Outlook preview path works if enabled.
- [ ] No external mutation occurs.

## Rollback Plan

- [x] Draft rollback plan exists.
- [ ] Rollback owner is assigned.
- [ ] Rollback steps are validated in staging.
- [ ] Database rollback considerations are approved.

## Monitoring

- [ ] Structured logging is configured.
- [ ] Error monitoring is configured.
- [ ] Metrics are configured.
- [ ] Alerting is configured.
- [ ] Operational dashboard exists.
- [ ] Incident response runbook exists.

## Approval Gate

- [ ] Deployment Readiness Review is approved.
- [ ] Staging deployment is explicitly approved.
- [ ] Production deployment remains blocked.
