import { describe, expect, it, vi } from "vitest";
import {
  buildZoomMeetingSourceRecordIdentity,
  buildZoomTranscriptSourceRecordIdentity,
  normalizeZoomTranscriptEvidence,
  parseZoomTranscriptMetadata,
  ZOOM_MEETING_SOURCE_TYPE,
  ZOOM_PROVIDER,
  ZOOM_TRANSCRIPT_SOURCE_TYPE
} from "@/lib/integrations/zoom-contracts";
import {
  zoomAttributedTranscriptEvidence,
  zoomMeetingOccurrence,
  zoomStandardMeeting,
  zoomTranscriptWithSpeakerAttribution,
  zoomTranscriptWithoutRecording,
  zoomUnattributedTranscriptEvidence
} from "@/lib/integrations/zoom-mock-fixtures";
import {
  InMemorySourceRecordRepository,
  PrismaSourceRecordRepository
} from "@/lib/source-records/source-record-repository";
import { ZoomSourceRecordPersistenceService } from "@/lib/source-records/zoom-source-record-service";

const userA = "zoom-owner-a";
const userB = "zoom-owner-b";

function unavailableEvidence() {
  return normalizeZoomTranscriptEvidence({
    metadata: zoomTranscriptWithoutRecording,
    segments: [],
    normalizedAt: "2026-08-09T12:00:00Z"
  });
}

function emptyEvidenceWithUniqueIdentity() {
  const metadata = parseZoomTranscriptMetadata({
    ...zoomTranscriptWithSpeakerAttribution,
    transcriptId: "synthetic-zoom-transcript-empty-001"
  });
  return normalizeZoomTranscriptEvidence({
    metadata,
    segments: [],
    normalizedAt: "2026-08-10T15:07:00Z"
  });
}

function evidenceWithMetadata(overrides: Record<string, unknown>) {
  const metadata = parseZoomTranscriptMetadata({
    ...zoomTranscriptWithSpeakerAttribution,
    ...overrides
  });
  return normalizeZoomTranscriptEvidence({
    metadata,
    segments: zoomAttributedTranscriptEvidence.segments,
    normalizedAt: "2026-08-10T15:06:00Z"
  });
}

