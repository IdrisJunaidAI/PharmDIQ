# Observability Plan

## Purpose

This plan defines PharmDIQ's safe observability foundation before any staging environment work begins. Observability must help operators monitor, debug, validate, and operate the system without exposing secrets, mailbox contents, raw provider payloads, prompt text, or sensitive operational data.

No deployment occurred during this subfeature.

Production readiness remains No-Go.

## Current Observability State

Implemented:

- Safe health API at `/api/health`.
- Admin health dashboard at `/admin/health`.
- GitHub Actions CI validation.
- Quality Dashboard.
- In-memory audit framework for safe workflow evidence.
- Correlation and request ID conventions in tests.
- Safe structured logging contract.
- Redaction utility.
- Metrics catalog.
- Trace context helpers.
- Operations runbook.
- Incident response draft.
- Phase 4.6 Zoom health, safe retrieval/persistence audit outcomes, and status/count-only metrics.

Not implemented:

- Runtime log shipping.
- Metrics backend.
- Distributed tracing backend.
- Error monitoring vendor.
- Performance monitoring.
- Production alerting.
- Production incident response validation.

## Logging Strategy

Structured logs use a controlled event shape:

- timestamp
- level
- message
- component
- operation
- requestId
- correlationId
- workflowId
- sourceRecordId
- taskCandidateId
- auditEventId
- status
- durationMs
- metadata
- warnings
- errors

The logger redacts secret-shaped event messages, warning details, metadata, and error messages before emitting to an injected sink. No external logging backend is configured.

## Metrics Strategy

The operational metrics catalog is defined in code and mirrored in `docs/MONITORING_METRICS_CATALOG.md`.

Current metrics are documented or locally available only. No Prometheus, Datadog, Sentry, Azure Monitor, OpenTelemetry collector, or other vendor backend is configured.

## Tracing Strategy

Trace context uses:

- requestId
- correlationId
- workflowId
- sourceRecordId
- taskCandidateId
- auditEventId

`requestId` and `correlationId` are the primary trace anchors. Additional IDs link source evidence, AI task candidates, audit events, and advisory results.

## Health Check Strategy

The health API reports safe component statuses only. It does not expose secrets, raw logs, mailbox contents, prompt text, provider payloads, or tokens.

New observability statuses include:

- Structured Logging
- Redaction Utility
- Metrics Catalog
- Trace Context
- Operations Runbooks
- Incident Response Readiness
- Observability Readiness
- Zoom mock readiness, read-only permission readiness, download-security readiness, provider validation, migration dependency, and production blocking.

## Audit Relationship

Audit events remain separate from logs. Audit events describe workflow decisions and evidence. Logs describe operational behavior. Both must remain secret-safe and payload-safe.

Durable audit persistence remains future work.

Zoom audit events remain in memory and contain only safe status/count metadata. Zoom metrics omit transcript content, meeting topics, host/account identifiers, UUIDs, URLs, redirects, tokens, prompts, and provider payloads.

## CI Relationship

CI validates build quality and test safety. CI is part of operational visibility, but it is not runtime monitoring and does not replace staging or production observability.

CI does not deploy, call live providers, require production secrets, or mutate external systems.

## Quality Dashboard Relationship

The Quality Dashboard summarizes validation status, readiness posture, and remaining blockers. It is not a live monitoring dashboard.

## Security and Redaction Strategy

The redaction utility blocks common sensitive keys and values, including:

- authorization headers
- access tokens
- refresh tokens
- API keys
- client secrets
- passwords
- database URLs
- encryption keys
- mailbox bodies
- raw Microsoft Graph payloads
- raw AI provider payloads
- prompt text fields

## Known Gaps

- No staging environment.
- No production environment.
- No live provider monitoring.
- No runtime metrics backend.
- No log aggregation.
- No distributed tracing.
- No error monitoring.
- No performance baseline.
- No incident response validation.
- No rollback validation.

## Future Staging Monitoring Requirements

Before staging deployment:

- Select a logging backend or platform log strategy.
- Configure safe structured log collection.
- Configure health probes.
- Define staging alert thresholds.
- Add staging smoke tests.
- Validate rollback runbook.
- Confirm no production secrets are used.

## Future Production Monitoring Requirements

Before production deployment:

- Complete staging validation.
- Configure production-safe log retention.
- Configure metrics and alerting.
- Configure error monitoring.
- Validate incident response.
- Validate backup and restore.
- Validate rollback.
- Complete production RBAC hardening.

## No-Go Statement

Production deployment remains No-Go.

Staging deployment remains No-Go.

Future staging planning remains Conditional Go.
