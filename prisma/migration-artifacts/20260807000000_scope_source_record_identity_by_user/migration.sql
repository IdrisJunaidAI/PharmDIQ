-- ARTIFACT ONLY: NOT EXECUTED.
-- Generated from a Prisma 6.19.3 schema-to-schema datamodel diff and safety-reordered.
-- This repository does not yet contain a baselined Prisma migration history.

BEGIN;

-- Create the owner-scoped identity authority before removing the prior global identity index.
CREATE UNIQUE INDEX "SourceRecord_userId_provider_sourceType_externalId_key"
ON "SourceRecord"("userId", "provider", "sourceType", "externalId");

-- Create the owner-scoped conversation lookup before removing the prior global lookup index.
CREATE INDEX "SourceRecord_userId_provider_sourceType_conversationId_idx"
ON "SourceRecord"("userId", "provider", "sourceType", "conversationId");

-- Remove the superseded global conversation lookup index.
DROP INDEX "SourceRecord_provider_sourceType_conversationId_idx";

-- Remove the superseded global uniqueness index only after the owner-scoped authority exists.
DROP INDEX "SourceRecord_provider_sourceType_externalId_key";

COMMIT;
