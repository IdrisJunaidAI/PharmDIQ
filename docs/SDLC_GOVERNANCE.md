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

## Current Standing Instruction

After Phase 1, do not begin Phase 2 until the user explicitly authorizes it.
