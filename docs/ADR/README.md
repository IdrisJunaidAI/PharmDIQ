# Architecture Decision Records

This index is the authoritative entry point for PharmDIQ Architecture Decision Records (ADRs). It summarizes the architectural evolution of the repository, the current decision status of each ADR, domain ownership, dependency direction, and the expected format for future ADRs.

Detailed implementation history remains in `docs/DEVELOPMENT_LOG.md`. Release-oriented history remains in `CHANGELOG.md`.

## ADR Catalog

| ADR Number | Title | Status | Phase | Date | Related Subfeature | Short Summary |
| --- | --- | --- | --- | --- | --- | --- |
| 0001 | [System Architecture](0001-system-architecture.md) | Accepted | Foundation / Phase 2 | 2026-06-28 | Foundation, Domain Structure, AI Gateway, Audit Logging | Defines the layered architecture, domain boundaries, provider separation, data layer, audit layer, and AI layer. |
| 0002 | [Authentication Strategy](0002-authentication-strategy.md) | Accepted | Phase 2 | 2026-06-28 | Microsoft OAuth Setup | Establishes OAuth, least-privilege scopes, server-side credential exchange, and blocked write scopes. |
| 0003 | [Token Storage Strategy](0003-token-storage-strategy.md) | Accepted | Phase 2 | 2026-06-28 | Enterprise Credential Layer | Defines encrypted provider token storage, key requirements, and no-token-exposure rules. |
| 0004 | [Integration Architecture](0004-integration-architecture.md) | Accepted | Phase 2 | 2026-06-28 | Microsoft Graph SDK, Outlook Email and Calendar Retrieval, Source Records | Establishes provider-aware integration boundaries, shared credential use, Microsoft Graph transport, separate email/calendar normalization, and source-record separation. |
| 0005 | [AI Gateway Architecture](0005-ai-gateway-architecture.md) | Accepted | Phase 2 | 2026-06-29 | AI Gateway, Prompt Builder, Task Candidate Extraction | Establishes provider-agnostic AI access, mock-only local behavior, prompt preparation, candidate extraction, confidence, deduplication, and audit traceability boundaries. |
| 0006 | [Task Deduplication Architecture](0006-task-deduplication-architecture.md) | Accepted | Phase 2 | 2026-06-29 | Task Deduplication | Defines deterministic advisory deduplication, similarity signals, human review rules, and no-persistence/no-mutation boundaries. |
| 0007 | [Audit Logging Framework](0007-audit-logging-framework.md) | Accepted | Phase 2 | 2026-06-29 | Audit Logging | Defines provider-agnostic audit events, traceability, validation, in-memory audit acceptance, and future durable persistence boundaries. |
| 0008 | [Observability and Operations Foundation](0008-observability-and-operations-foundation.md) | Accepted | Phase 2 | 2026-07-11 | Observability and Operations Foundation | Defines safe structured logging, redaction, trace context, metrics catalog, health readiness, runbooks, incident response planning, and no-backend/no-deployment boundaries. |
| 0009 | [Twilio Webhook Validation and Credential Boundary](0009-twilio-webhook-validation-and-credential-boundary.md) | Proposed | Phase 5 | 2026-09-03 | 5.3 Signed Webhook Authenticity and Replay Boundary | Adopts the official Twilio validation helpers behind a narrow injected port, restricts the SDK import surface, rejects header-derived webhook URLs, and splits Auth Token webhook validation from API Key retrieval credentials. |

## ADR Status Definitions

- `Accepted`: Approved as the current architectural direction and active guidance for implementation.
- `Proposed`: Draft decision under review. It should not be treated as final until accepted.
- `Deprecated`: No longer recommended for new work, but may still describe existing legacy behavior.
- `Superseded`: Replaced by a newer ADR. The superseding ADR should be referenced clearly.
- `Experimental`: Allowed for controlled exploration, prototype work, or limited validation only.
- `Archived`: Historical record retained for context. It is no longer active guidance.

## Architecture Timeline

```text
Foundation
  ↓
Microsoft OAuth
  ↓
Credential Management
  ↓
Credential State Machine
  ↓
Microsoft Graph SDK
  ↓
Outlook Retrieval
  ↓
Source Record Persistence
  ↓
Domain Driven Structure
  ↓
Project Constitution
  ↓
AI Gateway
  ↓
Prompt Builder
  ↓
Task Candidate Extraction
  ↓
Confidence and Explainability Engine
  ↓
Task Deduplication
  ↓
Audit Logging Framework
  ↓
ADR Index and Architecture Catalog
  ↓
Integration Testing Framework
  ↓
Repository Quality Dashboard
  ↓
End to End Workflow Testing
  ↓
CI/CD Pipeline
  ↓
Deployment Readiness Review
  ↓
Observability and Operations Foundation
  ↓
Twilio Webhook Validation and Credential Boundary
```

