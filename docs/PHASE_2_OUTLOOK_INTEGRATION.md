# Phase 2 Outlook Integration

Phase 2 connects PharmDIQ to Microsoft Graph for Outlook email and calendar ingestion.

Development is broken into controlled subfeatures. Each subfeature stops at an SDLC quality gate and waits for explicit approval before continuing.

## Subfeature Order

1. Microsoft OAuth setup.
2. Outlook email ingestion.
3. Outlook calendar ingestion.
4. Source records database model.
5. Task candidate extraction.
6. Task deduplication against task register.
7. Audit logging.
8. Integration UI updates.
9. Testing and validation.
10. Documentation cleanup and Phase 2 completion report.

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

Encrypted token persistence must be added before Subfeatures 2.2 and 2.3 can ingest live Outlook email and calendar data.

## Security Rules

- Do not send emails.
- Do not modify calendar events.
- Do not delete messages.
- Do not mark messages as read.
- Do not expose access tokens or refresh tokens in logs, frontend, browser storage, or API responses.
- Use environment variables only for credentials.
- Persist refresh tokens only after encrypted token storage is implemented.
