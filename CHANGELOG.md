# Changelog

All notable PharmDIQ release changes are documented here.

This file follows the spirit of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses release-oriented summaries. Detailed engineering notes remain in `docs/DEVELOPMENT_LOG.md`.

## [0.14.0] - 2026-08-09

### Phase 4 Zoom

- Released the mock-first, read-only Zoom meeting and transcript intelligence foundation at merge commit `417562368b4498439b2ec2c7d709efdb510ffe83`.
- Includes bounded meeting discovery, recording/transcript normalization, immutable owner-scoped Source Records, advisory action-item extraction, health/audit/observability/UI integration, and mock end-to-end verification.
- No live Zoom or AI provider call, schema change, migration execution, deployment, staging validation, automatic Task creation, or external mutation occurred.
- Phase 5.1 Twilio contracts and synthetic fixtures were complete on `feature/phase-5-twilio`; bounded retrieval, webhook validation, persistence, AI, and Phase 5 release work were separately gated at this release baseline.

## [Unreleased]

### Phase 5.7 Twilio mock end-to-end verification and completion evidence

- Added the Phase 5 mock end-to-end workflow covering bounded retrieval, normalization, signed webhook validation, replay guarding, owner-scoped Source Records, advisory candidates, audit and metrics, and health and UI truthfulness.
- Verified the negative-path and security boundaries, including forged signatures, attacker-supplied hosts in the signed URL, tampered payloads, replayed events, stale events, unrecognized accounts, unapproved pagination origins, retry exhaustion, and AI Gateway failure. Every rejected webhook path produces no Source Record.
- Recorded Phase 5 completion evidence in `docs/PHASE_5_COMPLETION_REPORT.md`.
- Phase 5 is complete and mock validated on `feature/phase-5-twilio`. No merge, release tag, live Twilio call, live webhook ingress, live AI call, database contact, migration execution, deployment, or staging occurred.

### Phase 5.6 Twilio health, audit, observability, and Integration UI

- Added seventeen Twilio readiness components to the application health snapshot and the admin health page.
- Reported blocked gates honestly: webhook ingress and production readiness are blocked, Source Record persistence is migration-dependent and names the migration as NOT EXECUTED, and replay protection is reported as insufficient for production ingress rather than as ready.
- Documented the three emitted Twilio metrics in the operational metrics catalog and verified that sensitive labels are dropped by the shared recorder.
- Replaced the placeholder Twilio Integration UI descriptor with capability-level statuses, an explicit note that an API Key Secret cannot validate webhooks, and no advertised write capability.
- Health output reports status only; no credential value, webhook URL, phone number, or message content appears in it, and no live Twilio call occurred.

### Phase 5.5 Advisory Twilio SMS and call action-item extraction

- Added source-linked, explainable advisory candidates from owner-scoped Twilio evidence, reusing the existing AI Gateway, prompt builder, confidence, explainability, and deduplication boundaries.
- SMS candidates come from explicit action language in the bounded body preview; call candidates come from missed inbound call metadata and state plainly that no voicemail audio, recording, or transcript content was used.
- Provider urgent-approval and callback indicators are treated as advisory metadata that adjusts priority, risk, and confidence; neither triggers any outbound action.
- Prompts carry masked party references only; full phone values never leave the Source Record's normalized evidence.
- Candidates are advisory and in-memory. No candidate persistence, Task creation, SMS send, call, callback or approval delivery, live AI call, schema change, migration execution, deployment, or staging occurred.

### Phase 5.4 Twilio SMS and call-log Source Record persistence

- Persisted normalized SMS and call-log evidence as immutable owner-scoped Source Records keyed on the provider Message SID and Call SID, with atomic idempotency and explicit duplicate, ownership, and skip outcomes.
- Retained full phone values only inside normalized evidence; titles, participants, duplicate annotations, audit events, and metric labels use masked party references.
- Persisted webhook-derived evidence without the signature header, raw body, or received parameter set, and refused to persist any event that was not authenticated.
- No schema change, migration execution, database contact, AI invocation, Task creation, outbound action, deployment, or staging occurred.

### Phase 5.3 Twilio signed webhook authenticity and replay boundary

