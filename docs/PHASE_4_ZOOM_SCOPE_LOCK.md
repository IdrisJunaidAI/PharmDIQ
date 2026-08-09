# Phase 4 Zoom Scope Lock

Status: Phase 4.0 scope lock plus Phase 4.1 contracts/fixtures, Phase 4.2 bounded meeting discovery, Phase 4.3 safe recording/transcript retrieval, Phase 4.4 owner-scoped Source Record persistence, Phase 4.5 advisory action extraction, Phase 4.6 health/audit/observability/UI integration, and Phase 4.7 mock end-to-end verification/completion evidence. Phase 4 was merged to `main` and released as `v0.14.0` at `417562368b4498439b2ec2c7d709efdb510ffe83`. No live Zoom API call, OAuth consent, live database validation, migration execution, deployment, or staging activity has occurred.

Release reconciliation: Any later section wording that says Phase 4 is pending PR CI or merge review is historical report-time wording and does not represent the current release state.

## 1. Authority and verified repository facts

- `docs/PRODUCT_REQUIREMENTS.md` is the canonical roadmap and explicitly defines **Phase 4: Zoom meeting and transcript ingestion**.
- `docs/ZOOM_SETUP.md` is a preparatory note that mentions meeting metadata, attendee context, recordings, transcripts, and action-item extraction. It is not an implementation contract.
- `src/lib/integrations/zoom.ts` retains only Zoom OAuth URL construction and environment-secret presence checks. Phase 4.2 adds a mock-first, GET-only meeting transport/retrieval boundary, Phase 4.3 adds mock-only recording/transcript metadata and bounded content normalization, and Phase 4.4 adds explicit mock-first Source Record persistence; none enables live provider invocation, callback route, scope consent, or live provider test.
- Phase 3 (`v0.13.0`) establishes the reusable mock-first Teams workflow, immutable owner-scoped Source Records, advisory AI Gateway boundary, audit, health, observability, and end-to-end testing patterns.
- `main` is released at `v0.14.0` (`417562368b4498439b2ec2c7d709efdb510ffe83`). The Phase 2 tenant-isolation migration artifact remains **NOT EXECUTED**.
- The existing `.env.example` contains only placeholder `ZOOM_CLIENT_ID` and `ZOOM_CLIENT_SECRET` values; those placeholders do not mean Zoom consent or credentials are configured.

## 2. Verified Phase 4 objective

Build a mock-first, read-only Zoom meeting and transcript ingestion foundation that converts bounded Zoom meeting/recording/transcript evidence into normalized, immutable, owner-scoped Source Records and advisory action-item candidates, reusing the Phase 3 intelligence and safety boundaries.

This is an ingestion and intelligence foundation, not a Zoom administration, recording-management, or external-action feature.

## 3. Phase 4 MVP definition

### In scope

- Provider-neutral Zoom meeting metadata contracts and deterministic fixtures.
- Bounded discovery of the authenticated user's scheduled meetings and meeting metadata.
- Bounded cloud-recording metadata lookup for a known meeting; recording media download is not required.
- Transcript availability metadata and bounded transcript content normalization when a safe provider download contract is available.
- Explicit unavailable, not-ready, expired/auto-deleted, restricted, malformed, throttled, and retry-exhausted states.
- Immutable `zoom_meeting` and `zoom_transcript` Source Records using existing owner-scoped atomic idempotency.
- Advisory action-item extraction through the existing provider-neutral AI Gateway, with evidence provenance, confidence, explainability, and deduplication.
- Safe health, integration status, structured logging, metrics, audit events, and mock-first end-to-end evidence.

### Out of scope

- Creating, updating, deleting, recovering, or changing Zoom meetings or recordings.
- Recording media, audio/video ingestion, playback, passcodes, share links, or participant/attendance reports.
- Zoom chat, webinars, polls, Q&A, analytics, live captions, RTMS, or webhooks.
- Automatic Task creation, Task updates, notifications, approval delivery, or any external mutation.
- Durable raw transcript storage, a transcript-retention system, legal hold, or a new transcript table.
- Live Zoom consent, live tenant validation, staging, deployment, migration execution, or production approval.
- New database schema, new OAuth configuration, or new provider permissions in the scope-lock commit.

## 4. External API and permission map (proposed live boundary)

The following are verified against current official Zoom API documentation and are **proposed for a later live-validation gate only**. They are not enabled by this scope lock.

