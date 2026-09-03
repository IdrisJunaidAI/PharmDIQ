# Phase 5 SMS and Call-Log Completion Report

Status: Phase 5 mock-first implementation complete on `feature/phase-5-twilio`. This report records local mock validation only. It is not live-provider validation, live webhook ingress, staging, deployment, production readiness, or release approval. Merge to `main` and any Phase 5 release tag remain separate, explicitly gated decisions.

Report baseline commit: `bf697e34b8e0f79e0a51c0ffe64504fdfe29d959`. Released baseline at the start of Phase 5: `v0.14.0` (`417562368b4498439b2ec2c7d709efdb510ffe83`).

## Objective

Phase 5 converts bounded SMS messages and call-log evidence into normalized, immutable, owner-scoped Source Records and explainable advisory action-item candidates, while preserving human review and preventing any outbound message, call, callback, approval delivery, or other external mutation.

## Subfeature status

- **5.0 Scope lock:** Authoritative Twilio MVP scope, endpoint map, credential map, Source Record identity strategy, and security boundaries.
- **5.1 Contracts and fixtures:** Provider-neutral SMS, call, and webhook contracts; Twilio-shaped SID identity builders; explicit bounds; deterministic synthetic fixtures.
- **5.2 Bounded retrieval:** Mock-first read-only Messages and Calls list retrieval, page/item bounds, UTC date-filter validation, approved-origin pagination validation, bounded retry, and sanitized provider errors.
- **5.3 Signed webhook authenticity and replay:** Official Twilio signature validation behind an injected port, server-configured exact URL, PharmDIQ-computed JSON body hash, and a bounded process-local replay guard. Governed by ADR 0009.
- **5.4 Source Record persistence:** Immutable owner-scoped SMS and call evidence keyed on provider SIDs, atomic idempotency, duplicate annotation, ownership rejection, and webhook receipts stripped of authentication material.
- **5.5 Advisory extraction:** Source-linked, explainable candidates from SMS action language and missed-call metadata through the existing AI Gateway, confidence, explainability, and deduplication boundaries.
- **5.6 Health, audit, observability, and UI:** Seventeen readiness components, documented metrics, and an Integration UI descriptor that reports blocked gates as blocked.
- **5.7 End-to-end verification:** Complete mock workflow, negative-path and security evidence, and this completion report.

## Delivered architecture

The verified mock workflow is:

`bounded SMS and call retrieval → provider-neutral normalization → (signed webhook validation → replay guard) → immutable owner-scoped Source Records → advisory candidates → confidence/explainability → audit/metrics → health/UI`.

Phase 5 reuses the existing Source Record repository, AI Gateway, Prompt Builder, confidence and explainability engines, advisory deduplication, Audit Service, structured logger and redaction, in-memory metrics, health contracts, and Integration UI. No parallel Twilio persistence, AI, audit, or observability subsystem was introduced.

## Architecture decision

`docs/ADR/0009-twilio-webhook-validation-and-credential-boundary.md` (Accepted) governs the Twilio dependency and credential boundary. Its load-bearing findings:

- `X-Twilio-Signature` is an HMAC-SHA1 keyed on the **Account Auth Token**. An API Key Secret cannot validate a webhook, so retrieval credentials and webhook-validation credentials are distinct controls that cannot be unified.
- The `twilio` package is pinned at `6.1.0` and reached only through `twilio/lib/webhooks/webhooks`, which depends solely on `scmp` and Node built-ins. No Twilio client is constructed anywhere, so no provider network call is reachable from ingestion.
- Twilio's Express middleware and request-object helpers are rejected, because they derive the signed URL from `protocol`, `host`, and `originalUrl`. PharmDIQ supplies the exact URL from server configuration instead.

## Security and permission boundaries

- Retrieval is GET-only, server-side, bounded, and mock-only. Live retrieval is refused with an explicit disabled error.
- Inbound `POST` is an ingestion input, never permission to call Twilio or send anything outward. No message send, call creation, call control, recording mutation, or delete path is reachable from ingestion, and the existing send placeholder remains disabled behind the approval guardrail.
- Signature validation precedes all semantic parsing, replay evaluation, normalization, and persistence. Cheap payload bounds run first as a denial-of-service guard, before the Auth Token is read at all.
- An invalid, missing, malformed, stale, replayed, or unrecognized-account event never produces a Source Record.
- The signed URL comes only from `TWILIO_WEBHOOK_PUBLIC_URL`. `Host`, `X-Forwarded-Host`, `X-Forwarded-Proto`, and `Origin` are never consulted, and the configured value is never re-encoded before validation.
- JSON requests are validated against a PharmDIQ-computed `bodySHA256`, so the hash a request declares is never trusted.
- Tenant authority comes from the authenticated PharmDIQ `userId`. The provider Account SID is a rejection filter only and is never returned in a retrieval result.
- Full phone values exist only inside normalized evidence. Titles, participants, duplicate annotations, prompts, audit events, metric labels, logs, health output, and UI use masked references.
- Auth Tokens, API Key Secrets, signature header values, raw bodies, received parameter sets, message bodies, and webhook URLs never reach durable storage, prompts, audit, metrics, logs, or health output.

## Validation truth