- Added mock-first signature validation through the official Twilio helpers, reached only through the approved `twilio/lib/webhooks/webhooks` import path behind an injectable validator port.
- The signed URL is taken exclusively from server configuration; `Host`, `X-Forwarded-Host`, `X-Forwarded-Proto`, and `Origin` are never used to derive it.
- Added a bounded, process-local replay guard keyed on event type, provider SID, and a hash of the signature, so a byte-identical redelivery is rejected while distinct status callbacks for the same SID are not.
- Corrected the Phase 5.2 call contract: `missedCall` is now required only for unanswered inbound calls and forbidden for outbound calls. Previously any outbound busy, no-answer, or canceled call failed normalization.
- Pinned previously unpinned `latest` dependency specifiers to their already-resolved versions so adding `twilio@6.1.0` could not carry an unrelated TypeScript and OpenAI major upgrade into the release. No package version changed.
- No webhook route was exposed, and no Twilio credential, live request, Source Record persistence, AI invocation, Task creation, outbound action, schema change, migration execution, deployment, or staging occurred.

### Phase 5.3 Twilio webhook re-scope (ADR 0009)

- Added `docs/ADR/0009-twilio-webhook-validation-and-credential-boundary.md` (status `Proposed`) resolving the Phase 5.3 SDK-dependency and credential-boundary questions the scope lock left open.
- Decided to adopt the official `twilio` package at an exact pinned version, restrict the import surface to `twilio/lib/webhooks/webhooks` behind an injected validator port, reject the Express middleware and header-derived webhook URLs, and keep the Account Auth Token used for webhook authenticity separate from the read-only API Key/Secret proposed for future live retrieval.
- Recorded that `X-Twilio-Signature` is keyed on the Account Auth Token, so retrieval and webhook-validation credentials are distinct controls and cannot be unified.
- Documentation only. No dependency was installed, no code changed, and no Twilio credential, live request, webhook exposure, Source Record persistence, AI invocation, Task creation, schema change, migration execution, deployment, or staging occurred.

### Phase 3 Microsoft Teams (mock-first)

- Completed the approved Teams scope from 3.0 through 3.7: bounded meeting discovery, transcript metadata/content normalization, immutable owner-scoped Source Records, advisory action-item extraction, health/audit/observability/UI status, and end-to-end negative-path verification.
- Reused the provider-neutral Microsoft Graph, Source Record, AI Gateway, audit, redaction, metrics, and health boundaries; no Teams write permission, live provider call, automatic Task creation, migration execution, deployment, or staging validation was added.
- Completion evidence is recorded in `docs/PHASE_3_COMPLETION_REPORT.md`; Phase 3 was merged and released as `v0.13.0`.

### Phase 4 Zoom (scope lock)

- Established the repository-authoritative Phase 4 Zoom meeting/transcript MVP scope and subfeature sequence in `docs/PHASE_4_ZOOM_SCOPE_LOCK.md`.
- Preserved mock-first, read-only, owner-scoped Source Records and advisory AI boundaries; raw transcript retention, media, Zoom writes, live consent, staging, deployment, and migration execution remain blocked.
- Documented the provider-supplied download URL SSRF/credential-exfiltration invariant for future Phase 4.3 work; no downloader or provider permission was added.

### Phase 5 Twilio (mock-first)

- Added bounded, read-only mock retrieval and normalization for the canonical Twilio Messages and Calls list resources.
- Preserved owner context separately from provider Account SID, fixed application page/item limits, approved-origin pagination validation, safe transient retry handling, and sanitized provider errors.
- No Twilio credential, live request, webhook, Source Record persistence, AI invocation, Task creation, outbound action, schema change, migration execution, deployment, or staging occurred.

### Independent Review Remediation

- Scoped Source Record reads, listings, conversation lookup, duplicate detection, metadata updates, and Task Candidate repository loading by `userId`.
- Changed Source Record database identity from `(provider, sourceType, externalId)` to `(userId, provider, sourceType, externalId)`; a reviewed database migration artifact and execution approval remain required.
- Added the reviewed, non-executed PostgreSQL artifact at `prisma/migration-artifacts/20260807000000_scope_source_record_identity_by_user/migration.sql`, with replacement indexes created before old indexes are dropped inside an explicit transaction.
- Added migration data-compatibility, locking, transaction, rollback, baseline-history, and execution-gate documentation. No database was contacted or modified.
- Replaced service-level `exists` then `create` behavior with repository-level idempotent creation that treats only matching owner-scoped uniqueness conflicts as duplicates.
- Added concurrency and cross-user isolation tests for Outlook email and calendar evidence.
- Corrected the default Microsoft Graph retry sleeper to use bounded asynchronous timers while preserving injected sleepers for tests.
- Applied secret-shaped string redaction to structured log messages and warning details.

### Added

