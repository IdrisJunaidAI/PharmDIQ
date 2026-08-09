# Microsoft Graph Setup

## Purpose

Microsoft Graph powers Outlook email, Outlook calendar, and Teams ingestion.

Subfeature 2.4 adds mock-first Outlook email preview retrieval. Subfeature 2.5 adds source record persistence for normalized previews. PharmDIQ still does not retrieve full email bodies, modify mailbox state, or extract tasks.

## Azure App Registration

1. Open Microsoft Entra ID in the Azure portal.
2. Go to App registrations.
3. Create a new registration named `PharmDIQ`.
4. Choose the supported account type for the founder's Microsoft tenant.
5. Add the PharmDIQ web redirect URI:
   - Local: `http://localhost:3000/api/auth/microsoft/callback`
   - Production: `https://your-domain.com/api/auth/microsoft/callback`
6. Copy the Application client ID into `MICROSOFT_CLIENT_ID`.
7. Copy the Directory tenant ID into `MICROSOFT_TENANT_ID`.
8. Create a client secret and place the secret value in `MICROSOFT_CLIENT_SECRET`.
9. Set `MICROSOFT_REDIRECT_URI` to the exact redirect URI registered above.
10. Set `MICROSOFT_SCOPES` to the approved read-only scopes.

## Suggested Least-Privilege Scopes

- `offline_access`
- `openid`
- `profile`
- `email`
- `User.Read`
- `Mail.Read`
- `Calendars.Read`

Avoid write scopes until the Phase 8 approval workflow and delivery audit path are complete.

Do not request these scopes in Phase 2.1:

- `Mail.Send`
- `Mail.ReadWrite`
- `Calendars.ReadWrite`

## Local OAuth Routes

- Start Microsoft OAuth: `GET /api/auth/microsoft/login`
- OAuth callback: `GET /api/auth/microsoft/callback`
- Safe integration status: `GET /api/integrations/microsoft/status`
- Safe Outlook email previews: `GET /api/integrations/microsoft/outlook/emails`
- Safe bounded Outlook calendar previews: `GET /api/integrations/microsoft/outlook/calendar/events?start=<ISO>&end=<ISO>`

The login route validates Microsoft environment variables, creates a server-side OAuth state cookie, and redirects to Microsoft. The callback route validates provider errors, authorization code presence, and OAuth state.

## Token Handling

Subfeature 2.1 does not persist Microsoft access tokens or refresh tokens. If the callback token exchange succeeds, PharmDIQ creates only a token-handling placeholder and redirects to the integration page.

Encrypted token persistence is required before live Outlook email or calendar retrieval can run against real Microsoft data. Local development should keep `OUTLOOK_EMAIL_RETRIEVAL_MODE=mock`.

Local calendar retrieval must keep `OUTLOOK_CALENDAR_RETRIEVAL_MODE=mock`. Calendar requests require explicit timezone-qualified `start` and `end` values and cannot exceed 31 days. `persist=true` is explicit; retrieval never creates Tasks or changes Outlook events.

## Ingestion Plan

- Phase 2: Read Outlook email and calendar.
- Phase 3: Read Teams meeting metadata and transcripts where tenant policy allows.
- Normalize source payloads into `SourceRecord`.
- Extract task drafts with structured JSON validation.
- Deduplicate before writing to `Task`.
