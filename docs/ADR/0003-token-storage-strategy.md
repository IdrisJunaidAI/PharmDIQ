# ADR 0003: Token Storage Strategy

## Context

Provider access tokens and refresh tokens can grant access to sensitive executive communications. PharmDIQ needs encrypted credential persistence before live Outlook email or calendar ingestion.

## Decision

PharmDIQ encrypts credential tokens with AES-256-GCM using secure Node.js crypto primitives. The encrypted payload uses a versioned format and stores ciphertext, IV, authentication tag, algorithm, and key version inside the encrypted payload representation. The application must never expose plaintext tokens, encryption keys, IVs, or authentication tags through logs, health endpoints, API responses, or browser storage.

`MICROSOFT_TOKEN_ENCRYPTION_KEY` is required for Microsoft token encryption. It must provide at least 32 bytes of key material and must not use placeholder or low-entropy values.

## Alternatives Considered

- Plaintext database token storage. Rejected because token compromise would expose provider data.
- Custom encryption. Rejected because PharmDIQ must use vetted cryptographic primitives only.
- Hashing refresh tokens. Rejected because the application must decrypt refresh tokens to obtain new provider access tokens.
- Storing tokens only in memory. Rejected for live ingestion because refresh tokens must survive process restarts.

## Consequences

- Token persistence fails closed when encryption configuration is missing or weak.
- Key rotation requires key version tracking and controlled re-encryption procedures.
- Repository responses return safe metadata by default.
- Internal server-side retrieval can decrypt credentials for provider calls, but this must not be exposed to APIs or UI.

## Future Considerations

- Integrate a cloud KMS for production envelope encryption.
- Add durable audit logging for token save, refresh, revoke, delete, and rotation events.
- Add re-encryption jobs for key rotation.
- Add credential revocation workflows and provider disconnect flows.