- Mock-first, read-only Outlook calendar event retrieval through bounded Microsoft Graph `calendarView` queries.
- Provider-neutral normalized calendar event previews without attendees, bodies, attachments, or raw provider payloads.
- Calendar-specific immutable Source Record persistence with recurring-occurrence identity and idempotent duplicate detection.
- Safe calendar API route, health readiness components, operational metric definitions, and mock-first unit and integration coverage.

### Changed

- Updated the Microsoft Outlook integration UI description to distinguish mock validation, read-only access, live validation, and automatic Task creation boundaries.
- Extended integration and source-record domain exports for calendar ingestion.
- Reconciled the Integration UI requirement as complete from existing application and health UI evidence, and updated the safe Microsoft status response from a stale Subfeature 2.1 description to the current Phase 2 mock/live and production boundaries.
- Restored the Product Requirements sequence as the canonical product roadmap and classified staging as an engineering readiness gate.
- Documented Git tags as the canonical release identifiers and `v0.12.0` as the proposed Phase 2 release.
- Added the formal Phase 2 completion report and synchronized closure governance documents.

### Security

- Retained `Calendars.Read` as the only calendar scope and continued to reject `Calendars.ReadWrite`.
- Calendar retrieval is GET-only, server-side, bounded to 31 days, secret-safe, and non-mutating.

### Validation

- Prisma Client generation, TypeScript, ESLint, 25 test files with 174 passing tests, production build, and `git diff --check` passed for remediation commit `7da094be8ad584597a4e0af5d93e16f1d744e9b0`; CI against that commit also passed.

### Status

- Phase 2 remediation and its reviewed migration artifact were committed in `7da094be8ad584597a4e0af5d93e16f1d744e9b0`. With no eligible independent GitHub approver available, the Product Owner documented a one-time exception authorizing a normal merge after final green CI and clean mergeability. The exception is not independent approval; migration execution and post-migration database validation remain separately blocked.
- Live Microsoft tenant validation, calendar writes, automatic Task creation, deployment, and database migrations remain blocked.

### Next Milestone

- Complete the separately authorized normal merge gate. Proposed release `v0.12.0` remains a distinct blocked gate; no tag has been created.

## [0.11.0] - 2026-07-11

### Added

- Observability domain under `src/domains/observability/`.
- Safe structured logging contract with injected sink behavior.
- Reusable redaction utility for secrets, tokens, database URLs, mailbox bodies, raw provider payloads, and prompt text.
- Operational metrics catalog in code and documentation.
- Trace context helpers for request, correlation, workflow, source record, task candidate, and audit event IDs.
- Health API and admin health dashboard statuses for structured logging, redaction, metrics catalog, trace context, operations runbooks, incident response readiness, and observability readiness.
- Observability Plan, Operations Runbook, Incident Response Plan, Monitoring Metrics Catalog, Traceability Guide, and ADR 0008.
- Tests for logger shape, safe metadata, redaction, trace context, metrics catalog, and health output.

### Changed

- Updated README, Development Log, Quality Dashboard, Risk Register, Deployment Readiness Report, Deployment Plan, SDLC Governance, Testing Plan, Technical Architecture, Security Model, Phase 2 documentation, and ADR Index for observability readiness.

### Security

- Observability utilities redact common secret keys and secret-shaped values before log emission.
- No production monitoring vendor, staging infrastructure, production infrastructure, production secrets, live providers, client credentials, Task persistence, review queue persistence, Source Record mutation, external mutation, or deployment was added.

### Validation

- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `git diff --check`, and a lightweight secret-pattern scan against touched files locally.
- Latest test run passed with 23 test files and 146 tests.

### Status

- Ready for review.
- Observability and operations foundation is safe and local.
- Future staging planning remains Conditional Go.
- Staging deployment is No-Go.
- Production deployment is No-Go.
- Not deployed.

### Next Milestone

- Phase 2 Outlook calendar ingestion and completion gates after approval.

## [0.10.1] - 2026-07-11

### Added

- Deployment Readiness Report at `docs/DEPLOYMENT_READINESS_REPORT.md`.
- Risk Register at `docs/RISK_REGISTER.md`.
- Environment Variable Inventory at `docs/ENVIRONMENT_VARIABLES.md`.
- Draft Rollback Plan at `docs/ROLLBACK_PLAN.md`.
- Staging Readiness Checklist at `docs/STAGING_READINESS_CHECKLIST.md`.
- Readiness decision matrix covering local development, CI, integration testing, e2e testing, staging, production, live providers, database, secrets, monitoring, rollback, and client UAT.

