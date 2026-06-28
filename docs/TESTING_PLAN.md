# Testing Plan

## Phase Quality Gate

Every completed PharmDIQ phase must end with:

- Code review.
- Documentation update.
- Unit testing.
- Integration testing where applicable.
- End to end testing where applicable.
- Security validation.
- Performance validation where applicable.
- Bug fixes.
- User Acceptance Testing readiness.
- Go/No Go recommendation for the next phase.

Development stops at the phase gate until the user explicitly approves the next phase.

## Current Tests

Phase 1 includes unit tests for:

- Priority scoring.
- Duplicate detection.

Run:

```bash
pnpm test
```

## Required Test Expansion

Add coverage for:

- Manual task validation.
- Task creation with PostgreSQL.
- Report generator sections.
- Approval gate enforcement.
- Microsoft Graph payload normalization.
- Zoom transcript extraction.
- Twilio webhook signature verification.
- Audit log creation.
- RBAC permissions.
- Cron authorization.

## Manual QA

1. Open the dashboard.
2. Capture a manual task.
3. Confirm the task API validates the payload.
4. Open the task register.
5. Open a task detail view.
6. Open the daily report screen.
7. Open approvals and confirm all external actions are blocked until approval.
8. Open integrations and confirm missing credentials are visible.
9. Open audit log and confirm events render.

## Compliance QA

Before production, validate:

- Audit event immutability policy.
- Token encryption.
- Data retention rules.
- Access control by role.
- Least-privilege integration scopes.
- Human approval enforcement.

## Phase Completion Report Template

At the end of each phase, report:

- What was completed.
- Files created or modified.
- How to run locally.
- How to test locally.
- Known limitations.
- Outstanding issues.
- The next implementation phase.
- Required API keys, OAuth configuration, database setup, or deployment secrets.
- Go/No Go recommendation.
