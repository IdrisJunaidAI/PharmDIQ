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
userId, provider, sourceType, externalId
```

Source records are immutable communication history. Provider identity and all duplicate, conversation, read, listing, and metadata-update operations are owner-scoped by `userId`. The repository does not expose delete behavior, and application code may update only metadata when duplicate detection or operational annotations require it.

The reviewed migration artifact is `prisma/migration-artifacts/20260807000000_scope_source_record_identity_by_user/migration.sql`. It has not been executed, and no database has been validated after migration. See `docs/SOURCE_RECORD_TENANT_ISOLATION_MIGRATION.md` for generation, compatibility, locking, transaction, rollback, baseline-history, and execution-gate details.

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