### Changed

- Updated README, Development Log, Quality Dashboard, Testing Plan, Deployment Plan, SDLC Governance, Technical Architecture, Security Model, Phase 2 documentation, and ADR Index for Subfeature 2.11 readiness review status.

### Security

- No production secrets were added.
- No live Microsoft Graph, Outlook, AI provider, staging, production, database, hosting provider, or external system was connected.
- Production readiness remains No-Go.

### Validation

- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `git diff --check`, and a lightweight secret-pattern scan against touched files locally.
- Latest test run passed with 22 test files and 139 tests.

### Status

- Ready for review.
- Deployment Readiness Review is documentation-only.
- Future staging planning is Conditional Go.
- Staging deployment is No-Go until blockers are closed.
- Production deployment is No-Go.
- Not deployed.

### Next Milestone

- v0.11.0: Observability and Operations Foundation after approval.

## [0.10.0] - 2026-07-11

### Added

- GitHub Actions CI workflow at `.github/workflows/ci.yml`.
- Pull request validation for the repository quality gates.
- Push validation for `main` and `feature/phase-2-microsoft-graph`.
- Automated gates for Prisma Client generation, TypeScript, ESLint, Vitest, production build, and whitespace diff checking.
- CI workflow summary documenting that deployment and live providers are not configured.

### Changed

- Updated README, Development Log, ADR Index, Testing Plan, Quality Dashboard, Technical Architecture, SDLC Governance, Deployment Plan, and Phase 2 documentation for CI/CD validation readiness.

### Security

- CI uses no real secrets, no production database URL, no client credentials, no live Microsoft Graph access, no live Outlook access, and no live AI provider keys.
- CI does not create Task records, persist review queues, mutate Source Records, mutate Outlook, mutate calendars, send email, create infrastructure, configure staging, configure production, or deploy.

### Validation

- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `git diff --check`, and a lightweight secret-pattern scan against touched files locally.
- Latest test run passed with 22 test files and 139 tests.

### Status

- Ready for review.
- CI/CD is validation-only.
- Deployment readiness remains No-Go.
- Not deployed.

### Next Milestone

- v0.10.1: Deployment Readiness Review after approval.

## [0.9.5] - 2026-06-30

### Added

- Mock-first End to End Workflow Testing harness under `src/domains/tests/e2e/`.
- Full advisory executive intelligence workflow coverage from synthetic source evidence through prompt building, mock AI Gateway response handling, Task Candidate Extraction, Confidence and Explainability, Task Deduplication, Audit Logging, human review routing, and traceability.
- Health diagnostics and dashboard cards for End to End Workflow Testing, Workflow Traceability, Advisory Pipeline Safety, Human Review Routing, and External Mutation Protection.

### Changed

- Updated README, testing plan, quality dashboard, technical architecture, security model, sequence diagrams, Phase 2 documentation, ADR index, and development log for Subfeature 2.9.1.

### Security

- End to end workflow tests use mock providers, synthetic fixtures, in-memory repositories, and safe placeholders only.
- Tests verify no Task records, review queues, external mutations, live Outlook calls, live Microsoft Graph calls, live AI calls, production credentials, or unsafe payload exposure.

### Validation

- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `git diff --check`, and a lightweight secret-pattern scan against touched files.
- Latest test run passed with 22 test files and 138 tests.

### Status

- Ready for review.
- End to End Workflow Testing is validation-only and does not create production readiness.
- Not deployed.

### Next Milestone

- v0.10.0: CI/CD Pipeline after approval.

## [0.9.4] - 2026-06-30

### Added

- Repository Quality Dashboard at `docs/QUALITY_DASHBOARD.md`.
- Quality scorecard covering validation, security, domain safety, documentation, ADR coverage, health readiness, and deployment readiness.
- Evidence-based validation metrics for Prisma generation, TypeScript, ESLint, tests, build, diff check, secret scan, and current test counts.
- Domain health, quality risk, deployment blocker, quality gate, and Phase 2 remaining-work summaries.

### Changed

- Updated README, technical architecture, testing plan, Phase 2 documentation, and development log to reference the Quality Dashboard.

### Security

- Documentation-only operational dashboard.
- Deployment readiness remains No-Go.
- No runtime behavior, business logic, APIs, AI behavior, database schema, Task records, review queues, Source Records, Outlook, calendars, email, Microsoft Graph, external systems, or deployment behavior changed.

