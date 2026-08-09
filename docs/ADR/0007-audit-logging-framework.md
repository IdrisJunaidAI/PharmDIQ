# ADR 0007: Audit Logging Framework

## Context

PharmDIQ now has controlled AI and workflow foundations for Task Candidate extraction, confidence and explainability, and advisory deduplication. These decisions must become traceable and reviewable before future review queues, Task persistence, or external actions are introduced.

The Project Constitution requires AI and workflow behavior to remain provider agnostic, explainable, auditable, secret-safe, validated, and subject to human review where appropriate.

## Decision

PharmDIQ introduces a provider-agnostic Audit Logging Framework under `src/domains/audit/`.

The framework includes:

- Strongly typed `AuditEvent` contract.
- Event types for Task Candidate extraction, confidence, explainability, deduplication, human review, prompt building, AI Gateway use, mock provider use, validation, and health checks.
- Event categories for AI, prompts, task intelligence, confidence, explainability, deduplication, human review, validation, and health.
- Fluent Audit Event Builder.
- Audit Validator that rejects malformed events, secret-shaped values, unsafe metadata keys, raw provider payload markers, prompt text leakage, and mailbox payload leakage.
- In-memory Audit Service with safe accepted-event responses.

## Audit Philosophy

Audit events are evidence of system decisions, not authority to make business changes. They must support future review, governance, troubleshooting, compliance readiness, and executive trust while avoiding sensitive payload exposure.

Audit events should answer:

- What happened?
- Which component acted?
- Which provider boundary was involved?
- Which request and correlation IDs link the flow?
- Which source records and task candidates were involved?
- Was human review required?
- Which confidence, deduplication, validation, and business-rule signals were present?

## Traceability

Every event supports request ID, correlation ID, source record IDs, and task candidate IDs. These fields provide end-to-end traceability across prompt construction, AI Gateway calls, mock provider behavior, candidate extraction, confidence evaluation, explainability preparation, deduplication evaluation, and human review flags.

## Provider Independence

The audit contract uses provider strings and component names rather than provider SDK types. Future OpenAI, Azure OpenAI, Anthropic, Gemini, local model, Microsoft, Zoom, Twilio, or other provider events can use the same audit contract without coupling business logic to provider-specific payloads.

## Future Persistence

Subfeature 2.8 is in memory only. Durable audit persistence requires a separately approved repository boundary, database model or event sink, retention policy, access control model, query strategy, backup and restore consideration, and monitoring approach.

## Future Compliance Support

The framework prepares PharmDIQ for future compliance and governance needs by validating event shape, rejecting unsafe payloads, preserving correlation IDs, and separating audit metadata from raw source payloads or provider responses.

## Alternatives Considered

- Persist audit events immediately. Rejected because durable audit storage needs approved retention, access control, migration, and operational readiness design.
- Log raw provider payloads for debugging. Rejected because this would risk mailbox payload, token, prompt, or provider response exposure.
- Build provider-specific audit models. Rejected because PharmDIQ requires provider-agnostic auditability across integrations and AI providers.

## Consequences

- AI and workflow events can be validated and recorded in memory for tests and future orchestration.
- Future persistence can reuse the same event contract.
- Health diagnostics can report audit readiness safely.
- Audit events do not create Tasks, update Tasks, persist review queues, mutate Source Records, modify Outlook, update calendars, send emails, or call external systems.

## Security Rules

- Validate audit events before acceptance.
- Reject secrets, OAuth tokens, API keys, authorization headers, encryption keys, refresh tokens, access tokens, raw provider payloads, prompt text, mailbox bodies, full email bodies, and unsafe metadata keys.
- Keep current audit events in memory only.
- Do not persist review queues.
- Do not mutate Task records, Source Records, Outlook, calendars, email, or external systems.
- Keep audit metadata controlled, bounded, and safe for future governance workflows.

## Future Considerations

- Add durable audit persistence after review.
- Add audit event query APIs with RBAC.
- Add audit retention, legal hold, and export policies.
- Add monitoring and alerting for audit event rejection rates.
- Connect audit events to future review queues and Task persistence only after explicit approval.
