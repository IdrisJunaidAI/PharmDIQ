# Phase 5 SMS and Call Log Scope Lock

Status: Phase 5 mock-first implementation complete through Subfeature 5.7. This document remains the authoritative Phase 5 architecture and implementation sequence for the released `v0.14.0` baseline. Merge, any Phase 5 release tag, live webhook ingress, live provider access, durable replay storage, staging, deployment, and migration execution remain separately gated. Completion evidence is recorded in `docs/PHASE_5_COMPLETION_REPORT.md`.

## 1. Authority and verified baseline

- `docs/PRODUCT_REQUIREMENTS.md` is the canonical product roadmap and defines **Phase 5: SMS and call-log ingestion through Twilio**.
- `docs/SMS_SETUP.md` is the existing preparatory provider note. It names SMS, missed calls, voicemail/call-transcript references when available, callback requirements, urgent approvals, and signed production webhooks; it is not a complete implementation contract.
- `src/lib/integrations/twilio.ts` still contains only a server-side secret-presence check and a deliberately disabled, approval-gated SMS-send placeholder. Phase 5.2 adds a separate mock-only retrieval service; no webhook route, live provider client, or live call exists.
- `main` is synchronized at release tag `v0.14.0`, commit `417562368b4498439b2ec2c7d709efdb510ffe83`. Phase 4 Zoom is merged and released; its completion report records mock-only validation.
- The tenant-isolation migration artifact remains **NOT EXECUTED**. No live Twilio, Zoom, Microsoft, or AI provider call, live database validation, deployment, staging work, or Phase 5.3+ implementation has occurred.
- Phase 5 preserves the released domain boundaries, Source Record model, AI Gateway, audit, health, observability, and mock-first testing architecture.

## 2. Verified objective and MVP definition

### Verified product objective

Convert bounded SMS messages and call-log evidence into normalized, immutable, owner-scoped Source Records and explainable advisory action-item candidates, while preserving human review and preventing outbound or other external mutation.

### In-scope MVP capabilities

- Mock-first, provider-neutral SMS message contracts and normalization.
- Mock-first, provider-neutral call-log contracts and normalization, including missed/no-answer outcomes.
- Bounded retrieval contracts for SMS and calls with explicit time windows, page/item limits, retry/error handling, and safe PII handling. Exact defaults are fixed in 5.1; the repository currently defines no Twilio-specific window.
- A signed webhook validation boundary for future event-driven SMS/call ingestion. Mock fixtures and signature tests are in scope; live webhook exposure remains a later credential/infrastructure gate.
- Optional voicemail or call-transcript **reference metadata** when supplied by a normalized provider event. Audio, media, and transcript download are not part of this MVP.
- Normalized callback requirements and urgent-approval indicators as advisory metadata; no callback or approval message is sent automatically.
- Immutable owner-scoped `SourceRecord` persistence using the existing repository, with atomic idempotency and explicit duplicate outcomes.
- Advisory action-item extraction through the existing provider-neutral AI Gateway, Prompt Builder, confidence/explainability, and deduplication boundaries.
- Health, audit, structured logging, redaction, count-only metrics, integration UI status, and mock end-to-end evidence.

### Phase 5.1 implementation status

Phase 5.1 adds provider-neutral SMS and call evidence contracts, Twilio-shaped SID identity builders, explicit retrieval/content/webhook bounds, separate webhook authenticity/replay input states, provider-input normalization boundaries, and deterministic synthetic fixtures. It does not verify signatures, implement replay protection, activate a webhook route, retrieve from Twilio, persist Source Records, invoke AI, create Tasks, add credentials, change schema, execute migrations, or mutate external systems. Phase 5.2 implementation is documented below.

### Phase 5.2 implementation status

Phase 5.2 adds a mock-only, read-only retrieval service for the canonical Twilio Messages and Calls list resources. It builds only the verified `GET` paths and filters, normalizes selected provider fields into the Phase 5.1 contracts, enforces the application page/item bounds, validates UTC date filters, detects repeated pagination references, rejects unapproved pagination origins/resource families, applies bounded deterministic retry behavior for transient transport failures, and sanitizes provider errors. The service preserves PharmDIQ owner context separately from the provider Account SID and exposes no Account SID in downstream results. The default transport is synthetic; no live transport, credential lookup, network request, webhook, Source Record persistence, AI invocation, Task flow, schema change, migration execution, or external mutation exists.