| Boundary | Implemented | Mock validated | Live validated | Production ready |
| --- | --- | --- | --- | --- |
| SMS and call contracts, identity, and fixtures | Yes | Yes | No | No |
| Bounded Messages and Calls retrieval | Yes | Yes | No live transport or credential | No |
| Webhook signature authenticity | Yes | Yes, against independent known-answer vectors | No live provider traffic | No |
| Webhook replay protection | Yes, process-local | Yes | No | **No. Not sufficient for multi-instance ingress** |
| Webhook ingress route | No, deliberately | Not applicable | No | No |
| Source Record persistence and idempotency | Yes | Yes | No live database validation | No |
| Advisory extraction | Yes | Yes | No live AI validation | No |
| Health, audit, observability, and UI | Yes | Yes | No staging validation | No |

## Database and migration status

No Phase 5 schema change or migration artifact was created. The reviewed tenant-isolation migration artifact remains **NOT EXECUTED**. No live database was contacted and no database mutation occurred. A durable webhook receipt or replay table, retention fields, and any new tenant key remain separate database and security decisions.

## Corrections made during Phase 5

- **Phase 5.2 call contract defect.** `twilioCallEvidenceSchema` required `missedCall` for every no-answer, busy, or canceled call, while `normalizeTwilioCall` sets it only for inbound calls. Any outbound call with one of those statuses therefore failed normalization, which would have rejected legitimate provider data. The refinement now requires `missedCall` for unanswered inbound calls and forbids it for outbound calls.
- **Phase 5.1 replay key design.** The candidate replay key included the receipt instant, which would have made every redelivery look new. Phase 5.3 keys replay on event type, provider SID, and a hash of the signature, so a byte-identical redelivery collides while distinct status callbacks for the same SID do not.
- **Dependency drift.** Several dependencies were specified as `latest`, so adding `twilio@6.1.0` would have pulled TypeScript 6 to 7 and OpenAI 6 to 7 into the same change. Those specifiers were pinned to the versions the committed lockfile already resolved. No package version changed.

## Test and validation evidence

The Phase 5.7 mock end-to-end suite verifies bounded retrieval, provider-neutral normalization, webhook authenticity and rejection paths, replay rejection with distinct-event acceptance, owner-scoped persistence and repeated idempotency, cross-owner isolation of an identical provider SID, unauthorized access rejection, explicit versus missing assignee and due-date behavior, provenance, confidence, explainability, candidate deduplication, health and UI truthfulness, safe audit and metrics, and the absence of Tasks, live calls, migrations, and external mutation.

Negative paths covered: wrong method, unsupported content type, oversized body, excessive form parameters, missing signature, malformed signature, forged signature, attacker-supplied host in the signed URL, tampered form parameters, altered JSON body, unrecognized account, missing provider identity, unsupported event shape, stale and future-dated events, replayed events, unconfigured endpoint, unavailable Auth Token, 401, 429 with retry exhaustion, live-mode refusal, invalid date range, invalid provider account, unapproved pagination origin and resource, empty result sets, malformed AI output, and AI Gateway failure.

Repository validation passed at `bf697e34b8e0f79e0a51c0ffe64504fdfe29d959`:

- `prisma generate`
- `tsc --noEmit`
- `eslint .`
- `vitest run` — 46 test files, 468 tests
- `next build`
- `git diff --check`
- Focused secret, owner-isolation, idempotency, identity, signature, replay, PII-minimization, permission, mutation, and documentation reviews

Signature tests use an independently reimplemented known-answer generator rather than the Twilio SDK, so the adapter is verified rather than compared against itself. A repository guard test enforces the approved import path, the two approved helpers, the absence of any Twilio client construction, and the absence of the rejected Express middleware helpers.

## Known limitations and production blockers

- **Replay state is process-local.** It does not survive a restart or span instances. Durable distributed receipts are a prerequisite for production ingress.
- **No webhook route is exposed.** Live ingress, TLS termination, and registration of the exact externally visible URL with Twilio remain Track A engineering gates.
- **Auth Token rotation is unverified.** Whether the live account supports a secondary Auth Token is not documented in the reviewed material and must be confirmed against the account.
- **The deep SDK import path** is not part of the Twilio package's public API contract. The injected validator port bounds that risk.
- **The tenant-isolation migration remains NOT EXECUTED**, so owner-scoped uniqueness is enforced by application logic and the in-memory repository rather than a live database constraint.
- Live Twilio credentials, provider validation, account retention limits, live AI, durable candidate or audit persistence, staging, deployment, and automatic Task workflows all remain separately gated.
- Call candidates cannot be more specific than metadata allows, because voicemail and transcript content remain out of scope.

## Completion verdict

**Phase 5 implementation complete, pending review.** The approved mock-first Twilio scope is implemented and locally validated. This verdict does not represent live provider validation, live webhook ingress, staging readiness, production readiness, merge approval, or a release tag.

## Recommended next steps

1. Review and approve this report, then merge `feature/phase-5-twilio` under the normal merge gate.
2. Decide whether Phase 5 warrants a release tag, and whether the durable replay store should be designed before or alongside Phase 6.
3. Obtain explicit approval before starting Phase 6 AI extraction, deduplication, scoring, and progressive task memory.
