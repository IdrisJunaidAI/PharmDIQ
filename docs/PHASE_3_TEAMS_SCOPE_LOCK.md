# Phase 3 Teams Scope Lock

Status: Phase 3.7 mock-first Teams end-to-end verification and completion evidence complete and released as `v0.13.0`. No live Teams retrieval, database persistence validation, schema change, migration, deployment, staging activity, or live AI-provider call has occurred.

## Baseline and authority

The immutable Phase 3 baseline is `main` at `v0.12.0` (`70875a87bafbef6cb1bcf83c4960f3794a862c06`); the released Phase 3 merge is `v0.13.0` at `bef6542ed00294e02cca52d10a103b74ed0497e4`. Product phase numbering follows `docs/PRODUCT_REQUIREMENTS.md`; architecture and security follow `docs/TECHNICAL_ARCHITECTURE.md`, `docs/SECURITY_MODEL.md`, and ADRs 0001-0008. Live-provider validation, staging, migration execution, and production deployment remain separately gated.

## Phase 3.1 implementation status

The contract and fixture foundation is implemented in `src/lib/integrations/teams-contracts.ts`, `src/lib/integrations/teams-mock-fixtures.ts`, the `src/domains/integrations/` export boundary, and `src/lib/__tests__/teams-contracts.test.ts`. It provides provider-neutral meeting/transcript contracts, minimum Graph normalization inputs, exact Source Record identity builders, bounded deterministic synthetic fixtures, and validation tests. It does not retrieve or persist Teams data, request new OAuth scopes, invoke AI, create Tasks, change Prisma, or mutate external systems.

## Phase 3.3 implementation status

Mock-first transcript metadata and content retrieval is implemented in `src/lib/integrations/teams-transcript-retrieval.ts` with focused tests. It uses only delegated `/me/onlineMeetings/{meetingId}/transcripts` and `/content` paths, enforces transcript count, pagination, byte, segment, and preview limits, supports attributed VTT and unattributed Graph transcript text, and normalizes policy-disabled, unavailable, expired, ineligible, throttled, and attribution-forbidden outcomes safely. The existing Graph transport now supports bounded text responses and explicit `Accept` negotiation without changing OAuth configuration. `OnlineMeetingTranscript.Read.All` remains a separately reviewed future delegated permission; no consent request or live provider call occurred.

## Phase 3.4 implementation status

Teams meeting and transcript persistence is implemented through the existing owner-scoped `SourceRecordRepository` in `src/lib/source-records/teams-source-record-service.ts`. Meeting identity remains `MICROSOFT_GRAPH / teams_meeting / onlineMeetingId`; transcript identity remains `MICROSOFT_GRAPH / teams_transcript / onlineMeetingId:transcriptId`. Atomic duplicate handling reuses the corrected uniqueness/P2002 boundary, duplicate metadata is the only permitted duplicate annotation, and nested evidence is cloned to preserve immutability. The pending tenant-isolation migration remains **NOT EXECUTED**; no live database persistence validation, AI workflow, Task Candidate, Task creation, or external mutation was added.

## Phase 3.5 implementation status

Teams advisory action extraction is implemented in `src/domains/tasks/teams-advisory-action-extraction.ts` with the provider-neutral `AIGateway` and bounded Teams prompt builder. It reads only the authenticated user's normalized transcript Source Records, treats transcript evidence as primary, preserves bounded evidence references, requires explicit assignee and due-date evidence, and returns explainable in-memory candidates with owner-scoped deterministic deduplication. The mock provider is used by default; no Task Candidate or Task is persisted or created, no live AI or Graph provider is called, and every outcome remains subject to human review.

## Phase 3.6 implementation status

Teams readiness is integrated into the existing health snapshot, Microsoft integration status route, admin health dashboard, and integrations surface. Health distinguishes mock readiness from required scopes, tenant transcript policy, credential availability, provider validation, migration dependency, and production blocking. Retrieval and Source Record paths can emit safe in-memory audit events and count-only metrics through the existing observability primitives; transcript content, prompts, credentials, tenant identifiers, and raw provider payloads are not emitted. The UI represents mock readiness only, documents future read-only permissions without implying consent, and keeps transcript policy and live validation explicitly unresolved. The migration remains **NOT EXECUTED** and no deployment occurred.

