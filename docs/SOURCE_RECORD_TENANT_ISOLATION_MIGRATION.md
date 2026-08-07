# Source Record Tenant Isolation Migration Artifact

## Status

- Artifact created: Yes.
- Artifact reviewed: Yes, against the Prisma 6.19.3 schema-to-schema diff.
- Migration executed: No.
- Database validated after migration: No.
- Live database inspected: No.

The artifact is stored at `prisma/migration-artifacts/20260807000000_scope_source_record_identity_by_user/migration.sql`. It is intentionally outside `prisma/migrations` because this repository has no baselined Prisma migration history. It must not be treated as authorization to run `prisma migrate deploy`, `prisma db execute`, `prisma db push`, or any other database mutation command.

## Generation Method

Prisma 6.19.3 `migrate diff` was run in its documented read-only schema-datamodel mode against isolated local representations of the previous and corrected `SourceRecord` models:

```text
pnpm prisma migrate diff \
  --from-schema-datamodel /tmp/pharmdiq-source-record-before.prisma \
  --to-schema-datamodel /tmp/pharmdiq-source-record-after.prisma \
  --script
```

This mode did not use `DATABASE_URL`, contact a datasource, or require a shadow database. The generated operations were reviewed and safety-reordered before being written to the artifact.

## Database Transition

The previous identity index is:

```text
SourceRecord_provider_sourceType_externalId_key
(provider, sourceType, externalId)
```

The corrected identity index is:

```text
SourceRecord_userId_provider_sourceType_externalId_key
(userId, provider, sourceType, externalId)
```

The previous conversation index is:

```text
SourceRecord_provider_sourceType_conversationId_idx
(provider, sourceType, conversationId)
```

The corrected conversation index is:

```text
SourceRecord_userId_provider_sourceType_conversationId_idx
(userId, provider, sourceType, conversationId)
```

No table, column, row, foreign key, authentication record, Task, Source Record content, or ownership value is added, removed, or altered. `duplicateOf` is an application result relationship, not a persisted database foreign key. The existing `(userId, provider, sourceType)` index remains useful for owner-scoped provider/source filtering and is not removed.

## Data Compatibility

Repository evidence supports the following expectations:

- The old identity constraint was stricter across users, so rows satisfying it also satisfy the new owner-scoped identity constraint.
- `SourceRecord.userId` is required in the Prisma schema, so no backfill is represented as necessary.
- The new constraint permits future rows with the same provider identity for different users while continuing to reject duplicates for the same user.
- Existing `duplicateOf` application behavior does not persist cross-record relationships requiring migration.

These expectations have not been verified against a live database. Before controlled execution, the database owner must confirm schema drift, index names, `userId` nullability, row ownership completeness, and absence of unexpected duplicate data.

## SQL and Failure Safety

The artifact performs these operations in one explicit PostgreSQL transaction:

1. Create the new owner-scoped unique index.
2. Create the new owner-scoped conversation index.
3. Drop the superseded global conversation index.
4. Drop the superseded global unique index.

Creating the replacement indexes first preserves the old database authority if either new index cannot be created. `BEGIN` and `COMMIT` make the four standard PostgreSQL index operations atomic: a failure rolls back the new indexes and retains the old indexes.

## Locking and Operational Risk

Standard `CREATE INDEX` allows reads but blocks writes to `SourceRecord` while each index is built. Runtime and storage cost scale with table size. Regular `DROP INDEX` takes a brief stronger lock, and transaction-held locks remain until commit. Controlled execution therefore requires table-size assessment, active-transaction review, lock and statement timeouts, monitoring, backup/restore readiness, and an approved maintenance window.

The artifact deliberately does not use `CONCURRENTLY`: PostgreSQL does not allow `CREATE INDEX CONCURRENTLY` or `DROP INDEX CONCURRENTLY` inside the same transaction, which would remove the all-or-nothing protection and require a separately designed multi-step operational procedure. If the table is too large for standard index creation, this artifact must be revised and re-reviewed rather than executed as written.

## Rollback Strategy

Rollback must never delete or merge Source Records automatically. Before restoring the old global uniqueness rule, run an approved read-only collision check equivalent to:

```sql
SELECT "provider", "sourceType", "externalId", COUNT(*)
FROM "SourceRecord"
GROUP BY "provider", "sourceType", "externalId"
HAVING COUNT(*) > 1;
```

If the query returns rows, rollback to global uniqueness is blocked until the database owner approves a non-destructive resolution for those cross-user identities. If no collisions exist, the conceptual rollback is:

```sql
BEGIN;
CREATE UNIQUE INDEX "SourceRecord_provider_sourceType_externalId_key"
ON "SourceRecord"("provider", "sourceType", "externalId");
CREATE INDEX "SourceRecord_provider_sourceType_conversationId_idx"
ON "SourceRecord"("provider", "sourceType", "conversationId");
DROP INDEX "SourceRecord_userId_provider_sourceType_conversationId_idx";
DROP INDEX "SourceRecord_userId_provider_sourceType_externalId_key";
COMMIT;
```

Rollback execution requires separate approval and the same locking, backup, monitoring, and maintenance-window controls as forward execution.

## Execution Gate

Before any database mutation, establish or approve the repository's Prisma baseline/migration-history strategy, inspect the target database read-only, review backups and rollback, select the execution mechanism, and obtain explicit database execution approval. Artifact creation and repository validation do not satisfy those requirements.
