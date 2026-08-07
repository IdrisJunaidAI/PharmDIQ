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

Subfeature 2.13 Outlook Calendar Ingestion is implemented, validated, and awaiting user review. Do not begin Integration UI reconciliation, the Phase 2 completion report, or Phase 3 planning until the user explicitly authorizes the next gate.