### Validation

- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, and `git diff --check`.

### Status

- Ready for review.
- Quality Dashboard is documentation-only and does not claim production readiness.
- Not deployed.

### Next Milestone

- v0.9.5: End to End Workflow Testing after approval.

## [0.9.3] - 2026-06-30

### Added

- Mock-first Integration Testing Framework under `src/domains/tests/integration/`.
- Deterministic integration fixtures and helpers for Source Records, Outlook previews, AI Gateway responses, Task Candidates, confidence results, deduplication outcomes, audit events, request IDs, and correlation IDs.
- Integration coverage for Source Record to AI, Task Intelligence, Deduplication to Audit, Health API and dashboard readiness, security boundaries, and error propagation.
- Health diagnostics and dashboard cards for Integration Test Readiness, Integration Fixtures, Domain Integration Coverage, and Security Boundary Coverage.

### Changed

- Updated README, technical architecture, security, sequence diagrams, Phase 2 documentation, testing plan, ADR index timeline, and development log for the Integration Testing Framework.

### Security

- Integration tests use mock providers, in-memory repositories, deterministic fixtures, and safe placeholders only.
- Tests verify no live AI calls, no live Microsoft Graph calls, no Outlook mutation, no calendar mutation, no email sending, no Source Record mutation, no Task persistence, no review queue persistence, and no secret exposure.

### Validation

- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- Integration testing is complete; end-to-end workflow testing remains a future controlled subfeature.
- Not deployed.

### Next Milestone

- v0.9.4: Repository Quality Dashboard after approval.

## [0.9.2] - 2026-06-30

### Added

- ADR Index and Architecture Catalog at `docs/ADR/README.md`.
- ADR catalog table covering all current ADRs from 0001 through 0007.
- ADR lifecycle status definitions, architecture timeline, domain ownership catalog, dependency map, architecture principles, and future ADR guidelines.

### Changed

- Updated README, technical architecture documentation, Project Constitution, and development log to reference the ADR Index as the architecture decision entry point.

### Security

- Documentation and governance only.
- No runtime behavior, APIs, AI behavior, Task records, Source Records, Outlook, calendars, credentials, or deployment behavior changed.

### Validation

