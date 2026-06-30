# PharmDIQ Project Constitution

This constitution is the authoritative governance document for the PharmDIQ repository. It defines the long-term product, architecture, security, AI, testing, release, and documentation standards for every future implementation.

Changes to this constitution require explicit review, a `CHANGELOG.md` entry, and an update to `docs/DEVELOPMENT_LOG.md`.

## Product Vision

PharmDIQ is an executive operations platform for improving the visibility, follow-through, and accountability of high-value business activity. It should help leaders turn fragmented communication, meetings, and operating signals into structured task intelligence, decision history, and operational reporting.

The product must remain production-oriented, secure, auditable, modular, and appropriate for executive decision support in pharmaceutical, healthcare, and other complex operating environments.

## Product Scope

PharmDIQ is an executive operations platform.

Primary capabilities include:

- Executive task intelligence
- Communication intelligence
- Meeting intelligence
- Decision tracking
- Operational reporting
- Founder productivity
- Multi-company coordination
- Workflow automation
- Business operations visibility

## Non Goals

PharmDIQ is not a consumer inbox, generic chat application, unrestricted automation bot, or replacement for executive judgment. It must not become a system that takes irreversible business actions without explicit approval, bypasses validation workflows, stores secrets in client-facing surfaces, or treats AI output as authoritative without review.

Clinical, regulatory, legal, financial, and employment decisions must remain subject to human review and any applicable organizational controls.

## Architecture Principles

- Keep domain boundaries explicit and small.
- Prefer provider-aware abstractions over provider-specific business logic.
- Keep secrets, credentials, token refresh, and external API calls on the server side.
- Treat source records as immutable evidence.
- Preserve auditability for credential, integration, extraction, and workflow state changes.
- Build features through controlled subfeatures with explicit quality gates.
- Avoid large refactors unless they are separately planned, reviewed, and validated.
- Design for production readiness even when a feature is still running in local or mock mode.

## Domain Driven Design Principles

PharmDIQ uses domain-oriented ownership boundaries under `src/domains/`.

Each domain should own its public exports, service contracts, validation rules, and documentation. Cross-domain communication should happen through typed interfaces, stable services, repositories, or application-layer orchestration rather than direct coupling to another domain's internal files.

Domain boundaries:

- `credentials`: credential lifecycle, encrypted token metadata, refresh state, revocation state, and credential audit boundaries.
- `integrations`: provider clients, read-only integration adapters, transport concerns, and normalized provider responses.
- `source-records`: immutable external evidence records and duplicate detection.
- `tasks`: task candidates, validated tasks, task status, and task intelligence workflows.
- `reports`: executive reporting views and operational summaries.
- `approvals`: human approval workflows, review states, and action authorization.
- `audit`: audit event contracts, audit sinks, and compliance trails.
- `health`: safe system readiness and configuration diagnostics.

Domain folders must not become dumping grounds. Shared utilities belong in `src/lib/` only when they are genuinely cross-cutting and do not encode domain-specific business behavior.

## Coding Standards

- Use TypeScript and keep the existing strict validation expectations intact.
- Prefer existing project patterns, local helpers, and established abstractions.
- Keep changes scoped to the approved subfeature.
- Add documentation comments for new public services, repositories, interfaces, and exported functions.
- Avoid secret-bearing logs, test fixtures, frontend props, API responses, and error messages.
- Avoid broad formatting churn or unrelated refactors.
- Add comments only where they clarify non-obvious behavior.

## Repository Structure

- `src/app/`: Next.js App Router pages and API routes.
- `src/components/`: reusable UI components.
- `src/lib/`: shared services, repositories, integration helpers, validation helpers, and testable infrastructure.
- `src/domains/`: domain ownership boundaries and clean public domain exports.
- `prisma/`: database schema and persistence model definitions.
- `docs/`: architecture, security, setup, phase, governance, and operational documentation.
- `docs/ADR/`: Architecture Decision Records for decisions that affect long-term system shape.
- `docs/ADR/README.md`: authoritative ADR Index and Architecture Catalog.
- `CHANGELOG.md`: official release history.
- `docs/DEVELOPMENT_LOG.md`: detailed engineering journal for completed subfeatures.

## Documentation Standards

Documentation must be updated as part of the implementation, not after the fact. Every subfeature must update the documents it affects before stopping for review.

Required documentation touchpoints include:

- `README.md` for setup, routes, validation, project summary, and user-facing feature changes.
- `CHANGELOG.md` for concise release-oriented history.
- `docs/DEVELOPMENT_LOG.md` for detailed subfeature history and validation results.
- `docs/TECHNICAL_ARCHITECTURE.md` for architecture behavior.
- `docs/SECURITY_MODEL.md` for security behavior.
- `docs/ADR/` when a decision changes long-term architecture.
- `docs/ADR/README.md` when ADRs are added, superseded, deprecated, archived, or materially changed.
- `docs/SEQUENCE_DIAGRAMS.md` when workflow sequencing changes.
- Phase-specific documents when phase behavior changes.

## Security Principles

