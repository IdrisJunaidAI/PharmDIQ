# ADR 0005: AI Gateway Architecture

## Context

PharmDIQ needs AI-assisted executive operations workflows, but business logic must not couple directly to a single AI provider or expose sensitive source records, credentials, mailbox payloads, prompts, or provider responses.

The project constitution requires AI to remain provider agnostic, advisory, explainable, structured, validated, secret-safe, auditable, and replaceable without changing business logic.

## Decision

PharmDIQ introduces a provider-agnostic AI Gateway under `src/domains/ai/`.

The AI Gateway exposes:

- `generateStructuredOutput`
- `generateSummary`
- `classifyContent`

Each request carries a request ID, correlation ID, use case, model profile, input, optional output schema, and metadata. Each response carries the request ID, correlation ID, use case, provider, model profile, model name, output, raw output availability, validation status, and creation timestamp.

The gateway uses an AI Provider interface and provider registry. `MockAIProvider` is the only functional provider in Subfeature 2.6.1. OpenAI, Azure OpenAI, Anthropic, Gemini, and local model providers are explicit placeholders and are unavailable for live calls.

Subfeature 2.6.2 adds a Prompt Builder Framework under `src/domains/ai/prompt-builders/`. Prompt builders prepare safe, reusable, versioned prompt packages before any future gateway request. Prompt packages include prompt ID, prompt version, use case, system instructions, user instructions, input summary, allowed output format, redaction status, source record IDs, correlation ID, creation timestamp, and safe metadata.

Subfeature 2.6.3 adds an in-memory Task Candidate Extraction Engine under `src/domains/tasks/`. The extractor reads immutable Source Records, builds a task extraction prompt package, calls the AI Gateway abstraction, and validates advisory Task Candidates. It does not create Task records, deduplicate tasks, mutate Source Records, modify Outlook, send email, update calendars, call live AI providers, or deploy.

Subfeature 2.6.4 adds Confidence and Explainability services under `src/domains/tasks/`. The Confidence Engine normalizes scores, assigns confidence bands, applies business rule confidence caps, and flags human review needs. The Explainability Engine prepares structured rationale metadata and in-memory AI Decision Traces without persisting traces or creating Task records.

Subfeature 2.7 adds deterministic advisory Task Deduplication under `src/domains/tasks/`. Deduplication does not call AI providers, create or update Task records, merge candidates, mutate Source Records, or persist outcomes.

Subfeature 2.8 adds the provider-agnostic Audit Logging Framework under `src/domains/audit/`. The framework can audit prompt, AI Gateway, mock provider, Task Candidate, confidence, explainability, deduplication, human review, validation, and health events. It validates events before acceptance and keeps them in memory until durable persistence is separately approved.

## Alternatives Considered

- Call OpenAI directly from task extraction code. Rejected because it couples business logic to one provider and risks bypassing provider governance.
- Add prompt building and extraction in the same subfeature. Rejected because prompt preparation must be reviewed before task-specific extraction behavior.
- Require live AI provider keys during local development. Rejected because automated tests and local validation must run without secrets.

## Consequences

- Business logic can depend on the AI Gateway interface instead of provider SDKs.
- Mock mode allows deterministic tests without network calls or API keys.
- Live provider implementations can be added later without changing business logic contracts.
- Health diagnostics can report AI readiness without exposing secrets or probing external providers.
- Task Candidate Extraction is available as an in-memory advisory boundary; Task creation, Task updates, and automatic candidate merges remain blocked until separately approved.
- Prompt Builder can prepare future extraction inputs without calling providers or creating tasks.
- Prompt packages can be versioned, reviewed, and tested before extraction is introduced.
- Task Candidate Extraction can be tested with source records and mock AI behavior before Task persistence or deduplication exists.
- Confidence and Explainability can be tested against Task Candidates before Task persistence or deduplication exists.
- AI Decision Traces are audit-ready metadata structures but remain in memory until a durable audit repository is separately approved.
- Deduplication recommendations can be tested deterministically before any Task persistence or review queue exists.
- Audit events can provide traceability across AI and workflow decisions without calling providers or persisting sensitive payloads.

## Security Rules

- Do not call real AI providers in Subfeature 2.6.1.
- Do not expose API keys, tokens, authorization headers, raw provider payloads, credential metadata, or raw sensitive source content through gateway responses, prompt packages, errors, logs, tests, documentation, or health output.
- Redact sensitive metadata and reject raw provider payloads before prompt packages are built.
- Treat AI output as advisory and validate structured outputs before any future persistence.
- Do not create Task records or bypass task validation through the AI Gateway.
- Keep Task Candidates in memory until persistence is explicitly approved.
- Keep AI Decision Traces in memory until persistence is explicitly approved.
- Keep deduplication outcomes in memory until persistence is explicitly approved.
- Keep audit events in memory until durable audit persistence is explicitly approved.
- Keep low-confidence candidates flagged for human review and avoid invented due dates, owners, critical priority, or severe risk.
- Do not let confidence bands bypass business validation, source evidence requirements, human review, or future approval workflows.
- Do not mutate Source Records or external systems during extraction, deduplication, or audit logging.

## Future Considerations

- Add durable audit persistence and review queues as separate reviewed subfeatures.
- Add provider-specific live implementations only after secret management, logging, rate limits, prompt controls, and validation policies are approved.
- Add durable AI telemetry and audit events.
- Add structured output validators tied to source records and task candidate schemas.