- Passed `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- Architecture catalog is documentation-only.
- Not deployed.

### Next Milestone

- v0.9.3: Integration Testing after approval.

## [0.9.1] - 2026-06-29

### Added

- Provider-agnostic Audit Logging Framework under `src/domains/audit/`.
- Strongly typed audit event contract, event categories, actor metadata, safe metadata shape, and correlation fields.
- Audit Event Builder with fluent construction for request IDs, correlation IDs, actors, source IDs, candidate IDs, confidence, deduplication, warnings, and metadata.
- Audit Validator that rejects invalid events, secret-shaped values, unsafe metadata keys, mailbox payload leakage, prompt text leakage, and raw provider payload markers.
- In-memory Audit Service with safe accepted-event responses and future persistence boundary.
- Health diagnostics and dashboard cards for Audit Framework, Audit Builder, Audit Validator, Audit Service, and Audit Readiness.
- ADR 0007 documenting audit logging philosophy, traceability, provider independence, future persistence, and future compliance support.

### Changed

- Extended audit domain exports from placeholder to active in-memory audit framework.
- Updated architecture, domain, security, sequence, Phase 2, README, and ADR documentation for audit traceability.

### Security

- Audit events are validated before acceptance and reject secrets, tokens, authorization headers, raw provider payloads, mailbox bodies, prompt text, and unsafe metadata fields.
- Audit events are in memory only and are not persisted to the database.
- The framework does not create or update Task records, persist review queues, mutate Source Records, modify Outlook, update calendars, send emails, or call external systems.

### Validation

- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- Audit persistence remains placeholder and in memory only.
- Review queues are not implemented.
- Not deployed.

### Next Milestone

- v0.9.2: ADR Index and Architecture Catalog after approval.

## [0.9.0] - 2026-06-29

### Added

- Advisory Task Deduplication Engine under `src/domains/tasks/`.
- Deterministic similarity scoring for source records, conversations, message IDs, titles, next actions, owners, requestors, companies, business units, due dates, context, dependencies, and stakeholders.
- Structured outcomes for `new_candidate`, `possible_duplicate`, `related_candidate`, `possible_update`, and `requires_human_review`.
- Health diagnostics and dashboard cards for Task Deduplication Engine, Similarity Engine, Batch Deduplication, and Human Review Rules.
- ADR 0006 documenting advisory task deduplication architecture.
- Tests for new, duplicate, related, update, human review, batch deduplication, confidence scoring, no persistence, no external mutation, and no secret exposure.

### Changed

- Extended task domain exports to include advisory deduplication services and task-like fixture adapters.
- Updated architecture, domain, security, sequence, Phase 2, README, and ADR documentation for advisory deduplication.

### Security

- Deduplication outcomes are in memory only and are not persisted.
- The engine does not create Task records, update Task records, merge candidates, mutate Source Records, modify Outlook, update calendars, send emails, or call AI providers.
- Output evidence uses controlled signal names and scores rather than raw source text or mailbox payloads.

### Validation

- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- Task records are not created or updated.
- Candidate merge decisions are advisory only.
- Not deployed.

### Next Milestone

- v0.9.1: Audit Logging after approval.

## [0.8.3] - 2026-06-29

### Added

- Confidence Engine for Task Candidate score normalization, confidence bands, low-confidence flags, and business-rule confidence caps.
- Explainability Engine for structured explanation metadata and in-memory AI Decision Trace preparation.
- Business Rule Validator for missing evidence, inferred owner, inferred deadline, vague next action, escalation language, executive approval language, and compliance sensitivity.
- Health diagnostics and dashboard cards for Confidence Engine, Explainability Engine, Business Rule Validator, and AI Decision Trace.
- Tests for confidence bands, invalid confidence values, human review flags, explanation metadata, trace shape, no Task record creation, and no secret exposure.

### Changed

- Extended the task domain exports to include confidence, explainability, decision trace, and business rule evaluation services.
- Updated architecture, domain, security, sequence, Phase 2, README, and ADR 0005 documentation for explainable advisory Task Candidates.

### Security

- AI Decision Traces are prepared in memory only and are not persisted.
- Confidence evaluation remains advisory and cannot bypass human review, business validation, or future approval workflows.
- The engine does not create Task records, perform task deduplication, mutate Source Records, modify Outlook, send email, update calendars, or call real AI providers.

### Validation

- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- Task records are not created.
- Task deduplication is not performed.
- AI Decision Traces are not persisted.
- Not deployed.

### Next Milestone

- v0.9.0: Task Deduplication after approval.

## [0.8.2] - 2026-06-29

### Added

- In-memory AI Task Candidate Extraction Engine under `src/domains/tasks/`.
- Task Candidate schema, validation, safe extraction errors, and source-record linkage checks.
- Task Extraction Prompt Builder for safe prompt packages from immutable source records.
- Health diagnostics and dashboard cards for Task Candidate Extractor, Task Extraction Prompt Builder, and Task Candidate Validator.
- Tests for explicit tasks, follow-ups, approvals, deadlines, low-confidence handling, prompt integration, AI Gateway integration, invalid JSON, validation failures, no Task creation, no deduplication, no source mutation, no real AI calls, and no secret exposure.

### Changed

- Extended task and AI domain exports for task candidate extraction and task extraction prompt building.
- Updated architecture, domain, security, sequence, Phase 2, README, and ADR 0005 documentation for advisory Task Candidates.

### Security

- Task Candidates are generated in memory only and are not persisted as Task records.
- The extractor uses the AI Gateway abstraction with mock provider behavior by default.
- The extractor does not deduplicate tasks, mutate source records, modify Outlook, send email, update calendars, or call real AI providers.
- Low-confidence candidates remain flagged for human review and must not invent due dates, owners, critical priority, or severe risk.

### Validation

- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- Task records are not created.
- Task deduplication is not performed.
- Confidence and explainability hardening remains a future subfeature.
- Not deployed.

### Next Milestone

- v0.8.3: Confidence and Explainability Engine after approval.

## [0.8.1] - 2026-06-29

### Added

- Prompt Builder Framework under `src/domains/ai/prompt-builders/`.
- Prompt Builder interface, base prompt builder, prompt sanitizer, and stable prompt versioning.
- Prompt package model with prompt ID, version, use case, system instructions, user instructions, input summary, allowed output format, redaction status, source record IDs, correlation ID, and metadata.
- Tests for prompt package output, versioning, validation, redaction, rejected unsafe input, source tracking, correlation propagation, no secret exposure, and no real AI calls.

### Changed

- Extended AI domain exports to include prompt builders.
- Updated AI architecture, domain, security, sequence, Phase 2, README, and ADR 0005 documentation for prompt preparation.

### Security

- Prompt packages redact sensitive metadata and reject raw provider payload markers.
- Prompt Builder does not call real AI providers and does not require API keys.
- Prompt Builder does not implement task extraction, Task record creation, or task deduplication.

### Validation

- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- AI task candidate extraction not implemented.
- Task records and task deduplication not changed.
- Not deployed.

### Next Milestone

- v0.8.2: AI Task Candidate Extraction after approval.

## [0.8.0] - 2026-06-29

### Added

- Provider-agnostic AI Gateway domain under `src/domains/ai/`.
- AI Gateway facade methods for structured output, summaries, and content classification.
- AI Provider interface, provider registry, deterministic `MockAIProvider`, and live-provider placeholders for OpenAI, Azure OpenAI, Anthropic, Gemini, and local models.
- Safe AI Gateway response model, typed AI errors, mock AI health statuses, and ADR 0005 for AI Gateway architecture.

### Changed

- Extended health diagnostics and dashboard cards for AI Gateway, Mock AI Provider, Provider Registry, and AI Configuration.
- Updated architecture, domain, security, sequence, and Phase 2 documentation for the AI access boundary.

### Security

- Mock AI mode does not call external providers and does not require API keys.
- Live AI providers are unavailable placeholders until separately approved.
- AI Gateway errors and mock responses avoid exposing secrets, tokens, authorization headers, raw provider payloads, or raw input content.

### Validation

- Added tests for gateway request handling, deterministic mock behavior, provider registry behavior, unavailable providers, safe errors, correlation propagation, no real AI calls, no secret exposure, and health endpoint output.
- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- Task extraction not implemented.
- Prompt builder not implemented.
- Task records and task deduplication not changed.
- Not deployed.

### Next Milestone

- v0.8.1: Prompt Builder after approval.

## [0.7.1] - 2026-06-29

### Added

- Root governance reference in `README.md`.
- `docs/PROJECT_CONSTITUTION.md` as the authoritative engineering governance document.

### Changed

- Clarified PharmDIQ's long-term architecture, documentation, testing, release, Git, migration, and Definition of Done standards.
- Updated the development journal to reference the constitution alongside the official release history.

### Security

- Codified least privilege, server-side secrets, encrypted credentials, auditability, zero-trust domain boundaries, immutable source records, and read-only integration defaults.
- Codified provider-agnostic AI rules, including advisory output, explainability, structured validation, and secret-safety requirements.

### Validation

- Passed `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- Documentation and governance only.
- No business logic changed.
- Not deployed.

