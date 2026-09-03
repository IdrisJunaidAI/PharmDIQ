# Environment Variable Inventory

This inventory documents known environment variables supported by PharmDIQ based on `.env.example`, Prisma schema, route handlers, health checks, and integration helpers.

No real secrets are stored in this document.

| Variable | Purpose | Required for Local Development | Required for CI | Required for Staging | Required for Production | Secret | Safe Placeholder Allowed | Current Status | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `DATABASE_URL` | PostgreSQL connection string for Prisma and persistent storage. | Conditional | No | Yes | Yes | Yes | Yes for local docs only | Placeholder in `.env.example` | CI runs Prisma generate only and does not need database access. |
| `OPENAI_API_KEY` | Future OpenAI-compatible task extraction provider key. | No | No | Conditional | Conditional | Yes | Yes | Placeholder in `.env.example` | Live AI providers are not approved. Mock mode remains default. |
| `OPENAI_TASK_MODEL` | Model name for legacy task extraction helper. | No | No | Conditional | Conditional | No | Yes | Placeholder in `.env.example` | Defaults to `gpt-4.1-mini` when used. |
| `AI_GATEWAY_PROVIDER` | Selects AI Gateway provider. | Yes | No | Yes | Yes | No | Yes | `mock` placeholder in `.env.example` | Must remain `mock` until live provider approval. |
| `MICROSOFT_CLIENT_ID` | Microsoft Entra app client ID. | Conditional | No | Yes for live Graph | Yes for live Graph | No | Yes | Placeholder in `.env.example` | Required only for OAuth/live Graph flows. |
| `MICROSOFT_CLIENT_SECRET` | Microsoft Entra app client secret. | Conditional | No | Yes for live Graph | Yes for live Graph | Yes | Yes | Placeholder in `.env.example` | Must be stored in secret manager outside local development. |
| `MICROSOFT_TENANT_ID` | Microsoft tenant ID for OAuth. | Conditional | No | Yes for live Graph | Yes for live Graph | Usually no | Yes | Placeholder in `.env.example` | Tenant use requires approval. |
| `MICROSOFT_REDIRECT_URI` | OAuth redirect URI for Microsoft callback. | Conditional | No | Yes for live Graph | Yes for live Graph | No | Yes | Local callback in `.env.example` | Must match Entra ID app registration per environment. |
| `MICROSOFT_SCOPES` | Microsoft OAuth scopes. | Conditional | No | Yes for live Graph | Yes for live Graph | No | Yes | Read-only scopes in `.env.example` | Write scopes remain blocked. |
| `MICROSOFT_GRAPH_PROVIDER_ACCOUNT_ID` | Provider account identifier for future live Outlook retrieval. | Conditional | No | Yes for live Outlook | Yes for live Outlook | May be personal data | Yes | Placeholder in `.env.example` | Use test mailbox for staging. |
| `OUTLOOK_EMAIL_RETRIEVAL_MODE` | Chooses `mock` or future `live` Outlook retrieval mode. | Yes | No | Yes | Yes | No | Yes | `mock` in `.env.example` | Live mode requires explicit approval. |
| `OUTLOOK_CALENDAR_RETRIEVAL_MODE` | Chooses `mock` or future `live` Outlook calendar retrieval mode. | Yes | No | Yes | Yes | No | Yes | `mock` in `.env.example` | Live mode and tenant validation require explicit approval. |
| `ZOOM_CLIENT_ID` | Future Zoom OAuth client ID. | No | No | Conditional | Conditional | No | Yes | Placeholder in `.env.example` | Zoom integration is not part of current phase. |
| `ZOOM_CLIENT_SECRET` | Future Zoom OAuth client secret. | No | No | Conditional | Conditional | Yes | Yes | Placeholder in `.env.example` | Store only in secret manager when used. |
| `TWILIO_ACCOUNT_SID` | Twilio account SID used for read paths and as the webhook account filter. | No | No | Conditional | Conditional | Usually no | Yes | Placeholder in `.env.example` | Mock-first Phase 5; never tenant authority on its own. |
| `TWILIO_AUTH_TOKEN` | Account Auth Token. It is the only credential that can validate `X-Twilio-Signature`. | No | No | Yes for live webhook ingress | Yes for live webhook ingress | Yes | Yes | Placeholder in `.env.example` | ADR 0009 D4. Higher privilege than an API Key; store only in a secret manager and never use it as a request credential. |
| `TWILIO_API_KEY_SID` | Read-only Twilio API Key SID proposed for future live Messages/Calls retrieval. | No | No | Yes for live retrieval | Yes for live retrieval | No | Yes | Placeholder in `.env.example` | ADR 0009 D4. Revocable independently of the Auth Token. |
| `TWILIO_API_KEY_SECRET` | Read-only Twilio API Key Secret. | No | No | Yes for live retrieval | Yes for live retrieval | Yes | Yes | Placeholder in `.env.example` | Cannot validate webhook signatures; retrieval only. |
| `TWILIO_WEBHOOK_PUBLIC_URL` | Exact externally visible HTTPS webhook URL registered with Twilio. | No | No | Yes for live webhook ingress | Yes for live webhook ingress | No | Yes | Placeholder in `.env.example` | ADR 0009 D5. Must match byte-for-byte, including encoding and query string; request headers are never used to derive it. |
| `NEXTAUTH_SECRET` | Future authentication/session secret. | Conditional | No | Yes when auth is enabled | Yes | Yes | Yes | Placeholder in `.env.example` | Auth hardening is not complete. |
| `APP_BASE_URL` | Base URL for app links and callbacks. | Yes | No | Yes | Yes | No | Yes | `http://localhost:3000` in `.env.example` | Must match staging or production URL when deployed. |
| `CRON_SECRET` | Bearer secret for scheduled report endpoint. | Conditional | No | Yes if cron enabled | Yes if cron enabled | Yes | Yes | Placeholder in `.env.example` | Scheduled production cron is not configured. |
| `TOKEN_ENCRYPTION_KEY` | Generic token encryption key placeholder. | Conditional | No | Yes when credential storage is enabled | Yes | Yes | Yes | Placeholder in `.env.example` | Must be 32-byte base64 key when used. |
| `MICROSOFT_TOKEN_ENCRYPTION_KEY` | Microsoft credential encryption key. | Conditional | No | Yes for live Graph | Yes for live Graph | Yes | Yes | Placeholder in `.env.example` | Required for encrypted Microsoft credential storage. |
| `NODE_ENV` | Runtime environment mode. | Automatic | Automatic | Automatic | Automatic | No | Yes | Framework managed | Used for logging and secure cookie behavior. |
| `CI` | CI runtime flag. | No | Yes | No | No | No | Yes | Set by GitHub Actions | Current workflow sets `CI=true`. |
| `NEXT_TELEMETRY_DISABLED` | Disables Next.js telemetry in CI. | Optional | Yes | Optional | Optional | No | Yes | Set by GitHub Actions | Current workflow sets `NEXT_TELEMETRY_DISABLED=1`. |

## CI Environment

Current CI requires no repository secrets.

Current CI does not need `DATABASE_URL` because it runs Prisma Client generation, tests, linting, and build without database mutation.

## Staging Environment

Staging variables are not configured. Before staging deployment, each staging value must be supplied through an approved secret manager or platform environment configuration.

## Production Environment

Production variables are not configured. Production deployment remains No-Go.
