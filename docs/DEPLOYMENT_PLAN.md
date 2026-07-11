# Deployment Plan

## Deployment Policy

Deployment is not permitted directly after implementation. PharmDIQ must pass the SDLC quality gate for the current phase, then receive explicit user approval before any deployment begins.

Codex must never deploy automatically.

Subfeature 2.10 adds CI validation only. No deployment job, hosting provider deployment, staging deployment, production deployment, production environment, staging environment, production database access, or production secret usage is configured.

Subfeature 2.11 adds the Deployment Readiness Review. It concludes that future staging planning is Conditional Go, staging deployment is No-Go, and production deployment is No-Go.

Subfeature 2.12 adds the Observability and Operations Foundation. It improves staging planning readiness with safe logging, redaction, metrics catalog, trace context, operations runbook, incident response draft, and health statuses, but it does not configure runtime monitoring backends or approve deployment.

Future deployment work still requires explicit user approval before any deployment action.

## Recommended Platform

- Next.js hosting with serverless route handlers.
- Managed PostgreSQL.
- Secret manager for all credentials.
- Scheduled cron invoking `/api/cron/daily-report` at 8:00 AM local time.

## Pre-Deployment Checklist

1. Complete code review.
2. Update documentation.
3. Run unit tests.
4. Run integration tests where applicable.
5. Run end to end tests where applicable.
6. Complete security validation.
7. Complete performance validation where applicable.
8. Fix discovered bugs.
9. Confirm User Acceptance Testing readiness.
10. Configure `DATABASE_URL`.
11. Configure `APP_BASE_URL`.
12. Configure `NEXTAUTH_SECRET`.
13. Configure `CRON_SECRET`.
14. Configure OAuth credentials.
15. Run `pnpm prisma generate`.
16. Run `pnpm typecheck`.
17. Run `pnpm lint`.
18. Run `pnpm test`.
19. Run `pnpm build`.
20. Run `git diff --check`.
21. Apply database migrations in a controlled environment.
22. Enable platform logs and error monitoring.
23. Confirm GitHub Actions CI gates pass for the reviewed branch or pull request.
24. Produce the Deployment Readiness Report.
25. Wait for explicit user approval.

## Scheduled Report

Configure a cron job for 8:00 AM in the founder's local timezone. The job should call:

```text
GET /api/cron/daily-report
Authorization: Bearer <CRON_SECRET>
```

## Production Controls

- Enforce HTTPS.
- Add rate limiting.
- Enable dependency scanning.
- Enable secret scanning.
- Add backup and recovery policy for PostgreSQL.
- Add observability for ingestion failures and delayed reports.

## CI/CD Boundary

Current CI/CD status:

- Continuous Integration: configured through GitHub Actions.
- Continuous Delivery readiness: documentation-only.
- Staging deployment: not configured.
- Production deployment: not configured.
- Deployment readiness: No-Go.

The CI workflow validates code quality but does not approve deployment.

## Current Readiness Decision

Current readiness decisions are documented in `docs/DEPLOYMENT_READINESS_REPORT.md`.

- Local development: Go.
- CI validation: Go.
- Future staging planning: Conditional Go.
- Staging deployment: No-Go.
- Production deployment: No-Go.
- Live Microsoft Graph: Needs Review.
- Live Outlook: Needs Review.
- Live AI provider: Needs Review.
- Client UAT: No-Go.
- Runtime monitoring backend: Needs Review.

Supporting documents:

- `docs/RISK_REGISTER.md`
- `docs/ENVIRONMENT_VARIABLES.md`
- `docs/ROLLBACK_PLAN.md`
- `docs/STAGING_READINESS_CHECKLIST.md`
- `docs/OBSERVABILITY_PLAN.md`
- `docs/OPERATIONS_RUNBOOK.md`
- `docs/INCIDENT_RESPONSE_PLAN.md`
- `docs/MONITORING_METRICS_CATALOG.md`
- `docs/TRACEABILITY_GUIDE.md`

## Deployment Readiness Report

Before production deployment, PharmDIQ must produce a report covering:

- Architecture readiness.
- Security readiness.
- Testing status.
- Documentation completeness.
- Infrastructure configuration.
- Secrets and OAuth configuration.
- Database migration status.
- Rollback strategy.
- Monitoring and alerting.
- Backup and recovery.
- Operational ownership.
- Known risks.
- Go/No Go recommendation.

Deployment may proceed only after the user explicitly approves a future deployment-specific readiness report.
