# PharmDIQ

PharmDIQ is an executive task intelligence platform for pharmaceutical, healthcare, and biotech founders who coordinate multiple companies, teams, vendors, investors, and compliance-sensitive priorities.

This repository starts PharmDIQ as a production-oriented Next.js application with a PostgreSQL data model, auditable task schema, human approval workflow, Microsoft Graph client infrastructure, integration stubs, and a Phase 1 executive dashboard.

## Current Phase

Phase 1 is implemented, with Phase 2 Microsoft Graph infrastructure proceeding through controlled subfeatures:

- Executive dashboard with active workload, risk, meetings, follow-ups, and daily command report preview.
- Manual task entry flow backed by typed validation.
- Task list and task detail screens using the PharmDIQ task schema.
- Daily report screen matching the requested 8:00 AM founder command report format.
- Approval queue, integration connection page, settings page, and audit log page.
- Prisma schema for users, companies, integrations, tasks, task updates, reports, approvals, source records, notification history, and audit logs.
- Service-layer scaffolding for task extraction, deduplication, priority scoring, report generation, and approval guardrails.
- Microsoft OAuth foundation, enterprise credential management, credential lifecycle state machine, and Microsoft Graph Client SDK for future Microsoft 365 integrations.
- Documentation for product requirements, architecture, security, credentials, integrations, database, deployment, and testing.

## Technology Stack

- Next.js App Router
- TypeScript
- Prisma ORM
- PostgreSQL
- Zod validation
- AES-256-GCM credential encryption using Node.js crypto primitives
- OpenAI-compatible task extraction service boundary
- Microsoft Graph Client SDK, Zoom, and Twilio connector scaffolds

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

## Database

PharmDIQ is designed for PostgreSQL. Set `DATABASE_URL` in `.env.local`, then run:

```bash
pnpm db:migrate
```

The UI can render without a database by using demo data, but persistent task storage requires PostgreSQL.

## Verification

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## Health Check

Run the app locally and open `http://localhost:3000/admin/health` for safe internal diagnostics. The backing API is available at `GET /api/health` and reports only safe configured, missing, placeholder, healthy, or unavailable status values.

## Development Governance

PharmDIQ follows a gated SDLC. Each phase must stop after completion for review, testing, security validation, documentation updates, bug fixes, and User Acceptance Testing readiness. Deployment is never automatic and requires an explicit user approval after a deployment readiness report.

## Security Posture

PharmDIQ is designed for least privilege OAuth access, encrypted token storage, audit logging, role based access control, and human approval before any external communication. Phase 2 now includes the enterprise credential management layer and Microsoft Graph Client SDK: AES-256-GCM encryption, provider-agnostic credential repository interfaces, lifecycle statuses, token refresh and revocation placeholders, safe health reporting, relative-path-only Graph requests, typed safe errors, and secret-free logging hooks. Live Outlook ingestion remains blocked until review and approval.

## Project Documentation

- [Changelog](CHANGELOG.md)
- [Product Requirements](docs/PRODUCT_REQUIREMENTS.md)
- [SDLC Governance](docs/SDLC_GOVERNANCE.md)
- [Technical Architecture](docs/TECHNICAL_ARCHITECTURE.md)
- [Security Model](docs/SECURITY_MODEL.md)
- [API Key Setup](docs/API_KEYS_SETUP.md)
- [Microsoft Graph Setup](docs/MICROSOFT_GRAPH_SETUP.md)
- [Phase 2 Outlook Integration](docs/PHASE_2_OUTLOOK_INTEGRATION.md)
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

## Roadmap

Each phase ends with a formal completion report and stops until explicit approval is given to proceed.

1. Phase 2: Microsoft Outlook email and calendar ingestion. Current completed subfeature: 2.3 Microsoft Graph Client SDK. Next controlled subfeature: 2.4 Outlook Email Retrieval.
2. Phase 3: Teams meeting ingestion and action item extraction.
3. Phase 4: Zoom meeting and transcript ingestion.
4. Phase 5: SMS and call log ingestion.
5. Phase 6: AI extraction, deduplication, scoring, and progressive task memory.
6. Phase 7: Scheduled 8:00 AM daily report generation.
7. Phase 8: Approval workflow for draft external actions.
8. Phase 9: Audit hardening, encrypted tokens, monitoring, and production deployment.
9. Phase 10: Multi-company founder support.
