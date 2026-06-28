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
- `ZOOM_CLIENT_ID`: Zoom OAuth client ID.
- `ZOOM_CLIENT_SECRET`: Zoom OAuth client secret.
- `TWILIO_ACCOUNT_SID`: Twilio account SID.
- `TWILIO_AUTH_TOKEN`: Twilio auth token.
- `DATABASE_URL`: PostgreSQL connection string.
- `NEXTAUTH_SECRET`: Future authentication session secret.
- `APP_BASE_URL`: Local or production application URL.
- `CRON_SECRET`: Bearer secret for scheduled report endpoint.
- `TOKEN_ENCRYPTION_KEY`: Base64 32-byte key for future encrypted token storage.

## Microsoft Graph Scope Policy

Use:

```text
offline_access openid profile email User.Read Mail.Read Calendars.Read
```

Do not use:

```text
Mail.Send Mail.ReadWrite Calendars.ReadWrite
```

PharmDIQ must not send email, modify calendar events, delete messages, or mark messages as read during Phase 2.

## Secret Safety

Never commit `.env.local`, access tokens, refresh tokens, client secrets, tenant secrets, or OAuth authorization codes.

Subfeature 2.1 stores no Microsoft tokens. Encrypted token persistence must be implemented before live ingestion.

## Local Development

The app renders with demo data when `DATABASE_URL` is not configured. Persistent task storage and Microsoft token persistence require a real PostgreSQL connection.
