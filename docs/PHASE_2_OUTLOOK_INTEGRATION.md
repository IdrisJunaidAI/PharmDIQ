# Phase 2 Outlook Integration

Phase 2 connects PharmDIQ to Microsoft Graph for Outlook email and calendar ingestion.

Development is broken into controlled subfeatures. Each subfeature stops at an SDLC quality gate and waits for explicit approval before continuing.

## Subfeature Order

1. Microsoft OAuth setup.
2. Enterprise identity and credential management layer.
3. Microsoft Graph Client SDK.
4. Outlook email retrieval.
5. Source record persistence.
6. AI Gateway.
7. Prompt Builder.
8. AI task candidate extraction.
9. Confidence and explainability engine.
10. Task deduplication against task register.
11. Audit logging framework.
12. Integration testing.
13. Repository quality dashboard.
14. End to end workflow testing.
15. CI/CD pipeline.
16. Deployment readiness review.
17. Observability and operations foundation.
18. Outlook calendar ingestion.
19. Integration UI updates. Complete through the Outlook integration card and admin health dashboard evidence delivered across Subfeatures 2.1-2.13.
20. Documentation cleanup and Phase 2 completion report. Independent review findings were remediated, the migration artifact was reviewed but not executed, and the Product Owner documented a one-time Phase 2 merge exception because no eligible independent GitHub approver was available. The exception is not independent approval and does not change future review policy.

## Subfeature 2.1: Microsoft OAuth Setup

Implemented scope:

- Microsoft OAuth environment validation.
- Read-only scope enforcement.
- Microsoft login route.
- OAuth callback route.
- Server-side OAuth state validation.
- Secure token-handling placeholder.
- Safe Microsoft integration status endpoint.
- Tests for configuration, URL generation, callback errors, state validation, and environment loading.

## OAuth Routes

- `GET /api/auth/microsoft/login`
- `GET /api/auth/microsoft/callback`
- `GET /api/integrations/microsoft/status`

## Required Environment Variables

- `MICROSOFT_CLIENT_ID`
- `MICROSOFT_CLIENT_SECRET`
- `MICROSOFT_TENANT_ID`
- `MICROSOFT_REDIRECT_URI`
- `MICROSOFT_SCOPES`

## Approved Scopes

```text
offline_access openid profile email User.Read Mail.Read Calendars.Read
```

## Blocked Scopes

```text
Mail.Send Mail.ReadWrite Calendars.ReadWrite
```

## Token Storage Limitation

Subfeature 2.1 intentionally does not persist Microsoft tokens. The callback can complete token exchange, but PharmDIQ stores only a placeholder status and never returns tokens to the browser or logs.

Encrypted token persistence and migration approval are required before any future subfeature can ingest live Outlook email or calendar data.

## Subfeature 2.2: Enterprise Identity and Credential Management Layer

Implemented scope:

- AES-256-GCM encryption service.
- Microsoft token encryption key validation.
- Provider-agnostic credential repository interface.
- Credential lifecycle statuses.
- Prisma `IntegrationCredential` schema.
- Token refresh and revocation placeholders.
- Credential audit event placeholders.
- Health dashboard credential, encryption, and repository status.
- ADR documentation for architecture, authentication, token storage, and integration strategy.

Subfeature 2.2 does not implement Outlook email ingestion, calendar ingestion, Microsoft Graph email retrieval, Teams, Zoom, SMS, or deployment.

## Subfeature 2.3: Microsoft Graph Client SDK

Implemented scope:

- Reusable Microsoft Graph transport client.
- Fixed Microsoft Graph v1.0 base URL.
- Relative-path-only request abstraction.
- Credential lookup through the provider-agnostic credential repository.
- Token expiration detection with a refresh placeholder boundary.
- Credential state machine integration for pending refresh handling.
- Structured typed errors with provider name, status code, correlation ID, and retryable flag.
- Safe logging hooks that do not include tokens or authorization headers.
- Request timeout handling.
- Retry policy for throttling and transient Microsoft Graph errors.
- `Retry-After` support.
- Pagination helper for `@odata.nextLink` with Microsoft Graph domain validation.
- Health diagnostics for Graph client, retry policy, pagination helper, and token refresh placeholder readiness.

