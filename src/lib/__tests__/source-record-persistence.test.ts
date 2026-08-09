import { readFileSync } from "fs";
import { describe, expect, it, vi } from "vitest";
import type { NormalizedOutlookEmail, OutlookEmailRetrievalResult } from "@/lib/integrations/outlook-email-retrieval";
import { OUTLOOK_EMAIL_SOURCE_TYPE, OUTLOOK_MESSAGE_SELECT_FIELDS } from "@/lib/integrations/outlook-email-retrieval";
import {
  InMemorySourceRecordRepository,
  PrismaSourceRecordRepository
} from "@/lib/source-records/source-record-repository";
import {
  canTransitionSourceRecordStatus,
  SourceRecordPersistenceError,
  SourceRecordPersistenceService,
  transitionSourceRecordStatus
} from "@/lib/source-records/source-record-service";

function normalizedEmail(overrides: Partial<NormalizedOutlookEmail> = {}): NormalizedOutlookEmail {
  return {
    messageId: "message-1",
    subject: "Board packet review",
    senderName: "Alex Morgan",
    senderEmail: "alex.morgan@example.test",
    recipients: [{ name: "Founder", email: "founder@example.test" }],
    ccRecipients: [{ name: "Chief of Staff", email: "chief@example.test" }],
    receivedDateTime: "2026-06-29T13:00:00.000Z",
    conversationId: "conversation-1",
    importance: "high",
    bodyPreview: "Please review the latest board packet summary.",
    webLink: "https://outlook.office.com/mail/message-1",
    hasAttachments: true,
    internetMessageId: "<message-1@example.test>",
    sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
    metadata: {
      provider: "MICROSOFT_GRAPH",
      selectedFields: OUTLOOK_MESSAGE_SELECT_FIELDS,
      normalizedAt: "2026-06-29T13:01:00.000Z"
    },
    ...overrides
  };
}