Twilio's Messages list is sorted by `DateSent`; its documented filters include `To`, `From`, `DateSent`, `DateSentBefore`, and `DateSentAfter`, with provider pagination metadata. Calls support `To`, `From`, `ParentCallSid`, the documented call statuses, UTC `StartTime`/`EndTime` filters, and provider page tokens/next-page URIs. Messages also expose provider statuses such as `receiving`, `read` (channel-dependent), and `canceled`; the normalized contract retains only verified values and maps unsupported values to its explicit unknown boundary. Twilio documents body and phone-address retention as PII-limited fields; PharmDIQ therefore excludes those values from logs, metrics, health, errors, and pagination metadata.

## 3. Out of scope

- Sending SMS, placing calls, call control/TwiML, SMS replies, MMS/WhatsApp, or any other Twilio write, update, delete, or notification action.
- Recording media, audio/video retrieval, voicemail downloads, speech-to-text, or unrestricted transcript retention.
- Automatic Task creation or update, notification delivery, approval delivery, scheduled reports, review-queue persistence, or durable AI decision storage.
- Live Twilio credentials, live webhook exposure, production account validation, staging, deployment, migration execution, or Phase 5 release tagging.
- Account-wide administration, phone-number provisioning, address-book synchronization, billing/usage analytics, and provider-specific business workflows.

## 4. External-provider endpoint map

These are the proposed later live read boundaries, verified against current Twilio documentation. They are not enabled by this scope lock.

| Capability | Provider boundary | Method | Phase 5 treatment |
| --- | --- | --- | --- |
| List SMS messages | Twilio Messages resource: `/2010-04-01/Accounts/{AccountSid}/Messages.json` | `GET` | Mock adapter first; bounded date/page/item filters and selected-field normalization only. |
| Retrieve one SMS message, if a later flow requires it | Twilio Messages resource: `/2010-04-01/Accounts/{AccountSid}/Messages/{MessageSid}.json` | `GET` | Not required for 5.1; add only if normalization evidence demonstrates a need. |
| List calls | Twilio Calls resource: `/2010-04-01/Accounts/{AccountSid}/Calls.json` | `GET` | Mock adapter first; bounded date/page/item filters and selected-field normalization only. Provider retention limits apply; history unavailable through the normal REST resource is out of scope. |
| Receive provider events | PharmDIQ webhook route receiving Twilio `POST` requests | `POST` inbound only | Signature validation, replay/idempotency, payload bounds, and normalization are required before any live exposure. |

Twilio documents the Messages resource, Calls resource, API authentication, and `X-Twilio-Signature` request validation at:

- <https://www.twilio.com/docs/messaging/api/message-resource>
- <https://www.twilio.com/docs/voice/api/call-resource>
- <https://www.twilio.com/docs/usage/requests-to-twilio>
- <https://www.twilio.com/docs/usage/webhooks/webhooks-security>

No recording, media, call-control, or outbound endpoint is part of the MVP.

## 5. Permission and credential map

- **Mock mode:** no Twilio credential, API key, OAuth grant, network access, or live provider call.
- **REST live mode:** future production access should use the Twilio Account SID plus API Key and API Secret. Account SID/Auth Token remains supported only where the current repository scaffold or Twilio local-development guidance requires it. No live credential is implemented in Phase 5.0.
- **Webhook validation:** inbound events must validate `X-Twilio-Signature` with the Twilio Account Auth Token, the exact externally visible request URL, and the appropriate raw/form request representation. Phase 5.3 must use the official Twilio server-side validation helper; custom cryptographic signature code is not authorized.
- **Replay protection:** a valid signature proves authenticity, not freshness. Phase 5.3 must apply a separate bounded PharmDIQ replay guard using stable event/request identity and a bounded acceptance window where provider semantics permit it. Mock replay state may be in memory; durable distributed replay storage is outside this MVP and requires a separate database/security review.
- **Least privilege:** Twilio has no Microsoft-style OAuth scope model for this boundary. A future restricted API key must grant only the provider's current read/list permissions for Messages and Calls; exact permission identifiers must be verified against the actual live Twilio account/key model, not invented in Phase 5.0.
- **No write expansion:** no `Messages.create`, call creation/control, recording mutation, delete, or outbound webhook action is reachable through Phase 5 ingestion paths.
- **Dependency and credential decision:** `docs/ADR/0009-twilio-webhook-validation-and-credential-boundary.md` resolves the SDK-dependency and credential questions for Phase 5.3. It pins the official `twilio` package, restricts the import surface to `twilio/lib/webhooks/webhooks` behind an injected validator port, rejects the Express middleware and header-derived webhook URLs, and separates the Account Auth Token used for webhook authenticity from the read-only API Key/Secret proposed for future live retrieval. The ADR is `Accepted` and Phase 5.3 is implemented against it.

