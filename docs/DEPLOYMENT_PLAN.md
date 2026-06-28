# Deployment Plan

## Deployment Policy

Deployment is not permitted directly after implementation. PharmDIQ must pass the SDLC quality gate for the current phase, then receive explicit user approval before any deployment begins.

Codex must never deploy automatically.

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
15. Run `pnpm typecheck`.
16. Run `pnpm test`.
17. Run `pnpm build`.
18. Apply database migrations in a controlled environment.
19. Enable platform logs and error monitoring.
20. Produce the Deployment Readiness Report.
21. Wait for explicit user approval.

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

Deployment may proceed only after the user explicitly approves the report.
