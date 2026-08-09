# PharmDIQ Security Model

## Principles

- Least privilege access.
- No secrets in the frontend.
- No secrets committed to GitHub.
- OAuth for Microsoft and Zoom.
- Read-only ingestion until approval workflows are live.
- Human approval before external communication.
- Audit logs for sensitive actions.
- Role based access control.
- Separate source payloads from normalized task records where practical.
- Route future AI behavior through provider-agnostic gateway boundaries.
- Prepare for HIPAA-adjacent and pharma compliance-sensitive workflows.

## Credential Handling

Credentials must be stored in `.env.local` for local development or deployment secrets for hosted environments. Tokens obtained through OAuth must be encrypted before database storage.

Required secret placeholders live in `.env.example`.

## Enterprise Credential Management

Subfeature 2.2 adds a reusable credential management layer:

- AES-256-GCM encryption using Node.js crypto primitives.
- Random IV generation for every encryption operation.
- Authentication tag validation during decryption.
- Versioned encrypted payload format for future rotation.
- Provider-agnostic credential repository interfaces.
- Credential lifecycle statuses: Active, Pending Refresh, Refreshing, Expired, Revoked, and Invalid.
- Credential state machine with typed rejection for invalid transitions.
- Audit placeholders for credential saved, updated, refreshed, revoked, deleted, and rotated events.

PharmDIQ must never expose access tokens, refresh tokens, encryption keys, IVs, authentication tags, OAuth authorization codes, or provider secrets through browser storage, logs, health endpoints, dashboard pages, or public API responses.

Credential state transition audit events include user ID, provider, credential ID, correlation ID, action, result, source status, target status, and timestamp. They must never include credential secrets.

## Microsoft Graph Client SDK

Subfeature 2.3 adds a reusable Microsoft Graph Client SDK for future Microsoft 365 integrations. The SDK is a transport boundary only and does not implement Outlook email retrieval, calendar ingestion, Teams ingestion, source record persistence, or AI task extraction.

The SDK security rules are:

- Run only from server-side services.
- Use the credential repository for token lookup.
- Use the credential state machine for token refresh boundaries.
- Accept only relative Microsoft Graph paths.
- Reject full external URLs and unsafe path traversal.
- Never return access tokens or refresh tokens to callers.
- Never log authorization headers, bearer tokens, encrypted token payloads, or raw token metadata.
- Return typed safe errors with provider, correlation ID, retryable flag, and status code where available.
- Retry only safe retryable requests unless unsafe retry is explicitly configured by a server-side caller.

## Outlook Email Retrieval

Subfeature 2.4 adds read-only Outlook email preview retrieval. It retrieves selected metadata fields and `bodyPreview` only.

Security rules:

- Use mock mode by default for local development and automated tests.
- Use live mode only when explicitly configured.
- Use `Mail.Read` only; do not request write scopes.
- Do not retrieve full email bodies, unique bodies, attachments, or MIME content.
- Do not send email, delete messages, mark messages as read, move messages, or update mailbox state.
- Persist source records only through the approved source-record persistence service.
- Do not run AI task extraction against Outlook previews until the approved extraction subfeature.
- Do not expose access tokens, refresh tokens, authorization headers, encryption metadata, or raw mailbox payloads in frontend components, API responses, logs, errors, tests, or documentation.

## Source Record Persistence

Subfeature 2.5 adds immutable source record persistence for normalized Outlook email previews. Source records are the bridge between external communication systems and future AI task intelligence.

Security rules:

- Store only normalized metadata, sender/participant metadata, body preview, provider IDs, and safe operational metadata.
- Never store access tokens, refresh tokens, authorization headers, encryption keys, encrypted credential payloads, or full mailbox bodies.
- Never expose raw mailbox payloads through frontend components, API responses, logs, errors, tests, or documentation.
- Never delete source records through application repository behavior.
- Update only metadata when duplicate detection or operational annotations require it.
- Require `userId` for Source Record reads, listings, conversation lookup, duplicate lookup, metadata updates, and repository-backed AI extraction.
- Enforce provider identity uniqueness as `(userId, provider, sourceType, externalId)` so another user's evidence can never become `duplicateOf` or a metadata update target.
- Resolve concurrent same-owner provider identity conflicts through repository-level idempotent creation; do not translate unrelated database failures into duplicates.
- Keep the reviewed tenant-isolation migration artifact non-executed until database ownership, drift, backup, locking, rollback, and execution approval gates are complete.
- Keep AI task extraction and task deduplication disabled until later approved subfeatures.

Calendar evidence uses the same immutable repository through a calendar-specific adapter; it is not forced through the email-specific persistence service.

## Outlook Calendar Ingestion

Subfeature 2.13 adds bounded, read-only Outlook calendar event retrieval and calendar-specific Source Record persistence.