## Domain Ownership Catalog

| Domain | Responsibility |
| --- | --- |
| Credentials | Owns credential lifecycle, encrypted token handling, token refresh/revocation boundaries, and credential audit placeholders. |
| Integrations | Owns provider-aware OAuth, transport clients, retrieval adapters, connector boundaries, and normalized provider responses. |
| Source Records | Owns immutable source evidence, provider payload normalization, ingestion status, metadata-only annotations, and duplicate detection. |
| AI | Owns provider-agnostic AI Gateway, provider registry, mock provider, prompt builders, prompt sanitization, response contracts, and future AI telemetry boundary. |
| Tasks | Owns Task Candidates, task validation, confidence/explainability, advisory deduplication, priority scoring, and future Task persistence boundaries. |
| Audit | Owns provider-agnostic audit event contracts, audit builders, audit validators, in-memory audit service, and future durable audit sinks. |
| Observability | Owns safe structured logging contracts, redaction utilities, metrics catalog, trace context conventions, operations readiness documentation, and future backend boundaries. |
| Health | Owns safe readiness and configuration diagnostics without exposing secrets or live payloads. |
| Reports | Owns executive reporting, daily report generation, and future scheduled reporting workflows. |
| Approvals | Owns human approval workflows, future review states, and external action authorization guardrails. |

## Dependency Map

```text
Credentials
  ↓
Integrations
  ↓
Source Records
  ↓
AI
  ↓
Task Intelligence
  ↓
Audit
  ↓
Future Review Queues
  ↓
Future Task Persistence
```

Supporting domains:

- Health observes safe readiness across domains without exposing secrets.
- Reports consume approved task and operational data after persistence exists.
- Approvals gate future external actions before anything leaves PharmDIQ.
- Integration and end-to-end workflow tests verify cross-domain boundaries and advisory pipeline behavior with mock providers and deterministic fixtures before live providers, persistence, staging, or production deployment are considered.

## Architecture Principles

- Domain Driven Design keeps ownership boundaries explicit.
- Provider-aware integrations keep external APIs separate from business logic.
- Provider-agnostic AI keeps model providers replaceable.
- Immutable Source Records preserve external evidence.
- Advisory AI never bypasses validation, review, or approval gates.
- Explainability and confidence validation make AI decisions reviewable.
- Human review is required for ambiguous, high-risk, or consequential outcomes.
- Auditability is designed before persistence or external action.
- Observability must be secret-safe, payload-safe, and operationally useful before staging or production monitoring backends are introduced.
- Security by default blocks secret exposure in APIs, UI, logs, tests, and documentation.
- Least privilege governs OAuth scopes and provider access.
- Server-side secrets keep credentials and tokens out of browser surfaces.
- Modular design keeps new subfeatures small, reviewed, and testable.
- Mock-first testing validates integration safety before live providers or production deployment are considered.

## Future ADR Guidelines

Future ADRs should use a consistent format so architectural history remains easy to review.

Recommended sections:

- `Title`: Use `ADR NNNN: Decision Name`.
- `Status`: Use one of Accepted, Proposed, Deprecated, Superseded, Experimental, or Archived.
- `Related Subfeature`: Identify the phase or subfeature that introduced the decision.
- `Review Date` (optional): Include when a decision should be revisited.
- `Context`: Explain the problem, constraints, and forces behind the decision.
- `Decision`: State the selected architecture direction clearly.
- `Alternatives Considered`: List meaningful alternatives and why they were rejected.
- `Consequences`: Describe tradeoffs, benefits, limitations, and follow-on work.
- `Security Rules`: Include secret-safety, data-boundary, and mutation constraints when applicable.
- `Future Considerations`: Identify likely follow-up decisions without implementing them early.

After adding or changing an ADR:

- Update this index.
- Update `docs/TECHNICAL_ARCHITECTURE.md` when the architecture changes.
- Update `docs/DEVELOPMENT_LOG.md`.
- Update `CHANGELOG.md`.
- Run the required validation commands before stopping for review.
