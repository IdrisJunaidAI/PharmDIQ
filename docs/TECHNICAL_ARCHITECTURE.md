# PharmDIQ Technical Architecture

## Application Layers

PharmDIQ uses a modular Next.js architecture:

- Frontend: App Router pages and server components for dashboard, task register, reports, approvals, integrations, audit log, and settings.
- API layer: Route handlers for task capture, task lookup, daily report generation, approval queue, and scheduled report execution.
- Domain layer: Typed services for task validation, deduplication, priority scoring, report generation, approval gates, and integration boundaries.
- Data layer: Prisma ORM with PostgreSQL.
- AI layer: Structured task extraction service that validates JSON output before saving.
- Integration layer: Microsoft Graph Client SDK plus Zoom and Twilio scaffolds.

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
- Task ingestion service.
- Task extraction engine.
- Task deduplication engine.
- Task memory store.
- Priority scoring engine.
- Daily report generator.
- Notification service boundary.
- Approval workflow engine.
- Audit logging service.

## Data Flow

1. Source record is captured from an integration or manual entry.
2. Source payload is normalized into text plus metadata.
3. AI extraction returns structured JSON.
4. Zod validates the JSON task draft.
5. Deduplication checks source references and semantic overlap.
6. New or updated task is persisted.
7. Audit log records the change.
8. Priority score ranks task in the executive dashboard.
9. Daily report generator summarizes active priorities at 8:00 AM local time.

## Human Approval Boundary

External actions are modeled as approval records. Delivery services must call `assertHumanApprovalBeforeExternalAction` before sending anything outside PharmDIQ.

## Runtime Environments

- Local development: `.env.local`, local PostgreSQL, `pnpm dev`.
- Preview: hosted PostgreSQL and platform secrets.
- Production: managed PostgreSQL, encrypted token storage, scheduled cron, observability, and enforced RBAC.
