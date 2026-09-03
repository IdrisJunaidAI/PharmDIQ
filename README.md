# PharmDIQ

PharmDIQ is an executive task intelligence platform for pharmaceutical, healthcare, and biotech founders who coordinate multiple companies, teams, vendors, investors, and compliance-sensitive priorities.

This repository starts PharmDIQ as a production-oriented Next.js application with a PostgreSQL data model, auditable task schema, immutable source record persistence, human approval workflow, domain-oriented architecture boundaries, provider-agnostic AI Gateway, Prompt Builder, AI Task Candidate Extraction, Confidence and Explainability, advisory Task Deduplication, Audit Logging Framework foundations, mock-first Integration Testing and End to End Workflow Testing, GitHub Actions CI validation, Deployment Readiness Review documentation, Observability and Operations Foundation, Microsoft Graph client infrastructure, Outlook email preview retrieval, bounded Outlook calendar event retrieval, integration stubs, and a Phase 1 executive dashboard.

## Current Phase

Phase 1, the Phase 2 Microsoft Graph Outlook foundation, the Phase 3 Teams mock-first foundation, and the Phase 4 Zoom mock-first foundation are released in `v0.12.0`, `v0.13.0`, and `v0.14.0`, respectively. Phase 5 Twilio SMS and call-log ingestion is complete on `feature/phase-5-twilio` and awaiting review. Phase 5 remains mock-first and advisory: no live provider call, live webhook ingress, live database validation, migration execution, deployment, or staging validation has occurred:

- Executive dashboard with active workload, risk, meetings, follow-ups, and daily command report preview.
- Manual task entry flow backed by typed validation.
- Task list and task detail screens using the PharmDIQ task schema.
- Daily report screen matching the requested 8:00 AM founder command report format.
- Approval queue, integration connection page, settings page, and audit log page.
- Prisma schema for users, companies, integrations, tasks, task updates, reports, approvals, source records, notification history, and audit logs.
- Lightweight domain boundaries under `src/domains/` for AI, credentials, integrations, source records, tasks, reports, approvals, audit, and health.
- Provider-agnostic AI Gateway with deterministic mock provider, live-provider placeholders, prompt builder framework, in-memory Task Candidate Extraction, Confidence and Explainability Engine, advisory Task Deduplication Engine, Audit Logging Framework, mock-first Integration Testing Framework, End to End Workflow Testing harness, safe typed errors, and health diagnostics.
- Provider-agnostic source record repository and persistence service for normalized Outlook email previews.
- User-scoped Source Record reads, conversation lookup, duplicate identity, metadata ownership, and atomic idempotent creation for email and calendar evidence.
- Service-layer scaffolding for task extraction, deduplication, priority scoring, report generation, and approval guardrails.
- Microsoft OAuth foundation, enterprise credential management, credential lifecycle state machine, Microsoft Graph Client SDK, and mock-first Outlook email preview retrieval for future Microsoft 365 workflows.
- Mock-first, read-only Outlook calendarView retrieval with an explicit 31-day maximum window, bounded pagination, normalized event previews, recurring-occurrence identity, calendar-specific immutable Source Record persistence, safe API validation, health visibility, and accurate integration UI status.
- Deployment Readiness Review, risk register, environment variable inventory, rollback plan draft, and staging readiness checklist.
- Observability domain with structured logging, redaction, metrics catalog, trace context helpers, operations runbook, incident response plan, and safe health statuses.
- Bounded asynchronous Microsoft Graph retry delays and redaction of structured log messages, warnings, metadata, and errors.
- Mock-first Microsoft Teams meeting/transcript intelligence path with owner-scoped immutable evidence, advisory action candidates, health/audit/observability status, and end-to-end negative-path verification; no automatic Task creation or external mutation.
- Phase 4 Zoom scope lock covering mock-first meeting/recording/transcript evidence, normalized bounded Source Records, advisory extraction, and the provider-download URL SSRF boundary; no live Zoom consent or downloader is enabled.
- Mock-first Zoom meeting and transcript Source Record persistence with owner-scoped identities, atomic idempotency, immutable bounded evidence, and no raw transcript/media retention.
- Mock-first Zoom advisory action-item extraction using the provider-neutral AI Gateway, bounded prompts, evidence provenance, confidence/explainability, owner-scoped deduplication, and no automatic Task creation.
- Zoom health, audit, observability, and integration UI now represent mock readiness, read-only permissions, download-security policy, migration dependency, provider validation, and production blockers without exposing sensitive data.
- Phase 4 mock end-to-end verification and completion evidence are recorded in `docs/PHASE_4_COMPLETION_REPORT.md`; Phase 4 was merged to `main` and released as `v0.14.0`.
- Phase 5 SMS and call-log scope, provider boundary, security constraints, and implementation sequence are recorded in `docs/PHASE_5_SMS_CALL_SCOPE_LOCK.md`; Phase 5.1 through 5.7 are complete and mock validated.
- The Twilio dependency and credential boundary is fixed by `docs/ADR/0009-twilio-webhook-validation-and-credential-boundary.md`: webhook authenticity requires the Account Auth Token, retrieval uses a separate read-only API Key, and the signed URL always comes from server configuration.
- Phase 5 mock end-to-end verification and completion evidence are recorded in `docs/PHASE_5_COMPLETION_REPORT.md`; live Twilio credentials, live webhook ingress, durable replay storage, migration execution, staging, deployment, and any Phase 5 release tag remain separately gated.
- Documentation for product requirements, architecture, security, credentials, integrations, database, deployment, and testing.
- Phase 3 scope lock and completion evidence in `docs/PHASE_3_TEAMS_SCOPE_LOCK.md` and `docs/PHASE_3_COMPLETION_REPORT.md`.