describe("SourceRecordRepository", () => {
  it("creates, gets, lists, and finds records by conversation without exposing secrets", async () => {
    const repository = new InMemorySourceRecordRepository();
    const record = await repository.createSourceRecord({
      userId: "user-1",
      provider: "MICROSOFT_GRAPH",
      sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
      externalId: "message-1",
      conversationId: "conversation-1",
      title: "Board packet review",
      sender: { name: "Alex Morgan", email: "alex.morgan@example.test", role: "sender" },
      participants: [{ name: "Founder", email: "founder@example.test", role: "recipient" }],
      receivedAt: new Date("2026-06-29T13:00:00.000Z"),
      bodyPreview: "Short preview",
      importance: "high",
      webLink: "https://outlook.office.com/mail/message-1",
      metadata: { internetMessageId: "<message-1@example.test>" },
      ingestionStatus: "Stored"
    });

    const loaded = await repository.getSourceRecord({ userId: "user-1", recordId: record.id });
    const listed = await repository.listSourceRecords({ userId: "user-1" });
    const conversation = await repository.getByConversation({
      userId: "user-1",
      provider: "MICROSOFT_GRAPH",
      sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
      conversationId: "conversation-1"
    });
    const serialized = JSON.stringify({ loaded, listed, conversation });

    expect(loaded?.externalId).toBe("message-1");
    expect(listed).toHaveLength(1);
    expect(conversation).toHaveLength(1);
    expect("deleteSourceRecord" in repository).toBe(false);
    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("Bearer");
    expect(serialized).not.toContain("synthetic-access-material");
  });

  it("updates metadata only while preserving immutable communication fields", async () => {
    const repository = new InMemorySourceRecordRepository();
    const record = await repository.createSourceRecord({
      userId: "user-1",
      provider: "MICROSOFT_GRAPH",
      sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
      externalId: "message-1",
      title: "Original title",
      metadata: { internetMessageId: "<message-1@example.test>" },
      ingestionStatus: "Stored"
    });

    const updated = await repository.updateMetadata({
      userId: "user-1",
      recordId: record.id,
      metadata: {
        ...record.metadata,
        duplicateDetection: { lastDuplicateCorrelationId: "corr-duplicate" }
      }
    });

    expect(updated.title).toBe("Original title");
    expect(updated.externalId).toBe("message-1");
    expect(updated.metadata).toEqual(
      expect.objectContaining({
        internetMessageId: "<message-1@example.test>",
        duplicateDetection: { lastDuplicateCorrelationId: "corr-duplicate" }
      })
    );
  });

  it("detects duplicates by external ID and internet message ID", async () => {
    const repository = new InMemorySourceRecordRepository();
    await repository.createSourceRecord({
      userId: "user-1",
      provider: "MICROSOFT_GRAPH",
      sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
      externalId: "message-1",
      conversationId: "conversation-1",
      title: "Board packet review",
      metadata: { internetMessageId: "<message-1@example.test>" },
      ingestionStatus: "Stored"
    });

    await expect(
      repository.exists({
        userId: "user-1",
        provider: "MICROSOFT_GRAPH",
        sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
        externalId: "message-1"
      })
    ).resolves.toMatchObject({ externalId: "message-1" });

    await expect(
      repository.exists({
        userId: "user-1",
        provider: "MICROSOFT_GRAPH",
        sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
        externalId: "different-message-id",
        conversationId: "conversation-1",
        internetMessageId: "<message-1@example.test>"
      })
    ).resolves.toMatchObject({ externalId: "message-1" });
  });

  it("isolates duplicate, conversation, and metadata ownership by user", async () => {
    const repository = new InMemorySourceRecordRepository();
    const userA = await repository.createSourceRecord({
      userId: "user-a",
      provider: "MICROSOFT_GRAPH",
      sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
      externalId: "shared-provider-id",
      conversationId: "shared-conversation",
      title: "User A evidence",
      ingestionStatus: "Stored"
    });
    const userB = await repository.createSourceRecord({
      userId: "user-b",
      provider: "MICROSOFT_GRAPH",
      sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
      externalId: "shared-provider-id",
      conversationId: "shared-conversation",
      title: "User B evidence",
      ingestionStatus: "Stored"
    });

    await expect(
      repository.exists({
        userId: "user-a",
        provider: "MICROSOFT_GRAPH",
        sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
        externalId: "shared-provider-id"
      })
    ).resolves.toMatchObject({ id: userA.id, userId: "user-a" });
    await expect(
      repository.getByConversation({
        userId: "user-b",
        provider: "MICROSOFT_GRAPH",
        sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
        conversationId: "shared-conversation"
      })
    ).resolves.toEqual([expect.objectContaining({ id: userB.id, userId: "user-b" })]);
    await expect(
      repository.updateMetadata({ userId: "user-a", recordId: userB.id, metadata: { unsafe: true } })
    ).rejects.toThrow("Source record not found for user.");
    await expect(repository.getSourceRecord({ userId: "user-a", recordId: userB.id })).resolves.toBeNull();
    await expect(repository.getSourceRecord({ userId: "user-b", recordId: userB.id })).resolves.toMatchObject({
      metadata: {}
    });
  });

  it("translates a Prisma uniqueness race into an owner-scoped duplicate result", async () => {
    const row = {
      id: "source-1",
      userId: "user-1",
      provider: "MICROSOFT_GRAPH",
      sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
      externalId: "message-1",
      conversationId: null,
      title: "Existing evidence",
      sender: {},
      participants: [],
      receivedAt: null,
      bodyPreview: null,
      importance: null,
      webLink: null,
      metadata: {},
      ingestionStatus: "STORED",
      createdAt: new Date("2026-08-01T00:00:00.000Z"),
      updatedAt: new Date("2026-08-01T00:00:00.000Z")
    };
    const prisma = {
      sourceRecord: {
        findUnique: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(row),
        create: vi.fn().mockRejectedValue({
          code: "P2002",
          meta: { target: ["userId", "provider", "sourceType", "externalId"] }
        })
      }
    };
    const repository = new PrismaSourceRecordRepository(prisma as never);

    await expect(
      repository.createSourceRecordIdempotently({
        sourceRecord: {
          userId: "user-1",
          provider: "MICROSOFT_GRAPH",
          sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
          externalId: "message-1",
          title: "Concurrent evidence"
        }
      })
    ).resolves.toEqual({ created: false, sourceRecord: expect.objectContaining({ id: "source-1", userId: "user-1" }) });
  });

  it("does not translate unrelated Prisma failures into duplicates", async () => {
    const prisma = {
      sourceRecord: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockRejectedValue(new Error("synthetic database unavailable"))
      }
    };
    const repository = new PrismaSourceRecordRepository(prisma as never);

    await expect(
      repository.createSourceRecordIdempotently({
        sourceRecord: {
          userId: "user-1",
          provider: "MICROSOFT_GRAPH",
          sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
          externalId: "message-1",
          title: "Evidence"
        }
      })
    ).rejects.toThrow("synthetic database unavailable");
  });

  it("does not translate an unrelated Prisma unique constraint into a duplicate", async () => {
    const prisma = {
      sourceRecord: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockRejectedValue({ code: "P2002", meta: { target: ["id"] } })
      }
    };
    const repository = new PrismaSourceRecordRepository(prisma as never);

    await expect(
      repository.createSourceRecordIdempotently({
        sourceRecord: {
          userId: "user-1",
          provider: "MICROSOFT_GRAPH",
          sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
          externalId: "message-1",
          title: "Evidence"
        }
      })
    ).rejects.toMatchObject({ code: "P2002", meta: { target: ["id"] } });
  });
});

