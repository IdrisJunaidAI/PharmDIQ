# Monitoring Metrics Catalog

This catalog defines safe operational metrics for future monitoring. No metrics backend is connected in Subfeature 2.12.

| Metric Name | Description | Source | Frequency | Owner | Stage | Current Implementation Status | Future Backend | Sensitivity |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `health_check_status` | Current safe health status from `/api/health`. | Health API | On request and future scheduled probe | Operations | Application health | Available | Future metrics backend | Internal |
| `ci_validation_status` | GitHub Actions quality gate result. | GitHub Actions | Per PR or branch push | Engineering | CI/CD | Available | GitHub Actions and release dashboard | Internal |
| `build_status` | Production build result. | `pnpm build` and CI | Per validation run | Engineering | CI/CD | Available | GitHub Actions | Internal |
| `test_file_count` | Number of test files in current validation. | Vitest | Per validation run | Engineering | CI/CD | Available | Future quality dashboard automation | Internal |
| `test_count` | Number of tests in current validation. | Vitest | Per validation run | Engineering | CI/CD | Available | Future quality dashboard automation | Internal |
| `source_record_ingestion_count` | Count of source records ingested by provider. | Source Records domain | Per ingestion workflow | Source Records | Task intelligence | Documented | Future metrics backend | Internal |
| `task_candidate_extraction_count` | Count of advisory task candidates extracted. | Task Candidate Extractor | Per workflow | Tasks | Task intelligence | Documented | Future metrics backend | Internal |
| `ai_gateway_request_count` | Count of AI Gateway requests by provider mode. | AI Gateway | Per request | AI | AI workflow | Documented | Future metrics backend | Internal |
| `mock_provider_usage_count` | Count of deterministic mock provider calls. | Mock AI Provider | Per invocation | AI | AI workflow | Documented | Future metrics backend | Internal |
| `confidence_evaluation_count` | Count of confidence evaluations. | Confidence Engine | Per candidate | Tasks | Task intelligence | Documented | Future metrics backend | Internal |
| `human_review_required_count` | Count of advisory outputs requiring human review. | Confidence and Deduplication | Per workflow | Tasks | Task intelligence | Documented | Future metrics backend | Internal |
| `deduplication_outcome_count` | Count of advisory deduplication outcomes by type. | Task Deduplication Engine | Per workflow | Tasks | Task intelligence | Documented | Future metrics backend | Internal |
| `audit_event_count` | Count of safe accepted audit events. | Audit Service | Per workflow | Audit | Audit logging | Documented | Durable audit and metrics backend | Internal |
| `error_count` | Count of safe operational errors. | Structured logger | Per error | Operations | Application health | Documented | Future error monitoring backend | Internal |
| `validation_failure_count` | Count of validation failures without raw payloads. | Validators | Per failure | Security | Security | Documented | Future metrics backend | Internal |
| `average_workflow_duration_ms` | Average advisory workflow duration. | Workflow instrumentation | Per workflow | Operations | Performance | Not Started | Future metrics backend | Internal |
| `external_mutation_protection_status` | Status proving no external provider mutation. | E2E assertions | Per test run | Security | External provider readiness | Available | Quality Dashboard and future metrics backend | Internal |
| `live_provider_readiness_status` | Readiness of live Microsoft Graph, Outlook, and AI provider boundaries. | Readiness docs and health | Per readiness review | Operations | External provider readiness | Documented | Future operations dashboard | Internal |
| `outlook_calendar_event_retrieval_count` | Count of normalized read-only calendar previews. | Outlook Calendar Retrieval | Per bounded request | Integrations | External provider readiness | Documented | Future metrics backend | Internal |
| `outlook_calendar_duplicate_count` | Count of duplicate calendar occurrences. | Calendar Source Record Persistence | Per persistence batch | Source Records | External provider readiness | Documented | Future metrics backend | Internal |

## Sensitivity Rules

Metrics must not include:

- OAuth tokens.
- API keys.
- Authorization headers.
- Client secrets.
- Database URLs.
- Mailbox bodies.
- Raw provider payloads.
- Prompt text.
- Patient or client-identifying content.
- Calendar subjects, attendee data, organizer addresses, locations, or event bodies.
