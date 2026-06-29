# ADR 0004: Integration Architecture

## Context

PharmDIQ will integrate with many enterprise providers. Each provider has different OAuth details, APIs, rate limits, payload shapes, and data permissions, but credential lifecycle and audit requirements are common.

## Decision

PharmDIQ uses a provider-agnostic credential repository and provider-specific connector modules. Connectors must request tokens from the shared credential layer and must not store or expose tokens themselves.

The credential repository supports save, load, update, rotate, revoke, delete, list, secure retrieval, expiration detection, refresh placeholders, revocation placeholders, and status management.

## Alternatives Considered

- Build each connector as a full independent module with its own token storage. Rejected because it increases security drift.
- Build only Microsoft-specific credential handling. Rejected because future integrations would duplicate sensitive logic.
- Start live ingestion before persistent credential lifecycle exists. Rejected because token handling would be incomplete.

## Consequences

- Adding future providers requires less credential management code.
- Provider integrations can be tested with mocked credentials before live access.
- Repository abstractions make persistent and local-development behavior easier to separate.
- Integration readiness can be reported through health checks without exposing secrets.

## Future Considerations

- Add provider-specific rate limit and retry policies.
- Add connector-level source record normalization.
- Add per-provider consent and scope governance.
- Add integration-level operational dashboards.
