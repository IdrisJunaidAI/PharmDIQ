import { describe, expect, it, vi } from "vitest";
import { createAuditService } from "@/domains/audit";
import { createAIGateway, type AIGateway } from "@/domains/ai";
import { ZoomAdvisoryActionExtractionService } from "@/domains/tasks";
import {
  normalizeZoomTranscriptEvidence,
  parseZoomTranscriptMetadata,
  type ZoomTranscriptEvidenceContract
} from "@/lib/integrations/zoom-contracts";
import {
  zoomExpiredTranscript,
  zoomMeetingWithTranscript,
  zoomTranscriptWithSpeakerAttribution,
  zoomTranscriptWithoutRecording,
  zoomUnattributedTranscriptEvidence
} from "@/lib/integrations/zoom-mock-fixtures";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import { InMemorySourceRecordRepository, type SourceRecord } from "@/lib/source-records/source-record-repository";
import { ZoomSourceRecordPersistenceService } from "@/lib/source-records/zoom-source-record-service";

const now = () => new Date("2026-08-08T12:00:00.000Z");

function actionEvidence(overrides: Partial<ZoomTranscriptEvidenceContract["metadata"]> = {}) {
  return normalizeZoomTranscriptEvidence({
    metadata: {
      ...zoomTranscriptWithSpeakerAttribution,
      transcriptId: "zoom-advisory-transcript-001",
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

async function seed(evidence = actionEvidence(), userId = "user-a") {
  const repository = new InMemorySourceRecordRepository();
  const persistence = new ZoomSourceRecordPersistenceService(repository);
  const meetingResult = await persistence.persistMeeting({
    userId,
    meeting: zoomMeetingWithTranscript,
    correlationId: "seed-meeting"
  });
  const transcriptResult = await persistence.persistTranscript({
    userId,
    evidence,
    correlationId: "seed-transcript"
  });
  if (!meetingResult.sourceRecord || !transcriptResult.sourceRecord) throw new Error("seed failed");
  return { repository, meeting: meetingResult.sourceRecord, transcript: transcriptResult.sourceRecord };
}

describe("Zoom advisory action extraction", () => {
  it("extracts multiple explicit actions with owner-scoped provenance", async () => {
    const seeded = await seed();
    const service = new ZoomAdvisoryActionExtractionService({ repository: seeded.repository, now, aiGateway: createAIGateway() });
    const result = await service.extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.meeting.id, seeded.transcript.id], correlationId: "zoom-actions" });

    expect(result.candidates).toHaveLength(3);
    expect(result.candidates[0]).toMatchObject({ owner: "Alice", assigneeEvidence: "explicit", dueDateEvidence: "explicit", dueDate: "2026-08-09", ownerUserId: "user-a", sourceRecordId: seeded.transcript.id });
    expect(result.candidates.every((candidate) => candidate.evidenceReferences[0].sourceRecordId === seeded.transcript.id)).toBe(true);
    expect(result.candidates.every((candidate) => candidate.sourceRecordIds.includes(seeded.transcript.id))).toBe(true);
    expect(result.metadata.persistence).toBe("not_persisted");
    expect(result.metadata.deduplicationStatus).toBe("owner_scoped_in_memory");
  });

  it("does not infer missing owners or deadlines and lowers ambiguous confidence", async () => {
    const seeded = await seed();
    const result = await new ZoomAdvisoryActionExtractionService({ repository: seeded.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.transcript.id], correlationId: "zoom-ambiguous" });
    const ambiguous = result.candidates.find((candidate) => candidate.taskTitle.includes("dashboard"));

    expect(ambiguous).toMatchObject({ owner: null, dueDate: null, assigneeEvidence: "absent", dueDateEvidence: "absent" });
    expect(ambiguous?.confidenceScore).toBeLessThan(0.5);
    expect(ambiguous?.confidenceBand).toBe("Low");
    expect(ambiguous?.explainability).toContain("none was inferred");
  });

  it("returns zero candidates for meeting-only, empty, unavailable, expired, and non-action evidence", async () => {
    const seeded = await seed();
    const emptyMetadata = parseZoomTranscriptMetadata({ ...zoomTranscriptWithSpeakerAttribution, transcriptId: "zoom-empty-001" });
    const empty = await seed(normalizeZoomTranscriptEvidence({ metadata: emptyMetadata, segments: [], normalizedAt: "2026-08-08T11:00:00Z" }));
    const unavailable = await seed(normalizeZoomTranscriptEvidence({ metadata: zoomTranscriptWithoutRecording, segments: [], normalizedAt: "2026-08-08T11:00:00Z" }));
    const expired = await seed(normalizeZoomTranscriptEvidence({ metadata: zoomExpiredTranscript, segments: [], normalizedAt: "2026-08-08T11:00:00Z" }));
    const noAction = await seed(normalizeZoomTranscriptEvidence({ metadata: parseZoomTranscriptMetadata({ ...zoomTranscriptWithSpeakerAttribution, transcriptId: "zoom-no-action-001" }), segments: [{ text: "The operating review is complete." }], normalizedAt: "2026-08-08T11:00:00Z" }));

    const meetingOnly = await new ZoomAdvisoryActionExtractionService({ repository: seeded.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.meeting.id], correlationId: "zoom-meeting-only" });
    expect(meetingOnly.candidates).toHaveLength(0);
    expect(meetingOnly.promptPackages).toHaveLength(0);
    const emptyResult = await new ZoomAdvisoryActionExtractionService({ repository: empty.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [empty.transcript.id], correlationId: "zoom-empty" });
    expect(emptyResult.candidates).toHaveLength(0);
    expect(emptyResult.metadata.outcomes[0].reason).toBe("empty_transcript");
    const unavailableResult = await new ZoomAdvisoryActionExtractionService({ repository: unavailable.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [unavailable.transcript.id], correlationId: "zoom-unavailable" });
    expect(unavailableResult.candidates).toHaveLength(0);
    expect(unavailableResult.metadata.outcomes[0].reason).toBe("transcript_unavailable");
    const expiredResult = await new ZoomAdvisoryActionExtractionService({ repository: expired.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [expired.transcript.id], correlationId: "zoom-expired" });
    expect(expiredResult.candidates).toHaveLength(0);
    expect(expiredResult.metadata.outcomes[0].reason).toBe("transcript_expired");
    const noActionResult = await new ZoomAdvisoryActionExtractionService({ repository: noAction.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [noAction.transcript.id], correlationId: "zoom-no-action" });
    expect(noActionResult.candidates).toHaveLength(0);
    expect(noActionResult.metadata.outcomes[0].reason).toBe("no_explicit_action_signal");
  });

  it("preserves segment and timing provenance with bounded excerpts", async () => {
    const seeded = await seed();
    const result = await new ZoomAdvisoryActionExtractionService({ repository: seeded.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.transcript.id], correlationId: "zoom-provenance" });
    const reference = result.candidates[0].evidenceReferences[0];

    expect(reference).toEqual(expect.objectContaining({ sourceRecordId: seeded.transcript.id, segmentIndex: 0, startOffsetMs: 0, endOffsetMs: 2_000 }));
    expect(reference.excerpt.length).toBeLessThanOrEqual(240);
    expect(result.candidates[0].explainabilityMetadata.sourceEvidence.sourceRecordIds).toContain(seeded.transcript.id);
  });

  it("supports attributed and unattributed transcripts without inventing a speaker", async () => {
    const attributed = await seed(actionEvidence());
    const unattributed = await seed(zoomUnattributedTranscriptEvidence);
    const attributedResult = await new ZoomAdvisoryActionExtractionService({ repository: attributed.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [attributed.transcript.id], correlationId: "zoom-attributed" });
    const unattributedResult = await new ZoomAdvisoryActionExtractionService({ repository: unattributed.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [unattributed.transcript.id], correlationId: "zoom-unattributed" });

    expect(attributedResult.candidates[0].requestor).toBe("Alice");
    expect(unattributedResult.candidates.every((candidate) => candidate.requestor === null)).toBe(true);
  });

  it("rejects mixed-owner evidence before any AI Gateway call", async () => {
    const seeded = await seed();
    const other: SourceRecord = { ...seeded.transcript, id: "zoom-other-owner-record", userId: "user-b" };
    const gateway = { generateStructuredOutput: vi.fn(), generateSummary: vi.fn(), classifyContent: vi.fn() } as unknown as AIGateway;
    const service = new ZoomAdvisoryActionExtractionService({ repository: seeded.repository, aiGateway: gateway, now });

    await expect(service.extractFromSourceRecords({ userId: "user-a", sourceRecords: [other], correlationId: "zoom-owner-reject" })).rejects.toMatchObject({ code: "source_record_ownership_rejected" });
    expect(gateway.generateStructuredOutput).not.toHaveBeenCalled();
    await expect(service.extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.meeting.id, "missing-user-b-record"], correlationId: "zoom-owner-missing" })).rejects.toMatchObject({ code: "source_record_not_found" });
  });

  it("deduplicates repeated transcript Source Records only within the owner scope", async () => {
    const seeded = await seed();
    const service = new ZoomAdvisoryActionExtractionService({ repository: seeded.repository, now });
    const result = await service.extractFromSourceRecords({ userId: "user-a", sourceRecords: [seeded.transcript, seeded.transcript], correlationId: "zoom-dedupe" });

    expect(result.candidates).toHaveLength(3);
    expect(new Set(result.candidates.map((candidate) => candidate.candidateIdentity)).size).toBe(3);
    expect(result.candidates.every((candidate) => candidate.ownerUserId === "user-a")).toBe(true);
  });

  it("keeps identical candidate content isolated across users", async () => {
    const seededA = await seed();
    const seededB = await seed(actionEvidence(), "user-b");
    const [resultA, resultB] = await Promise.all([
      new ZoomAdvisoryActionExtractionService({ repository: seededA.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [seededA.transcript.id], correlationId: "zoom-user-a" }),
      new ZoomAdvisoryActionExtractionService({ repository: seededB.repository, now }).extractFromRepository({ userId: "user-b", sourceRecordIds: [seededB.transcript.id], correlationId: "zoom-user-b" })
    ]);

    expect(resultA.candidates[0].ownerUserId).toBe("user-a");
    expect(resultB.candidates[0].ownerUserId).toBe("user-b");
    expect(resultA.candidates[0].candidateIdentity).not.toBe(resultB.candidates[0].candidateIdentity);
  });

  it("builds bounded sanitized prompts without URLs, credentials, or raw payloads", async () => {
    const seeded = await seed();
    const result = await new ZoomAdvisoryActionExtractionService({ repository: seeded.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.transcript.id], correlationId: "zoom-prompt" });
    const serializedPrompt = JSON.stringify(result.promptPackages);

    expect(result.promptPackages[0].redactionApplied).toEqual(expect.any(Boolean));
    expect(result.promptPackages[0].inputSummary.length).toBeLessThanOrEqual(900);
    expect(serializedPrompt).not.toContain("zoom.example.test");
    expect(serializedPrompt).not.toMatch(/access[_-]?token|refresh[_-]?token|Bearer|@odata|rawPayload/i);
  });

  it("uses the mock AI Gateway and records safe audit and metric events", async () => {
    const seeded = await seed();
    const audit = createAuditService();
    const metrics = new InMemoryMetricsRecorder();
    const result = await new ZoomAdvisoryActionExtractionService({ repository: seeded.repository, auditService: audit, metrics, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.transcript.id], correlationId: "zoom-audit" });
    const events = audit.listEvents();

    expect(result.candidates.every((candidate) => candidate.llmProvider === "mock")).toBe(true);
    expect(events.map((event) => event.eventType)).toEqual(expect.arrayContaining(["PromptBuilt", "AIGatewayInvoked", "MockProviderUsed", "TaskCandidateExtracted", "HumanReviewRequired", "ValidationPassed"]));
    expect(JSON.stringify(events)).not.toMatch(/transcript text|zoom\.example\.test|access[_-]?token|raw/i);
    expect(metrics.list().some((point) => point.name === "zoom_advisory_extraction_count")).toBe(true);
  });

  it("sanitizes AI Gateway failures and rejects invalid structured output", async () => {
    const seeded = await seed();
    const failing = { generateStructuredOutput: vi.fn().mockRejectedValue(new Error("Bearer access-token-secret")), generateSummary: vi.fn(), classifyContent: vi.fn() } as unknown as AIGateway;
    await expect(new ZoomAdvisoryActionExtractionService({ repository: seeded.repository, aiGateway: failing, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.transcript.id], correlationId: "zoom-failure" })).rejects.toMatchObject({ code: "ai_gateway_failed" });
    const invalid = { generateStructuredOutput: vi.fn().mockResolvedValue({ provider: "mock", modelProfile: "mock", modelName: "mock", rawOutputAvailable: false, validationStatus: "not_required", output: {}, requestId: "x", correlationId: "x", useCase: "x", createdAt: now().toISOString() }), generateSummary: vi.fn(), classifyContent: vi.fn() } as unknown as AIGateway;
    await expect(new ZoomAdvisoryActionExtractionService({ repository: seeded.repository, aiGateway: invalid, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.transcript.id], correlationId: "zoom-invalid" })).rejects.toMatchObject({ code: "invalid_ai_output" });
  });

  it("keeps candidates advisory and never persists Tasks or Task Candidates", async () => {
    const seeded = await seed();
    const result = await new ZoomAdvisoryActionExtractionService({ repository: seeded.repository, now }).extractFromRepository({ userId: "user-a", sourceRecordIds: [seeded.transcript.id], correlationId: "zoom-advisory-boundary" });
    const records = await seeded.repository.listSourceRecords({ userId: "user-a" });

    expect(result.metadata.persistence).toBe("not_persisted");
    expect(result.candidates.every((candidate) => candidate.nextAction.includes("Human reviewer"))).toBe(true);
    expect(records).toHaveLength(2);
    expect(JSON.stringify(result)).not.toMatch(/persistedTask|createTask|TaskRecord|externalMutation/i);
  });
});