## Technology Stack

- Next.js App Router
- TypeScript
- Prisma ORM
- PostgreSQL
- Zod validation
- AES-256-GCM credential encryption using Node.js crypto primitives
- Provider-agnostic AI Gateway with deterministic mock provider
- Safe Prompt Builder Framework for reusable, versioned, redacted prompt packages
- In-memory AI Task Candidate Extraction from immutable source records
- Confidence and Explainability Engine for advisory Task Candidates
- Deterministic advisory Task Deduplication Engine
- Provider-agnostic in-memory Audit Logging Framework
- Mock-first Phase 2 Integration Testing Framework
- Mock-first End to End Workflow Testing harness
- GitHub Actions CI validation pipeline
- Safe Observability and Operations Foundation
- Microsoft Graph Client SDK, Outlook email retrieval service, Zoom, and Twilio connector scaffolds

## Local Setup

Use the bundled or system Node.js runtime, then install dependencies:

```bash
pnpm install
pnpm db:generate
```

Create local environment variables from the placeholder file:

```bash
cp .env.example .env.local
```

Add real values only in `.env.local` or your deployment secret manager. Never commit secrets.

Run the development server:

```bash
pnpm dev
```

Open `http://localhost:3000`.

Outlook email preview retrieval defaults to safe mock mode:

```bash
OUTLOOK_EMAIL_RETRIEVAL_MODE=mock
```

Live Outlook retrieval is opt-in and requires encrypted Microsoft credentials plus `MICROSOFT_GRAPH_PROVIDER_ACCOUNT_ID`.

AI Gateway behavior defaults to deterministic mock mode and does not require AI provider API keys:

```bash
AI_GATEWAY_PROVIDER=mock
```

## Database

PharmDIQ is designed for PostgreSQL. Set `DATABASE_URL` in `.env.local`, then run:

```bash
pnpm db:migrate
```

The UI can render without a database by using demo data, but persistent task storage requires PostgreSQL.

## Verification

```bash
pnpm prisma generate
pnpm typecheck
pnpm lint
pnpm test
pnpm build
git diff --check
```

## CI/CD Validation