## 1. Phase 3 MVP definition

Phase 3 MVP is a mock-first, read-only Teams meeting intelligence pipeline:

1. Discover Teams-backed scheduled meetings through the existing Outlook calendar boundary.
2. Retrieve bounded online-meeting metadata through a provider-specific Teams adapter.
3. Retrieve and normalize associated transcript evidence where tenant policy permits it.
4. Persist immutable, owner-scoped Teams Source Records idempotently.
5. Run the existing provider-neutral AI Gateway to produce advisory action-item candidates in memory.

The MVP never creates or updates Tasks automatically, sends messages, changes meetings, calls live AI during local/CI validation, or mutates Microsoft 365.

## 2. In-scope capabilities

- Scheduled meeting metadata: subject, timing, organizer reference, join metadata, meeting identity, and safe selected fields.
- Transcript metadata and content as bounded evidence for action-item extraction, subject to a separately reviewed permission expansion and compatible tenant transcript policy.
- Mock fixtures, deterministic normalization, Source Record persistence, duplicate handling, audit events, health status, trace context, and integration UI representation.
- Advisory action-item candidates with validation, confidence, explainability, and human-review flags.

## 3. Out-of-scope capabilities

- Chat or channel message ingestion, chat discovery, and message replies.
- Recordings, attendance reports, live-event artifacts, files, reactions, polls, captions beyond transcript evidence, subscriptions, webhooks, or change notifications.
- Creating, updating, deleting, cancelling, or responding to meetings; sending chat messages; or any other Microsoft 365 write.
- Automatic Task creation, Task updates, assignment, notifications, or external delivery.
- Application-permission `/users/{userId}` access, tenant-wide harvesting, multi-company administration, live-provider validation, staging, deployment, and migration execution.

## 4. Microsoft Graph endpoint map

The MVP uses delegated `/me` paths only. The `/users/{userId}` application paths are deliberately excluded. Permission grant alone does not guarantee transcript availability: live validation must verify Graph transcript API access controls, meeting and transcript eligibility, meeting/transcript expiration, and the tenant's speaker-attribution policy. A policy-disabled or ineligible/expired transcript is a safe unavailable state, not a permission fallback.

| Capability | Endpoint | Use | Permission boundary |
| --- | --- | --- | --- |
| Discover candidate meetings | `GET /me/calendarView?startDateTime=...&endDateTime=...` | Reuse the Phase 2 bounded calendar discovery boundary and identify Teams-backed events | `Calendars.Read` (already supported) |
| Resolve meeting details | `GET /me/onlineMeetings/{onlineMeetingId}` or filtered `GET /me/onlineMeetings?$filter=JoinWebUrl eq '...'` | Read the scheduled onlineMeeting object after a known calendar/join identity | `OnlineMeetings.Read` (new) |
| List transcript evidence | `GET /me/onlineMeetings/{meetingId}/transcripts` | Enumerate transcript metadata for a meeting | `OnlineMeetingTranscript.Read.All` delegated (new; admin consent and compatible tenant Graph transcript access policy required) |
| Read transcript evidence | `GET /me/onlineMeetings/{meetingId}/transcripts/{transcriptId}/content` | Retrieve bounded transcript content for normalization | `OnlineMeetingTranscript.Read.All` delegated (new; tenant Graph transcript access and speaker-attribution settings apply) |