## 6. Existing components reused unchanged

- Server-side credential repository, encryption boundary, lifecycle states, safe errors, and credential audit conventions.
- `src/lib/integrations/twilio.ts` as the existing connector/approval boundary; its send placeholder remains disabled.
- `src/domains/integrations/` provider boundary and typed integration exports.
- Immutable, user-scoped Source Record repository, owner checks, generic `provider`/`sourceType` fields, and atomic uniqueness boundary `(userId, provider, sourceType, externalId)`.
- Provider-neutral AI Gateway, Prompt Builder, mock provider, structured-output validation, confidence, explainability, advisory deduplication, and human-review flags.
- Audit contracts, redaction, structured logger, trace context, metrics catalog, health/status contracts, Integration UI, integration tests, and end-to-end harness.
- Existing approval guardrail, which continues to block all external SMS/call actions.

## 7. New components actually required

- Provider-neutral SMS and call-log contracts, identity builders, bounded constants, and deterministic synthetic fixtures.
- Twilio Messages and Calls retrieval adapters with safe path construction, bounded pagination, retry/error mapping, and selected-field normalization.
- A Twilio webhook signature-validation and bounded event-normalization boundary; live route exposure is separately gated.
- Twilio Source Record adapters for `sms` and `call_log` evidence, including duplicate/ownership outcomes.
- A shared, provider-neutral advisory extraction input adapter; do not clone the AI Gateway or task-intelligence engines.
- Twilio health/readiness, audit, metrics, integration-card status, and mock end-to-end tests.

## 8. Source Record identity and ownership strategy

- Provider is `Twilio`; source types are `sms` and `call_log`.
- SMS identity is the immutable provider Message SID. Call identity is the immutable provider Call SID; a parent call SID may be retained as bounded relationship metadata, never as the primary identity when a Call SID exists.
- A webhook event with no stable provider SID is rejected or marked skipped; identity is never synthesized from mutable body text or phone-number strings.
- `conversationId` is optional and may use a provider-supplied stable grouping value. Phone numbers are not used as the primary identity and are minimized/redacted outside normalized evidence where possible.
- Every read, persist, duplicate lookup, extraction, and UI access is scoped to the authenticated PharmDIQ `userId` and its owned provider integration. Provider account identifiers are not tenant authority.
- Source Records remain immutable evidence. Duplicate ingestion may annotate safe metadata only; it never overwrites evidence or links one user's record to another user's record.

## 9. Security boundaries

- All Twilio credentials, API calls, webhook validation, and provider responses remain server-side.
- SMS and call data may contain personal, regulated, or confidential information. Normalize only required fields; bound body previews and transcript references; redact secrets, authorization material, phone numbers, raw payloads, and unrestricted message/call content from logs, metrics, audit, health, prompts, and UI.
- Webhook validation must use HTTPS production ingress, the exact externally visible URL, preserved URL encoding, and all received parameters. It must support evolving parameter sets rather than hard-coding today's fields; form requests must follow Twilio's `x-www-form-urlencoded` semantics, JSON requests must preserve the raw body and applicable `bodySHA256` semantics, malformed/missing signatures must be rejected, and signature comparison must use the approved Twilio SDK helper.
- Invalid signatures must never create Source Records. Replay detection occurs only after authenticity validation. Normalization remains bounded, raw webhook payloads and secrets are never logged, and no webhook may trigger a Task or outbound mutation.
- Retrieval is GET-only and read-only. Inbound webhook `POST` is an ingestion input, not permission to call Twilio or send anything outward.
- Authenticated-user and tenant ownership checks must occur before Source Record reads, writes, duplicate handling, or AI extraction. Cross-user access is rejected.
- AI remains advisory, source-linked, explainable, bounded, and unable to create/update Tasks or mutate Twilio.