Subfeature 2.10 adds GitHub Actions continuous integration validation at `.github/workflows/ci.yml`. The workflow runs on pull requests, pushes to `main`, and pushes to `feature/phase-2-microsoft-graph`.

The workflow runs:

- `pnpm prisma generate`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm test`
- `pnpm build`
- `git diff --check`

Node.js and pnpm versions were not pinned in the repository before this subfeature, so CI uses documented stable defaults: Node.js `24` and pnpm `11.7.0`. CI sets only `CI=true` and `NEXT_TELEMETRY_DISABLED=1`. No GitHub repository secrets, production database URLs, live Microsoft Graph credentials, live Outlook access, live AI provider keys, staging environment, production environment, or deployment job are configured.

## Deployment Readiness

Subfeature 2.11 adds a formal Deployment Readiness Review. The review concludes:

- Local development readiness: Go.
- CI validation readiness: Go.
- Future staging planning: Conditional Go.
- Staging deployment: No-Go until staging infrastructure, secrets, database, monitoring, rollback validation, and approval gates are complete.
- Production deployment: No-Go.
- Live Microsoft Graph, Outlook, and AI provider readiness: Needs Review.
- Client UAT readiness: No-Go.

No deployment occurred.

## Observability and Operations

Subfeature 2.12 adds a safe observability foundation:

- Structured logging contract.
- Secret and payload redaction utility.
- Metrics catalog.
- Trace context helpers.
- Health statuses for observability readiness.
- Operations runbook.
- Incident response plan.
- Traceability guide.

No monitoring vendor, metrics backend, log shipper, tracing backend, staging infrastructure, production infrastructure, or deployment was configured.

## Health Check

Run the app locally and open `http://localhost:3000/admin/health` for safe internal diagnostics. The backing API is available at `GET /api/health` and reports only safe configured, missing, placeholder, mock, mocked, healthy, or unavailable status values.

## Outlook Email Preview API

`GET /api/integrations/microsoft/outlook/emails` returns safe normalized Outlook email previews. It supports `limit` and `pageSize` query parameters, defaults to mock mode for local development, and does not persist source records, retrieve full email bodies, modify mailbox state, or perform AI task extraction.

## Outlook Calendar Preview API

`GET /api/integrations/microsoft/outlook/calendar/events` returns safe normalized Outlook calendar event previews. It requires explicit timezone-qualified `start` and `end` timestamps, limits each window to 31 days, bounds pagination, defaults to mock mode, and supports explicit `persist=true` through the calendar-specific Source Record adapter. It never returns attendee lists or event bodies, modifies events, calls live providers in mock mode, or creates Tasks.

## Source Record Persistence

Normalized Outlook email previews can be persisted through the source-record domain as immutable `SourceRecord` rows. Duplicate detection runs before insert, duplicate records are not created, and metadata-only updates are used for duplicate annotations. AI task extraction and advisory task deduplication run only through controlled task-domain subfeatures; Task record persistence remains blocked until separately approved.

## AI Gateway

The AI Gateway lives under `src/domains/ai/` and provides provider-agnostic methods for structured output, summaries, and classification. Subfeature 2.6.1 enables deterministic mock behavior only; OpenAI, Azure OpenAI, Anthropic, Gemini, and local model providers are placeholders and cannot make live calls.

The Prompt Builder Framework prepares safe, reusable, versioned prompt packages for future AI workflows. It redacts sensitive metadata, rejects raw provider payloads, tracks source record IDs, and propagates correlation IDs.

The AI Task Candidate Extraction Engine analyzes immutable source records and produces structured in-memory Task Candidates for human review. It uses the Prompt Builder Framework and AI Gateway abstraction, defaults to `MockAIProvider`, and does not create Task records, perform task deduplication, mutate Outlook, send email, update calendars, or deploy.

The Confidence and Explainability Engine normalizes confidence scores, assigns confidence bands, applies business validation rules, flags human review needs, and prepares in-memory AI Decision Traces for future audit. It does not persist traces, create Task records, deduplicate tasks, mutate external systems, or deploy.