Subfeature 2.3 does not implement Outlook email retrieval, calendar ingestion, Teams ingestion, source record persistence, AI task extraction, or deployment.

## Subfeature 2.4: Outlook Email Retrieval

Implemented scope:

- Read-only Outlook email preview retrieval service.
- Safe mock retrieval mode for local development and tests.
- Future live retrieval boundary through the Microsoft Graph Client SDK.
- Microsoft Graph `/me/messages` field selection limited to email metadata and `bodyPreview`.
- Normalized `outlook_email` model with sender, recipients, timestamps, importance, attachment flag, preview, safe links, and metadata.
- Server-side API route at `GET /api/integrations/microsoft/outlook/emails`.
- Query validation for `limit` and `pageSize` with maximum limit enforcement.
- Health dashboard fields for Outlook Email Retrieval, Retrieval Mode, and Live Mailbox Access.

Subfeature 2.4 does not implement calendar ingestion, Teams ingestion, source record persistence, AI task extraction, task deduplication, email sending, mailbox mutation, or deployment.

## Subfeature 2.5: Source Record Persistence

Implemented scope:

- Provider-agnostic source record repository.
- Prisma `SourceRecord` schema with immutable source fields and ingestion statuses.
- Metadata-only update operation.
- Duplicate detection by provider, source type, external ID, conversation context, and internet message ID.
- Outlook retrieval persistence service that stores normalized `outlook_email` previews as source records.
- Source record health diagnostics for repository readiness, persistence status, and duplicate detection.

Subfeature 2.5 does not implement AI task extraction, task deduplication, calendar retrieval, Teams integration, Outlook write operations, email sending, mailbox mutation, or deployment.

## Subfeature 2.6.1: AI Gateway

Implemented scope:

- Provider-agnostic AI Gateway domain under `src/domains/ai/`.
- Gateway methods for structured output, summaries, and classification.
- AI Provider interface and provider registry.
- Deterministic `MockAIProvider` for local development and automated tests.
- Placeholder provider boundaries for OpenAI, Azure OpenAI, Anthropic, Gemini, and local models.
- Safe AI Gateway response model and typed errors.
- Health dashboard fields for AI Gateway, Mock AI Provider, Provider Registry, and AI Configuration.

Subfeature 2.6.1 does not implement Prompt Builder, AI task candidate extraction, Task record creation, task deduplication, calendar retrieval, Teams integration, Outlook write operations, email sending, live AI calls, or deployment.

## Subfeature 2.6.2: Prompt Builder Framework

Implemented scope:

- Prompt Builder Framework under `src/domains/ai/prompt-builders/`.
- Prompt Builder interface with prompt construction, sanitization, validation, metadata redaction, and version lookup.
- Base prompt builder for structured prompt packages.
- Prompt sanitizer for sensitive metadata redaction and unsafe raw payload rejection.
- Stable prompt versions for executive task intelligence, meeting intelligence, decision tracking, and executive summary use cases.
- Tests for prompt package output, versioning, validation, redaction, raw payload rejection, source record ID tracking, correlation ID propagation, no secret exposure, and no real AI calls.

Subfeature 2.6.2 does not implement AI Task Candidate Extraction, Task record creation, task deduplication, calendar retrieval, Teams integration, Outlook write operations, email sending, live AI calls, or deployment.

## Subfeature 2.6.3: AI Task Candidate Extraction

Implemented scope:

- In-memory Task Candidate Extraction Engine under `src/domains/tasks/`.
- Task Candidate schema with source linkage, priority, risk, business impact, confidence, extraction reason, provider metadata, and prompt version.
- Task Candidate validation for required fields, allowed values, confidence range, safe due dates, source-record linkage, and low-confidence critical-field safety.
- Task Extraction Prompt Builder that builds safe prompt packages from immutable Source Records.
- AI Gateway integration through the gateway abstraction with `MockAIProvider` by default.
- Health dashboard fields for Task Candidate Extractor, Task Extraction Prompt Builder, and Task Candidate Validator.

