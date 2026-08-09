# PharmDIQ Technical Architecture

## Application Layers

PharmDIQ uses a modular Next.js architecture:

- Frontend: App Router pages and server components for dashboard, task register, reports, approvals, integrations, audit log, and settings.
- API layer: Route handlers for task capture, task lookup, daily report generation, approval queue, scheduled report execution, health diagnostics, and Outlook email previews.
- Domain layer: Lightweight `src/domains/` boundaries for AI, credentials, integrations, source records, tasks, reports, approvals, audit, and health.
- Data layer: Prisma ORM with PostgreSQL.
- AI layer: Provider-agnostic AI Gateway and Prompt Builder Framework with deterministic mock provider, live-provider placeholders, safe typed errors, prompt sanitization, prompt versioning, and structured output validation.
- Integration layer: Microsoft Graph Client SDK, Outlook email retrieval, bounded Outlook calendar retrieval, bounded Zoom meeting/recording/transcript retrieval, Zoom readiness/observability integration, plus Twilio scaffolding.

## Architecture Governance

Architecture decisions are documented through Architecture Decision Records under `docs/ADR/`.

The [ADR Index and Architecture Catalog](ADR/README.md) is the authoritative entry point for ADR status, architecture history, domain ownership, dependency direction, architecture principles, and future ADR authoring guidelines.

The [Quality Dashboard](QUALITY_DASHBOARD.md) is the operational snapshot for repository validation status, domain health, quality risks, deployment blockers, and next-phase readiness. It is not a deployment readiness report.

## Frontend Views

- Executive dashboard.
- Task list.
- Task detail.
- Daily report.
- Approval queue.
- Integration connection.
- Audit log.
- Settings.

## Backend Services

- Authentication placeholder.
- Integration connector layer.
- Microsoft Graph transport client with credential repository lookup, safe relative paths, bounded asynchronous retry and throttling policy, pagination helper, typed safe errors, and token refresh placeholder boundary.
- Outlook email retrieval service that normalizes selected `/me/messages` metadata into safe `outlook_email` previews.
- Outlook calendar retrieval service that validates explicit 31-day maximum windows, reads bounded `/me/calendarView` pages, and normalizes metadata-only `outlook_calendar` event previews.
- Calendar Source Record adapter that persists immutable occurrence evidence using calendar ID, provider event ID, and occurrence start without attendee data or Task creation.
- Source record repository that enforces user-scoped reads and identity, owner-checked metadata annotations, and concurrency-safe idempotent creation backed by `(userId, provider, sourceType, externalId)` uniqueness.
- Reviewed Source Record tenant-isolation SQL artifact under `prisma/migration-artifacts/`; it is not Prisma migration history, has not been executed, and requires a separately approved baseline and database execution strategy.
- AI Gateway facade with `generateStructuredOutput`, `generateSummary`, and `classifyContent` methods.
- Prompt Builder Framework for safe, versioned, reusable prompt packages.
- AI Task Candidate Extraction Engine that reads immutable source records and returns in-memory advisory candidates.
- Confidence Engine for score normalization, confidence band assignment, and human review flags.
- Explainability Engine and in-memory AI Decision Trace builder for advisory candidate rationale.
- Business Rule Validator for missing evidence, inferred fields, vague actions, escalation, approval, and compliance sensitivity.
- Advisory Task Deduplication Engine for deterministic candidate, source, conversation, and task-like record comparison.
- Audit Logging Framework for provider-agnostic event contracts, fluent event building, validation, and in-memory audit acceptance.
- Integration Testing Framework for mock-first cross-domain verification without live providers, external mutation, or persistence side effects.
- End to End Workflow Testing harness for mock-first advisory workflow validation, traceability, human review routing, and external mutation protection.
- GitHub Actions CI pipeline for repository validation gates without deployment.
- Deployment Readiness Review documentation package for readiness decisions, risk tracking, environment inventory, rollback planning, and staging readiness.
- Observability domain for structured logging, redaction, metrics catalog, trace context, and safe operational readiness.
- Zoom health, audit, and metrics reuse the existing health, Audit Service, structured logger/redaction, and in-memory metrics contracts; no separate Zoom observability subsystem exists.
- AI provider registry with functional deterministic mock provider and unavailable live-provider placeholders.
- Task ingestion service.
- Task extraction engine placeholder for later approved subfeatures.
- Task deduplication engine.
- Task memory store.
- Priority scoring engine.
- Daily report generator.
- Notification service boundary.
- Approval workflow engine.
- Audit logging service.

