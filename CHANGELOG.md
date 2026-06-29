# Changelog

All notable PharmDIQ release changes are documented here.

This file follows the spirit of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses release-oriented summaries. Detailed engineering notes remain in `docs/DEVELOPMENT_LOG.md`.

## [Unreleased]

### Added

- No unreleased features documented yet.

### Changed

- No unreleased changes documented yet.

### Security

- No unreleased security changes documented yet.

### Validation

- No unreleased validation results documented yet.

### Status

- Awaiting review of the Phase 2 credential infrastructure work.

### Next Milestone

- v0.5.0: Microsoft Graph Client SDK and credential persistence wiring, subject to SDLC approval.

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
