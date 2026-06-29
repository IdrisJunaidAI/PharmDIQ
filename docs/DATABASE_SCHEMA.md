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
- `SourceRecord`: immutable provider communication records persisted after safe normalization.
- `NotificationHistory`: delivery attempts and notification records.
- `IntegrationCredential`: encrypted provider credentials with lifecycle status, expiry, scope, tenant, rotation, refresh, usage, and revocation metadata.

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

## IntegrationCredential Fields

The `IntegrationCredential` model includes:

- `id`
- `userId`
- `provider`
- `providerAccountId`
- `encryptedAccessToken`
- `encryptedRefreshToken`
- `expiresAt`
- `scope`
- `tenantId`
- `status`
- `encryptionVersion`
- `lastRefresh`
- `lastUsed`
- `createdAt`
- `updatedAt`
- `revokedAt`

Plaintext tokens must never be stored.

## SourceRecord Fields

The `SourceRecord` model includes:

- `id`
- `userId`
- `provider`
- `sourceType`
- `externalId`
- `conversationId`
- `title`
- `sender`
- `participants`
- `receivedAt`
- `bodyPreview`
- `importance`
- `webLink`
- `metadata`
- `ingestionStatus`
- `createdAt`
- `updatedAt`

The unique constraint is:

```text
provider, sourceType, externalId
```

Source records are immutable communication history. The repository does not expose delete behavior, and application code may update only metadata when duplicate detection or operational annotations require it.

Source records must never store access tokens, refresh tokens, authorization headers, encryption keys, encrypted credential payloads, or raw mailbox bodies.

## Source Record Ingestion Statuses

Source record ingestion statuses are:

- `Pending`
- `Stored`
- `Duplicate`
- `Skipped`
- `Error`

## Credential Lifecycle Statuses

Credential lifecycle statuses are:

- `Active`
- `Pending Refresh`
- `Refreshing`
- `Expired`
- `Revoked`
- `Invalid`

Valid transitions are enforced in application code by the credential state machine before provider token refresh or revocation workflows proceed.