Subfeature 2.6.3 does not create Task records, perform task deduplication, mutate Source Records, modify Outlook, send email, update calendars, call real AI providers, or deploy.

## Subfeature 2.6.4: Confidence and Explainability Engine

Implemented scope:

- Confidence Engine for Task Candidate score normalization, confidence band assignment, and business-rule confidence caps.
- Explainability Engine for structured rationale metadata and future audit trace preparation.
- AI Decision Trace structure with source record IDs, prompt version, model profile, provider, model name, confidence, extraction reason, rules, warnings, validation status, and timestamp.
- Business Rule Validator for missing source evidence, missing or inferred owners, inferred deadlines, vague next actions, escalation language, executive approval language, and compliance sensitivity.
- Human review flags with review reasons and review priority.
- Health dashboard fields for Confidence Engine, Explainability Engine, Business Rule Validator, and AI Decision Trace.

Subfeature 2.6.4 does not create Task records, perform task deduplication, persist AI Decision Traces, mutate Source Records, modify Outlook, send email, update calendars, call real AI providers, or deploy.

## Subfeature 2.7: Task Deduplication Engine

Implemented scope:

- Advisory Task Deduplication Engine under `src/domains/tasks/`.
- Structured outcomes for new candidates, possible duplicates, related candidates, possible updates, and candidates requiring human review.
- Deterministic similarity scoring across source record IDs, conversation IDs, message IDs, title, next action, owner, requestor, company, business unit, due date, risk, business context, dependencies, stakeholders, and source evidence.
- Batch deduplication for candidates produced in the same extraction batch.
- Task-like record adapter for existing mock task fixtures without mutating Task records.
- Human review rules for medium similarity, conflicting owner, conflicting due date, same-source divergent next actions, possible updates, related candidates, high business impact, high risk, and low confidence.
- Health dashboard fields for Task Deduplication Engine, Similarity Engine, Batch Deduplication, and Human Review Rules.

Subfeature 2.7 does not create Task records, update Task records, merge candidates, persist deduplication outcomes, mutate Source Records, modify Outlook, send email, update calendars, call real AI providers, or deploy.

## Subfeature 2.8: Audit Logging Framework

Implemented scope:

- Provider-agnostic audit domain under `src/domains/audit/`.
- Strongly typed audit event contract for AI and workflow decisions.
- Audit event builder with request ID, correlation ID, timestamp, provider, component, category, source record IDs, task candidate IDs, confidence, deduplication, human review, warnings, errors, and safe metadata.
- Audit validator that rejects invalid events, secret-shaped values, unsafe metadata keys, raw provider payload markers, prompt text leakage, and mailbox payload leakage.
- In-memory audit service with safe accepted-event responses and future persistence boundary.
- Health dashboard fields for Audit Framework, Audit Builder, Audit Validator, Audit Service, and Audit Readiness.

Subfeature 2.8 does not create Task records, update Task records, persist review queues, persist durable audit events, mutate Source Records, modify Outlook, send email, update calendars, call real AI providers, or deploy.

## Subfeature 2.9: Integration Testing Framework

Implemented scope:

- Mock-first integration test structure under `src/domains/tests/integration/`.
- Reusable integration fixtures for Outlook previews, Microsoft Graph-style responses, Source Records, Task Candidates, AI Gateway responses, confidence results, AI Decision Traces, deduplication outcomes, audit events, request IDs, and correlation IDs.
- Source Record to Prompt Builder to AI Gateway mock to Task Candidate Extraction coverage.
- Task Candidate to Confidence Engine, Explainability Engine, Business Rule Validator, Human Review Flags, and AI Decision Trace coverage.
- Task Deduplication to Audit Logging coverage across new candidates, possible duplicates, possible updates, related candidates, and human review outcomes.
- Health API and Health Dashboard coverage for integration readiness statuses.
- Security boundary coverage for synthetic unsafe markers, prompt redaction, audit rejection, private source metadata exclusion, no real AI calls, and no external API calls.
- Error propagation coverage across Microsoft Graph, Source Record, Prompt Builder, AI Gateway, Task Candidate Extraction, Confidence, Deduplication, Audit, and Health boundaries.
- Health dashboard fields for Integration Test Readiness, Integration Fixtures, Domain Integration Coverage, and Security Boundary Coverage.