## Domain Structure

Domain boundaries live under `src/domains/`:

- `credentials`: encrypted credentials, repositories, encryption, lifecycle states, and credential audit placeholders.
- `ai`: provider-agnostic AI Gateway, Prompt Builder Framework, provider registry, mock provider, response contracts, safe errors, and future telemetry boundary.
- `integrations`: provider-aware OAuth helpers, Microsoft Graph Client SDK, Outlook email retrieval, and connector boundaries.
- `source-records`: immutable source persistence, provider payload normalization, ingestion statuses, and duplicate detection.
- `tasks`: task candidate extraction, confidence and explainability evaluation, task validation, extraction boundary, advisory deduplication, priority scoring, and task persistence.
- `reports`: report generation and future scheduled report workflows.
- `approvals`: human approval workflows and external action guardrails.
- `audit`: provider-agnostic audit event contracts, validation, in-memory audit service, future durable audit trails, and compliance evidence sinks.
- `health`: safe readiness and diagnostic reporting.
- `observability`: safe structured logging, redaction, metrics catalog, trace context, and operations readiness conventions.

Existing implementation modules remain in `src/lib/` and are re-exported through domain index files where safe. Future subfeatures should add to the matching domain boundary first and move existing implementation files only through small, reviewed refactors.

## Data Flow

1. Outlook email previews can be retrieved in mock mode or future live mode.
2. Normalized Outlook previews are checked for duplicates by provider, source type, external ID, conversation context, and internet message ID.
3. New source records are persisted as immutable communication history.
4. Duplicate source records are not inserted; existing metadata may be annotated.
5. Outlook calendar retrieval requires an explicit timezone-qualified range, uses GET-only calendarView access, and returns normalized event previews in mock mode by default.
6. Calendar occurrences can be persisted through a calendar-specific adapter; occurrence identity is independent of email message identity and recurring events group by series master ID when available.
7. AI Gateway requests can be routed through deterministic mock mode for structured output, summaries, and classification without calling external providers.
8. Prompt Builder prepares safe, versioned prompt packages from approved source record summaries without calling providers.
9. AI Task Candidate Extraction reads immutable source records, calls the AI Gateway abstraction, and returns in-memory advisory candidates.
10. Task Candidates are validated for required fields, allowed values, confidence range, date safety, and source-record linkage.
11. Confidence and Explainability evaluation assigns confidence bands, applies business rules, flags human review needs, and prepares in-memory AI Decision Traces.
12. Advisory Task Deduplication compares candidates against task-like records, source relationships, and other candidates in the same batch.
13. Deduplication returns in-memory recommendations only; Task creation, Task updates, candidate merges, and outcome persistence remain future controlled subfeatures.
14. Audit Logging Framework records validated in-memory events for candidate extraction, confidence, explainability, deduplication, human review, prompts, AI Gateway, validation, and health checks.
15. Integration tests verify Source Record, AI, Task Intelligence, Deduplication, Audit, Health, security boundary, and error propagation behavior with mock fixtures only.
16. End to End Workflow tests validate the full advisory executive intelligence pipeline with synthetic fixtures, mock providers, in-memory repositories, audit traceability, human review routing, and no external mutation.
17. GitHub Actions CI validates pull requests and branch pushes with Prisma generation, TypeScript, ESLint, tests, production build, and whitespace checks.
18. Deployment Readiness Review evaluates local, CI, staging, production, live-provider, database, secret, monitoring, rollback, and UAT readiness without deploying.
19. Observability foundation standardizes safe structured logs, redaction, trace context, metrics catalog, and health statuses without connecting a backend.
20. Priority score ranks task in the executive dashboard.
21. Daily report generator summarizes active priorities at 8:00 AM local time.