The Task Deduplication Engine compares Task Candidates against task-like records, candidate batches, source record IDs, conversation IDs, message IDs, titles, next actions, owners, requestors, companies, business units, due dates, risk, context, dependencies, and stakeholders. It returns advisory in-memory outcomes only and does not create, update, merge, or persist Task records.

## Audit Logging Framework

The Audit Logging Framework lives under `src/domains/audit/` and provides strongly typed audit events, a fluent audit builder, secret-safe validation, and an in-memory audit service for AI and workflow traceability. It supports Task Candidate, confidence, explainability, deduplication, human review, prompt, AI Gateway, mock provider, validation, and health events without database persistence or review queues.

## Integration Testing Framework

The Integration Testing Framework lives under `src/domains/tests/integration/` and verifies Phase 2 domain boundaries with deterministic fixtures, mock providers, in-memory repositories, and safe placeholders. It covers Source Record to AI flow, Task Intelligence, Deduplication to Audit, Health API and dashboard readiness, security boundaries, and error propagation. It does not require Microsoft tenant access, AI provider keys, live Outlook access, production credentials, or production database access.

## End to End Workflow Testing

The End to End Workflow Testing harness lives under `src/domains/tests/e2e/` and validates the full advisory executive intelligence workflow from synthetic Outlook-style source evidence through prompt building, mock AI Gateway response handling, Task Candidate Extraction, Confidence and Explainability, advisory Deduplication, Audit Logging, human review routing, traceability, and health visibility.

The harness is mock-only and does not create Task records, persist review queues, mutate Source Records, call live Microsoft Graph, call live AI providers, modify Outlook, modify calendars, send email, use production credentials, or deploy.

## Development Governance

PharmDIQ follows a gated SDLC. Each phase must stop after completion for review, testing, security validation, documentation updates, bug fixes, and User Acceptance Testing readiness. Deployment is never automatic and requires an explicit user approval after a deployment readiness report.

The authoritative engineering governance baseline is maintained in the [Project Constitution](docs/PROJECT_CONSTITUTION.md).

Architecture decisions are indexed in the [ADR Index and Architecture Catalog](docs/ADR/README.md).

Repository quality status is summarized in the [Quality Dashboard](docs/QUALITY_DASHBOARD.md).

## Security Posture

PharmDIQ is designed for least privilege OAuth access, encrypted token storage, audit logging, role based access control, and human approval before any external communication. Phase 2 now includes the enterprise credential management layer, Microsoft Graph Client SDK, Outlook email preview retrieval, source record persistence, and AI Gateway foundation: AES-256-GCM encryption, provider-agnostic credential repository interfaces, lifecycle statuses, token refresh and revocation placeholders, safe health reporting, relative-path-only Graph requests, typed safe errors, secret-free logging hooks, metadata-only email normalization, mock-first local, integration, and end-to-end workflow testing, immutable source records, duplicate detection, deterministic mock AI behavior, unavailable live AI provider placeholders, prompt package sanitization, in-memory Task Candidate Extraction, Confidence and Explainability evaluation, business rule validation, in-memory AI Decision Traces, advisory Task Deduplication outcomes, and in-memory Audit Logging Framework events. Task creation, Task updates, automatic candidate merges, trace persistence, deduplication outcome persistence, durable audit persistence, review queues, live provider calls, and external system mutation remain blocked until review and approval.

## Project Documentation