Subfeature 2.9 does not implement end-to-end workflow testing, Task creation, Task updates, review queue persistence, Source Record mutation, Outlook mutation, calendar mutation, email sending, live AI provider calls, live Microsoft Graph calls, production secrets, database migrations, or deployment.

## Subfeature 2.9.0.1: Repository Quality Dashboard

Implemented scope:

- Repository Quality Dashboard at `docs/QUALITY_DASHBOARD.md`.
- Quality scorecard for TypeScript, ESLint, unit tests, integration tests, build, Prisma, security scan, secret exposure, Source Record safety, Outlook mutation safety, AI provider safety, Task persistence safety, audit logging safety, documentation, ADR coverage, Health Dashboard, and deployment readiness.
- Validation metrics for Prisma generation, TypeScript, ESLint, tests, build, diff check, secret-pattern scan, test file count, and total test count.
- Test coverage summary for unit tests, integration tests, health tests, security boundary tests, mock provider tests, and domain integration tests.
- Architecture documentation status, domain health summary, quality risks, deployment blockers, quality gate requirements, and Phase 2 remaining-work summary.

Subfeature 2.9.0.1 is documentation-only. It does not implement End to End Workflow Testing, runtime behavior, business logic, APIs, AI behavior, database schema changes, Task records, review queues, Source Record mutation, Outlook mutation, calendar mutation, email sending, Microsoft Graph changes, external system changes, production readiness, or deployment.

## Subfeature 2.9.1: End to End Workflow Testing

Implemented scope:

- Mock-first end-to-end workflow test structure under `src/domains/tests/e2e/`.
- Deterministic e2e fixtures for synthetic Outlook-style source evidence, Task Candidate outputs, task-like records, unsafe markers, and controlled failure scenarios.
- E2E workflow harness that runs Source Record storage, Prompt Builder, mock AI Gateway response handling, Task Candidate Extraction, Confidence and Explainability, advisory Task Deduplication, in-memory Audit Logging, human review routing, and traceability.
- Advisory workflow assertions that verify no Task record creation, no Task record updates, no review queue persistence, no Source Record mutation, and no external system mutation.
- Scenarios for happy path, possible duplicate, possible update, related candidate, human review required, security-boundary rejection, AI failure, invalid task response, confidence failure, deduplication failure, and audit validation failure.
- Health dashboard fields for End to End Workflow Testing, Workflow Traceability, Advisory Pipeline Safety, Human Review Routing, and External Mutation Protection.

Subfeature 2.9.1 does not implement product functionality, Task creation, Task updates, review queues, durable audit persistence, Outlook mutation, calendar mutation, email sending, live Microsoft Graph calls, live AI provider calls, production credentials, production database usage, staging readiness, production readiness, or deployment.

## Subfeature 2.10: CI/CD Pipeline

Implemented scope:

- GitHub Actions workflow at `.github/workflows/ci.yml`.
- Pull request validation.
- Push validation for `main`.
- Push validation for `feature/phase-2-microsoft-graph`.
- Dependency installation through pnpm.
- Prisma Client generation with `pnpm prisma generate`.
- TypeScript validation with `pnpm typecheck`.
- ESLint validation with `pnpm lint`.
- Full Vitest suite with `pnpm test`.
- Next.js production build with `pnpm build`.
- Whitespace validation with `git diff --check`.
- Workflow concurrency control for superseded runs.
- CI workflow summary documenting provider and deployment boundaries.

Subfeature 2.10 is Continuous Integration only. Continuous Delivery readiness is documentation-only. It does not create a deployment job, staging environment, production environment, hosting provider configuration, production infrastructure, production database access, production secrets, live Microsoft Graph access, live Outlook access, live AI provider access, Task records, review queues, Source Record mutations, Outlook mutations, calendar mutations, email sending, database migrations, or deployment.