describe("SourceRecordPersistenceService", () => {
  it("persists normalized Outlook emails as stored source records", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new SourceRecordPersistenceService(repository);

    const result = await service.persistOutlookEmail({
      userId: "user-1",
      email: normalizedEmail(),
      correlationId: "corr-store"
    });

    expect(result.status).toBe("Stored");
    expect(result.sourceRecord).toEqual(
      expect.objectContaining({
        userId: "user-1",
        provider: "MICROSOFT_GRAPH",
        sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
        externalId: "message-1",
        title: "Board packet review",
        ingestionStatus: "Stored"
      })
    );
    expect(result.sourceRecord?.metadata).toEqual(
      expect.objectContaining({
        internetMessageId: "<message-1@example.test>",
        hasAttachments: true
      })
    );
  });

  it("does not insert duplicate source records", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new SourceRecordPersistenceService(repository);

    await service.persistOutlookEmail({
      userId: "user-1",
      email: normalizedEmail(),
      correlationId: "corr-first"
    });
    const duplicate = await service.persistOutlookEmail({
      userId: "user-1",
      email: normalizedEmail({ messageId: "message-1-copy" }),
      correlationId: "corr-second"
    });
    const records = await repository.listSourceRecords({ userId: "user-1" });

    expect(duplicate.status).toBe("Duplicate");
    expect(duplicate.duplicateOf?.externalId).toBe("message-1");
    expect(records).toHaveLength(1);
    expect((await repository.getSourceRecord({ userId: "user-1", recordId: records[0].id }))?.metadata).toEqual(
      expect.objectContaining({
        duplicateDetection: expect.objectContaining({ lastDuplicateCorrelationId: "corr-second" })
      })
    );
  });

  it("persists one canonical email record under concurrent same-user ingestion", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new SourceRecordPersistenceService(repository);

    const results = await Promise.all([
      service.persistOutlookEmail({ userId: "user-1", email: normalizedEmail(), correlationId: "corr-a" }),
      service.persistOutlookEmail({ userId: "user-1", email: normalizedEmail(), correlationId: "corr-b" })
    ]);
    const records = await repository.listSourceRecords({ userId: "user-1" });

    expect(results.map((result) => result.status).sort()).toEqual(["Duplicate", "Stored"]);
    expect(records).toHaveLength(1);
    expect(results.find((result) => result.status === "Duplicate")?.duplicateOf?.id).toBe(records[0].id);
  });

  it("keeps identical provider identities separate when different users ingest concurrently", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new SourceRecordPersistenceService(repository);

    const [userA, userB] = await Promise.all([
      service.persistOutlookEmail({ userId: "user-a", email: normalizedEmail(), correlationId: "corr-a" }),
      service.persistOutlookEmail({ userId: "user-b", email: normalizedEmail(), correlationId: "corr-b" })
    ]);

    expect(userA.status).toBe("Stored");
    expect(userB.status).toBe("Stored");
    expect(userA.sourceRecord?.id).not.toBe(userB.sourceRecord?.id);
    await expect(repository.listSourceRecords({ userId: "user-a" })).resolves.toHaveLength(1);
    await expect(repository.listSourceRecords({ userId: "user-b" })).resolves.toHaveLength(1);
  });

  it("returns typed skipped errors for invalid normalized records", async () => {
    const service = new SourceRecordPersistenceService(new InMemorySourceRecordRepository());

    const result = await service.persistOutlookEmail({
      userId: "user-1",
      email: normalizedEmail({ messageId: "unknown-message" }),
      correlationId: "corr-invalid"
    });

    expect(result.status).toBe("Skipped");
    expect(result.error).toBeInstanceOf(SourceRecordPersistenceError);
    expect(result.error?.toJSON()).toEqual(
      expect.objectContaining({
        code: "missing_external_id",
        correlationId: "corr-invalid",
        status: "Skipped"
      })
    );
  });

  it("persists Outlook retrieval batches without calling AI extraction", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new SourceRecordPersistenceService(repository);
    const retrieval: OutlookEmailRetrievalResult = {
      source: OUTLOOK_EMAIL_SOURCE_TYPE,
      retrievalMode: "mock",
      count: 2,
      emails: [normalizedEmail(), normalizedEmail({ messageId: "message-2", internetMessageId: "<message-2@example.test>" })],
      metadata: {
        retrievalMode: "mock",
        correlationId: "corr-retrieval",
        pageSize: 2,
        limit: 2,
        selectedFields: OUTLOOK_MESSAGE_SELECT_FIELDS,
        liveMailboxAccess: "disabled"
      }
    };

    const result = await service.persistOutlookRetrieval({
      userId: "user-1",
      retrieval,
      correlationId: "corr-batch"
    });

    expect(result.status).toBe("Stored");
    expect(result.attempted).toBe(2);
    expect(result.stored).toBe(2);
    expect(result.duplicates).toBe(0);
    expect(await repository.listSourceRecords({ userId: "user-1" })).toHaveLength(2);
    expect(JSON.stringify(result)).not.toContain("taskCandidate");
    expect(JSON.stringify(result)).not.toContain("taskExtraction");
    expect(JSON.stringify(result)).not.toContain("aiTask");
  });

  it("supports ingestion status transition helpers", () => {
    expect(canTransitionSourceRecordStatus("Pending", "Stored")).toBe(true);
    expect(canTransitionSourceRecordStatus("Pending", "Duplicate")).toBe(true);
    expect(canTransitionSourceRecordStatus("Stored", "Error")).toBe(false);
    expect(() => transitionSourceRecordStatus("Stored", "Duplicate", "corr-transition")).toThrow(
      SourceRecordPersistenceError
    );
  });

  it("keeps persistence results free of secrets and authorization data", async () => {
    const service = new SourceRecordPersistenceService(new InMemorySourceRecordRepository());
    const result = await service.persistOutlookEmail({
      userId: "user-1",
      email: normalizedEmail({
        metadata: {
          provider: "MICROSOFT_GRAPH",
          selectedFields: OUTLOOK_MESSAGE_SELECT_FIELDS,
          normalizedAt: "2026-06-29T13:01:00.000Z"
        }
      }),
      correlationId: "corr-secret-scan"
    });
    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("Bearer");
    expect(serialized).not.toContain("accessToken");
    expect(serialized).not.toContain("refreshToken");
    expect(serialized).not.toContain("encryptedAccessToken");
    expect(serialized).not.toContain("encryptedRefreshToken");
  });
});