### Next Milestone

- v0.8.0: AI Gateway and AI Task Candidate Extraction after approval.

## [0.7.0] - 2026-06-29

### Added

- Provider-agnostic source record repository.
- Source record persistence service for normalized Outlook email previews.
- Prisma `SourceRecord` schema with immutable source fields and ingestion statuses.
- Duplicate detection by provider, source type, external ID, conversation context, and internet message ID.
- Source record health diagnostics for repository readiness, persistence status, and duplicate detection.

### Changed

- Updated the source-record domain boundary from placeholder to active persistence.
- Connected Outlook retrieval results to source record persistence service methods.
- Updated architecture and sequence documentation for the source record bridge.

### Security

- Source records never store access tokens, refresh tokens, authorization headers, encryption metadata, or full mailbox bodies.
- Repository behavior does not expose delete operations.
- Duplicate handling updates metadata only and does not insert duplicate communication records.

### Validation

- Added repository, persistence, duplicate detection, schema validation, metadata update, typed error, health, and secret-safety tests.
- Passed `pnpm prisma generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- AI task extraction not implemented.
- Task deduplication not implemented.
- Not deployed.

### Next Milestone

- v0.8.0: AI Task Candidate Extraction after approval.

## [0.6.1] - 2026-06-29

### Added

- Lightweight `src/domains/` bounded-context folder structure.
- Domain index files for credentials, integrations, source records, tasks, reports, approvals, audit, and health.
- `docs/DOMAIN_MODEL.md` with domain ownership boundaries and migration guidance.

### Changed

- Documented domain-oriented import guidance without moving existing implementation files.
- Updated architecture documentation to describe the domain boundary layer.

### Security

- No security behavior changed.
- Existing credential, mailbox, and token exposure controls remain unchanged.

### Validation

- Passed `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- No business functionality added.
- Not deployed.

### Next Milestone

- v0.7.0: Source Record Persistence after approval.

## [0.6.0] - 2026-06-29

### Added