Node.js and pnpm versions were not pinned in the repository before this subfeature, so CI documents and uses Node.js `24` and pnpm `11.7.0`.

## Subfeature 2.11: Deployment Readiness Review

Implemented scope:

- Deployment Readiness Report at `docs/DEPLOYMENT_READINESS_REPORT.md`.
- Readiness decision matrix for local development, CI validation, integration testing, end-to-end workflow testing, staging, production, live Microsoft Graph, live Outlook, live AI providers, database migrations, secrets, monitoring, rollback, and client UAT.
- Risk Register at `docs/RISK_REGISTER.md`.
- Environment Variable Inventory at `docs/ENVIRONMENT_VARIABLES.md`.
- Draft Rollback Plan at `docs/ROLLBACK_PLAN.md`.
- Staging Readiness Checklist at `docs/STAGING_READINESS_CHECKLIST.md`.
- CI/CD review confirming validation gates and no deployment jobs.
- Testing, security, database, Microsoft Graph, AI provider, observability, rollback, and staging readiness reviews.

Subfeature 2.11 is documentation-only. It does not deploy, create staging infrastructure, create production infrastructure, configure hosting providers, configure production secrets, connect live Microsoft Graph, connect live Outlook, connect live AI providers, use client credentials, create or update Task records, persist review queues, mutate Source Records, mutate Outlook, mutate calendars, mutate email, mutate Microsoft Graph, or mutate external systems.

Current decisions:

- Local development readiness: Go.
- CI validation readiness: Go.
- Future staging planning: Conditional Go.
- Staging deployment readiness: No-Go.
- Production deployment readiness: No-Go.
- Live Microsoft Graph readiness: Needs Review.
- Live Outlook readiness: Needs Review.
- Live AI provider readiness: Needs Review.
- Client UAT readiness: No-Go.

## Subfeature 2.12: Observability and Operations Foundation

Implemented scope:

- Observability domain under `src/domains/observability/`.
- Structured logging contract with safe event fields and injected sink behavior.
- Redaction utility for common secret keys, secret-shaped values, database URLs, mailbox bodies, raw provider payloads, and prompt text.
- Trace context helpers for request IDs, correlation IDs, workflow IDs, Source Record IDs, Task Candidate IDs, and Audit Event IDs.
- Operational metrics catalog in code and documentation.
- Health API and admin health dashboard statuses for structured logging, redaction utility, metrics catalog, trace context, operations runbooks, incident response readiness, and observability readiness.
- Observability Plan, Operations Runbook, Incident Response Plan, Monitoring Metrics Catalog, Traceability Guide, and ADR 0008.
- Tests for redaction, structured logging, trace context, metrics catalog, health output, and no source metadata mutation.

Subfeature 2.12 does not configure a runtime logging backend, metrics backend, distributed tracing backend, error monitoring vendor, alerting, staging infrastructure, production infrastructure, hosting provider, production secrets, live Microsoft Graph access, live Outlook access, live AI provider access, Task records, review queues, Source Record mutations, Outlook mutations, calendar mutations, email sending, database migrations, or deployment.

Current decisions:

- Observability foundation readiness: Go for controlled local and staging-planning use.
- Runtime monitoring backend readiness: Needs Review.
- Incident response readiness: Draft and unvalidated.
- Future staging planning: Conditional Go after user approval.
- Staging deployment readiness: No-Go.
- Production deployment readiness: No-Go.

## Subfeature 2.13: Outlook Calendar Ingestion

Implemented scope:

- Mock-first, read-only Outlook calendar event retrieval through the existing Microsoft Graph Client SDK.
- Explicit timezone-qualified `start` and `end` parameters with a maximum 31-day calendar window.
- Bounded item and page sizes and safe `calendarView` pagination.
- Provider-neutral normalized calendar previews containing event/occurrence identity, subject, start/end, time zones, all-day status, organizer display name, bounded location and web link, event type, series master ID, and last-modified timestamp.
- No attendee lists, organizer address, bodies, HTML, attachments, raw provider payloads, or credential material in the application contract.
- Recurring occurrence identity based on calendar ID, provider occurrence/event ID, and occurrence start.
- Calendar-specific immutable Source Record persistence using `outlook_calendar`, idempotent duplicate detection, and series-master grouping.
- Safe `GET /api/integrations/microsoft/outlook/calendar/events` route with optional explicit persistence.
- Health, integration UI, structured logging, metrics catalog, unit-test, and integration-test coverage.

