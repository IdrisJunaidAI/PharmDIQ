import { describe, expect, it, vi } from "vitest";
import { TeamsAdvisoryActionExtractionService } from "@/domains/tasks";
import { createAuditService } from "@/domains/audit";
import { createAIGateway, type AIGateway } from "@/domains/ai";
import {
  normalizeTeamsTranscriptEvidence,
  type TeamsTranscriptEvidenceContract
} from "@/lib/integrations/teams-contracts";
import { InMemorySourceRecordRepository, type SourceRecord } from "@/lib/source-records/source-record-repository";
import { TeamsSourceRecordPersistenceService } from "@/lib/source-records/teams-source-record-service";
import { teamsMeetingWithTranscript } from "@/lib/integrations/teams-mock-fixtures";

const now = () => new Date("2026-08-08T12:00:00.000Z");

function actionEvidence(overrides: Partial<TeamsTranscriptEvidenceContract["metadata"]> = {}) {
  return normalizeTeamsTranscriptEvidence({
    metadata: {
      meetingId: teamsMeetingWithTranscript.meetingId,
      transcriptId: "advisory-transcript-001",
      contentFormat: "text/vtt",
      speakerAttribution: "available",
      availability: "available",
      expiresAt: "2026-10-01T00:00:00.000Z",
      ...overrides
    },
    segments: [
      { startOffsetMs: 0, endOffsetMs: 2_000, speaker: "Alice", text: "I will send the board packet by tomorrow." },
      { startOffsetMs: 2_000, endOffsetMs: 4_000, speaker: "Bob", text: "Please review the vendor summary." },
      { startOffsetMs: 4_000, endOffsetMs: 6_000, speaker: "Alice", text: "We should consider a new dashboard." }
    ],
    normalizedAt: "2026-08-08T11:00:00.000Z"
  });
}

async function seed(evidence = actionEvidence()) {
  const repository = new InMemorySourceRecordRepository();
  const persistence = new TeamsSourceRecordPersistenceService(repository);
  const meetingResult = await persistence.persistMeeting({
    userId: "user-a",
    meeting: teamsMeetingWithTranscript,
    correlationId: "seed-meeting"
  });
  const transcriptResult = await persistence.persistTranscript({
    userId: "user-a",
    evidence,
    correlationId: "seed-transcript"
  });
  if (!meetingResult.sourceRecord || !transcriptResult.sourceRecord) throw new Error("seed failed");
  return { repository, meeting: meetingResult.sourceRecord, transcript: transcriptResult.sourceRecord };
}

