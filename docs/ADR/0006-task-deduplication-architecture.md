# ADR 0006: Task Deduplication Architecture

## Context

PharmDIQ can now extract advisory Task Candidates, evaluate confidence, and prepare explainability metadata. Before any future Task persistence, the platform needs a deterministic way to identify candidates that appear new, duplicate, related, possible updates, or require human review.

Deduplication must not create Tasks, update Tasks, merge candidates, mutate Source Records, modify Outlook, update calendars, send emails, call AI providers, or deploy.

## Decision

PharmDIQ introduces an advisory Task Deduplication Engine under `src/domains/tasks/`.

The engine compares Task Candidates against:

- Existing task-like records or mock task fixtures.
- Other candidates in the same extraction batch.
- Source record IDs.
- Conversation IDs.
- External message IDs and internet message IDs.
- Candidate title, next action, owner, requestor, company, business unit, due date, risk, business context, dependencies, and stakeholders.

Deduplication returns in-memory advisory outcomes only:

- `new_candidate`
- `possible_duplicate`
- `related_candidate`
- `possible_update`
- `requires_human_review`

Each outcome includes safe candidate/source identifiers, matched record IDs, matched candidate IDs, similarity score, deduplication confidence, confidence band, human review flags, controlled evidence signals, recommended action, and timestamp.

## Similarity Strategy

The engine uses deterministic scoring only. It does not call real AI providers.

Signals include exact source match, same conversation, similar title, similar next action, same owner, same requestor, same company or business unit, same due date, similar context, same dependency, and same stakeholder. Evidence output includes signal names, weights, scores, and safe matched IDs only.

## Human Review Strategy

Human review is required for medium similarity, conflicting owners, conflicting due dates, same-source divergent next actions, possible updates, related candidates, high business impact, high risk or critical priority, low candidate confidence, or missing source evidence.

## Alternatives Considered

- Create or update Task records during deduplication. Rejected because persistence and merge decisions require separate approval and audit controls.
- Use AI for semantic deduplication. Rejected because this subfeature requires deterministic behavior without provider calls or API keys.
- Persist deduplication outcomes immediately. Rejected because review queues and durable decision storage need a separate repository boundary and audit design.

## Consequences

- Future Task persistence can consume advisory deduplication outcomes after review.
- Batch extraction can avoid treating obvious duplicates as independent future Tasks.
- Human reviewers receive explicit rationale for conflicts, related items, and possible updates.
- Deduplication remains testable without live credentials, databases, external systems, or AI providers.

## Security Rules

- Keep outcomes in memory only until a persistence boundary is separately approved.
- Do not expose source payloads, mailbox bodies, prompts, tokens, authorization headers, credential metadata, or raw sensitive text in outcomes, errors, logs, tests, documentation, or health output.
- Do not create, update, archive, merge, or delete Task records.
- Do not mutate Source Records.
- Do not modify Outlook, update calendars, send emails, or call external systems.
- Keep deduplication advisory and subject to human review before any future Task state changes.

## Future Considerations

- Add durable audit persistence for deduplication decisions after the in-memory Audit Logging Framework is reviewed.
- Add a human review queue for candidate-to-task decisions.
- Add Task persistence only after deduplication, audit logging, review workflow, and rollback behavior are approved.
- Add richer deterministic matching rules as real review feedback accumulates.