describe("SourceRecord Prisma schema", () => {
  it("declares immutable source record fields and uniqueness constraints", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const sourceRecordBlock = schema.slice(schema.indexOf("model SourceRecord"), schema.indexOf("model NotificationHistory"));

    expect(schema).toContain("enum SourceRecordIngestionStatus");
    expect(sourceRecordBlock).toContain("model SourceRecord");
    expect(sourceRecordBlock).toContain("userId");
    expect(sourceRecordBlock).toContain("provider");
    expect(sourceRecordBlock).toContain("sourceType");
    expect(sourceRecordBlock).toContain("externalId");
    expect(sourceRecordBlock).toContain("@@unique([userId, provider, sourceType, externalId])");
    expect(sourceRecordBlock).toContain("@@index([userId, provider, sourceType, conversationId])");
    expect(sourceRecordBlock).not.toContain("encryptedAccessToken");
    expect(sourceRecordBlock).not.toContain("encryptedRefreshToken");
  });

  it("keeps the tenant-isolation migration artifact scoped, transactional, and non-destructive", () => {
    const sql = readFileSync(
      "prisma/migration-artifacts/20260807000000_scope_source_record_identity_by_user/migration.sql",
      "utf8"
    );
    const createUnique = sql.indexOf(
      'CREATE UNIQUE INDEX "SourceRecord_userId_provider_sourceType_externalId_key"'
    );
    const dropGlobalUnique = sql.indexOf('DROP INDEX "SourceRecord_provider_sourceType_externalId_key"');

    expect(sql).toContain("ARTIFACT ONLY: NOT EXECUTED");
    expect(sql).toContain("BEGIN;");
    expect(sql).toContain("COMMIT;");
    expect(sql).toContain('CREATE INDEX "SourceRecord_userId_provider_sourceType_conversationId_idx"');
    expect(sql).toContain('DROP INDEX "SourceRecord_provider_sourceType_conversationId_idx"');
    expect(createUnique).toBeGreaterThan(-1);
    expect(dropGlobalUnique).toBeGreaterThan(createUnique);
    expect(sql).not.toMatch(/DROP TABLE|TRUNCATE|DELETE FROM|ALTER TABLE/i);
  });
});