References: [get onlineMeeting](https://learn.microsoft.com/en-us/graph/api/onlinemeeting-get?view=graph-rest-1.0), [list transcripts](https://learn.microsoft.com/en-us/graph/api/onlinemeeting-list-transcripts?view=graph-rest-1.0), and [get callTranscript content](https://learn.microsoft.com/en-us/graph/api/calltranscript-get?view=graph-rest-1.0).

The current Graph content contract is negotiated with `text/vtt` when speaker attribution is requested and `application/vnd.microsoft.graph.transcript+text` for the safe unattributed fallback. A tenant administrator can disable Graph transcript access entirely or disable speaker attribution independently; `SpeakerAttributionNotAllowed` therefore falls back only to the unattributed format. Transcript eligibility and expiration remain live-validation concerns.

Permission verification: current Microsoft Graph documentation confirms that the delegated `/me/onlineMeetings/{meetingId}` and filtered `/me/onlineMeetings` paths use least-privileged `OnlineMeetings.Read`; application-wide access is not required for this MVP path, and write operations require broader `OnlineMeetings.ReadWrite`. This verification does not add the scope to runtime OAuth configuration.

Deferred chat endpoints would be `GET /me/chats` and `GET /me/chats/{chat-id}/messages`, requiring `Chat.Read`; they are not part of this MVP. Recording and attendance endpoints require `OnlineMeetingArtifact.Read.All` and are also excluded.

## 5. Permission map

### Already supported and reusable

The current OAuth allow-list supports `offline_access`, `openid`, `profile`, `email`, `User.Read`, `Mail.Read`, and `Calendars.Read`. Teams MVP reuses `User.Read` for signed-in identity and `Calendars.Read` for bounded meeting discovery. No write permission is supported.

### New permissions requiring boundary review

| Permission | Capability | Current status | Review requirement |
| --- | --- | --- | --- |
| `OnlineMeetings.Read` | Delegated online-meeting details | Not supported by the current allow-list | Authentication/consent review; add only after endpoint contract is approved |
| `OnlineMeetingTranscript.Read.All` | Delegated scheduled-meeting transcript metadata/content | Not supported; requires admin consent and tenant transcript policy | Security, privacy, tenant-policy, redaction, retention, and credential review |
| `Chat.Read` | User chat messages | Not requested for MVP | Future scope review only |
| `OnlineMeetingArtifact.Read.All` | Recordings/attendance artifacts | Not requested for MVP | Future scope review only |

No `ReadWrite`, `Send`, `Create`, `Update`, `Delete`, or application-wide Teams permission may be added for Phase 3 MVP.

## 6. Existing components reused unchanged

- Microsoft Graph client transport, safe relative paths, retry/throttling, bounded pagination, typed safe errors, and correlation IDs.
- Microsoft OAuth state/nonce validation and server-side credential repository boundary.
- Outlook calendar retrieval’s explicit timezone handling, 31-day maximum window, selected-field normalization, and mock mode.
- Provider-neutral Source Record repository, owner-scoped reads, immutable evidence contract, atomic idempotent creation, and metadata-only duplicate annotation.
- AI Gateway, Prompt Builder, mock provider, structured-output validation, confidence, explainability, advisory deduplication, and human-review routing.
- Audit event contracts, structured logging/redaction, trace context, metrics catalog, health contracts, integration test helpers, and end-to-end mock harness.
- Existing GET-only integration route conventions and approval guardrails.

## 7. New Teams-specific components required

- Teams meeting retrieval contract and deterministic mock provider.
- Teams meeting metadata normalizer.
- Teams transcript metadata/content normalizer with bounded text handling and speaker-attribution fallback policy.
- Teams Source Record adapter for meeting and transcript evidence.
- Teams-specific integration health/status representation and safe UI card.
- Teams fixtures and security-boundary tests; no new provider abstraction outside the existing integration domain.

## 8. Source Record identity strategy

- Provider remains `MICROSOFT_GRAPH` to match Outlook records and the existing credential boundary.
- Source types are distinct: `teams_meeting` and `teams_transcript`.
- Meeting `externalId`: stable `onlineMeetingId`; when discovery has only a calendar event, retain the calendar event ID as a provisional discovery key and do not persist until the online meeting identity is resolved.
- Transcript `externalId`: stable composite `onlineMeetingId:transcriptId`.
- `conversationId`: the online meeting ID for both records; transcript records reference the meeting record through metadata, not mutable joins.
- Recurring calendar occurrence identity remains separate from meeting identity; calendar event ID plus occurrence start is retained in metadata when available.
- Persist only normalized metadata and bounded preview text. Never persist access tokens, authorization headers, encrypted credential payloads, or unbounded raw transcripts.

## 9. Tenant and user ownership boundaries

- The authenticated server session selects the PharmDIQ `userId`; clients may not supply an arbitrary owner.
- The credential repository resolves the provider account and tenant context server-side.
- All retrieval, persistence, duplicate lookup, listing, and metadata annotation operations are owner-scoped.
- `/me` delegated Graph paths are the only MVP provider paths; application-wide `/users/{userId}` access is prohibited.
- Cross-user and cross-tenant fixtures are mandatory. If a future tenant model requires a new Source Record tenant key, that is a separate schema/security review.

## 10. Idempotency strategy

Use the existing atomic repository operation and unique identity `(userId, provider, sourceType, externalId)`. Concurrent duplicate attempts must resolve to the existing owner-scoped record, mark the ingestion result as `Duplicate`, and update only safe duplicate metadata. Meeting and transcript identities remain separate so transcript refreshes cannot collide with meeting evidence.

## 11. Retrieval controls

- Mock-first by default; live mode is not enabled by this scope lock.
- Explicit timezone-qualified start/end values for calendar discovery; maximum 31-day window inherited from Phase 2.
- Fixed maximum meetings, transcripts, page size, transcript bytes, and normalized preview length per request.
- Bounded pagination with a hard page/item budget and safe termination on malformed or repeated next links.
- Retry only safe transient Graph responses using the existing bounded backoff and `Retry-After` handling.
- No provider payload, transcript body, token, or authorization header in logs or metrics.

## 12. AI Gateway boundary

The Teams adapter supplies normalized, redacted Source Record summaries to the existing provider-neutral AI Gateway. The mock provider remains the only functional provider for local and CI validation. Structured outputs, confidence, explainability, business-rule validation, and audit traces remain advisory.

## 13. No-automatic-Task-creation boundary

Teams extraction returns in-memory action-item candidates only. It does not create, update, assign, deduplicate into, notify, or deliver Tasks. Any future durable Task workflow requires its own persistence, authorization, review, audit, and release decision.

## 14. Database impact

Phase 3.0 and the first mock-first implementation should use the existing `SourceRecord` schema and indexes; no Prisma schema change or migration is planned. If a new field, tenant key, transcript body store, retention model, or durable candidate table becomes necessary, stop at a reviewed migration artifact and do not execute it until the separate Track A database gate is complete. The pending tenant-isolation migration remains unexecuted.

## 15. Observability and audit requirements

- Emit correlation IDs, provider, source type, user-safe outcome, item counts, page counts, bounded latency, retry count, and ingestion status.
- Redact transcript text, meeting URLs where sensitive, participant details beyond approved normalized fields, token material, and provider error payloads.
- Record retrieval, normalization, persistence, duplicate, extraction, validation, and blocked-mutation audit events through the existing audit contract.
- Health must distinguish mock-ready, credential-not-configured, scope-not-approved, tenant-policy-disabled, transcript-ineligible/expired, and live-validation-not-authorized states.

## 16. Mock-first testing strategy

- Unit-test fixtures, endpoint path construction, scope allow-list behavior, normalization, limits, pagination, retry, identity, and redaction.
- Integration-test cross-user/cross-tenant isolation, atomic duplicate handling, Source Record immutability, AI Gateway advisory behavior, confidence/explainability, audit, health, and UI status.
- End-to-end test the synthetic flow from calendar discovery through meeting/transcript Source Records to advisory candidates.
- Assert that no test calls Microsoft Graph, calls a live AI provider, executes SQL migrations, creates Tasks, or mutates Microsoft 365.

## 17. Track A dependencies

- **Authentication/RBAC:** required before live Teams access; mock fixtures use explicit test identities only.
- **Credentials:** encrypted persistence, refresh, revocation, and managed secret storage are required before live validation.
- **Transcript live gate:** permission grant is necessary but insufficient; live checks must cover Graph transcript API access, meeting/transcript eligibility and expiration, and speaker-attribution policy behavior.
- **Tenant isolation:** existing owner-scoped repository is reused; real tenant-context enforcement remains a Track A hardening item.
- **Database readiness:** no Phase 3 schema work should bypass migration baseline, rehearsal, rollback, and execution approval.
- **Staging:** not required for mock-first implementation; required before any live-provider or release validation.
- **Observability/audit:** local contracts are sufficient for implementation; durable backends are later release-readiness work.

## 18. Phase 3 subfeature sequence

### 3.1 Teams contract and mock fixture foundation

- **Objective:** Define provider-neutral Teams meeting/transcript contracts and deterministic synthetic evidence.
- **Primary deliverable:** Teams retrieval interfaces, bounded fixture set, normalized field contract, and no-live-provider tests.
- **Dependencies:** This scope lock; existing Graph, Source Record, AI, audit, and observability contracts.
- **Risk level:** Medium.

### 3.2 Bounded meeting discovery and metadata normalization

- **Objective:** Convert bounded calendar discoveries into safe Teams online-meeting metadata previews.
- **Primary deliverable:** Teams meeting adapter/normalizer with pagination, limits, retry, identity, and read-only path tests.
- **Dependencies:** 3.1; `Calendars.Read` reuse; `OnlineMeetings.Read` security/consent decision before live mode.
- **Risk level:** High.

### 3.3 Transcript retrieval contract and normalization

- **Objective:** Normalize bounded transcript metadata/content without leaking raw sensitive text.
- **Primary deliverable:** Transcript adapter/normalizer, content-size limits, attribution fallback, redaction, and tenant-policy error handling.
- **Dependencies:** 3.1; 3.2 meeting identity; `OnlineMeetingTranscript.Read.All` security and tenant-policy decision before live mode.
- **Risk level:** High.

### 3.4 Teams Source Record persistence and idempotency

- **Objective:** Persist immutable meeting and transcript evidence with owner-scoped atomic duplicate handling.
- **Primary deliverable:** Teams Source Record adapter and cross-user/concurrency/immutability tests using the existing schema.
- **Dependencies:** 3.2 and 3.3 normalized contracts; Track A tenant context; schema review if requirements exceed existing fields.
- **Risk level:** High.

### 3.5 Advisory action-item extraction

- **Objective:** Produce validated, explainable action-item candidates from Teams evidence without durable Task creation.
- **Primary deliverable:** Teams prompt input adapter, mock AI workflow, confidence/explainability output, and advisory audit trace.
- **Dependencies:** 3.4 Source Records; existing AI Gateway and prompt versioning.
- **Risk level:** Medium.

### 3.6 Health, audit, observability, and integration UI

- **Objective:** Make Teams readiness, retrieval outcomes, and blocked capabilities visible without exposing sensitive payloads.
- **Primary deliverable:** Safe health/status contract, metrics/log events, audit events, and integration UI representation.
- **Dependencies:** 3.2-3.5 contracts; existing health, observability, audit, and UI conventions.
- **Risk level:** Low.

## Phase 3.7 implementation status

The mock end-to-end harness verifies the complete bounded workflow from meeting discovery through transcript normalization, immutable owner-scoped Source Records, advisory candidates, and audit/metrics/health/status evidence. It also covers duplicate idempotency, cross-user isolation, transcript privacy and policy/expiry failures, bounded retry and malformed-provider responses, AI validation/failure/zero-action paths, and the no-Task/no-external-mutation boundary. No live Graph or AI call, migration execution, deployment, or staging activity occurred.

### 3.7 Mock end-to-end verification and Phase 3 completion evidence

- **Objective:** Verify the complete mock-first advisory path and document remaining live/staging gates.
- **Primary deliverable:** End-to-end test suite, security-boundary checklist, CI evidence, and updated Phase 3 completion evidence.
- **Dependencies:** 3.1-3.6; Track A automated quality gates.
- **Risk level:** Medium.

## 19. Parallelization opportunities

- 3.1 contract design, fixture generation, and test harness setup can proceed together.
- 3.2 meeting normalization and 3.3 transcript normalization can proceed in parallel after the shared identity contract is fixed.
- 3.5 AI adapter and 3.6 health/UI work can proceed in parallel after normalized Source Record shapes exist.
- 3.4 persistence work should remain coordinated with tenant and schema review.
- 3.7 is the convergence step and should follow the completed mock path.

## 20. Critical path to Phase 3 completion

3.1 → 3.2/3.3 → 3.4 → 3.5 → 3.6 → 3.7.

Live Teams validation, expanded consent, migration execution, staging, deployment, durable Task creation, and external actions remain separate future gates and are not implied by Phase 3 completion.
