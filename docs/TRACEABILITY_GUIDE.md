# Traceability Guide

This guide explains how future operators can trace PharmDIQ advisory workflows using safe IDs.

Use `requestId` and `correlationId` as primary anchors.

## Trace Context Fields

| Field | Purpose |
| --- | --- |
| `requestId` | Unique ID for an inbound request or operation. |
| `correlationId` | Cross-component ID that groups related operations. |
| `workflowId` | ID for an advisory workflow execution. |
| `sourceRecordId` | ID for immutable source evidence. |
| `taskCandidateId` | ID for an in-memory advisory task candidate. |
| `auditEventId` | ID for a safe audit event. |

## Example Workflow Trace

```text
requestId
  -> correlationId
    -> workflowId
      -> sourceRecordId
        -> prompt builder event
        -> AI Gateway event
        -> taskCandidateId
          -> confidence result
          -> deduplication result
          -> auditEventId
            -> final advisory result
```

## Outlook-Style Source Fixture

Synthetic Outlook-style fixtures should include a safe source reference and a generated `sourceRecordId`.

Do not include mailbox bodies, raw Microsoft Graph payloads, OAuth material, authorization headers, or real personal data.

## Source Record

Source Records are immutable evidence records. Trace only safe IDs and normalized metadata.

## Prompt Builder Event

Prompt Builder events should trace:

- requestId
- correlationId
- sourceRecordId
- prompt version

Do not trace raw prompt text or credential-bearing metadata.

## AI Gateway Event

AI Gateway events should trace:

- requestId
- correlationId
- provider mode
- model profile
- status

Do not trace raw provider payloads or API keys.

## Task Candidate

Task Candidate events should trace:

- sourceRecordId
- taskCandidateId
- confidence
- validation status
- human review flag

Task Candidates remain advisory until a later approved persistence workflow exists.

## Confidence Result

Confidence results should trace:

- taskCandidateId
- confidence band
- warning codes
- human review reasons

Do not include sensitive source text.

## Deduplication Result

Deduplication results should trace:

- taskCandidateId
- deduplication outcome
- safe similarity signal names
- human review requirement

Do not automatically merge or persist results.

## Audit Event

Audit events should trace:

- auditEventId
- requestId
- correlationId
- sourceRecordId
- taskCandidateId
- event category

Audit events must remain free of secrets, raw provider payloads, mailbox bodies, and prompt text.

## Final Advisory Result

Final advisory results should preserve trace context and remain in memory until a future approved review queue or task persistence workflow exists.
