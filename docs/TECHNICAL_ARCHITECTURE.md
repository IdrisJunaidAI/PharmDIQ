# PharmDIQ Technical Architecture

## Application Layers

PharmDIQ uses a modular Next.js architecture:

- Frontend: App Router pages and server components for dashboard, task register, reports, approvals, integrations, audit log, and settings.
- API layer: Route handlers for task capture, task lookup, daily report generation, approval queue, scheduled report execution, health diagnostics, and Outlook email previews.
- Domain layer: Lightweight `src/domains/` boundaries for credentials, integrations, source records, tasks, reports, approvals, audit, and health.
- Data layer: Prisma ORM with PostgreSQL.
- AI layer: Structured task extraction service that validates JSON output before saving.
- Integration layer: Microsoft Graph Client SDK, Outlook email retrieval service, plus Zoom and Twilio scaffolds.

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
- Microsoft Graph transport client with credential repository lookup, safe relative paths, retry and throttling policy, pagination helper, typed safe errors, and token refresh placeholder boundary.
- Outlook email retrieval service that normalizes selected `/me/messages` metadata into safe `outlook_email` previews without source persistence or task extraction.
- Task ingestion service.
- Task extraction engine.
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
- `integrations`: provider-aware OAuth helpers, Microsoft Graph Client SDK, Outlook email retrieval, and connector boundaries.
- `source-records`: future source persistence and provider payload normalization.
- `tasks`: task validation, extraction boundary, deduplication, priority scoring, and task persistence.
- `reports`: report generation and future scheduled report workflows.
- `approvals`: human approval workflows and external action guardrails.
- `audit`: future durable audit trails and compliance evidence sinks.
- `health`: safe readiness and diagnostic reporting.

Existing implementation modules remain in `src/lib/` and are re-exported through domain index files where safe. Future subfeatures should add to the matching domain boundary first and move existing implementation files only through small, reviewed refactors.

## Data Flow

1. Outlook email previews can be retrieved in mock mode or future live mode without persistence.
2. Source record persistence is a future controlled subfeature.
3. Source record is captured from an integration or manual entry.
4. Source payload is normalized into text plus metadata.
5. AI extraction returns structured JSON.
6. Zod validates the JSON task draft.
7. Deduplication checks source references and semantic overlap.
8. New or updated task is persisted.
9. Audit log records the change.
10. Priority score ranks task in the executive dashboard.
11. Daily report generator summarizes active priorities at 8:00 AM local time.

## Human Approval Boundary

External actions are modeled as approval records. Delivery services must call `assertHumanApprovalBeforeExternalAction` before sending anything outside PharmDIQ.

## Runtime Environments

- Local development: `.env.local`, local PostgreSQL, `pnpm dev`.
- Preview: hosted PostgreSQL and platform secrets.
- Production: managed PostgreSQL, encrypted token storage, scheduled cron, observability, and enforced RBAC.
