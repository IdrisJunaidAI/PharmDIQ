# ADR 0001: System Architecture

## Context

PharmDIQ is an executive task intelligence platform that must safely ingest and reason over sensitive pharmaceutical, healthcare, investor, vendor, and executive communications. Future integrations will include Microsoft Graph, Google Workspace, Slack, Zoom, Twilio, Salesforce, Jira, ServiceNow, and other enterprise providers.

## Decision

PharmDIQ uses a layered architecture:

- Presentation layer: Next.js App Router pages and dashboards.
- API layer: server-side route handlers that expose only safe responses.
- Domain layer: task intelligence, reports, approval workflows, health checks, and credential lifecycle services.
- Integration layer: provider-specific OAuth and connector code.
- Credential layer: provider-agnostic encrypted credential storage and lifecycle management.
- Data layer: Prisma and PostgreSQL.
- Audit layer: reusable security event interfaces and future persistent audit sinks.

Service boundaries keep provider tokens, encryption keys, source payloads, task intelligence, and dashboard responses separate.

Subfeature 2.4.1 introduces lightweight domain boundaries under `src/domains/`. These directories expose stable index files for credentials, integrations, source records, tasks, reports, approvals, audit, and health without moving existing implementation files. The goal is to make ownership boundaries clear before larger enterprise SaaS features are added.

Subfeature 2.5 adds source record persistence as the durable bridge between provider integrations and future AI task intelligence. Source records are immutable communication history; duplicate detection happens before insert, and metadata-only updates are allowed for operational annotations.

## Alternatives Considered

- Store provider tokens directly in each integration connector. Rejected because it duplicates security-sensitive code and makes future providers harder to govern.
- Store provider credentials in browser session state. Rejected because browser storage is not acceptable for enterprise OAuth tokens.
- Build Microsoft-only token storage. Rejected because the platform needs reusable enterprise integration infrastructure.

## Consequences

- Future integrations can reuse a common credential repository and encryption service.
- Health endpoints can report readiness without exposing secrets.
- Provider connectors can focus on provider APIs rather than credential lifecycle.
- Database migrations are required before persistent credential storage can be used in live ingestion.
- Future subfeatures have a clearer bounded-context home while existing imports remain stable.
- Provider payloads can be persisted safely before AI task extraction is introduced.

## Future Considerations

- Add RBAC and authentication middleware for admin routes.
- Move audit placeholders to durable audit logs.
- Add background jobs for token refresh, revocation checks, and key rotation.
- Add AI task candidate extraction from persisted source records after review approval.
- Move implementation files from `src/lib/` into domain-owned folders only through small, reviewed refactors.
