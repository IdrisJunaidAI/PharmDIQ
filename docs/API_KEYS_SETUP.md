# PharmDIQ API Keys and Secrets Setup

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Add real values only to `.env.local` for local development or to the deployment platform secret manager for hosted environments.

## Required Variables

- `OPENAI_API_KEY`: Used by the AI task extraction layer.
- `OPENAI_TASK_MODEL`: Model used for structured task extraction.
- `MICROSOFT_CLIENT_ID`: Microsoft Entra app registration client ID.
- `MICROSOFT_CLIENT_SECRET`: Microsoft Entra client secret value.
- `MICROSOFT_TENANT_ID`: Microsoft tenant ID.
- `MICROSOFT_REDIRECT_URI`: OAuth callback URI registered in Microsoft Entra ID.
- `MICROSOFT_SCOPES`: Read-only Microsoft Graph scopes.
- `OUTLOOK_EMAIL_RETRIEVAL_MODE`: Use `mock` for safe local testing or `live` only after credential review.
- `MICROSOFT_GRAPH_PROVIDER_ACCOUNT_ID`: Connected Microsoft account identifier used by live Outlook retrieval.
- `ZOOM_CLIENT_ID`: Zoom OAuth client ID.
- `ZOOM_CLIENT_SECRET`: Zoom OAuth client secret.
- `TWILIO_ACCOUNT_SID`: Twilio account SID.
- `TWILIO_AUTH_TOKEN`: Twilio auth token.
- `DATABASE_URL`: PostgreSQL connection string.
- `NEXTAUTH_SECRET`: Future authentication session secret.
- `APP_BASE_URL`: Local or production application URL.
- `CRON_SECRET`: Bearer secret for scheduled report endpoint.
- `MICROSOFT_TOKEN_ENCRYPTION_KEY`: Base64 32-byte key for Microsoft credential encryption in Subfeature 2.2.
- `TOKEN_ENCRYPTION_KEY`: Legacy placeholder for future generalized credential key migration.

## Microsoft Graph Scope Policy

Use:

```text
offline_access openid profile email User.Read Mail.Read Calendars.Read
```

Do not use:

```text
Mail.Send Mail.ReadWrite Calendars.ReadWrite
```

PharmDIQ must not send email, modify calendar events, delete messages, mark messages as read, or retrieve full message bodies during Phase 2 email preview retrieval.

## Secret Safety

Never commit `.env.local`, access tokens, refresh tokens, client secrets, tenant secrets, or OAuth authorization codes.

Subfeature 2.1 stores no Microsoft tokens. Encrypted token persistence must be implemented before live ingestion.

## Credential Encryption Policy

`MICROSOFT_TOKEN_ENCRYPTION_KEY` is required before Microsoft tokens can be persisted. The key must provide at least 32 bytes of key material and must not be a placeholder, short value, repeated string, or common weak secret. Health checks report only safe configured, missing, placeholder, mocked, healthy, or unavailable status values.

## Local Development

The app renders with demo data when `DATABASE_URL` is not configured. Persistent task storage and Microsoft token persistence require a real PostgreSQL connection. Outlook email preview retrieval runs in explicit mock mode until `OUTLOOK_EMAIL_RETRIEVAL_MODE=live`, encrypted Microsoft credentials, and `MICROSOFT_GRAPH_PROVIDER_ACCOUNT_ID` are configured.
