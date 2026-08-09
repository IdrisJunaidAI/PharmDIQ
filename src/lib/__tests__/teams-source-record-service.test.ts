import { describe, expect, it, vi } from "vitest";
import {
  InMemorySourceRecordRepository,
  PrismaSourceRecordRepository
} from "@/lib/source-records/source-record-repository";
import { TeamsSourceRecordPersistenceService } from "@/lib/source-records/teams-source-record-service";
import {
  TEAMS_MEETING_SOURCE_TYPE,
  TEAMS_TRANSCRIPT_SOURCE_TYPE,
  parseTeamsTranscriptEvidence
} from "@/lib/integrations/teams-contracts";
import { teamsMockFixtureSet } from "@/lib/integrations/teams-mock-fixtures";

const meeting = teamsMockFixtureSet.meetings.withTranscript;
const attributedEvidence = teamsMockFixtureSet.transcriptEvidence.withSpeakerAttribution;
const unattributedEvidence = teamsMockFixtureSet.transcriptEvidence.withoutSpeakerAttribution;

describe("Teams Source Record persistence", () => {
  it("persists a normalized meeting with deterministic owner-scoped identity", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new TeamsSourceRecordPersistenceService(repository);
    const result = await service.persistMeeting({ userId: "user-a", meeting, correlationId: "corr-meeting-store" });

    expect(result.status).toBe("Stored");
    expect(result.sourceRecord).toEqual(
      expect.objectContaining({
        userId: "user-a",
        provider: "MICROSOFT_GRAPH",
        sourceType: TEAMS_MEETING_SOURCE_TYPE,
        externalId: meeting.meetingId,
        conversationId: meeting.meetingId,
        title: meeting.title,
        bodyPreview: undefined,
        participants: [],
        ingestionStatus: "Stored"
      })
    );
    expect(result.sourceRecord?.metadata).toEqual(
      expect.objectContaining({
        normalizedEvidence: true,
        readOnly: true,
        meeting: expect.objectContaining({ meetingId: meeting.meetingId })
      })
    );
  });

  it("returns a same-user meeting duplicate without replacing immutable evidence", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new TeamsSourceRecordPersistenceService(repository);
    const first = await service.persistMeeting({ userId: "user-a", meeting, correlationId: "corr-first" });
    const duplicate = await service.persistMeeting({
      userId: "user-a",
      meeting: { ...meeting, title: "A changed provider title" },
      correlationId: "corr-duplicate"
    });

    expect(duplicate.status).toBe("Duplicate");
    expect(duplicate.duplicateOf?.id).toBe(first.sourceRecord?.id);
    expect(duplicate.duplicateOf?.title).toBe(meeting.title);
    expect(duplicate.duplicateOf?.metadata).toEqual(
      expect.objectContaining({ duplicateDetection: expect.objectContaining({ strategy: "teams-source-record-identity" }) })
    );
    await expect(repository.listSourceRecords({ userId: "user-a", sourceType: TEAMS_MEETING_SOURCE_TYPE })).resolves.toHaveLength(1);
  });

  it("persists one canonical meeting under concurrent same-user ingestion", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new TeamsSourceRecordPersistenceService(repository);
    const results = await Promise.all(
      ["a", "b", "c", "d"].map((suffix) =>
        service.persistMeeting({ userId: "user-a", meeting, correlationId: `corr-${suffix}` })
      )
    );

    expect(results.filter((result) => result.status === "Stored")).toHaveLength(1);
    expect(results.filter((result) => result.status === "Duplicate")).toHaveLength(3);
    await expect(repository.listSourceRecords({ userId: "user-a", sourceType: TEAMS_MEETING_SOURCE_TYPE })).resolves.toHaveLength(1);
  });

  it("isolates identical meeting identities across users and conversation reads", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new TeamsSourceRecordPersistenceService(repository);
    const [userA, userB] = await Promise.all([
      service.persistMeeting({ userId: "user-a", meeting, correlationId: "corr-a" }),
      service.persistMeeting({ userId: "user-b", meeting, correlationId: "corr-b" })
    ]);

    expect(userA.status).toBe("Stored");
    expect(userB.status).toBe("Stored");
    expect(userA.sourceRecord?.externalId).toBe(userB.sourceRecord?.externalId);
    expect(userA.sourceRecord?.id).not.toBe(userB.sourceRecord?.id);
    await expect(repository.getByConversation({
      userId: "user-a",
      provider: "MICROSOFT_GRAPH",
      sourceType: TEAMS_MEETING_SOURCE_TYPE,
      conversationId: meeting.meetingId
    })).resolves.toEqual([expect.objectContaining({ userId: "user-a" })]);
    await expect(repository.listSourceRecords({ userId: "user-a" })).resolves.not.toEqual(
      expect.arrayContaining([expect.objectContaining({ userId: "user-b" })])
    );
  });

  it("persists bounded attributed and unattributed transcript evidence", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new TeamsSourceRecordPersistenceService(repository);
    const attributed = await service.persistTranscript({ userId: "user-a", evidence: attributedEvidence, correlationId: "corr-attributed" });
    const unattributed = await service.persistTranscript({ userId: "user-a", evidence: unattributedEvidence, correlationId: "corr-unattributed" });

    expect(attributed.status).toBe("Stored");
    expect(unattributed.status).toBe("Stored");
    expect(attributed.sourceRecord?.sourceType).toBe(TEAMS_TRANSCRIPT_SOURCE_TYPE);
    expect(attributed.sourceRecord?.externalId).toBe(
      `${attributedEvidence.metadata.meetingId}:${attributedEvidence.metadata.transcriptId}`
    );
    expect(attributed.sourceRecord?.bodyPreview).toBe(attributedEvidence.textPreview);
    expect(attributed.sourceRecord?.metadata).toEqual(
      expect.objectContaining({
        transcriptEvidence: expect.objectContaining({
          contentBytes: attributedEvidence.contentBytes,
          redactionApplied: true,
          segments: expect.any(Array)
        })
      })
    );
    expect(unattributed.sourceRecord?.metadata).toEqual(
      expect.objectContaining({ transcriptEvidence: expect.objectContaining({ metadata: expect.objectContaining({ speakerAttribution: "unavailable" }) }) })
    );
  });

  it("persists one canonical transcript under concurrent same-user ingestion", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new TeamsSourceRecordPersistenceService(repository);
    const results = await Promise.all(
      ["a", "b", "c"].map((suffix) =>
        service.persistTranscript({ userId: "user-a", evidence: attributedEvidence, correlationId: `corr-${suffix}` })
      )
    );

    expect(results.filter((result) => result.status === "Stored")).toHaveLength(1);
    expect(results.filter((result) => result.status === "Duplicate")).toHaveLength(2);
    await expect(repository.listSourceRecords({ userId: "user-a", sourceType: TEAMS_TRANSCRIPT_SOURCE_TYPE })).resolves.toHaveLength(1);
  });

  it("isolates identical transcript identities across users", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new TeamsSourceRecordPersistenceService(repository);
    const [userA, userB] = await Promise.all([
      service.persistTranscript({ userId: "user-a", evidence: attributedEvidence, correlationId: "corr-a" }),
      service.persistTranscript({ userId: "user-b", evidence: attributedEvidence, correlationId: "corr-b" })
    ]);

    expect(userA.status).toBe("Stored");
    expect(userB.status).toBe("Stored");
    expect(userA.sourceRecord?.id).not.toBe(userB.sourceRecord?.id);
    expect(userA.sourceRecord?.externalId).toBe(userB.sourceRecord?.externalId);
    await expect(repository.getSourceRecord({ userId: "user-a", recordId: userB.sourceRecord!.id })).resolves.toBeNull();
  });

  it("preserves unavailable transcript evidence as bounded safe metadata", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new TeamsSourceRecordPersistenceService(repository);
    const evidence = teamsMockFixtureSet.transcriptEvidence.emptyUnavailable;
    const result = await service.persistTranscript({ userId: "user-a", evidence, correlationId: "corr-unavailable" });

    expect(result.status).toBe("Stored");
    expect(result.sourceRecord?.bodyPreview).toBe("");
    expect(result.sourceRecord?.metadata).toEqual(
      expect.objectContaining({ transcriptEvidence: expect.objectContaining({ segments: [], redactionApplied: true }) })
    );
  });

  it("requires redaction and rejects malformed transcript evidence", async () => {
    const service = new TeamsSourceRecordPersistenceService(new InMemorySourceRecordRepository());
    const unredacted = { ...attributedEvidence, redactionApplied: false as const } as unknown as typeof attributedEvidence;
    const result = await service.persistTranscript({
      userId: "user-a",
      evidence: unredacted,
      correlationId: "corr-unredacted"
    });

    expect(result.status).toBe("Skipped");
    expect(result.error?.code).toBe("transcript_redaction_required");
  });

  it("keeps nested transcript evidence immutable after caller mutation", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new TeamsSourceRecordPersistenceService(repository);
    const result = await service.persistTranscript({ userId: "user-a", evidence: attributedEvidence, correlationId: "corr-immutable" });
    const nested = result.sourceRecord?.metadata.transcriptEvidence as { segments: Array<{ text: string }> };
    nested.segments[0].text = "caller mutation";

    const loaded = await repository.getSourceRecord({ userId: "user-a", recordId: result.sourceRecord!.id });
    expect((loaded?.metadata.transcriptEvidence as { segments: Array<{ text: string }> }).segments[0].text).not.toBe("caller mutation");
  });

  it("does not allow a duplicate lookup result from another owner", async () => {
    const repository = new InMemorySourceRecordRepository();
    const ownerB = await repository.createSourceRecord({
      userId: "user-b",
      provider: "MICROSOFT_GRAPH",
      sourceType: TEAMS_MEETING_SOURCE_TYPE,
      externalId: meeting.meetingId,
      title: meeting.title,
      ingestionStatus: "Stored"
    });
    vi.spyOn(repository, "createSourceRecordIdempotently").mockResolvedValue({ created: false, sourceRecord: ownerB });
    const service = new TeamsSourceRecordPersistenceService(repository);
    const result = await service.persistMeeting({ userId: "user-a", meeting, correlationId: "corr-owner-mismatch" });

    expect(result.status).toBe("Error");
    expect(result.error?.code).toBe("duplicate_owner_mismatch");
    expect(result.duplicateOf).toBeUndefined();
  });

  it("does not translate unrelated P2002 errors into duplicate results", async () => {
    const prisma = {
      sourceRecord: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockRejectedValue({ code: "P2002", meta: { target: ["id"] } })
      }
    };
    const service = new TeamsSourceRecordPersistenceService(new PrismaSourceRecordRepository(prisma as never));
    const result = await service.persistMeeting({ userId: "user-a", meeting, correlationId: "corr-unrelated-p2002" });

    expect(result.status).toBe("Error");
    expect(result.error?.code).toBe("teams_source_record_persistence_failed");
    expect(result.status).not.toBe("Duplicate");
  });

  it("does not persist raw Graph payloads, credentials, AI, or Task fields", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new TeamsSourceRecordPersistenceService(repository);
    const result = await service.persistTranscript({ userId: "user-a", evidence: attributedEvidence, correlationId: "corr-secret-scan" });
    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain("@odata");
    expect(serialized).not.toContain("accessToken");
    expect(serialized).not.toContain("refreshToken");
    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("taskCandidate");
    expect(serialized).not.toContain("aiTask");
  });

  it("rejects an invalid owner before repository access", async () => {
    const repository = new InMemorySourceRecordRepository();
    const create = vi.spyOn(repository, "createSourceRecordIdempotently");
    const service = new TeamsSourceRecordPersistenceService(repository);
    const result = await service.persistMeeting({ userId: " ", meeting, correlationId: "corr-owner-invalid" });

    expect(result.status).toBe("Skipped");
    expect(result.error?.code).toBe("missing_source_record_owner");
    expect(create).not.toHaveBeenCalled();
  });

  it("supports batch persistence without retrieval or downstream mutation", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new TeamsSourceRecordPersistenceService(repository);
    const result = await service.persistMeetings({ userId: "user-a", meetings: [meeting, meeting], correlationId: "corr-batch" });

    expect(result.attempted).toBe(2);
    expect(result.stored).toBe(1);
    expect(result.duplicates).toBe(1);
    expect(result.errors).toBe(0);
    expect(JSON.stringify(result)).not.toContain("createTask");
    expect(JSON.stringify(result)).not.toContain("persistedTask");
  });

  it("accepts the existing bounded transcript contract as the only evidence input", () => {
    expect(parseTeamsTranscriptEvidence(attributedEvidence)).toEqual(attributedEvidence);
    expect(attributedEvidence.contentBytes).toBeLessThanOrEqual(128_000);
    expect(attributedEvidence.segments.length).toBeLessThanOrEqual(500);
  });
});
