# ADR 0009: Twilio Webhook Validation Dependency and Credential Boundary

## Status

Proposed

## Related Subfeature

Phase 5 / Subfeature 5.3 - Signed webhook authenticity and replay boundary.

## Date

2026-09-03

## Review Date

Before any live Twilio webhook ingress is exposed, and again before Phase 9 production deployment.

## Context

`docs/PHASE_5_SMS_CALL_SCOPE_LOCK.md` section 5 requires that Phase 5.3 "must use the official Twilio server-side validation helper; custom cryptographic signature code is not authorized." Section 16 records two unresolved boundary questions that block 5.3 implementation:

- The repository has no Twilio SDK dependency. `src/lib/integrations/twilio.ts` contains only a server-side secret-presence check and a deliberately disabled, approval-gated send placeholder.
- Twilio's current production guidance favors API Key and API Secret, while the repository scaffold lists Account SID and Auth Token. The scope lock explicitly calls this "a credential-boundary decision, not an implicit implementation detail."

Phase 5.1 already models webhook authenticity and replay as separate outcomes (`TwilioWebhookSignatureState`, `TwilioWebhookReplayState`, `buildTwilioWebhookReplayCandidateKey`) without implementing either. Phase 5.3 cannot proceed until the dependency and credential boundaries are fixed.

### Verified provider facts

The following were verified against current Twilio documentation and the published `twilio` npm package on 2026-09-03. They are recorded here because several of them contradict reasonable assumptions.

- `X-Twilio-Signature` is an HMAC-SHA1 computed with the **Account Auth Token** as the secret key. An API Key Secret cannot validate a webhook signature. Retrieval credentials and webhook-validation credentials are therefore different controls and cannot be unified.
- Form-encoded requests are validated by concatenating the sorted request parameters onto the exact webhook URL. JSON requests are validated by appending a `bodySHA256` query parameter carrying the SHA-256 of the raw body, then validating both the body hash and the resulting signature.
- The URL passed to validation must be the exact externally visible URL Twilio was configured with, including query string and original URL encoding. Decoding or re-encoding it causes validation to fail. Query parameters must never be extracted and passed separately.
- Published package under review: `twilio@6.1.0`, MIT licensed, `engines.node >= 20.0.0`, approximately 16.5 MB unpacked, with seven runtime dependencies (`axios`, `jsonwebtoken`, `qs`, `scmp`, `dayjs`, `xmlbuilder`, `https-proxy-agent`).
- The validation code itself is isolated. `twilio/lib/webhooks/webhooks` requires only `scmp`, Node `crypto`, Node `url`, and Node `querystring`. It does not require `axios`, `jsonwebtoken`, `dayjs`, `xmlbuilder`, or `https-proxy-agent`. The package declares no `exports` map, so this module path is directly importable.
- The module exports `getExpectedTwilioSignature`, `getExpectedBodyHash`, `validateRequest`, `validateBody`, `validateRequestWithBody`, `validateIncomingRequest`, `validateExpressRequest`, and `webhook`. Comparison uses `scmp`, a constant-time comparison helper.
- The reviewed webhook-security documentation contains no guidance on Auth Token rotation or secondary Auth Tokens. Rotation behavior must be verified against the live account rather than assumed.

## Decision

### D1 - Adopt the official Twilio SDK as a pinned dependency

PharmDIQ adds `twilio` at an exact pinned version as a production dependency solely to obtain the official request-validation helpers. Pinning is exact, not caret-ranged, consistent with the existing `@prisma/client` and `prisma` pinning convention.

### D2 - Restrict the import surface to the validation module

Only `twilio/lib/webhooks/webhooks` may be imported, only from a single Phase 5.3 adapter module, and only for `validateRequest`, `validateRequestWithBody`, `getExpectedTwilioSignature`, and `getExpectedBodyHash`.

No Twilio client is constructed anywhere in Phase 5. `twilio()`, `new Twilio()`, and any resource accessor remain unreachable. This keeps `axios`, `jsonwebtoken`, `https-proxy-agent`, `dayjs`, and `xmlbuilder` out of the server runtime graph and preserves the mock-first guarantee that no Twilio network call is constructible from ingestion paths.

A repository guard test enforces the import restriction so the surface cannot widen silently.

### D3 - Reject the Express middleware and request-object helpers

`webhook()`, `validateExpressRequest`, and `validateIncomingRequest` are not used.

Next.js Route Handlers are not Express requests, and those helpers infer the validation URL from request `protocol`, `host`, and `originalUrl`. Deriving the signed URL from attacker-influenceable `Host` or `X-Forwarded-*` headers is a signature-bypass and request-forgery surface. PharmDIQ supplies the exact URL from server-side configuration and passes it explicitly.

### D4 - Split the credential boundary by control, not by convenience

| Control | Credential | Rationale |
| --- | --- | --- |
| Webhook authenticity validation | Account SID and Account **Auth Token** | Mandatory. The signature is keyed on the Auth Token; no alternative exists. |
| Future live REST retrieval (Messages, Calls) | Account SID plus **API Key SID and API Key Secret**, read-only | Independently revocable and rotatable without invalidating webhook validation. Matches Twilio production guidance. |

Both credentials are stored through the existing encrypted credential boundary, are read server-side only, and never appear in responses, UI, logs, metrics, health output, audit events, prompts, or error messages. The existing `src/lib/integrations/twilio.ts` presence-check boundary is extended rather than replaced.

