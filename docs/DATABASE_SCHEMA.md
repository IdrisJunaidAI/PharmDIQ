# Database Schema

The Prisma schema lives at `prisma/schema.prisma` and targets PostgreSQL.

## Tables

- `User`: founder, assistant, admin, and viewer identities.
- `Company`: company and business unit records.
- `Integration`: OAuth and ingestion connector state.
- `Task`: progressive executive task register.
- `TaskUpdate`: task history snapshots and notes.
- `Report`: generated daily command reports.
- `AuditLog`: evidence trail for sensitive actions.
- `Approval`: draft external actions requiring human approval.
- `SourceRecord`: raw and normalized source communication records.
- `NotificationHistory`: delivery attempts and notification records.

## Task Fields

Every task includes:

- Task ID.
- Task title.
- Company or business unit.
- Source.
- Source reference.
- Owner.
- Requestor.
- Stakeholders.
- Priority.
- Due date.
- Status.
- Context.
- Next action.
- Dependencies.
- Risk level.
- Business impact.
- Compliance sensitivity.
- Recommended action.
- Last updated.
- Created date.
- Audit trail.

## Migration

Set `DATABASE_URL`, then run:

```bash
pnpm db:migrate
```

Generate the Prisma client:

```bash
pnpm db:generate
```