describe("Zoom Source Record persistence", () => {
  it("persists a standard meeting with the Phase 4.1 owner-scoped identity", async () => {
    const service = new ZoomSourceRecordPersistenceService(new InMemorySourceRecordRepository());
    const result = await service.persistMeeting({ userId: userA, meeting: zoomStandardMeeting, correlationId: "zoom-meeting-store" });
    const identity = buildZoomMeetingSourceRecordIdentity({ meetingId: zoomStandardMeeting.meetingId, meetingUuid: zoomStandardMeeting.meetingUuid });

    expect(result.status).toBe("Stored");
    expect(result.sourceRecord).toEqual(expect.objectContaining({
      userId: userA,
      provider: "ZOOM",
      sourceType: ZOOM_MEETING_SOURCE_TYPE,
      externalId: identity.externalId,
      conversationId: identity.externalId,
      title: zoomStandardMeeting.title,
      bodyPreview: undefined,
      ingestionStatus: "Stored"
    }));
    expect(result.sourceRecord?.metadata).toEqual(expect.objectContaining({
      meetingId: zoomStandardMeeting.meetingId,
      meetingUuid: zoomStandardMeeting.meetingUuid,
      recurrence: zoomStandardMeeting.recurrence,
      normalizedEvidence: true,
      recordingMetadataPersistence: "disabled"
    }));
  });

  it("distinguishes scheduled, recurring, and occurrence meeting identities", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    const scheduled = await service.persistMeeting({ userId: userA, meeting: zoomStandardMeeting, correlationId: "zoom-scheduled" });
    const occurrence = await service.persistMeeting({ userId: userA, meeting: zoomMeetingOccurrence, correlationId: "zoom-occurrence" });

    expect(scheduled.sourceRecord?.externalId).toContain(`meeting:${zoomStandardMeeting.meetingId}`);
    expect(occurrence.sourceRecord?.externalId).toContain(`meeting:${zoomMeetingOccurrence.meetingId}`);
    expect(occurrence.sourceRecord?.externalId).toContain(`:uuid:${zoomMeetingOccurrence.meetingUuid}`);
    expect(occurrence.sourceRecord?.externalId).not.toBe(scheduled.sourceRecord?.externalId);
  });

  it("returns a same-user duplicate without replacing immutable meeting evidence", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    const first = await service.persistMeeting({ userId: userA, meeting: zoomStandardMeeting, correlationId: "zoom-first" });
    const duplicate = await service.persistMeeting({
      userId: userA,
      meeting: { ...zoomStandardMeeting, title: "Provider title changed later" },
      correlationId: "zoom-duplicate"
    });

    expect(duplicate.status).toBe("Duplicate");
    expect(duplicate.duplicateOf?.id).toBe(first.sourceRecord?.id);
    expect(duplicate.duplicateOf?.title).toBe(zoomStandardMeeting.title);
    expect(duplicate.duplicateOf?.metadata).toEqual(expect.objectContaining({
      duplicateDetection: expect.objectContaining({ strategy: "zoom-source-record-identity" })
    }));
    await expect(repository.listSourceRecords({ userId: userA, sourceType: ZOOM_MEETING_SOURCE_TYPE })).resolves.toHaveLength(1);
  });

  it("creates one canonical meeting under concurrent same-user ingestion", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    const results = await Promise.all(
      ["a", "b", "c", "d"].map((suffix) => service.persistMeeting({ userId: userA, meeting: zoomStandardMeeting, correlationId: `zoom-concurrent-${suffix}` }))
    );

    expect(results.filter((result) => result.status === "Stored")).toHaveLength(1);
    expect(results.filter((result) => result.status === "Duplicate")).toHaveLength(3);
    await expect(repository.listSourceRecords({ userId: userA, sourceType: ZOOM_MEETING_SOURCE_TYPE })).resolves.toHaveLength(1);
  });

  it("isolates identical meeting IDs and occurrence IDs across owners", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    const [recordA, recordB] = await Promise.all([
      service.persistMeeting({ userId: userA, meeting: zoomMeetingOccurrence, correlationId: "zoom-owner-a" }),
      service.persistMeeting({ userId: userB, meeting: zoomMeetingOccurrence, correlationId: "zoom-owner-b" })
    ]);

    expect(recordA.status).toBe("Stored");
    expect(recordB.status).toBe("Stored");
    expect(recordA.sourceRecord?.externalId).toBe(recordB.sourceRecord?.externalId);
    expect(recordA.sourceRecord?.id).not.toBe(recordB.sourceRecord?.id);
    await expect(repository.getSourceRecord({ userId: userA, recordId: recordB.sourceRecord!.id })).resolves.toBeNull();
    await expect(repository.listSourceRecords({ userId: userA })).resolves.toEqual([expect.objectContaining({ userId: userA })]);
  });

  it("requires a valid owner before repository access", async () => {
    const repository = new InMemorySourceRecordRepository();
    const create = vi.spyOn(repository, "createSourceRecordIdempotently");
    const service = new ZoomSourceRecordPersistenceService(repository);
    const result = await service.persistMeeting({ userId: " ", meeting: zoomStandardMeeting, correlationId: "zoom-owner-invalid" });

    expect(result.status).toBe("Skipped");
    expect(result.error?.code).toBe("missing_source_record_owner");
    expect(create).not.toHaveBeenCalled();
  });

  it("resolves related meetings through owner-scoped identity only", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    await service.persistMeeting({ userId: userA, meeting: zoomMeetingOccurrence, correlationId: "zoom-related" });

    await expect(service.getRelatedMeeting({ userId: userA, meetingId: zoomMeetingOccurrence.meetingId, meetingUuid: zoomMeetingOccurrence.meetingUuid }))
      .resolves.toEqual(expect.objectContaining({ userId: userA, sourceType: ZOOM_MEETING_SOURCE_TYPE }));
    await expect(service.getRelatedMeeting({ userId: userB, meetingId: zoomMeetingOccurrence.meetingId, meetingUuid: zoomMeetingOccurrence.meetingUuid }))
      .resolves.toBeNull();
  });

  it("persists transcript evidence using transcript ID and occurrence identity", async () => {
    const service = new ZoomSourceRecordPersistenceService(new InMemorySourceRecordRepository());
    const result = await service.persistTranscript({ userId: userA, evidence: zoomAttributedTranscriptEvidence, correlationId: "zoom-transcript-store" });
    const identity = buildZoomTranscriptSourceRecordIdentity({
      meetingId: zoomAttributedTranscriptEvidence.metadata.meetingId,
      meetingUuid: zoomAttributedTranscriptEvidence.metadata.meetingUuid,
      transcriptId: zoomAttributedTranscriptEvidence.metadata.transcriptId,
      recordingId: zoomAttributedTranscriptEvidence.metadata.recordingId,
      createdAt: zoomAttributedTranscriptEvidence.metadata.createdAt
    });

    expect(result.status).toBe("Stored");
    expect(result.sourceRecord).toEqual(expect.objectContaining({
      provider: "ZOOM",
      sourceType: ZOOM_TRANSCRIPT_SOURCE_TYPE,
      externalId: identity.externalId,
      conversationId: expect.stringContaining("meeting:"),
      bodyPreview: zoomAttributedTranscriptEvidence.textPreview
    }));
    expect(result.sourceRecord?.metadata).toEqual(expect.objectContaining({
      transcriptEvidence: expect.objectContaining({ redactionApplied: true, contentBytes: zoomAttributedTranscriptEvidence.contentBytes }),
      rawTranscriptRetention: "disabled"
    }));
  });

  it("uses recording ID and then creation time only as approved fallback identities", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    const recordingFallback = await service.persistTranscript({
      userId: userA,
      evidence: evidenceWithMetadata({ transcriptId: undefined }),
      correlationId: "zoom-recording-fallback"
    });
    const timestampFallback = await service.persistTranscript({
      userId: userA,
      evidence: evidenceWithMetadata({ transcriptId: undefined, recordingId: undefined }),
      correlationId: "zoom-timestamp-fallback"
    });

    expect(recordingFallback.sourceRecord?.externalId).toContain(`:transcript:${zoomTranscriptWithSpeakerAttribution.recordingId}`);
    expect(timestampFallback.sourceRecord?.externalId).toContain(encodeURIComponent(zoomTranscriptWithSpeakerAttribution.createdAt!));
    expect(recordingFallback.sourceRecord?.externalId).not.toContain("download");
  });

  it("returns same-user transcript duplicates and preserves the first evidence", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    const first = await service.persistTranscript({ userId: userA, evidence: zoomAttributedTranscriptEvidence, correlationId: "zoom-transcript-first" });
    const duplicate = await service.persistTranscript({
      userId: userA,
      evidence: { ...zoomAttributedTranscriptEvidence, textPreview: "Changed provider preview" },
      correlationId: "zoom-transcript-duplicate"
    });

    expect(duplicate.status).toBe("Duplicate");
    expect(duplicate.duplicateOf?.id).toBe(first.sourceRecord?.id);
    expect(duplicate.duplicateOf?.bodyPreview).toBe(zoomAttributedTranscriptEvidence.textPreview);
    await expect(repository.listSourceRecords({ userId: userA, sourceType: ZOOM_TRANSCRIPT_SOURCE_TYPE })).resolves.toHaveLength(1);
  });

  it("creates one canonical transcript under concurrent same-user ingestion", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    const results = await Promise.all(
      ["a", "b", "c"].map((suffix) => service.persistTranscript({ userId: userA, evidence: zoomAttributedTranscriptEvidence, correlationId: `zoom-transcript-${suffix}` }))
    );

    expect(results.filter((result) => result.status === "Stored")).toHaveLength(1);
    expect(results.filter((result) => result.status === "Duplicate")).toHaveLength(2);
  });

  it("isolates identical transcript identities across owners", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    const [recordA, recordB] = await Promise.all([
      service.persistTranscript({ userId: userA, evidence: zoomAttributedTranscriptEvidence, correlationId: "zoom-transcript-a" }),
      service.persistTranscript({ userId: userB, evidence: zoomAttributedTranscriptEvidence, correlationId: "zoom-transcript-b" })
    ]);

    expect(recordA.status).toBe("Stored");
    expect(recordB.status).toBe("Stored");
    expect(recordA.sourceRecord?.externalId).toBe(recordB.sourceRecord?.externalId);
    await expect(repository.getSourceRecord({ userId: userA, recordId: recordB.sourceRecord!.id })).resolves.toBeNull();
  });

  it("persists attributed, unattributed, empty, unavailable, and bounded evidence", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    const results = await service.persistTranscripts({
      userId: userA,
      evidence: [zoomAttributedTranscriptEvidence, zoomUnattributedTranscriptEvidence, emptyEvidenceWithUniqueIdentity(), unavailableEvidence()],
      correlationId: "zoom-transcript-states"
    });

    expect(results.stored).toBe(4);
    expect(results.errors).toBe(0);
    const records = await repository.listSourceRecords({ userId: userA, sourceType: ZOOM_TRANSCRIPT_SOURCE_TYPE });
    expect(records).toHaveLength(4);
    expect(records.some((record) => record.bodyPreview === "")).toBe(true);
    expect(records.every((record) => (record.metadata.transcriptEvidence as { redactionApplied: boolean }).redactionApplied)).toBe(true);
  });

  it("rejects transcript evidence without redaction", async () => {
    const service = new ZoomSourceRecordPersistenceService(new InMemorySourceRecordRepository());
    const result = await service.persistTranscript({
      userId: userA,
      evidence: { ...zoomAttributedTranscriptEvidence, redactionApplied: false as never },
      correlationId: "zoom-unredacted"
    });

    expect(result.status).toBe("Skipped");
    expect(result.error?.code).toBe("transcript_redaction_required");
  });

  it("deep-clones nested meeting and transcript evidence", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    const meeting = await service.persistMeeting({ userId: userA, meeting: zoomMeetingOccurrence, correlationId: "zoom-meeting-clone" });
    const transcript = await service.persistTranscript({ userId: userA, evidence: zoomAttributedTranscriptEvidence, correlationId: "zoom-transcript-clone" });
    (meeting.sourceRecord!.metadata.recurrence as { occurrenceKey: string }).occurrenceKey = "caller mutation";
    ((transcript.sourceRecord!.metadata.transcriptEvidence as { segments: Array<{ text: string }> }).segments[0]).text = "caller mutation";

    const meetingReloaded = await repository.getSourceRecord({ userId: userA, recordId: meeting.sourceRecord!.id });
    const transcriptReloaded = await repository.getSourceRecord({ userId: userA, recordId: transcript.sourceRecord!.id });
    expect((meetingReloaded?.metadata.recurrence as { occurrenceKey: string }).occurrenceKey).not.toBe("caller mutation");
    expect((transcriptReloaded?.metadata.transcriptEvidence as { segments: Array<{ text: string }> }).segments[0].text).not.toBe("caller mutation");
  });

  it("does not allow a duplicate lookup result from another owner", async () => {
    const repository = new InMemorySourceRecordRepository();
    const ownerB = await repository.createSourceRecord({
      userId: userB,
      provider: ZOOM_PROVIDER,
      sourceType: ZOOM_MEETING_SOURCE_TYPE,
      externalId: buildZoomMeetingSourceRecordIdentity({ meetingId: zoomStandardMeeting.meetingId }).externalId,
      title: zoomStandardMeeting.title,
      ingestionStatus: "Stored"
    });
    vi.spyOn(repository, "createSourceRecordIdempotently").mockResolvedValue({ created: false, sourceRecord: ownerB });
    const result = await new ZoomSourceRecordPersistenceService(repository).persistMeeting({ userId: userA, meeting: zoomStandardMeeting, correlationId: "zoom-owner-mismatch" });

    expect(result.status).toBe("Error");
    expect(result.error?.code).toBe("duplicate_owner_mismatch");
    expect(result.duplicateOf).toBeUndefined();
  });

  it("does not translate an unrelated P2002 into a duplicate", async () => {
    const prisma = {
      sourceRecord: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockRejectedValue({ code: "P2002", meta: { target: ["id"] } })
      }
    };
    const result = await new ZoomSourceRecordPersistenceService(new PrismaSourceRecordRepository(prisma as never)).persistMeeting({
      userId: userA,
      meeting: zoomStandardMeeting,
      correlationId: "zoom-unrelated-p2002"
    });

    expect(result.status).toBe("Error");
    expect(result.status).not.toBe("Duplicate");
    expect(result.error?.code).toBe("zoom_source_record_persistence_failed");
  });

  it("does not persist download URLs, credentials, raw payloads, media, AI, or Task fields", async () => {
    const service = new ZoomSourceRecordPersistenceService(new InMemorySourceRecordRepository());
    const result = await service.persistTranscript({ userId: userA, evidence: zoomAttributedTranscriptEvidence, correlationId: "zoom-secret-boundary" });
    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain("zoom.example.test");
    expect(serialized).not.toMatch(/access[_-]?token|refresh[_-]?token|Bearer|mediaBytes|taskCandidate|aiTask/i);
  });

  it("keeps transcript-to-meeting relationships owner scoped", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    await service.persistMeeting({ userId: userA, meeting: zoomMeetingOccurrence, correlationId: "zoom-related-a" });
    const relatedEvidence = evidenceWithMetadata({
      meetingId: zoomMeetingOccurrence.meetingId,
      meetingUuid: zoomMeetingOccurrence.meetingUuid,
      transcriptId: "synthetic-zoom-occurrence-transcript-001"
    });
    const transcript = await service.persistTranscript({ userId: userA, evidence: relatedEvidence, correlationId: "zoom-related-transcript" });
    const related = await repository.getByConversation({
      userId: userA,
      provider: ZOOM_PROVIDER,
      sourceType: ZOOM_MEETING_SOURCE_TYPE,
      conversationId: transcript.sourceRecord!.conversationId!
    });

    expect(related).toHaveLength(1);
    await expect(repository.getByConversation({
      userId: userA,
      provider: ZOOM_PROVIDER,
      sourceType: ZOOM_TRANSCRIPT_SOURCE_TYPE,
      conversationId: transcript.sourceRecord!.conversationId!
    })).resolves.toHaveLength(1);
    await expect(repository.getByConversation({
      userId: userB,
      provider: ZOOM_PROVIDER,
      sourceType: ZOOM_TRANSCRIPT_SOURCE_TYPE,
      conversationId: transcript.sourceRecord!.conversationId!
    })).resolves.toHaveLength(0);
  });

  it("keeps persistence explicit and does not invoke retrieval or downstream workflows", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new ZoomSourceRecordPersistenceService(repository);
    const before = await repository.listSourceRecords({ userId: userA });
    await service.persistMeeting({ userId: userA, meeting: zoomStandardMeeting, correlationId: "zoom-explicit" });
    const after = await repository.listSourceRecords({ userId: userA });

    expect(before).toHaveLength(0);
    expect(after).toHaveLength(1);
    expect(JSON.stringify(after)).not.toMatch(/createTask|taskCandidate|aiGateway|fetch\(/i);
  });
});
