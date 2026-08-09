# PharmDIQ Domain Model

PharmDIQ uses a lightweight domain-oriented structure under `src/domains/` to make ownership boundaries visible before the platform grows into more enterprise workflows.

This structure is intentionally conservative. Existing implementation files remain in `src/lib/` for now, and each domain index acts as a stable import boundary and migration target. Future subfeatures should move implementation code only when the move is low risk, well tested, and reviewed.

## Domain Import Rule

New application code should prefer importing through a domain boundary when a domain export exists:

```ts
import { OutlookEmailRetrievalService } from "@/domains/integrations";
```

Existing imports from `src/lib/` remain valid. Large import rewrites should be avoided unless they are part of a dedicated refactor with passing validation.

## AI

Path: `src/domains/ai/`

Purpose:

- Own the provider-agnostic AI Gateway, Prompt Builder Framework, provider registry, mock provider, live-provider placeholders, AI response contracts, safe errors, and future AI telemetry boundary.

Belongs here:

- AI Gateway interfaces and facade methods.
- Provider interfaces and provider registry.
- Deterministic mock provider behavior.
- Prompt Builder interfaces, base builders, sanitizers, and prompt versioning.
- AI response and request schemas.
- AI telemetry event contracts.
- Live AI provider placeholders until approved implementation.

Does not belong here:

- Final task extraction implementations.
- Task record persistence.
- Task deduplication.
- Source record persistence.
- Provider API keys or secret-bearing payloads.

## Credentials

Path: `src/domains/credentials/`

Purpose:

- Own encrypted credential handling, credential repositories, token lifecycle states, encryption utilities, and credential audit placeholders.

Belongs here:

- Credential repository interfaces and implementations.
- Token encryption and validation.
- Credential lifecycle state machine.
- Credential-specific audit event builders.

Does not belong here:

- Provider-specific API calls.
- Outlook email retrieval.
- Source record persistence.
- Frontend integration cards.

## Integrations

Path: `src/domains/integrations/`

Purpose:

- Own provider-aware integration boundaries, OAuth helpers, Microsoft Graph client transport, and provider retrieval services.

Belongs here:

- Microsoft OAuth configuration and callback helpers.
- Microsoft Graph Client SDK.
- Outlook email retrieval service.
- Zoom, Twilio, and future provider connector boundaries.

Does not belong here:

- Generic credential encryption internals.
- Persisted source record schemas.
- Task extraction or scoring logic.
- Report generation.

## Source Records

Path: `src/domains/source-records/`

Purpose:

- Own immutable persistence and normalization of provider payloads into auditable source records.

Belongs here:

- Source record repository interfaces and implementations.
- Source payload metadata schemas.
- Provider-to-source normalization boundaries.
- Source retention and audit metadata helpers.
- Duplicate detection and ingestion status helpers.

Does not belong here:

- Microsoft Graph transport code.
- AI task extraction prompts or validators.
- Final task register persistence.
- Mailbox mutation behavior.

## Tasks

Path: `src/domains/tasks/`

Purpose:

- Own task register behavior, task validation, advisory deduplication, extraction boundaries, confidence and explainability evaluation, priority scoring, and task persistence.

Belongs here:

- Task types and validation schemas.
- Task repository interfaces.
- Task extraction boundary.
- In-memory Task Candidate Extraction Engine.
- Task Candidate schema and validator.
- Confidence Engine, Explainability Engine, Business Rule Validator, and AI Decision Trace metadata for advisory candidates.
- Advisory Task Deduplication Engine, deterministic similarity scoring, task-like record adapters, batch comparison, and human review recommendations.
- Priority scoring.

Does not belong here:

- OAuth token handling.
- Provider API clients.
- Report formatting.
- Approval delivery enforcement.
- Source record mutation.
- Live AI provider calls.
- Automatic Task creation, Task updates, or candidate merges without a separately approved persistence subfeature.

## Reports

Path: `src/domains/reports/`

Purpose:

- Own report generation and future scheduled report workflows.

Belongs here:

- Daily report generation services.
- Report formatting and summary composition.
- Future report scheduling domain logic.

Does not belong here:

- Provider ingestion clients.
- Credential storage.
- Task extraction internals.

## Approvals

Path: `src/domains/approvals/`

Purpose:

- Own human approval workflows and external action guardrails.

Belongs here:

- Approval workflow services.
- External action approval assertions.
- Future approval state transitions.

Does not belong here:

- Email sending providers.
- Task scoring.
- Credential encryption.

## Audit

Path: `src/domains/audit/`

Purpose:

- Own provider-agnostic audit event contracts, validation, in-memory audit acceptance, future durable audit trails, and compliance evidence sinks.

Belongs here:

- Shared audit event schemas and categories.
- Audit event builder and validator.
- In-memory audit service and safe accepted-event responses.
- Future durable audit repositories.
- Future audit retention and query helpers.

Does not belong here:

- Provider-specific credential audit helpers until they are generalized through the shared contract.
- Frontend audit timeline presentation components.
- Raw provider payload storage.
- Secret-bearing logs, mailbox payloads, prompt text, or provider raw responses.

## Health

Path: `src/domains/health/`

Purpose:

- Own safe readiness and diagnostic reporting.

Belongs here:

- Health snapshot composition.
- Safe configuration status summaries.
- Future operational readiness checks.

Does not belong here:

- Secret values.
- Live mailbox payload checks.
- Database writes.
- Provider token decryption.

## Future Subfeature Guidance

- Add new domain code to the matching `src/domains/<domain>/` boundary when practical.
- If existing `src/lib/` code is already stable, re-export it first and move it later in a dedicated refactor.
- Do not mix provider transport, source persistence, task extraction, and approval behavior in one module.
- Keep source persistence separate from AI task extraction.
- Keep the AI Gateway separate from prompt building, task extraction, and task persistence.
- Keep credential lifecycle logic separate from provider clients.
- Keep health checks safe and status-only.
- Update this document when a new bounded context is added or ownership changes.

## Current Migration Plan

1. Keep most existing implementation files in `src/lib/` while Phase 2 continues.
2. Use `src/domains/*/index.ts` files as stable import boundaries.
3. Add source record persistence through `src/domains/source-records/` and `src/lib/source-records/`.
4. Add AI Gateway behavior through `src/domains/ai/` before any prompt builder or task extraction implementation.
5. Introduce new subfeature code through domain boundaries when the ownership is clear.
6. Move implementation files only in small, reviewed refactors with passing `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.
