# Phase 2 Outlook Integration

Phase 2 connects PharmDIQ to Microsoft Graph for Outlook email and calendar ingestion.

Development is broken into controlled subfeatures. Each subfeature stops at an SDLC quality gate and waits for explicit approval before continuing.

## Subfeature Order

1. Microsoft OAuth setup.
2. Enterprise identity and credential management layer.
3. Outlook email ingestion.
4. Outlook calendar ingestion.
5. Source records database model.
6. Task candidate extraction.
7. Task deduplication against task register.
8. Audit logging.
9. Integration UI updates.
10. Testing and validation.
11. Documentation cleanup and Phase 2 completion report.

## Subfeature 2.1: Microsoft OAuth Setup

Implemented scope:

- Microsoft OAuth environment validation.
- Read-only scope enforcement.
- Microsoft login route.
- OAuth callback route.
- Server-side OAuth state validation.
- Secure token-handling placeholder.
- Safe Microsoft integration status endpoint.
- Tests for configuration, URL generation, callback errors, state validation, and environment loading.

## OAuth Routes

- `GET /api/auth/microsoft/login`
- `GET /api/auth/microsoft/callback`
- `GET /api/integrations/microsoft/status`

## Required Environment Variables

- `MICROSOFT_CLIENT_ID`
- `MICROSOFT_CLIENT_SECRET`
- `MICROSOFT_TENANT_ID`
- `MICROSOFT_REDIRECT_URI`
- `MICROSOFT_SCOPES`

## Approved Scopes

```text
offline_access openid profile email User.Read Mail.Read Calendars.Read
```

## Blocked Scopes

```text
Mail.Send Mail.ReadWrite Calendars.ReadWrite
```

## Token Storage Limitation

Subfeature 2.1 intentionally does not persist Microsoft tokens. The callback can complete token exchange, but PharmDIQ stores only a placeholder status and never returns tokens to the browser or logs.

Encrypted token persistence and migration approval are required before any future subfeature can ingest live Outlook email or calendar data.

## Subfeature 2.2: Enterprise Identity and Credential Management Layer

Implemented scope:

- AES-256-GCM encryption service.
- Microsoft token encryption key validation.
- Provider-agnostic credential repository interface.
- Credential lifecycle statuses.
- Prisma `IntegrationCredential` schema.
- Token refresh and revocation placeholders.
- Credential audit event placeholders.
- Health dashboard credential, encryption, and repository status.
- ADR documentation for architecture, authentication, token storage, and integration strategy.

Subfeature 2.2 does not implement Outlook email ingestion, calendar ingestion, Microsoft Graph email retrieval, Teams, Zoom, SMS, or deployment.

## Security Rules

- Do not send emails.
- Do not modify calendar events.
- Do not delete messages.
- Do not mark messages as read.
- Do not expose access tokens or refresh tokens in logs, frontend, browser storage, or API responses.
- Use environment variables only for credentials.
- Persist refresh tokens only after encrypted token storage is implemented.