- Require `Calendars.Read`; reject configurations containing `Calendars.ReadWrite`.
- Use mock mode by default and do not call Microsoft Graph during automated tests.
- Require explicit timezone-qualified start and end values and cap each request at 31 days.
- Use only GET-based `calendarView` pagination through the existing safe Microsoft Graph transport.
- Do not create, update, delete, accept, decline, cancel, share, subscribe to, or otherwise mutate calendar events.
- Do not return or persist attendee lists, organizer addresses, event bodies, HTML, attachments, raw Graph payloads, credentials, or authorization headers.
- Use occurrence identity for immutable duplicate detection; do not treat recurring instances as email messages.
- Do not create Tasks or call AI providers from calendar ingestion.
- Report mock validation separately from live tenant readiness.

## AI Gateway

Subfeatures 2.6.1, 2.6.2, 2.6.3, and 2.6.4 add a provider-agnostic AI Gateway foundation, Prompt Builder Framework, in-memory AI Task Candidate Extraction Engine, and Confidence and Explainability Engine. The gateway exposes structured output, summary, and classification methods while keeping live AI providers disabled until later approval. The Prompt Builder prepares reusable prompt packages. The extractor produces advisory Task Candidates only. Confidence and explainability services evaluate candidates, apply business rules, flag human review needs, and prepare in-memory AI Decision Traces.

Security rules:

- Use deterministic mock mode by default.
- Do not call real AI providers in this subfeature.
- Do not require AI provider API keys for local development or automated tests.
- Keep OpenAI, Azure OpenAI, Anthropic, Gemini, and local model providers as unavailable placeholders until approved.
- Do not expose prompts, raw provider payloads, API keys, authorization headers, tokens, source record payloads, or mailbox payloads in AI responses, errors, logs, tests, documentation, or health output.
- Keep AI output advisory, structured, explainable, validated, and provider agnostic.
- Do not let AI bypass business validation, source record immutability, task review, approval workflows, or domain rules.
- Do not create Task records, update Task records, merge candidates, or persist AI-derived decisions until later approved subfeatures.
- Redact sensitive prompt metadata before prompt packages are returned.
- Reject full raw provider payloads or credential payloads before prompt packages are built.
- Track source record IDs and correlation IDs without exposing full source payloads.
- Keep Task Candidates in memory until persistence is explicitly approved.
- Keep AI Decision Traces in memory until persistence is explicitly approved.
- Do not mutate Source Records during candidate extraction.
- Keep low-confidence candidates flagged for human review and avoid invented due dates, owners, companies, dependencies, critical priority, or severe risk.
- Do not let confidence bands bypass human review, business validation, future deduplication, approval workflows, or source evidence requirements.
- Flag missing source evidence, inferred owners, inferred deadlines, vague next actions, escalation language, executive approval language, and compliance-sensitive language for human review.
- Do not modify Outlook, send email, update calendars, or perform automatic Task changes during candidate extraction.

## Task Deduplication

Subfeature 2.7 adds advisory deterministic Task Deduplication. It compares Task Candidates against task-like records, mock fixtures, other candidates in the same extraction batch, source record IDs, conversation IDs, message IDs, candidate text fields, ownership fields, due dates, risk, business context, dependencies, and stakeholders.

Security rules:

- Return deduplication recommendations in memory only.
- Do not create Task records.
- Do not update Task records.
- Do not merge candidates automatically.
- Do not mutate Source Records.
- Do not modify Outlook, update calendars, send emails, or call external systems.
- Do not call AI providers for deduplication.
- Keep output evidence limited to controlled signal names, scores, weights, and safe IDs.
- Do not expose source payloads, mailbox bodies, prompts, tokens, authorization headers, credential metadata, or raw sensitive text in deduplication outcomes, health output, logs, errors, tests, or documentation.
- Route medium similarity, conflicting owners, conflicting due dates, same-source divergent actions, related candidates, high-risk candidates, high business impact, and low-confidence candidates to human review.

## Approval Controls

PharmDIQ must never send:

- Email replies.
- SMS replies.
- Calendar updates.
- Meeting responses.
- Delegation messages.
- Reminders to external parties.

without an approved approval record.

## Audit Events

Subfeature 2.8 adds a provider-agnostic Audit Logging Framework for AI and workflow decisions. Audit events are validated before acceptance and remain in memory until durable persistence is separately approved.

Current audit events support:

- Task Candidate extraction.
- Confidence evaluation.
- Explainability preparation.
- Deduplication evaluation.
- Possible duplicate, possible update, and related candidate detection.
- Human review requirements.
- Prompt build events.
- AI Gateway invocation and mock provider use.
- Validation pass/fail events.
- Health check evaluation.

Security rules:

- Validate audit events before accepting them.
- Keep audit events in memory only until durable persistence is separately approved.
- Do not persist review queues.
- Do not expose secrets, OAuth tokens, API keys, authorization headers, encryption keys, refresh tokens, access tokens, raw provider payloads, prompt text, mailbox payloads, full email bodies, or encryption metadata in audit events, logs, errors, tests, documentation, health output, or API responses.
- Keep audit evidence limited to safe IDs, event types, categories, statuses, confidence values, controlled metadata, warnings, and errors.
- Do not create or update Task records through audit logging.
- Do not mutate Source Records, Outlook, calendars, email, or external systems through audit logging.

