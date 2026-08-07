# SDLC Governance

PharmDIQ supports executive decision making in pharmaceutical and healthcare contexts, so development must follow a production-grade Software Development Life Cycle.

## Core Rule

Never proceed directly from implementation to deployment.

Never deploy automatically.

Every phase must stop at a quality gate and wait for explicit user approval before the next phase begins.

## Phase Gate Requirements

Each completed phase must include:

- Code review.
- Documentation update.
- Unit testing.
- Integration testing where applicable.
- End to end testing where applicable.
- Security validation.
- Performance validation where applicable.
- Bug fixes.
- User Acceptance Testing readiness.

Deployment is not permitted until all required testing and validation phases pass successfully.

## Pull Request and Branch Validation

Pull requests and protected branch pushes should pass GitHub Actions CI before review completion or merge.

The current CI quality gates are:

- `pnpm prisma generate`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm test`
- `pnpm build`
- `git diff --check`

CI must use safe placeholder or mock-only behavior. CI must not require live provider credentials, production secrets, production databases, external system mutation, staging deployment, or production deployment.

## Recommended Branch Protection

Recommended future branch protection rules should be configured in GitHub repository settings, not from application code:

- Require CI checks to pass.
- Require pull request review.
- Require branches to be up to date before merge.
- Block force pushes.
- Block direct pushes to `main`.
- Consider signed commits only if the project chooses that later.

Availability and enforcement may depend on GitHub repository plan and repository settings.

## Required Phase Completion Report

At the completion of every phase, provide:

- What was completed.
- Files created or modified.
- How to run locally.
- How to test locally.
- Known limitations.
- Outstanding issues.
- The next implementation phase.
- Required API keys, OAuth configuration, database setup, or deployment secrets.
- Go/No Go recommendation for proceeding to the next phase.

## Deployment Approval Gate

Before any production deployment, generate a Deployment Readiness Report covering:

- Architecture.
- Security.
- Testing.
- Documentation.
- Infrastructure.
- Secrets and OAuth configuration.
- Database migrations.
- Rollback strategy.
- Monitoring.
- Backups.
- Operational readiness.
- Known risks.
- Final Go/No Go recommendation.

Wait for explicit user approval before deploying.

## Deployment Readiness Review Status

Subfeature 2.11 creates the current Deployment Readiness Report, Risk Register, Environment Variable Inventory, Rollback Plan draft, and Staging Readiness Checklist.

Subfeature 2.12 creates the Observability and Operations Foundation, including safe structured logging, redaction, metrics catalog, trace context, operations runbook, incident response draft, observability plan, and traceability guide.

The current decisions are:

- Future staging planning: Conditional Go.
- Staging deployment: No-Go until checklist blockers are closed.
- Production deployment: No-Go.
- Client UAT: No-Go until staging and UAT gates are approved.

## Current Standing Instruction

Phase 2 remediation and its reviewed migration artifact were committed in `7da094be8ad584597a4e0af5d93e16f1d744e9b0`, and CI against that remediation commit passed. The artifact is NOT EXECUTED, no database has been post-migration validated, and PR #1 remains unmerged. Release closure remains suspended pending fresh independent review of the current PR head. Do not execute the migration, merge, tag, release, deploy, begin an engineering readiness workstream, or begin Phase 3 until the user explicitly authorizes the applicable next gate.

## Release Version Policy

- Annotated or lightweight Git tags are the canonical identifiers for released repository checkpoints.
- `CHANGELOG.md` must use the corresponding tag version for released entries and must distinguish unreleased recommendations from completed releases.
- `package.json` currently retains the historical application-manifest version `0.1.0`; it is not the authoritative release identifier in the current repository state.
- At the next explicitly authorized release checkpoint, the package version should be reconciled with the release tag as one reviewed change. It must not be changed during documentation reconciliation alone.
- The latest existing release is `v0.11.0`. The recommended next release for completed Phase 2, including Outlook calendar ingestion, is `v0.12.0`; no tag or package-version change is authorized by this completion gate.

## Canonical Roadmap Governance

`docs/PRODUCT_REQUIREMENTS.md` is authoritative for product phase numbering: Phase 3 is Teams, followed by Zoom, SMS and calls, AI intelligence, scheduled reporting, approval delivery, production hardening, and multi-company administration. Staging is an engineering or release-readiness gate and does not renumber product phases.
