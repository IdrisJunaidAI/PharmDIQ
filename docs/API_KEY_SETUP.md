# PharmDIQ API Key Setup

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Add real values only to `.env.local` or your deployment platform secret manager.

## Required Variables

- `OPENAI_API_KEY`: Used by the AI task extraction layer.
- `MICROSOFT_CLIENT_ID`: Azure app client ID.
- `MICROSOFT_CLIENT_SECRET`: Azure app client secret.
- `MICROSOFT_TENANT_ID`: Microsoft tenant ID.
- `MICROSOFT_REDIRECT_URI`: OAuth callback URI registered in Microsoft Entra ID.
- `MICROSOFT_SCOPES`: Read-only Microsoft Graph scopes for PharmDIQ Outlook ingestion.
- `ZOOM_CLIENT_ID`: Zoom OAuth client ID.
- `ZOOM_CLIENT_SECRET`: Zoom OAuth client secret.
- `TWILIO_ACCOUNT_SID`: Twilio account SID for SMS and call log ingestion.
- `TWILIO_AUTH_TOKEN`: Twilio auth token.
- `DATABASE_URL`: PostgreSQL connection string.
- `NEXTAUTH_SECRET`: Future authentication session secret.
- `APP_BASE_URL`: Local or production application URL.
- `CRON_SECRET`: Bearer secret for scheduled report endpoint.
- `TOKEN_ENCRYPTION_KEY`: Base64 32-byte key for encrypted token storage.

## Local Development

The app renders with demo data when `DATABASE_URL` is not configured. Persistent task storage requires a real PostgreSQL connection.

## Secret Safety

`.gitignore` excludes `.env`, `.env.*`, and allows only `.env.example`.