Holding an Auth Token is a higher-privilege posture than an API Key alone, because the Auth Token also authorizes REST access. This is an accepted, documented cost of webhook authenticity; it is mitigated by using API Keys for all retrieval so the Auth Token is used exclusively as a validation secret and never as a request credential.

### D5 - The signed URL comes from configuration, never from the request

The webhook URL used in validation is derived from a server-side configured absolute HTTPS base value. `Host`, `X-Forwarded-Host`, `X-Forwarded-Proto`, and `Origin` are never used to construct it. The configured value must byte-for-byte match the URL registered with Twilio, including encoding and any query string.

### D6 - Signature validation is injected behind a narrow port

Phase 5.3 defines a minimal `TwilioSignatureValidator` port. The default binding delegates to the SDK helpers per D1 and D2; tests inject deterministic validators and known-answer vectors. This keeps unit tests provider-free, keeps the SDK at a single replaceable seam, and allows a future migration if Twilio changes the helper surface.

### D7 - Phase 5.3 remains mock-first and non-exposed

Adopting the dependency does not expose a route. Phase 5.3 adds no exported webhook endpoint, reads no live credential, performs no network egress, executes no migration, and creates no Source Record, Task, or outbound action. Live ingress remains a separate Track A gate.

### D8 - Replay protection is in-memory and bounded in this phase

Replay detection runs only after authenticity succeeds, uses stable provider event identity, and is bounded by the Phase 5.1 proposed replay window. Storage is process-local. A durable, distributed replay store is explicitly deferred to a separate database and security decision, and is a prerequisite for multi-instance production ingress.

## Alternatives Considered

- **Hand-rolled HMAC-SHA1 validation.** Rejected. The scope lock forbids it, and parameter ordering, URL encoding preservation, `bodySHA256` semantics, and constant-time comparison are each easy to implement subtly wrong in ways that unit tests pass but attackers defeat.
- **Import the full `twilio` client entry point.** Rejected. It pulls an HTTP client and a JWT library into the server bundle for no benefit and weakens the guarantee that no live Twilio call is constructible.
- **Vendor or copy the validation function into the repository.** Rejected. This is custom cryptographic code under a different name, with no upstream security maintenance.
- **Use `twilio.webhook()` Express middleware.** Rejected per D3.
- **Unify on Account SID and Auth Token for everything.** Rejected. It removes independent revocation for retrieval and maximizes blast radius on leak.
- **Unify on API Key and Secret for everything.** Not possible. API Key Secrets cannot validate `X-Twilio-Signature`.
- **Defer the dependency and ship only the interface.** Rejected. It would leave the authenticity control unimplemented while presenting 5.3 as complete.

## Consequences

Positive:

- Signature validation uses provider-maintained, constant-time code rather than bespoke cryptography.
- The dependency's blast radius is one module path with four functions and a guard test.
- Retrieval credentials and validation credentials rotate independently.
- The validation URL cannot be influenced by request headers.
- Unit tests stay deterministic and provider-free.

Tradeoffs:

- The repository gains its first Twilio dependency and its transitive supply-chain surface, even though only a small part is loaded.
- PharmDIQ must eventually store an Account Auth Token, a higher-privilege secret than a scoped API Key.
- Deep-importing an internal module path is not covered by the package's public API contract, so a future major version could move it. D6's port limits the cost of that change.
- In-memory replay state does not survive restarts and is not shared across instances, so it is insufficient for production ingress on its own.

## Security Rules

- Never log, return, render, or include in metrics, health output, audit events, prompts, or errors: the Auth Token, API Key Secret, `X-Twilio-Signature` header values, raw webhook payloads, message bodies, transcripts, or phone numbers.
- Signature validation must run before any parsing, normalization, replay check, persistence, or AI invocation. An invalid or missing signature must never create a Source Record.
- A valid signature proves authenticity only. Freshness is a separate control per D8.
- Signature comparison must remain constant-time; do not replace the SDK comparison with `===`.
- Inbound `POST` is an ingestion input only. It never authorizes an outbound Twilio call, SMS send, Task creation, or approval delivery.
- Tenant authority comes from the authenticated PharmDIQ owner mapping, never from payload fields, phone numbers, or the provider Account SID.
- No live credential, live network call, migration execution, staging, or deployment is authorized by this ADR.

## Open Items Requiring Separate Decision

- Durable, distributed replay receipt storage and its retention policy.
- Auth Token rotation procedure, including whether the live Twilio account supports a secondary Auth Token. The reviewed documentation does not state this and it must be verified against the account, not assumed.
- Production ingress, TLS termination, and registration of the exact externally visible webhook URL.
- Whether webhook receipt evidence requires a schema change. None is authorized here.

## Future Considerations

- If Twilio publishes a standalone validation package or an `exports`-mapped subpath, migrate the D2 import behind the D6 port.
- Phase 9 audit hardening should re-evaluate whether the Auth Token can be isolated in a dedicated secret scope separate from retrieval credentials.

## References

- Twilio webhook security and request validation: <https://www.twilio.com/docs/usage/webhooks/webhooks-security>
- Twilio Messages resource: <https://www.twilio.com/docs/messaging/api/message-resource>
- Twilio Calls resource: <https://www.twilio.com/docs/voice/api/call-resource>
- Twilio API authentication: <https://www.twilio.com/docs/usage/requests-to-twilio>
- `docs/PHASE_5_SMS_CALL_SCOPE_LOCK.md` sections 5, 9, 14.3, and 16