Subfeature 2.13 does not call live Microsoft Graph in mock mode, use live tenant data, request `Calendars.ReadWrite`, create or update calendar events, create subscriptions or webhooks, return attendee data, create Tasks, call AI providers, run migrations, deploy, or mutate external systems.

The generic Source Record schema supports calendar evidence without a schema change or migration.

## Integration UI Reconciliation and Completion Gate

Repository history defines the remaining UI requirement only as "Integration UI updates" and contains no unmet acceptance criterion beyond accurate integration-state representation. The existing visible UI satisfied the requirement. Reconciliation found one narrow stale status-API description, which was updated without changing provider behavior or page design:

- `/integrations` identifies Microsoft Outlook as not connected, names the required credential variables, shows only `Mail.Read`, `Calendars.Read`, and `offline_access`, and states that email and calendar retrieval are read-only and mock validated.
- `/admin/health` reports Microsoft OAuth configuration, credential storage, token repository, Outlook email retrieval mode, live mailbox availability, Outlook calendar retrieval mode, `Calendars.Read` availability, live calendar availability, and live calendar validation independently.
- The UI states that live tenant validation and production readiness remain blocked, no write access is enabled, and no automatic Task creation occurs.
- `/api/integrations/microsoft/status` now describes the overall Phase 2 state instead of only Subfeature 2.1 and explicitly reports mock-only email/calendar validation, no live validation, no production readiness, no write access, and no automatic Task creation.
- Unit and integration tests verify these representation and security boundaries.

Integration UI reconciliation is complete with a minimal status-representation correction. This conclusion does not mean that live Microsoft access is configured, live validated, or production ready.

The formal completion record is `docs/PHASE_2_COMPLETION_REPORT.md`. Its original closure decision is suspended. Independent-review remediation adds user-scoped Source Record identity and access, concurrency-safe repository creation, real default Graph retry delays, and structured warning redaction. The corrected Source Record constraint has a reviewed artifact that remains NOT EXECUTED; baseline adoption, database execution, and post-migration validation are separate gates. Phase 3, staging work, deployment, release tagging, and live-provider validation remain separately gated.

## Security Rules

- Do not send emails.
- Do not modify calendar events.
- Do not delete messages.
- Do not mark messages as read.
- Do not retrieve full email bodies.
- Persist only immutable source records and metadata annotations.
- Do not run AI task extraction against email previews until a later approved subfeature.
- Do not call real AI providers until live AI provider implementation is explicitly approved.
- Do not place raw provider payloads, OAuth material, authorization headers, encryption keys, or credential metadata in prompt packages.
- Do not persist Task Candidates as Tasks until a later approved subfeature.
- Do not automatically create, update, or merge Tasks during advisory deduplication.
- Do not persist deduplication outcomes until a review queue or persistence boundary is separately approved.
- Do not persist AI Decision Traces until a durable audit repository is separately approved.
- Do not persist audit events until durable audit storage is separately approved.
- Do not deploy from CI/CD validation workflows.
- Do not add staging or production deployment jobs until the relevant deployment readiness blockers are closed and explicitly approved.
- Do not include raw provider payloads, prompt text, mailbox bodies, credentials, OAuth material, authorization headers, encryption keys, access tokens, or refresh tokens in audit events.
- Do not include raw provider payloads, prompt text, mailbox bodies, credentials, OAuth material, authorization headers, encryption keys, access tokens, refresh tokens, database URLs, or client secrets in logs.
- Do not connect a runtime observability backend until a separately approved staging or production monitoring phase.
- Do not allow confidence bands to bypass human review, business validation, source evidence requirements, or future approval workflows.
- Do not expose access tokens or refresh tokens in logs, frontend, browser storage, or API responses.
- Use environment variables only for credentials.
- Persist refresh tokens only after encrypted token storage is implemented.
