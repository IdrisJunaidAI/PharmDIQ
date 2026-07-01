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

Current automated tests include:

- Priority scoring.
- Duplicate detection.
- Microsoft OAuth configuration and route behavior.
- Enterprise credential management and credential state transitions.
- Microsoft Graph client safety, retry, pagination, and typed errors.
- Outlook email preview retrieval in mock mode.
- Source Record persistence and duplicate handling.
- AI Gateway mock provider and provider registry behavior.
- Prompt Builder sanitization, versioning, and validation.
- AI Task Candidate Extraction.
- Confidence and Explainability.
- Advisory Task Deduplication.
- Audit Logging Framework.
- Health API shape and safe configuration output.
- Phase 2 Integration Testing Framework.

Run:

```bash
pnpm test
```

## Integration Testing Framework

Subfeature 2.9 adds deterministic integration tests under `src/domains/tests/integration/`.

The integration suite verifies:

- Source Record to Prompt Builder to AI Gateway mock to Task Candidate Extraction.
- Task Candidate to Confidence Engine, Explainability Engine, Business Rule Validator, Human Review Flags, and AI Decision Trace.
- Task Deduplication to in-memory Audit Logging.
- Health API and Health Dashboard integration readiness output.
- Security boundaries for synthetic unsafe markers, secret redaction, unsafe payload rejection, private source metadata exclusion, and no raw mailbox or provider payload leakage.
- Error propagation across Microsoft Graph, Source Record, Prompt Builder, AI Gateway, Task Candidate Extraction, Confidence, Deduplication, Audit, and Health boundaries.

The integration suite uses mock providers, in-memory repositories, deterministic fixtures, and safe placeholders only. It does not require live Microsoft, AI provider, Outlook, database, or production credential access.

Integration testing is not end-to-end workflow testing. End-to-end tests should remain a separate controlled subfeature.

## Repository Quality Dashboard

Subfeature 2.9.0.1 adds `docs/QUALITY_DASHBOARD.md` as the current evidence-based quality snapshot after Integration Testing. It records validation results, test counts, integration status, security boundaries, domain health, documentation status, deployment blockers, and remaining quality gates before staging or production can be considered.

The dashboard is documentation-only and does not replace End to End Workflow Testing, CI/CD validation, security review, client UAT, or a formal Deployment Readiness Review.

## Required Test Expansion

Add coverage for:

- Manual task validation.
- Task creation with PostgreSQL.
- Report generator sections.
- Approval gate enforcement.
- Zoom transcript extraction.
- Twilio webhook signature verification.
- Audit log creation.
- RBAC permissions.
- Cron authorization.
- End-to-end workflow testing after dashboard approval.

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
