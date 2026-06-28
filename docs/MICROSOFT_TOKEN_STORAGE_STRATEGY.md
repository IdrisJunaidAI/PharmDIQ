# Microsoft Token Storage Strategy

PharmDIQ must treat Microsoft OAuth access tokens and refresh tokens as high-risk credentials. This strategy must be implemented before any live Outlook email ingestion or calendar ingestion begins.

## Why Tokens Must Not Be Exposed

Microsoft access tokens can read Outlook email and calendar data for the connected account. Refresh tokens can obtain new access tokens without another interactive login. If exposed, these tokens could allow unauthorized access to founder communications, investor messages, compliance-sensitive email, board materials, vendor discussions, and protected business information.

Tokens must never be:

- Returned to the browser.
- Stored in browser local storage or session storage.
- Logged in application logs.
- Included in API responses.
- Committed to Git.
- Sent to analytics or observability tools.
- Stored unencrypted in the database.

## Local Development Storage

For local development:

- Store tokens only in the local PostgreSQL database.
- Encrypt access tokens and refresh tokens before persistence.
- Keep encryption keys only in `.env.local`.
- Use a development-only Microsoft Entra app registration when possible.
- Use least-privilege read-only scopes.
- Avoid using a founder's production mailbox for early ingestion testing.
- Allow mocked Microsoft Graph responses when `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, or `DATABASE_URL` are missing.

Local `.env.local` must never be committed.

## Production Storage

For production:

- Store encrypted tokens in managed PostgreSQL.
- Store encryption keys in the deployment platform secret manager or a dedicated KMS.
- Restrict database access to the application runtime and administrative break-glass workflows.
- Rotate encryption material through a controlled operational procedure.
- Store enough token metadata to determine account, tenant, scopes, expiry, revocation status, and last successful refresh.
- Never expose raw token values in admin UI, API responses, logs, traces, or error reports.

## Encryption Strategy

Recommended approach:

- Use envelope encryption where the application encrypts token payloads with a data encryption key and protects key material with a managed secret or KMS.
- Use authenticated encryption such as AES-256-GCM.
- Generate a unique nonce or IV for every encrypted token payload.
- Store ciphertext, IV, auth tag, key version, and token metadata separately from non-sensitive integration display fields.
- Keep `TOKEN_ENCRYPTION_KEY` or KMS credentials outside the repository.
- Fail closed if encryption configuration is missing in environments that attempt live ingestion.

Minimum local-development approach:

- Use `TOKEN_ENCRYPTION_KEY` as a base64-encoded 32-byte secret.
- Encrypt access and refresh tokens before writing to PostgreSQL.
- Decrypt only server-side when calling Microsoft Graph.

## Required Environment Variables

- `DATABASE_URL`: PostgreSQL connection string for token persistence.
- `TOKEN_ENCRYPTION_KEY`: Base64 32-byte key for local encrypted token storage or KMS bootstrap.
- `MICROSOFT_CLIENT_ID`: Microsoft Entra app registration client ID.
- `MICROSOFT_CLIENT_SECRET`: Microsoft Entra client secret value.
- `MICROSOFT_TENANT_ID`: Microsoft tenant ID.
- `MICROSOFT_REDIRECT_URI`: OAuth callback URI registered in Microsoft Entra ID.
- `MICROSOFT_SCOPES`: Approved read-only Microsoft Graph scopes.
- `APP_BASE_URL`: Base URL for redirect and status links.

Production may also require KMS-specific environment variables, depending on the hosting platform.

## Database Fields Needed

The existing `Integration` model already includes several token-adjacent fields:

- `provider`
- `status`
- `displayName`
- `scopes`
- `tokenEncryptedBytes`
- `refreshEncryptedBytes`
- `expiresAt`
- `lastSyncedAt`
- `config`

Before live ingestion, token persistence should explicitly support:

- Connected Microsoft user ID.
- Microsoft tenant ID.
- Microsoft account email or principal name.
- Encrypted access token ciphertext.
- Encrypted refresh token ciphertext.
- Access token expiry.
- Refresh token last refreshed timestamp.
- Granted scopes.
- Encryption key version.
- Encryption IV or nonce.
- Encryption auth tag if not embedded in ciphertext.
- Token revocation status.
- Last token refresh error.
- Last successful Microsoft Graph call timestamp.
- Audit actor and timestamp for connect, refresh, revoke, and failure events.

These fields may be added directly to `Integration` or split into a dedicated token table if multiple accounts per company or per user need to be supported.

## Token Refresh Flow

1. Server-side service loads the integration record.
2. Service confirms the integration is connected and not revoked.
3. Service decrypts the refresh token only in server memory.
4. Service requests a new access token from Microsoft.
5. Service encrypts the new access token and refresh token if Microsoft rotates it.
6. Service updates expiry, refresh timestamp, and key version metadata.
7. Service writes an audit log event.
8. Service calls Microsoft Graph with the access token.
9. Service discards decrypted token values after use.

If refresh fails, PharmDIQ should:

- Mark integration status as `NEEDS_REAUTH` or `ERROR`.
- Store a sanitized error code or category.
- Write an audit log event.
- Avoid retry loops that could trigger Microsoft throttling.

## Token Rotation and Revocation

Rotation requirements:

- Support Microsoft refresh token rotation by replacing encrypted refresh token material whenever Microsoft returns a new refresh token.
- Support application encryption key rotation through a key version field and controlled re-encryption job.
- Rotate client secrets through Microsoft Entra and deployment secrets without code changes.

Revocation requirements:

- Provide a future disconnect flow that marks the integration revoked.
- Delete or cryptographically shred stored token payloads on disconnect when retention policy allows.
- Mark affected source ingestion jobs as disabled.
- Write audit logs for disconnect, revoke, reauthorize, and failed refresh events.

## Audit Logging Requirements

Audit logs must be written for:

- OAuth connection started.
- OAuth callback completed.
- Token persistence succeeded.
- Token refresh succeeded.
- Token refresh failed.
- Integration marked `NEEDS_REAUTH`.
- Integration disconnected or revoked.
- Microsoft Graph ingestion started.
- Microsoft Graph ingestion failed.

Audit logs must not include token values, authorization codes, client secrets, raw Microsoft response bodies containing secrets, or mailbox message bodies.

## Required Before Live Outlook Email Ingestion

Before Subfeature 2.2 uses real Outlook email data, implement:

- Encrypted token persistence.
- Server-only token decrypt/refresh service.
- Database migration for required token metadata.
- Sanitized audit logging for connect, refresh, and failure events.
- Reauth/error status handling.
- Microsoft Graph client wrapper that never exposes tokens to the browser.
- Integration tests using mocked Microsoft token and email responses.
- Manual UAT checklist for connecting a non-production Microsoft account.

If these are not complete, Subfeature 2.2 must be scoped to mocked ingestion only.

## Safe Mocking Before Live Credentials

Before live credentials are used, PharmDIQ can safely mock:

- Microsoft token exchange responses.
- Microsoft Graph `/me/messages` email list responses.
- Microsoft Graph pagination.
- Microsoft Graph throttling responses.
- Token expiry and refresh success/failure.
- Integration status transitions.
- Source record creation from sanitized fixture payloads.

Mock fixtures must not contain real emails, real access tokens, real refresh tokens, real tenant IDs, or real client secrets.