## 10. Database and migration impact

No Prisma schema change or migration is authorized for the mock-first MVP. Existing `SourceRecord` fields and owner-scoped uniqueness support SMS and call-log evidence. A durable webhook receipt/replay table, retention fields, new tenant key, or raw transcript/media store would be a separate database/security/migration decision. The reviewed tenant-isolation migration artifact remains unchanged and **NOT EXECUTED**.

## 11. Authentication, RBAC, and Track A dependencies

- Mock-first 5.1-5.3 use explicit synthetic owner context and do not imply production authentication.
- Live retrieval requires authenticated-user authorization, provider-integration ownership, server-side credential retrieval, and RBAC enforcement before provider access.
- Live webhook ingestion requires a trusted mapping from the Twilio number/account to an owned PharmDIQ integration; payload fields cannot establish tenant authority.
- Credential design must decide whether to retain the current SID/Auth Token placeholder or introduce production API Key/Secret storage and rotation. No live credential change is included here.
- The pending tenant-isolation migration is not a Phase 5 prerequisite for mock work and must not be executed as part of Phase 5. Any durable tenant-key or webhook-receipt schema change stops for a separate migration gate.
- Staging, network ingress, secret management, rate-limit monitoring, alerting, retention, backups, rollback, and live provider validation belong to Track A Engineering and Release Readiness, not this scope lock.

## 12. Mock-first testing strategy

- **Unit:** contract validation, SID/identity rules, time-window and page/item bounds, normalization, PII redaction, retry/error mapping, signature validation, replay rejection, and safe errors.
- **Integration:** Source Record immutability, atomic idempotency, P2002 handling, owner/tenant isolation, webhook-to-record flow, AI grounding, audit, metrics, health, and UI status.
- **End to end:** synthetic SMS/call retrieval or webhook → normalization → Source Records → advisory candidates → confidence/explainability → audit/health/UI.
- **Negative paths:** malformed provider payloads, missing SID, invalid signature, replayed event, oversized body, unsupported content, 401/403/404/429/5xx, retry exhaustion, duplicate/concurrent ingestion, cross-user access, empty content, AI failure, and attempted outbound mutation.
- CI remains provider-free: no live Twilio/AI calls, production credentials, database migration execution, deployment, or external mutation.

## 13. Observability and audit requirements

Record only safe request/correlation/workflow IDs, provider-neutral source type, bounded page/item counts, latency, retry count, validation outcome, persistence status, duplicate status, and error code. Never record message bodies, call transcripts, phone numbers, Auth Tokens, API keys/secrets, authorization headers, raw provider payloads, webhook signatures, or unbounded URLs. Health and UI must distinguish mock-ready, credential-not-configured, signature-validation-ready, provider-unvalidated, migration-dependent, and production-blocked states.

## 14. Full Phase 5 subfeature sequence

### 5.1 Twilio contracts and synthetic fixture foundation

- **Objective:** Define provider-neutral SMS/call contracts, identities, bounded limits, webhook event shapes, and safe fixtures.
- **Primary deliverable:** Contracts, identity builders, mock fixtures, signature/replay test vectors, and exports.
- **Dependencies:** This scope lock; existing integration, Source Record, security, and test boundaries.
- **Risk level:** Medium.

### 5.2 Bounded SMS and call-log retrieval and normalization

- **Objective:** Add mock-first read-only Messages/Calls retrieval contracts and selected-field normalization.
- **Primary deliverable:** Retrieval adapters, bounds, retry/error mapping, SMS/call normalizers, and tests.
- **Dependencies:** 5.1; live Twilio credential review before provider mode.
- **Risk level:** High.

### 5.3 Signed webhook authenticity and replay boundary

