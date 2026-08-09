# ADR 0001: System Architecture

## Context

PharmDIQ is an executive task intelligence platform that must safely ingest and reason over sensitive pharmaceutical, healthcare, investor, vendor, and executive communications. Future integrations will include Microsoft Graph, Google Workspace, Slack, Zoom, Twilio, Salesforce, Jira, ServiceNow, and other enterprise providers.

## Decision

PharmDIQ uses a layered architecture:

- Presentation layer: Next.js App Router pages and dashboards.
- API layer: server-side route handlers that expose only safe responses.
- Domain layer: AI Gateway, task intelligence, reports, approval workflows, health checks, and credential lifecycle services.
- Integration layer: provider-specific OAuth and connector code.
- Credential layer: provider-agnostic encrypted credential storage and lifecycle management.
- Data layer: Prisma and PostgreSQL.
- Audit layer: reusable security event interfaces and future persistent audit sinks.
- AI layer: provider-agnostic AI Gateway with deterministic mock provider and unavailable live-provider placeholders.

Service boundaries keep provider tokens, encryption keys, source payloads, task intelligence, and dashboard responses separate.

Subfeature 2.4.1 introduces lightweight domain boundaries under `src/domains/`. These directories expose stable index files for AI, credentials, integrations, source records, tasks, reports, approvals, audit, and health without moving existing implementation files. The goal is to make ownership boundaries clear before larger enterprise SaaS features are added.

Subfeature 2.5 adds source record persistence as the durable bridge between provider integrations and future AI task intelligence. Source records are immutable communication history; duplicate detection happens before insert, and metadata-only updates are allowed for operational annotations.

Subfeature 2.6.1 adds the provider-agnostic AI Gateway as the controlled boundary between PharmDIQ business logic and future AI providers. Only the deterministic mock provider is functional; live providers are placeholders until separately approved.

Subfeature 2.6.4 adds Confidence and Explainability services for advisory Task Candidates. These services normalize confidence, apply business rules, flag human review needs, and prepare in-memory AI Decision Traces without creating Task records or mutating external systems.

Subfeature 2.8 adds the provider-agnostic Audit Logging Framework. The framework creates, validates, and accepts in-memory audit events for AI and workflow decisions without durable persistence, Task mutation, Source Record mutation, or external system changes.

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
- Future AI workflows can depend on one gateway contract instead of provider SDKs.
- Local and automated validation can exercise AI-shaped behavior without live AI calls or API keys.
- Advisory Task Candidates can be evaluated for confidence, rationale, warnings, and human review before Task persistence or deduplication is introduced.
- AI and workflow decisions can produce validated audit events before durable audit storage or review queues are introduced.

## Future Considerations

- Add RBAC and authentication middleware for admin routes.
- Move in-memory audit events to durable audit logs after persistence, retention, monitoring, and access controls are approved.
- Add background jobs for token refresh, revocation checks, and key rotation.
- Add integration testing and later Task persistence after review approval.
- Move implementation files from `src/lib/` into domain-owned folders only through small, reviewed refactors.
