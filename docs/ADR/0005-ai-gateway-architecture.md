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

## Alternatives Considered

- Call OpenAI directly from task extraction code. Rejected because it couples business logic to one provider and risks bypassing provider governance.
- Add prompt building and extraction in the same subfeature. Rejected because prompt preparation must be reviewed before task-specific extraction behavior.
- Require live AI provider keys during local development. Rejected because automated tests and local validation must run without secrets.

## Consequences

- Business logic can depend on the AI Gateway interface instead of provider SDKs.
- Mock mode allows deterministic tests without network calls or API keys.
- Live provider implementations can be added later without changing business logic contracts.
- Health diagnostics can report AI readiness without exposing secrets or probing external providers.
- Task extraction remains blocked until the Prompt Builder and extraction subfeatures are separately approved.
- Prompt Builder can prepare future extraction inputs without calling providers or creating tasks.
- Prompt packages can be versioned, reviewed, and tested before extraction is introduced.

## Security Rules

- Do not call real AI providers in Subfeature 2.6.1.
- Do not expose API keys, tokens, authorization headers, raw provider payloads, credential metadata, or raw sensitive source content through gateway responses, prompt packages, errors, logs, tests, documentation, or health output.
- Redact sensitive metadata and reject raw provider payloads before prompt packages are built.
- Treat AI output as advisory and validate structured outputs before any future persistence.
- Do not create Task records or bypass task validation through the AI Gateway.

## Future Considerations

- Add AI Task Candidate Extraction as a separate reviewed subfeature.
- Add provider-specific live implementations only after secret management, logging, rate limits, prompt controls, and validation policies are approved.
- Add durable AI telemetry and audit events.
- Add structured output validators tied to source records and task candidate schemas.