## Integration Testing Framework

Subfeature 2.9 adds mock-first integration testing for Phase 2 domain boundaries. The framework verifies that Source Records, Prompt Builder, AI Gateway mock provider, Task Candidate Extraction, Confidence and Explainability, AI Decision Trace preparation, Task Deduplication, Audit Logging, Health API, and the Health Dashboard integrate safely.

Security rules:

- Use deterministic fixtures, mock providers, in-memory repositories, and safe placeholders only.
- Do not require Microsoft tenant access, OpenAI keys, Azure keys, Anthropic keys, Gemini keys, live Outlook mailbox access, production database access, production credentials, or client secrets.
- Use synthetic unsafe markers only to prove rejection, redaction, or exclusion behavior.
- Do not include real secrets, OAuth tokens, API keys, authorization headers, encryption keys, mailbox payloads, raw AI provider payloads, or private credential metadata in fixtures.
- Verify that integration outputs do not expose synthetic unsafe markers.
- Verify that errors remain typed or safely normalized and preserve request IDs or correlation IDs where available.
- Verify that integration paths do not create Task records, update Task records, persist review queues, mutate Source Records, modify Outlook, modify calendars, send email, or call external systems.
- Keep integration testing and end-to-end workflow testing mock-first until live providers, persistence, and deployment are separately approved.

## End to End Workflow Testing

Subfeature 2.9.1 adds mock-first End to End Workflow Testing for the advisory executive intelligence pipeline. The tests validate workflow behavior from synthetic source evidence through prompt building, mock AI Gateway response handling, Task Candidate Extraction, Confidence and Explainability, Task Deduplication, Audit Logging, human review routing, traceability, and safe health output.

Security rules:

- Use deterministic synthetic fixtures, mock providers, in-memory repositories, and safe placeholders only.
- Do not require Microsoft tenant access, live Outlook mailbox access, OpenAI keys, Azure keys, Anthropic keys, Gemini keys, production database access, production credentials, or client secrets.
- Use synthetic unsafe markers only to prove rejection, redaction, or exclusion behavior.
- Do not expose synthetic unsafe markers, real secrets, OAuth tokens, API keys, authorization headers, encryption keys, mailbox payloads, raw AI provider payloads, or private credential metadata in e2e outputs.
- Verify happy path, duplicate, update, related, low-confidence, security-boundary, and controlled failure scenarios remain advisory and safely traceable.
- Verify workflow IDs, request IDs, correlation IDs, source record IDs, task candidate IDs, and audit event IDs are preserved without exposing sensitive payloads.
- Verify e2e paths do not create Task records, update Task records, persist review queues, mutate Source Records, modify Outlook, modify calendars, send email, call Microsoft Graph, call live AI providers, or deploy.

## Compliance-Sensitive Categories

The task schema includes flags for quality, regulatory, audit, patient safety, data integrity, vendor qualification, controlled documents, CAPA, complaints, and inspection readiness.

## Deployment Readiness Security Review

Subfeature 2.11 reviews security readiness without deploying or connecting live systems.

Current security readiness:

- Secret exposure protections are healthy for current mock-first scope.
- OAuth and credential foundations exist, but live tenant operations require review.
- Microsoft scopes remain read-only.
- CI does not require secrets and does not call live providers.
- Mock-first tests verify no external mutation.
- Prompt and audit boundaries reject unsafe raw payload markers.
- Durable audit persistence is not implemented.
- Review queue persistence is not implemented.
- Production RBAC hardening is not complete.
- Production secrets are not configured.
- Client UAT is not complete.

Production deployment remains No-Go.

Future staging planning is Conditional Go, but staging deployment remains No-Go until staging secrets, database, monitoring, rollback validation, and approval gates are complete.

## Observability Security Rules

Subfeature 2.12 adds safe observability utilities.

Security rules:

- Redact authorization headers, tokens, API keys, client secrets, passwords, database URLs, encryption keys, mailbox bodies, raw Microsoft Graph payloads, raw AI provider payloads, and prompt text before log emission.
- Use injected log sinks only; do not configure production log shipping in this subfeature.
- Keep metrics free of mailbox contents, raw provider payloads, prompts, tokens, client identifiers, and patient or client-identifying content.
- Use request IDs and correlation IDs for traceability without exposing sensitive payloads.
- Do not connect monitoring vendors, live providers, staging, production, or external systems.
- Do not create Task records, persist review queues, mutate Source Records, or mutate Outlook.

## Production Hardening

Before production use:

- Add full authentication and session management.
- Add RBAC middleware.
- Encrypt OAuth tokens using `TOKEN_ENCRYPTION_KEY`.
- Add request logging and anomaly detection.
- Add rate limiting on API routes.
- Configure backup and restore for PostgreSQL.
- Run dependency and secret scanning in CI.
- Add data retention and legal hold policies.