| Capability | Read-only Zoom endpoint | Granular scope | Classic scope reference | Phase 4 treatment |
| --- | --- | --- | --- | --- |
| Discover scheduled meetings | `GET /users/me/meetings` | `meeting:read:list_meetings` | `meeting:read` | Mock first; local date/page/item bounds. |
| Read meeting metadata | `GET /meetings/{meetingId}` | `meeting:read:meeting` | `meeting:read` | Mock first; normalize selected fields only. |
| Read meeting recordings | `GET /meetings/{meetingId}/recordings` | `cloud_recording:read:list_recording_files` | `recording:read` | Metadata only; no media download. |
| Read transcript metadata/content availability | `GET /meetings/{meetingId}/transcript` and provider `download_url` | `cloud_recording:read:meeting_transcript` | `recording:read` | Mock first; content remains bounded and server-side. |

Zoom's user-level API accepts `me` for user-managed OAuth apps. The transcript endpoint can report that content is not ready or cannot be downloaded, and transcript/recording availability can be affected by retention or account policy. A provider-supplied `download_url` must never be fetched as an arbitrary URL; a live implementation requires server-side host validation, credential-safe transport, bounded bytes, and safe error handling.

No `*:write`, `*:delete`, `*:update`, admin-wide, master, chat, webinar, participant-report, or recording-management permission is part of the MVP. The current repository supports none of the proposed Zoom scopes as runtime configuration.

