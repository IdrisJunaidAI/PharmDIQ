# PharmDIQ Security Model

## Principles

- Least privilege access.
- No secrets in the frontend.
- No secrets committed to GitHub.
- OAuth for Microsoft and Zoom.
- Read-only ingestion until approval workflows are live.
- Human approval before external communication.
- Audit logs for sensitive actions.
- Role based access control.
- Separate source payloads from normalized task records where practical.
- Prepare for HIPAA-adjacent and pharma compliance-sensitive workflows.

## Credential Handling

Credentials must be stored in `.env.local` for local development or deployment secrets for hosted environments. Tokens obtained through OAuth must be encrypted before database storage.

Required secret placeholders live in `.env.example`.

## Approval Controls

PharmDIQ must never send:

- Email replies.
- SMS replies.
- Calendar updates.
- Meeting responses.
- Delegation messages.
- Reminders to external parties.

without an approved approval record.

## Audit Events

Audit logs should capture:

- Task creation.
- Task updates.
- Source ingestion.
- Duplicate merges.
- Report generation.
- Approval creation.
- Approval status changes.
- Notification delivery attempts.
- Integration connection changes.

## Compliance-Sensitive Categories

The task schema includes flags for quality, regulatory, audit, patient safety, data integrity, vendor qualification, controlled documents, CAPA, complaints, and inspection readiness.

## Production Hardening

Before production use:

- Add full authentication and session management.
- Add RBAC middleware.
- Encrypt OAuth tokens using `TOKEN_ENCRYPTION_KEY`.
- Add request logging and anomaly detection.
- Add rate limiting on API routes.
- Configure backup and restore for PostgreSQL.
- Run dependency and secret scanning in CI.
- Add data retention and legal hold policies.
