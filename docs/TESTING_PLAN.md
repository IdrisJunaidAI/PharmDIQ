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
- Cross-user Source Record read, conversation, duplicate, metadata ownership, email identity, and calendar occurrence isolation.
- Concurrent email and calendar idempotency, owner-scoped uniqueness-conflict translation, and different-user identity collisions.
- AI Gateway mock provider and provider registry behavior.
- Prompt Builder sanitization, versioning, and validation.
- AI Task Candidate Extraction.
- Confidence and Explainability.
- Advisory Task Deduplication.
- Audit Logging Framework.
- Health API shape and safe configuration output.
- Phase 2 Integration Testing Framework.
- End to End Workflow Testing for the full advisory executive intelligence pipeline.
- CI validation through GitHub Actions.
- Deployment Readiness Review validation through documentation, risk, environment, rollback, and staging readiness review.
- Observability foundation validation for structured logging, redaction, trace context, metrics catalog, health output, and no side effects.
- Default and injected Graph retry delays, bounded retry exhaustion, `Retry-After`, and structured warning redaction.
- Schema-to-schema migration SQL review for exact Source Record index names and operations, without datasource access or migration execution.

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

Integration testing remains separate from end-to-end workflow testing. Subfeature 2.9.1 adds the workflow-level validation layer described below.

## Repository Quality Dashboard

Subfeature 2.9.0.1 adds `docs/QUALITY_DASHBOARD.md` as the current evidence-based quality snapshot after Integration Testing. It records validation results, test counts, integration status, security boundaries, domain health, documentation status, deployment blockers, and remaining quality gates before staging or production can be considered.

The dashboard is documentation-only and does not replace CI/CD validation, security review, client UAT, or a formal Deployment Readiness Review.

## CI Validation

Subfeature 2.10 adds GitHub Actions validation at `.github/workflows/ci.yml`.

The CI workflow runs on:

- Pull requests.
- Pushes to `main`.
- Pushes to `feature/phase-2-microsoft-graph`.

The CI workflow runs the same required validation gates used locally:

- `pnpm prisma generate`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm test`
- `pnpm build`
- `git diff --check`

CI uses Node.js `24` and pnpm `11.7.0` because no repository runtime version was previously pinned in `package.json`, `.nvmrc`, `.node-version`, or `packageManager`.

CI sets only `CI=true` and `NEXT_TELEMETRY_DISABLED=1`. It does not require GitHub repository secrets, production database URLs, live Microsoft Graph credentials, live Outlook access, live AI provider keys, staging infrastructure, or production infrastructure.

CI integration and end-to-end workflow tests remain mock-first. They must not call live providers, mutate external systems, persist review queues, create Task records, or use production credentials.

## Deployment Readiness Review

Subfeature 2.11 adds documentation-only readiness review artifacts:

- `docs/DEPLOYMENT_READINESS_REPORT.md`
- `docs/RISK_REGISTER.md`
- `docs/ENVIRONMENT_VARIABLES.md`
- `docs/ROLLBACK_PLAN.md`
- `docs/STAGING_READINESS_CHECKLIST.md`

The review summarizes local validation, CI validation, unit tests, integration tests, end-to-end workflow tests, health tests, security boundary tests, mock provider tests, error propagation tests, and traceability tests.

The review does not deploy, create infrastructure, configure secrets, connect live providers, mutate source records, create Task records, or approve production.

## Observability and Operations Foundation

Subfeature 2.12 adds tests for:

- Structured logger event shape.
- Safe metadata handling.
- Secret redaction.
- Authorization header redaction.
- Token redaction.
- Database URL redaction.
- Mailbox body protection.
- Raw provider payload protection.
- Trace context creation.
- Correlation ID preservation.
- Metrics catalog shape.
- Health endpoint safe output.
- No external provider call.
- No deployment behavior.
- No Task creation.
- No Source Record mutation.
- No secret exposure.

Observability tests are local and do not connect to a monitoring backend.

## End to End Workflow Testing

Subfeature 2.9.1 adds deterministic end-to-end workflow tests under `src/domains/tests/e2e/`.

The e2e suite verifies:

- Synthetic Outlook-style source evidence to source-record storage in an in-memory repository.
- Prompt package construction with source IDs and correlation IDs.
- Controlled mock AI Gateway response handling with no live provider calls.
- Task Candidate Extraction, validation, and advisory output.
- Confidence and Explainability evaluation.
- Advisory Task Deduplication outcomes for new candidates, possible duplicates, possible updates, related candidates, and human review.
- In-memory Audit Logging for prompt, extraction, confidence, explainability, deduplication, and validation events.
- Human review routing for low confidence, weak evidence, inferred or missing fields, duplicate/update/related outcomes, and controlled failure paths.
- Traceability across workflow ID, request ID, correlation ID, source record ID, task candidate ID, and audit event IDs.
- Health API and Health Dashboard visibility for e2e workflow readiness.

The e2e suite uses mock providers, synthetic fixtures, in-memory repositories, and safe placeholders only. It does not create Task records, persist review queues, mutate Source Records, modify Outlook, modify calendars, send email, call Microsoft Graph, call live AI providers, require production credentials, require production database access, or deploy.

## Required Test Expansion

Subfeature 2.13 adds mock-first calendar coverage for normalized previews, explicit and oversized windows, pagination bounds, empty calendars, all-day events, timezone preservation, missing optional fields, organizer-address exclusion, recurring occurrence identity, immutable persistence, duplicate detection, idempotency, credential errors, throttling propagation, scope readiness, API validation, health output, integration UI language, structured logs, secret exclusion, and external-mutation protection.

No calendar test calls a live provider, applies a migration, modifies a calendar event, or creates a Task.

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
- CI/CD validation.
- Deployment readiness report review.
- Risk register review.
- Environment variable inventory review.
- Staging checklist execution after a staging environment is separately approved.
- Future staging smoke tests after a separately approved staging environment exists.
- Coverage reporting.
- Performance benchmark reporting.
- Runtime monitoring backend validation.
- Incident response tabletop or staging rehearsal.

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