- Use least privilege for internal and external access.
- Keep secrets, credentials, API keys, refresh tokens, access tokens, encryption keys, and authorization headers server side only.
- Store credentials encrypted at rest.
- Preserve auditability for sensitive state changes and integration workflows.
- Treat domains as zero-trust boundaries; one domain must not assume another domain has already validated input.
- Treat source records as immutable once persisted.
- Keep external integrations read-only unless a write operation is explicitly approved, designed, reviewed, tested, and documented.
- Do not expose sensitive mailbox payloads, raw tokens, encryption material, or credential internals in frontend components, API responses, logs, errors, tests, or documentation.

## AI Principles

- AI is provider agnostic.
- AI output is advisory and must not be treated as final business truth without validation.
- AI behavior must remain explainable enough for review, debugging, and executive trust.
- AI must produce structured output that can be validated before persistence or action.
- AI must never bypass business validation, human approval gates, or domain rules.
- AI must never expose secrets, credentials, tokens, authorization headers, or sensitive payloads.
- AI providers should be replaceable without changing business logic.
- AI workflows must remain auditable, testable, and traceable to source records where applicable.

## Testing Standards

Every implementation must include tests sized to the risk and blast radius of the change.

Required validation commands:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Unit tests are required for business logic, service behavior, validators, state machines, and repository contracts. Integration tests are required where cross-module behavior, persistence, provider adapters, or API routes are affected. End-to-end tests are required where user-facing flows or critical workflows are introduced.

Tests must not require live credentials by default and must not contain real secrets, tokens, authorization headers, or sensitive mailbox payloads.

## Versioning Strategy

`CHANGELOG.md` is the official release history and should use concise Keep a Changelog-style entries. Version entries should summarize user-facing, architecture, security, validation, status, and next-milestone changes without duplicating the detailed development journal.

The development log may track subfeature-level detail even when the package version has not changed.

## Git Workflow

- Work on the approved feature branch for the current phase.
- Keep commits focused and reviewable.
- Do not mix unrelated cleanup with feature implementation.
- Do not rewrite or discard user changes without explicit approval.
- Include documentation and validation updates before recommending a commit.
- Do not deploy from a feature branch.

## Branch Strategy

Phase work should use descriptive feature branches such as `feature/phase-2-microsoft-graph`. Production branches must remain protected by review, validation, deployment readiness, and explicit user approval.

Long-running phase branches should be kept coherent through small subfeature commits, each with completed validation and documentation.

## Definition of Done

Every future implementation must:

- Update `docs/DEVELOPMENT_LOG.md`.
- Update `CHANGELOG.md`.
- Update affected ADRs.
- Update architecture docs.
- Pass validation.
- Contain tests.
- Contain documentation.
- Maintain provider abstraction.
- Avoid secret exposure.
- Remain modular.
- Remain auditable.
- Remain production ready.

No subfeature is complete until the completion report includes validation status, files changed, known limitations, outstanding risks, next phase guidance, and a Go/No Go recommendation.

## Release Process

Deployment must never happen automatically. Before any production deployment, PharmDIQ requires a complete Deployment Readiness Report covering architecture, security, testing, documentation, infrastructure, rollback strategy, monitoring, backups, and operational readiness.

Deployment may proceed only after all required validation passes and the user gives explicit approval.

## Code Review Standards

Code review should prioritize correctness, security, scope control, auditability, provider abstraction, migration safety, test coverage, documentation accuracy, and operational readiness.

Reviewers should look for:

- Secret exposure
- Unsafe provider coupling
- Missing validation
- Missing tests
- Missing documentation
- Risky migrations
- Unclear ownership boundaries
- Error handling that leaks sensitive details
- Features that exceed the approved subfeature scope

## Documentation Update Policy

Documentation updates are part of the same subfeature as the implementation. A subfeature must not stop for review until affected documentation has been updated.

If a document is intentionally not updated, the completion report must say why.

## Technical Debt Policy

Technical debt must be made visible. Known limitations, temporary placeholders, deferred migrations, mock-only paths, and future work must be recorded in `docs/DEVELOPMENT_LOG.md` and, when release-relevant, in `CHANGELOG.md`.

Debt may be accepted only when it is scoped, documented, and does not compromise security, auditability, data integrity, or production readiness expectations.

## Migration Policy

Schema and data migrations must be planned, reviewed, and validated before use against production data. Destructive migrations require explicit approval, documented rollback strategy, backup consideration, and operational readiness review.

Prisma model changes must be accompanied by generated client validation and a clear note when a database migration still needs to be created or applied.

## Backward Compatibility Guidelines

Public API responses, persisted data shapes, domain exports, and documented workflows should remain backward compatible unless a breaking change is explicitly approved and documented.

When breaking changes are necessary, provide a migration path, update affected docs, update tests, and call out the compatibility impact in the completion report.

## Future Architecture Principles

Future architecture should preserve domain ownership, provider replaceability, audit-first workflows, immutable source evidence, human approval for consequential actions, and production-grade observability.

Future capabilities should be added through small, controlled subfeatures that maintain modularity, testability, security, and operational readiness.