Authoritative references: [Zoom Meetings APIs](https://developers.zoom.us/docs/api/meetings/), [Zoom granular OAuth scopes](https://developers.zoom.us/docs/integrations/oauth-scopes-granular/), and [Zoom end-user OAuth](https://developers.zoom.us/docs/integrations/end-user-auth/).

## 5. Existing architecture reused unchanged

- Server-side credential repository, encrypted token boundary, lifecycle states, and secret-safe audit conventions.
- Existing Zoom OAuth URL helper as a starting connector boundary; callback, token exchange, and persistence remain future work.
- Provider-neutral integration/domain exports and typed safe error conventions.
- Phase 3 bounded retrieval patterns: explicit time windows, pagination/item/byte limits, retry/throttling handling, safe identifiers, and no raw provider payloads.
- Immutable, user-scoped Source Record repository and atomic duplicate handling keyed by `(userId, provider, sourceType, externalId)`.
- Provider-neutral AI Gateway, Prompt Builder, mock provider, structured output validation, confidence, explainability, advisory deduplication, and human-review flags.
- Audit contracts, structured logger, redaction, trace context, metrics catalog, health/status contracts, integration UI conventions, and mock-first unit/integration/e2e harnesses.
- Human approval boundary and no-automatic-Task-creation rule.

## 6. New components actually required

- Zoom provider-neutral meeting, recording, transcript metadata, and transcript evidence contracts.
- Zoom transport client with relative-path/host allow-listing, bounded retries, pagination, and safe download handling.
- Zoom meeting discovery and metadata normalizer.
- Zoom recording/transcript retrieval and bounded content normalizer.
- Zoom Source Record adapter for meeting and transcript evidence.
- Shared or provider-parameterized advisory extraction input adapter; do not clone the AI Gateway.
- Zoom health/status, metrics, audit, integration-card, and end-to-end fixture/test coverage.
- OAuth callback/token exchange integration only in a separately reviewed authentication subfeature; it is not required for mock-only 4.1.

## 7. Security boundaries

- All Zoom access is server-side. Browser clients never receive OAuth codes, access tokens, refresh tokens, client secrets, download URLs, passcodes, or raw provider payloads.
- The authenticated PharmDIQ `userId` owns the provider account. Clients cannot supply an arbitrary Zoom owner or account context.
- Use user-level `me` paths for the MVP; account-wide/admin/master paths are prohibited.
- Normalize selected metadata and bounded transcript evidence only. Do not persist raw recordings, unbounded transcript text, passcodes, share links, or provider payloads.
- Treat transcript content as sensitive business/healthcare-adjacent evidence. Redact logs, metrics, errors, audit metadata, prompts, and UI output.
- Retrieval is GET-only and read-only. No meeting, recording, transcript, chat, or registration mutation is reachable through Phase 4 paths.
- AI remains advisory, structured, explainable, source-linked, and incapable of creating or changing Tasks.
- Cross-user and cross-provider-account isolation, malformed identifiers, unsafe download hosts, replayed pagination, throttling, and credential failures require tests.

### Provider-supplied download URL invariant

Zoom recording and transcript responses may contain provider-supplied download URLs whose protected content requires bearer authorization. PharmDIQ must never forward an OAuth access token to an arbitrary provider-supplied URL. Phase 4.3 implements only a mock transport plus a conservative validator for URL scheme, approved Zoom host, destination classification, redirect behavior, authorization forwarding, bounded response size, content type, timeout, and download limits. A redirect must never cause Zoom credentials to reach an unapproved host. This remains an SSRF and credential-exfiltration boundary; no live downloader is enabled.

## 8. Authentication, RBAC, tenant, and Track A dependencies

- **Authentication:** The current Zoom helper is not a complete OAuth flow. Live work requires a reviewed callback/state/token-exchange path and encrypted credential persistence.
- **RBAC:** Existing application authentication/RBAC is placeholder-level. Live Zoom retrieval requires authenticated-user authorization and an explicit provider-account ownership check.
- **Tenant isolation:** Reuse owner-scoped Source Record operations. Do not infer a tenant key from Zoom `account_id`; adding durable tenant identity is a separate schema/security review.
- **Credentials:** `ZOOM_CLIENT_ID`/`ZOOM_CLIENT_SECRET` are placeholders only. Live access requires managed secrets, encrypted tokens, refresh/revocation handling, and deauthorization handling.
- **Migration readiness:** No Phase 4 schema change is planned. The pending Phase 2 migration remains unexecuted; any raw transcript store, retention field, or tenant key stops work for a separate migration gate.
- **Staging:** Not required for mock-first implementation; required before live Zoom consent, download validation, or production claims.
- **Infrastructure:** Rate-limit monitoring, alerting, durable audit, retention, backup, rollback, and deployment remain Engineering and Release-Readiness work.

## 9. Database and migration impact

Phase 4.0 and the mock-first MVP use the existing `SourceRecord` model and indexes. No Prisma schema change or migration is authorized. Meeting and transcript records remain immutable evidence with normalized metadata and bounded previews. The Phase 2 tenant-isolation artifact is unchanged and **NOT EXECUTED**.

The legacy `docs/ZOOM_SETUP.md` suggestion to store raw transcript payloads separately conflicts with the released normalized-evidence and secret-safe architecture. Zoom transcript content must be normalized and bounded before Source Record persistence. Raw Zoom transcript payload retention is not part of the approved MVP; any future retention model requires a separate privacy, retention, database, and migration decision.

## 10. Mock-first testing strategy

- Unit tests: contract validation, Zoom IDs, date/time bounds, pagination, byte/segment limits, normalization, redaction, host allow-listing, retry, and error mapping.
- Integration tests: Source Record immutability, atomic idempotency, cross-user/provider-account isolation, AI Gateway advisory behavior, audit, metrics, health, and UI status.
- End-to-end tests: meeting discovery → recording/transcript metadata → bounded transcript evidence → Source Records → advisory candidates → audit/health evidence.
- Negative tests: no meetings, no recording, transcript not ready, restricted/expired transcript, malformed download URL, invalid IDs, 401/403/404/429, retry exhaustion, malformed AI output, AI failure, empty transcript, duplicate ingestion, and zero actions.
- Every test asserts no live Zoom/AI call, no arbitrary URL fetch, no Task persistence, no external mutation, no migration execution, and no secret/raw-payload leakage.

## 11. Observability and audit

- Trace request, correlation, provider account, source type, bounded item/page counts, latency, retry count, and safe outcome only.
- Emit retrieval, normalization, unavailable, persistence, duplicate, extraction, validation, and blocked-mutation audit events through existing provider-neutral contracts.
- Keep transcript text, recording URLs, download tokens, passcodes, OAuth material, raw provider errors, and unrestricted user identifiers out of logs, metrics, health, audit, and UI.
- Health must distinguish mock-ready, credentials-not-configured, scopes-not-approved, transcript-unavailable/not-ready, and live-validation-not-authorized states.

## 12. Complete Phase 4 subfeature sequence

## Phase 4.1 implementation status

Phase 4.1 contracts, deterministic synthetic fixtures, provider-input boundaries, Zoom-specific meeting/UUID identity decisions, bounded constants, and the untrusted download-reference security representation are implemented without retrieval, persistence, OAuth changes, AI, Tasks, or external calls. Meeting identity preserves the distinction between a stable Zoom meeting ID and an occurrence-specific meeting UUID; transcript identity uses a provider transcript/recording identifier or creation timestamp and never a download URL.

## Phase 4.2 implementation status

Phase 4.2 bounded mock-first meeting discovery and metadata normalization are implemented with the verified user-level `GET /users/me/meetings` and detail `GET /meetings/{meetingId}` boundaries, safe path construction, bounded pagination, owner-scoped credential lookup for the future live adapter, sanitized bounded retry handling, and explicit provider limitations. No recording or transcript retrieval, download URL access, persistence, OAuth consent, AI, Tasks, or external mutation is enabled in that subfeature.

## Phase 4.3 implementation status

Phase 4.3 safe mock-first recording and transcript retrieval is implemented. The boundary verifies the official read-only recording-files and meeting-transcript endpoints, filters recording metadata to transcript artifacts, represents available/restricted/not-ready/expired states, validates untrusted download URLs and every redirect, blocks cross-host authorization forwarding, enforces timeout/byte/content-type/segment/preview bounds, redacts normalized evidence, maps provider failures safely, and retries only bounded retryable errors. The transport is deterministic and mock-only; it performs no network request, persistence, AI invocation, Task creation, OAuth expansion, or external mutation. Phase 4.4 followed this subfeature.

## Phase 4.4 implementation status

Phase 4.4 mock-first Zoom Source Record persistence is implemented through the existing owner-scoped repository. Meeting records use the Phase 4.1 meeting ID plus optional occurrence UUID identity; transcript records use transcript ID, recording ID, or creation timestamp fallback combined with meeting identity. Persistence uses the existing database uniqueness boundary and P2002 handling, with equivalent in-memory concurrency behavior, duplicate annotation only, deep-cloned immutable evidence, owner-scoped related lookups, and no cross-user duplicate links. Recording metadata is supporting metadata only; media, raw provider payloads, download references, OAuth material, unrestricted transcript content, AI, Tasks, and external mutation remain disabled. Phase 4.5 followed this subfeature.

## Phase 4.5 implementation status

Phase 4.5 mock-first Zoom advisory action extraction is implemented through the existing provider-neutral AI Gateway, mock provider, prompt sanitizer, Task Candidate contract, confidence/explainability engines, advisory deduplication engine, audit framework, structured logger, and metrics recorder. Transcript Source Records are primary evidence; meeting records provide context only when owner-scoped and occurrence-matched. Prompts contain bounded normalized segments and safe identifiers only. Candidates preserve segment/timing provenance, explicit assignee/due-date evidence, confidence, explainability, and human-review requirements; they remain in memory and no Task Candidate or Task is persisted. Phase 4.6 followed this subfeature.

## Phase 4.6 implementation status

Phase 4.6 integrates Zoom into the existing health, audit, observability, and integration UI architecture. Health reports mock readiness, four read-only permission states, credential readiness, provider-unvalidated state, download-security readiness, migration dependency, and production blocking without implying live validation. The existing in-memory audit framework records safe retrieval, transcript, download-validation, persistence, ownership/validation, and advisory outcomes; the shared metrics recorder accepts status/count labels only. The Integrations and Admin Health surfaces show meeting discovery, detail normalization, recording/transcript retrieval, safe download policy, Source Record persistence, advisory extraction, no write/admin/master scopes, no live consent, and no provider validation. No durable audit store, schema/migration change, live provider call, raw transcript/UI payload, external mutation, deployment, or staging activity occurred. Phase 4.7 is complete and released as `v0.14.0`.

## Phase 4.7 implementation status

Phase 4.7 verifies the complete bounded mock-first Zoom workflow from meeting discovery through health/UI. The end-to-end suite covers meeting ID/UUID semantics, transcript artifact discovery and bounded normalization, safe download/redirect/credential-forwarding policy, immutable Source Records and repeated idempotency, cross-user isolation and unauthorized access rejection, grounded advisory extraction with explicit evidence handling, confidence/explainability, deduplication, safe audit/metrics, readiness truthfulness, representative provider/AI/security failures, and no Task/live-call/migration/mutation behavior. Completion evidence is recorded in `docs/PHASE_4_COMPLETION_REPORT.md`. No live Zoom or AI call, live database contact, migration execution, deployment, staging, or Phase 5 work occurred. Phase 4 is released as `v0.14.0`.

### 4.1 Zoom contracts, scope lock, and mock fixture foundation

- **Objective:** Define provider-neutral Zoom meeting/recording/transcript contracts and deterministic evidence.
- **Primary deliverable:** Contracts, identity builders, bounded fixtures, proposed scope constants, and no-live-provider tests.
- **Dependencies:** This scope lock; Phase 3 integration, Source Record, AI, audit, health, and observability boundaries.
- **Risk level:** Medium.

### 4.2 Bounded Zoom meeting discovery and metadata normalization

- **Objective:** Normalize authenticated-user meeting metadata through bounded read-only paths.
- **Primary deliverable:** Mock retrieval adapter, date/page/item controls, retry/error handling, and identity tests.
- **Dependencies:** 4.1; live `meeting:read` consent review before provider mode.
- **Risk level:** High.

### 4.3 Zoom recording and transcript retrieval/normalization

- **Objective:** Represent recording/transcript availability and normalize bounded transcript content without unsafe URL or payload handling.
- **Primary deliverable:** Recording/transcript adapters, safe download contract, availability/retention states, bounded content normalization, and privacy tests.
- **Dependencies:** 4.1 and 4.2; live `recording:read`/transcript consent and Zoom account-policy validation before provider mode.
- **Risk level:** High.

### 4.4 Zoom Source Record persistence and atomic idempotency

- **Objective:** Persist immutable owner-scoped Zoom meeting/transcript evidence using the existing schema.
- **Primary deliverable:** Zoom Source Record adapter and concurrency, duplicate, immutability, and cross-user tests.
- **Dependencies:** 4.2 and 4.3; Track A tenant and credential boundaries.
- **Risk level:** High.

### 4.5 Advisory Zoom action-item extraction

- **Objective:** Produce source-linked, explainable advisory candidates without durable Task creation.
- **Primary deliverable:** Provider-neutral extraction input adapter, mock AI workflow, confidence/explainability, deduplication, and audit evidence.
- **Dependencies:** 4.4; existing AI Gateway and prompt contracts.
- **Risk level:** Medium.

### 4.6 Zoom health, audit, observability, and integration UI

- **Objective:** Make Zoom readiness, transcript restrictions, and blocked capabilities visible without sensitive payloads.
- **Primary deliverable:** Health/status representation, safe metrics/logging, audit events, integration UI card, and tests.
- **Dependencies:** 4.1-4.5; existing health, observability, audit, and UI conventions.
- **Risk level:** Low.

### 4.7 Mock end-to-end verification and Phase 4 completion evidence

- **Objective:** Verify the complete mock-first Zoom intelligence path and document live/release gates.
- **Primary deliverable:** E2E workflow, negative-path/security review, validation evidence, and Phase 4 completion report.
- **Dependencies:** 4.1-4.6; automated quality gates.
- **Risk level:** Medium.

## 13. Parallelization opportunities

- 4.1 contracts, fixtures, and mock harness setup can proceed together.
- 4.2 meeting discovery and the non-provider-dependent portions of 4.3 can proceed in parallel after identity contracts are fixed.
- 4.6 health/UI scaffolding can proceed in parallel with 4.4/4.5 using safe placeholder states.
- 4.4 persistence must remain coordinated with tenant and schema review.
- 4.7 is the convergence step after the complete mock path exists.

## 14. Critical path to Phase 4 completion

`4.1 → 4.2/4.3 → 4.4 → 4.5 → 4.6 → 4.7`

Live OAuth, Zoom account-policy validation, arbitrary-download URL approval, migration execution, staging, deployment, durable transcript/audit storage, and external actions remain separate future gates.

## 15. Risks and contradictions

- **Verified roadmap:** Product Requirements and Phase 2 completion report agree that Phase 4 is Zoom meeting/transcript ingestion.
- **Legacy setup expansion:** `docs/ZOOM_SETUP.md` mentions attendee context, recordings, and raw transcript storage. Attendee/participant reports and raw transcript persistence are not required by the canonical roadmap and are excluded pending deeper privacy/schema review.
- **OAuth gap:** Zoom client ID/secret placeholders exist, but callback, token persistence, scope enforcement, and live transport do not. This is a security dependency, not completed functionality.
- **Transcript availability:** Zoom may report transcript not-ready/restricted/unavailable or retention-limited states; permission alone does not guarantee content availability.
- **Download URL risk:** The provider returns a URL for transcript content. Arbitrary URL fetching would create SSRF and credential-leak risk; host validation and bounded server-side download are mandatory before live mode.
- **Provider scope drift:** Zoom granular scopes are current external facts and may change; reverify them immediately before any live consent implementation.

## 16. Recommended next implementation

**Phase 4.7 — Mock end-to-end verification and Phase 4 completion evidence.** It verified the complete mock-first Zoom path and preserved the remaining live, migration, staging, and release boundaries. Phase 4 was subsequently released as `v0.14.0`.

## Validation and release boundary

This scope lock was derived from repository inspection and current official Zoom documentation. Phase 4.1 adds provider-neutral contracts, deterministic synthetic fixtures, identity builders, and bounded validation; Phase 4.2 adds mock-first meeting discovery and metadata normalization; Phase 4.3 adds mock recording/transcript retrieval and bounded normalization; Phase 4.4 adds explicit mock-first Source Record persistence; Phase 4.5 adds mock-first advisory extraction; Phase 4.6 adds safe health, audit, observability, and integration UI representation. No phase adds live consent, live provider calls, live database validation, Prisma changes, migrations, durable Task Candidates, Tasks, external mutation, deployment, or staging.