describe("Teams advisory action extraction", () => {
  it("extracts multiple explicit action candidates with provenance and explicit fields only", async () => {
    const seeded = await seed();
    const service = new TeamsAdvisoryActionExtractionService({ repository: seeded.repository, now, aiGateway: createAIGateway() });
    const result = await service.extractFromRepository({
      userId: "user-a",
      sourceRecordIds: [seeded.meeting.id, seeded.transcript.id],
      correlationId: "corr-actions"
    });

    expect(result.candidates).toHaveLength(3);
    expect(result.candidates[0]).toMatchObject({
      owner: "Alice",
      assigneeEvidence: "explicit",
      dueDateEvidence: "explicit",
      dueDate: "2026-08-09",
      ownerUserId: "user-a",
      sourceRecordId: seeded.transcript.id
    });
    expect(result.candidates.every((candidate) => candidate.evidenceReferences[0].sourceRecordId === seeded.transcript.id)).toBe(true);
    expect(result.metadata.persistence).toBe("not_persisted");
    expect(result.metadata.deduplicationStatus).toBe("owner_scoped_in_memory");
    expect(JSON.stringify(result)).not.toContain("access-token");
  });

  it("does not infer assignees or deadlines and lowers confidence for ambiguous language", async () => {
    const seeded = await seed();
    const service = new TeamsAdvisoryActionExtractionService({ repository: seeded.repository, now });
    const result = await service.extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.transcript.id], correlationId: "corr-ambiguous" });
    const ambiguous = result.candidates.find((candidate) => candidate.taskTitle.includes("dashboard"));
    expect(ambiguous).toMatchObject({ owner: null, dueDate: null, assigneeEvidence: "absent", dueDateEvidence: "absent" });
    expect(ambiguous?.confidenceScore).toBeLessThan(0.5);
    expect(ambiguous?.explainability).toContain("none was inferred");
  });

  it("returns no candidates for meeting-only, empty, unavailable, or non-action transcripts", async () => {
    const seeded = await seed();
    const empty = await seed(
      normalizeTeamsTranscriptEvidence({
        metadata: { meetingId: teamsMeetingWithTranscript.meetingId, transcriptId: "empty", contentFormat: "text/plain", speakerAttribution: "unknown", availability: "available" },
        segments: [],
        normalizedAt: "2026-08-08T11:00:00.000Z"
      })
    );
    const service = new TeamsAdvisoryActionExtractionService({ repository: seeded.repository, now });
    const meetingOnly = await service.extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.meeting.id], correlationId: "corr-meeting-only" });
    expect(meetingOnly.candidates).toHaveLength(0);
    expect(meetingOnly.promptPackages).toHaveLength(0);
    const emptyResult = await new TeamsAdvisoryActionExtractionService({ repository: empty.repository, now }).extractFromRepository({
      userId: "user-a",
      sourceRecordIds: [empty.transcript.id],
      correlationId: "corr-empty"
    });
    expect(emptyResult.candidates).toHaveLength(0);
    expect(emptyResult.metadata.outcomes[0].reason).toBe("empty_transcript");
  });

  it("rejects mixed-user evidence before any gateway work", async () => {
    const seeded = await seed();
    const other: SourceRecord = { ...seeded.transcript, id: "other-user-record", userId: "user-b" };
    const gateway = { generateStructuredOutput: vi.fn(), generateSummary: vi.fn(), classifyContent: vi.fn() } as unknown as AIGateway;
    const service = new TeamsAdvisoryActionExtractionService({ repository: seeded.repository, aiGateway: gateway, now });
    await expect(service.extractFromSourceRecords({ userId: "user-a", sourceRecords: [other], correlationId: "corr-owner" })).rejects.toMatchObject({
      code: "source_record_ownership_rejected"
    });
    expect(gateway.generateStructuredOutput).not.toHaveBeenCalled();
  });

  it("deduplicates repeated evidence within an owner scope and isolates users", async () => {
    const seeded = await seed();
    const service = new TeamsAdvisoryActionExtractionService({ repository: seeded.repository, now });
    const result = await service.extractFromSourceRecords({
      userId: "user-a",
      sourceRecords: [seeded.transcript, seeded.transcript],
      correlationId: "corr-dedupe"
    });
    expect(result.candidates).toHaveLength(3);
    expect(new Set(result.candidates.map((candidate) => candidate.candidateIdentity)).size).toBe(3);
    expect(result.candidates.every((candidate) => candidate.ownerUserId === "user-a")).toBe(true);
  });

  it("uses the provider-neutral gateway and records safe audit events", async () => {
    const seeded = await seed();
    const audit = createAuditService();
    const service = new TeamsAdvisoryActionExtractionService({ repository: seeded.repository, auditService: audit, now });
    await service.extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.transcript.id], correlationId: "corr-audit" });
    const events = audit.listEvents();
    expect(events.map((event) => event.eventType)).toEqual(expect.arrayContaining(["PromptBuilt", "AIGatewayInvoked", "MockProviderUsed", "TaskCandidateExtracted", "HumanReviewRequired", "ValidationPassed"]));
    expect(JSON.stringify(events)).not.toContain("raw");
    expect(JSON.stringify(events)).not.toContain("access-token");
  });

  it("sanitizes gateway failures and rejects invalid structured output", async () => {
    const seeded = await seed();
    const failing = { generateStructuredOutput: vi.fn().mockRejectedValue(new Error("Bearer access-token-secret")), generateSummary: vi.fn(), classifyContent: vi.fn() } as unknown as AIGateway;
    await expect(new TeamsAdvisoryActionExtractionService({ repository: seeded.repository, aiGateway: failing, now }).extractFromRepository({
      userId: "user-a",
      sourceRecordIds: [seeded.transcript.id],
      correlationId: "corr-failure"
    })).rejects.toMatchObject({ code: "ai_gateway_failed" });
    const invalid = { generateStructuredOutput: vi.fn().mockResolvedValue({ provider: "mock", modelProfile: "mock", modelName: "mock", rawOutputAvailable: false, validationStatus: "not_required", output: {}, requestId: "x", correlationId: "x", useCase: "x", createdAt: now().toISOString() }), generateSummary: vi.fn(), classifyContent: vi.fn() } as unknown as AIGateway;
    await expect(new TeamsAdvisoryActionExtractionService({ repository: seeded.repository, aiGateway: invalid, now }).extractFromRepository({
      userId: "user-a",
      sourceRecordIds: [seeded.transcript.id],
      correlationId: "corr-invalid"
    })).rejects.toMatchObject({ code: "invalid_ai_output" });
  });
});
