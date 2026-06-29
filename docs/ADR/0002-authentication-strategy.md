# ADR 0002: Authentication Strategy

## Context

PharmDIQ must connect to enterprise providers while preserving least privilege access and human approval boundaries. Microsoft Graph is the first provider, but future providers must use the same identity and credential management principles.

## Decision

PharmDIQ uses OAuth for third-party provider access. Provider credentials are exchanged server-side, encrypted before persistence, and never returned to the browser. OAuth scopes must be least privilege and read-only until human-approved external actions are implemented.

For Microsoft Graph Phase 2, approved scopes are limited to identity, profile, email read, calendar read, and offline access. Write scopes such as `Mail.Send`, `Mail.ReadWrite`, and `Calendars.ReadWrite` remain blocked.

## Alternatives Considered

- API keys for Microsoft Graph. Rejected because Graph uses OAuth consent and delegated access patterns.
- Broad OAuth scopes early in development. Rejected because PharmDIQ must prove least privilege before production use.
- Provider-specific credential logic for each connector. Rejected because it weakens consistency and auditability.

## Consequences

- Provider integrations must use a common credential repository.
- Live ingestion depends on encrypted token persistence.
- Admin health checks can identify missing or weak configuration without exposing credentials.
- OAuth credentials are managed by environment variables and deployment secrets only.

## Future Considerations

- Add first-party user authentication and RBAC.
- Add multi-user provider account ownership and delegation.
- Add reauthorization and disconnect flows.
- Add security review for every new provider scope set.