- **Objective:** Validate authentic inbound Twilio events and apply separate bounded replay protection without granting outbound capability.
- **Primary deliverable:** Official-SDK signature-validation adapter, exact-URL/raw-request handling, bounded replay guard, event normalizer, and negative-path tests.
- **Dependencies:** 5.1; Track A ingress, secret, and authentication review before live exposure.
- **Risk level:** High.

### 5.4 SMS and call-log Source Record persistence and atomic idempotency

- **Objective:** Persist immutable owner-scoped normalized evidence through the existing Source Record architecture.
- **Primary deliverable:** Twilio Source Record adapters, duplicate/ownership/P2002 handling, and concurrency tests.
- **Dependencies:** 5.2 or 5.3; Track A tenant and credential boundaries.
- **Risk level:** High.

### 5.5 Advisory SMS/call action-item extraction

- **Objective:** Produce source-linked, explainable advisory candidates without Task persistence or external mutation.
- **Primary deliverable:** Shared AI Gateway input adapter, bounded prompts, confidence/explainability, deduplication, and audit evidence.
- **Dependencies:** 5.4; existing AI Gateway and task-intelligence contracts.
- **Risk level:** Medium.

### 5.6 Twilio health, audit, observability, and integration UI

- **Objective:** Represent Twilio readiness and blocked capabilities truthfully and safely.
- **Primary deliverable:** Health/status components, safe metrics/logging, audit events, Integration UI, and tests.
- **Dependencies:** 5.1-5.5; existing health, observability, audit, and UI conventions.
- **Risk level:** Medium.

### 5.7 Mock end-to-end verification and Phase 5 completion evidence

- **Objective:** Verify the complete mock-first SMS/call intelligence path and preserve release/production boundaries.
- **Primary deliverable:** E2E workflow, security/negative-path evidence, validation record, and completion report.
- **Dependencies:** 5.1-5.6; automated quality gates.
- **Risk level:** Medium.

## 15. Parallelization and critical path

- 5.1 contracts, fixtures, and test harness setup can proceed together.
- Non-provider-dependent 5.2 normalizers and 5.3 signature test vectors can proceed in parallel after identity contracts are fixed.
- 5.6 health/UI scaffolding can proceed in parallel with 5.4/5.5 using safe placeholder states.
- 5.4 must remain coordinated with tenant isolation and persistence review.
- Critical path: `5.1 → (5.2 / 5.3) → 5.4 → 5.5 → 5.6 → 5.7`.

## 16. Risks, contradictions, and explicit unknowns

- The Product Requirements and roadmap identify Twilio, while `SMS_SETUP.md` says the boundary can support another provider. Twilio is the Phase 5 MVP provider; provider substitution would require a new scope decision.
- Twilio's current production guidance favors API Key/API Secret, while the repository scaffold lists Account SID/Auth Token. This is a credential-boundary decision, not an implicit implementation detail. **Resolved by ADR 0009:** the two credentials serve different controls and cannot be unified, because `X-Twilio-Signature` is keyed on the Account Auth Token and an API Key Secret cannot validate it.
- Twilio signature authenticity and PharmDIQ replay protection are separate controls; neither a valid signature nor an in-memory duplicate check alone is a complete production webhook design.
- The Phase 5.3 SDK-dependency question is resolved by ADR 0009. The remaining unknowns it defers are durable distributed replay storage, Auth Token rotation and secondary-token support on the live account, and registration of the exact externally visible ingress URL.
- The repository did not previously define a Twilio retrieval window, page/item ceiling, webhook replay store, retention period, or phone-number minimization policy. Phase 5.1 locks application bounds and marks replay timing as proposed; retrieval and retention behavior must not inherit provider defaults blindly.
- Existing Phase 4/quality/deployment documents contained report-time “pending PR/merge” wording after the `v0.14.0` release. Those release-state references must be reconciled before Phase 5.1; historical report wording should be retained only when explicitly labeled historical.
- Durable webhook receipts, transcript/media retention, tenant-key changes, live credentials, and live ingress are all separate deep-review boundaries.

## Recommended first implementation

**Phase 5.1 — Twilio contracts and synthetic fixture foundation.** It fixes the provider-neutral identity, bounds, webhook safety, and fixture contracts needed to parallelize retrieval and webhook work without live credentials or schema changes.