## Integration Testing Boundary

Subfeature 2.9 adds deterministic integration tests under `src/domains/tests/integration/`.

The framework verifies domain-to-domain behavior across Source Records, Prompt Builder, AI Gateway mock provider, Task Candidate Extraction, Confidence and Explainability, AI Decision Trace preparation, Task Deduplication, Audit Logging, Health API, and the Health Dashboard. Tests use in-memory repositories, deterministic mock providers, and synthetic fixtures only.

Integration tests are not end-to-end workflow tests. They do not create or update Task records, persist review queues, mutate Source Records, call Microsoft Graph, call live AI providers, modify Outlook, modify calendars, send email, or require production credentials.

## End to End Workflow Testing Boundary

Subfeature 2.9.1 adds deterministic end-to-end workflow tests under `src/domains/tests/e2e/`.

The framework validates the full advisory executive intelligence workflow across synthetic Outlook-style source evidence, in-memory Source Record storage, Prompt Builder, mock AI Gateway response handling, Task Candidate Extraction, Confidence and Explainability, advisory Task Deduplication, in-memory Audit Logging, human review routing, traceability, Health API output, and Admin Health Dashboard visibility.

End to End Workflow tests do not create or update Task records, persist review queues, mutate Source Records, call Microsoft Graph, call live AI providers, modify Outlook, modify calendars, send email, use production credentials, use production databases, or deploy.

## Repository Quality Dashboard

Subfeature 2.9.0.1 adds `docs/QUALITY_DASHBOARD.md` as an evidence-based operational quality snapshot after Integration Testing. It summarizes validation metrics, test layers, integration status, architecture documentation status, domain health, risks, deployment blockers, quality gates, and remaining Phase 2 work.

The Quality Dashboard is maintained through Subfeature 2.11. It documents repository quality status, CI validation coverage, readiness decisions, risk register status, environment inventory status, and remaining blockers, but it does not approve staging or production deployment.

## CI/CD Validation Boundary

Subfeature 2.10 adds GitHub Actions Continuous Integration at `.github/workflows/ci.yml`.

The workflow validates pull requests and pushes to `main` and `feature/phase-2-microsoft-graph` by running Prisma Client generation, TypeScript, ESLint, Vitest, the Next.js production build, and `git diff --check`.

The workflow does not deploy, publish artifacts to hosting, create infrastructure, create staging environments, create production environments, connect to Microsoft Graph, connect to Outlook, connect to live AI providers, use production secrets, run migrations, mutate databases, create Task records, persist review queues, or mutate Source Records.

## Deployment Readiness Review Boundary

Subfeature 2.11 adds readiness documentation only. It creates the Deployment Readiness Report, Risk Register, Environment Variable Inventory, Rollback Plan draft, and Staging Readiness Checklist.

The review does not deploy, provision staging, provision production, configure hosting, configure secrets, run migrations, connect live Microsoft Graph, connect Outlook, call live AI providers, mutate Source Records, persist review queues, create Task records, or modify external systems.

Current architecture readiness supports future staging planning only. Staging deployment and production deployment remain blocked until the documented readiness gates are satisfied.

## Observability and Operations Boundary

Subfeature 2.12 adds `src/domains/observability/` and supporting documentation.

The implementation provides local contracts and helpers only:

- Structured logging event shape.
- Redaction utility.
- Metrics catalog.
- Trace context helpers.
- Health readiness statuses.
- Operations runbook and incident response draft.

It does not configure log shipping, metrics storage, tracing backend, alerting, monitoring vendors, staging infrastructure, production infrastructure, live providers, external mutations, Task persistence, review queues, or deployment.

## Human Approval Boundary

External actions are modeled as approval records. Delivery services must call `assertHumanApprovalBeforeExternalAction` before sending anything outside PharmDIQ.

## Runtime Environments

- Local development: `.env.local`, local PostgreSQL, `pnpm dev`.
- CI validation: GitHub Actions with safe mock-first tests and no secrets.
- Future staging: not configured; readiness checklist exists.
- Production: not configured; deployment readiness is No-Go.