- [Changelog](CHANGELOG.md)
- [Project Constitution](docs/PROJECT_CONSTITUTION.md)
- [Product Requirements](docs/PRODUCT_REQUIREMENTS.md)
- [SDLC Governance](docs/SDLC_GOVERNANCE.md)
- [Technical Architecture](docs/TECHNICAL_ARCHITECTURE.md)
- [Quality Dashboard](docs/QUALITY_DASHBOARD.md)
- [Deployment Readiness Report](docs/DEPLOYMENT_READINESS_REPORT.md)
- [Risk Register](docs/RISK_REGISTER.md)
- [Environment Variable Inventory](docs/ENVIRONMENT_VARIABLES.md)
- [Rollback Plan](docs/ROLLBACK_PLAN.md)
- [Staging Readiness Checklist](docs/STAGING_READINESS_CHECKLIST.md)
- [Observability Plan](docs/OBSERVABILITY_PLAN.md)
- [Operations Runbook](docs/OPERATIONS_RUNBOOK.md)
- [Incident Response Plan](docs/INCIDENT_RESPONSE_PLAN.md)
- [Monitoring Metrics Catalog](docs/MONITORING_METRICS_CATALOG.md)
- [Traceability Guide](docs/TRACEABILITY_GUIDE.md)
- [ADR Index and Architecture Catalog](docs/ADR/README.md)
- [Domain Model](docs/DOMAIN_MODEL.md)
- [Security Model](docs/SECURITY_MODEL.md)
- [API Key Setup](docs/API_KEYS_SETUP.md)
- [Microsoft Graph Setup](docs/MICROSOFT_GRAPH_SETUP.md)
- [Phase 2 Outlook Integration](docs/PHASE_2_OUTLOOK_INTEGRATION.md)
- [Phase 2 Completion Report](docs/PHASE_2_COMPLETION_REPORT.md)
- [Phase 3 Teams Scope Lock](docs/PHASE_3_TEAMS_SCOPE_LOCK.md)
- [Phase 3 Completion Report](docs/PHASE_3_COMPLETION_REPORT.md)
- [Phase 4 Zoom Scope Lock](docs/PHASE_4_ZOOM_SCOPE_LOCK.md)
- [Phase 4 Completion Report](docs/PHASE_4_COMPLETION_REPORT.md)
- [Phase 5 SMS and Call-Log Scope Lock](docs/PHASE_5_SMS_CALL_SCOPE_LOCK.md)
- [Phase 5 Completion Report](docs/PHASE_5_COMPLETION_REPORT.md)
- [Zoom Setup](docs/ZOOM_SETUP.md)
- [SMS Setup](docs/SMS_SETUP.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Deployment Plan](docs/DEPLOYMENT_PLAN.md)
- [Testing Plan](docs/TESTING_PLAN.md)
- [Sequence Diagrams](docs/SEQUENCE_DIAGRAMS.md)
- [ADR 0001 System Architecture](docs/ADR/0001-system-architecture.md)
- [ADR 0002 Authentication Strategy](docs/ADR/0002-authentication-strategy.md)
- [ADR 0003 Token Storage Strategy](docs/ADR/0003-token-storage-strategy.md)
- [ADR 0004 Integration Architecture](docs/ADR/0004-integration-architecture.md)
- [ADR 0005 AI Gateway Architecture](docs/ADR/0005-ai-gateway-architecture.md)
- [ADR 0006 Task Deduplication Architecture](docs/ADR/0006-task-deduplication-architecture.md)
- [ADR 0007 Audit Logging Framework](docs/ADR/0007-audit-logging-framework.md)
- [ADR 0008 Observability and Operations Foundation](docs/ADR/0008-observability-and-operations-foundation.md)

## Roadmap

Each phase ends with a formal completion report and stops until explicit approval is given to proceed.

1. Phase 2: Microsoft Outlook email and calendar ingestion. Released as `v0.12.0`.
2. Phase 3: Teams meeting ingestion and action item extraction.
3. Phase 4: Zoom meeting and transcript ingestion.
4. Phase 5: SMS and call log ingestion.
5. Phase 6: AI extraction, deduplication, scoring, and progressive task memory.
6. Phase 7: Scheduled 8:00 AM daily report generation.
7. Phase 8: Approval workflow for draft external actions.
8. Phase 9: Audit hardening, encrypted tokens, monitoring, and production deployment.
9. Phase 10: Multi-company founder support.

Staging planning is an engineering and release-readiness gate, not a numbered product phase. It may be authorized after Phase 2 closure without renumbering the product roadmap.
