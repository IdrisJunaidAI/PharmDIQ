# ADR 0008: Observability and Operations Foundation

## Status

Accepted

## Context

PharmDIQ needs operational visibility before staging work begins, but the project must not connect production monitoring vendors, expose secrets, call live providers, or deploy during Subfeature 2.12.

Observability must support executive decision support in sensitive pharmaceutical and healthcare-adjacent workflows while preserving strict redaction, auditability, and provider isolation.

## Decision

PharmDIQ will introduce a provider-neutral observability domain under `src/domains/observability/` with:

- Safe structured logging contracts.
- Reusable redaction utilities.
- Metrics catalog definitions.
- Trace context helpers.
- Health status integration.
- Operations and incident response documentation.

No runtime monitoring vendor, log shipper, tracing backend, metrics backend, or deployment platform is configured by this decision.

## Consequences

Positive:

- Observability conventions are available before staging.
- Logs, metadata, and errors are redacted before emission.
- Trace context is standardized across request, workflow, source, candidate, and audit IDs.
- Metrics are cataloged before backend selection.
- Health output exposes safe readiness signals only.

Tradeoffs:

- No live operational dashboards exist yet.
- No alerting or vendor integration exists yet.
- Metrics are mostly cataloged rather than collected.
- Incident response and rollback procedures are draft-only until staging validation.

## Security Rules

- Do not log OAuth tokens, API keys, authorization headers, database URLs, encryption keys, mailbox bodies, raw provider payloads, or prompt text.
- Apply the approved string redaction boundary to structured event messages and warning details as well as metadata and errors.
- Do not configure production monitoring vendors in this subfeature.
- Do not use production secrets.
- Do not call live Microsoft Graph, Outlook, AI providers, or external systems.
- Do not deploy.

## Follow-up

Subfeature 2.12 prepares the observability foundation. Future staging work must validate:

- Log collection.
- Metrics backend.
- Error monitoring.
- Alerting.
- Incident response.
- Rollback rehearsal.
- Runtime health checks.