- Outlook Email Retrieval service for metadata-only email previews.
- Safe mock retrieval mode for local development and tests.
- Server-side `GET /api/integrations/microsoft/outlook/emails` route.
- Health diagnostics for Outlook retrieval mode and live mailbox access.

### Changed

- Extended Phase 2 documentation from Graph SDK readiness to email preview retrieval.
- Added live retrieval boundary through the Microsoft Graph Client SDK.

### Security

- Retrieved only selected Outlook metadata fields and `bodyPreview`.
- Blocked full email body retrieval, mailbox mutation, source persistence, and task extraction.
- Kept tokens, authorization headers, encryption metadata, and raw mailbox payloads out of API responses, logs, tests, and documentation.

### Validation

- Added tests for normalization, query validation, mock retrieval, live boundary errors, safe API responses, and health safety.
- Passed `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- Source record persistence not implemented.
- AI task extraction not implemented.
- Not deployed.

### Next Milestone

- v0.7.0: Source Record Persistence after approval.

## [0.5.0] - 2026-06-29

### Added

- Microsoft Graph Client SDK transport layer.
- Safe request abstraction with fixed Microsoft Graph base URL.
- Retry, throttling, timeout, and pagination helpers.
- Typed Microsoft Graph errors with correlation IDs.

### Changed

- Extended health diagnostics with Graph client, retry policy, pagination helper, and token refresh placeholder status.

### Security

- Enforced relative Graph paths and rejected external or unsafe URLs.
- Kept tokens out of SDK responses, logs, and typed errors.
- Preserved refresh as a credential-state-machine placeholder.

### Validation

- Added SDK tests for safe paths, retry behavior, throttling, pagination, expired tokens, and secret-free errors.
- Passed `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- Outlook email retrieval not implemented.
- Not deployed.

### Next Milestone

- v0.6.0: Outlook Email Retrieval after approval.

## [0.4.0] - 2026-06-29

### Added

- Enterprise credential management layer.
- AES-256-GCM encryption service.
- Provider-agnostic credential repository.
- Credential lifecycle state machine.
- Credential audit placeholders.
- Architecture Decision Records and sequence diagrams.

### Changed

- Extended Prisma schema with `IntegrationCredential` and credential lifecycle states.
- Updated health dashboard to report credential storage, encryption, and token repository readiness.

### Security

- Added strong Microsoft token encryption key validation.
- Formalized secret-safe credential handling and state transitions.

### Validation

- Passed `pnpm db:generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Status

- Ready for review.
- Not deployed.

### Next Milestone

- v0.5.0: Microsoft Graph Client SDK and persistent credential wiring after approval.

## [0.3.0] - 2026-06-28

### Added

- Internal health check API and dashboard.
- Development log.
- Microsoft token storage planning.

### Changed

- Consolidated API key documentation.
- Added SDLC governance gates for phase progression.

### Security

- Health responses expose only safe configuration statuses.
- Token storage strategy blocks live ingestion until encrypted persistence exists.

### Validation

- Passed typecheck, lint, tests, and production build during the phase gate.

### Status

- Completed as Phase 2 infrastructure.

### Next Milestone

- v0.4.0: Enterprise credential management layer.

## [0.2.0] - 2026-06-28

### Added

- Microsoft OAuth foundation.
- Microsoft login, callback, and integration status routes.
- Read-only Microsoft Graph scope validation.

### Changed

- Added Microsoft Graph setup documentation and Phase 2 planning docs.

### Security

- Blocked write scopes including `Mail.Send`, `Mail.ReadWrite`, and `Calendars.ReadWrite`.
- Prevented token exposure in OAuth responses and status APIs.

### Validation

- Added Microsoft OAuth tests and passed the validation gate.

### Status

- Completed as Microsoft OAuth Foundation.

### Next Milestone

- v0.3.0: Phase 2 infrastructure and health readiness.

## [0.1.0] - 2026-06-28

### Added

- Initial PharmDIQ project foundation.
- Executive dashboard, task register, task detail, approvals, integrations, audit, settings, and daily report views.
- Prisma schema for core task intelligence entities.

### Changed

- Established Next.js, TypeScript, Prisma, PostgreSQL, Vitest, and ESLint project structure.

### Security

- Added human approval guardrails and secret placeholder policy.
- Established no-secrets-in-repo conventions.

### Validation

- Initial project validation covered typecheck, tests, and production build.

### Status

- Completed as Initial Project.

### Next Milestone

- v0.2.0: Microsoft OAuth Foundation.
