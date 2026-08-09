# ADR 0004: Integration Architecture

## Context

PharmDIQ will integrate with many enterprise providers. Each provider has different OAuth details, APIs, rate limits, payload shapes, and data permissions, but credential lifecycle and audit requirements are common.

## Decision

PharmDIQ uses a provider-agnostic credential repository and provider-specific connector modules. Connectors must request tokens from the shared credential layer and must not store or expose tokens themselves.

The credential repository supports save, load, update, rotate, revoke, delete, list, secure retrieval, expiration detection, refresh placeholders, revocation placeholders, and status management.

Subfeature 2.3 adds a Microsoft Graph Client SDK transport layer. Microsoft 365 services must call this SDK instead of constructing Microsoft Graph requests directly. The SDK fixes the base URL to Microsoft Graph, accepts only safe relative paths, retrieves tokens through the credential repository, exposes typed safe errors, supports retry and throttling rules, and provides a pagination helper for `@odata.nextLink`.

Subfeature 2.4 adds an Outlook Email Retrieval service above the Microsoft Graph Client SDK. The service normalizes selected `/me/messages` metadata into `outlook_email` previews, supports explicit mock mode, and keeps live mailbox access behind encrypted credential and review gates. It does not persist source records or perform AI task extraction.

The lightweight domain structure exposes integration code through `src/domains/integrations/`. This gives future provider work a stable import boundary without moving existing Microsoft, Zoom, or Twilio implementation files in this architecture-only step.

Subfeature 2.5 connects normalized Outlook email previews to provider-agnostic source record persistence. Integration services remain responsible for provider retrieval and normalization, while the source-record domain owns immutable storage, metadata-only updates, and duplicate detection before insert.

Subfeature 2.13 adds a separate Outlook Calendar Retrieval service above the same Microsoft Graph Client SDK. It uses bounded read-only `calendarView` queries, returns provider-neutral metadata-only event previews, and delegates immutable persistence to a calendar-specific Source Record adapter. Calendar occurrence identity combines calendar ID, provider event/occurrence ID, and occurrence start; series master ID is grouping metadata rather than the unique occurrence key.

Independent-review remediation makes `userId` part of every Source Record ownership and provider-identity boundary. The repository owns idempotent creation, uses `(userId, provider, sourceType, externalId)` as the database uniqueness authority, resolves only matching uniqueness conflicts as duplicates, and requires owner context for reads, conversations, listings, and metadata annotations.

The database transition is captured as a reviewed, non-executed standalone SQL artifact under `prisma/migration-artifacts/`. It is intentionally not presented as deployable Prisma migration history because the repository has not established a baseline. Baseline adoption and database execution require separate approval.

## Alternatives Considered

- Build each connector as a full independent module with its own token storage. Rejected because it increases security drift.
- Build only Microsoft-specific credential handling. Rejected because future integrations would duplicate sensitive logic.
- Start live ingestion before persistent credential lifecycle exists. Rejected because token handling would be incomplete.

## Consequences

- Adding future providers requires less credential management code.
- Provider integrations can be tested with mocked credentials before live access.
- Repository abstractions make persistent and local-development behavior easier to separate.
- Integration readiness can be reported through health checks without exposing secrets.
- Future Microsoft 365 integrations share one request, retry, throttling, error, and pagination boundary.
- Email preview retrieval is separated from future source persistence and extraction workflows.
- Provider connectors have a domain import boundary while existing implementation imports remain stable.
- Source record persistence is separated from future AI task extraction and task deduplication.
- Email and calendar normalizers remain separate because message and recurring-occurrence identity have different semantics.
- Confidence and Explainability remain in the task domain and do not mutate provider integrations or source records.
- Advisory Task Deduplication remains in the task domain and does not mutate provider integrations, Outlook, calendars, or source records.

## Future Considerations

- Add provider-specific rate limit and retry policies beyond the Microsoft Graph SDK defaults.
- Add connector-level source record normalization.
- Add durable audit persistence and review queues as separate approved subfeatures.
- Add per-provider consent and scope governance.
- Add integration-level operational dashboards.
