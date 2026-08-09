import { afterEach, describe, expect, it, vi } from "vitest";
import { createRecordingMockGateway } from "@/domains/tests/integration/integration-test-helpers";
import { createAuditService } from "@/domains/audit";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import { TeamsAdvisoryActionExtractionService } from "@/domains/tasks";
import {
  MicrosoftGraphRateLimitError,
  MicrosoftGraphRequestError
} from "@/lib/integrations/microsoft-graph-client";
import {
  TeamsMeetingRetrievalError,
  TeamsMeetingRetrievalService
} from "@/lib/integrations/teams-meeting-retrieval";
import {
  TeamsTranscriptRetrievalService
} from "@/lib/integrations/teams-transcript-retrieval";
import {
  teamsMeetingWithTranscript,
  teamsUnavailableTranscript
} from "@/lib/integrations/teams-mock-fixtures";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";
import { TeamsSourceRecordPersistenceService } from "@/lib/source-records/teams-source-record-service";
import { getTeamsHealth } from "@/lib/integrations/teams-health";
import { getMicrosoftIntegrationStatus } from "@/lib/integrations/microsoft-status";

const now = () => new Date("2026-08-09T12:00:00.000Z");
const range = { start: "2026-08-01T00:00:00Z", end: "2026-08-31T00:00:00Z" };

function createTranscriptService(auditService: ReturnType<typeof createAuditService>, metrics: InMemoryMetricsRecorder, overrides: Record<string, unknown> = {}) {
  return new TeamsTranscriptRetrievalService({
    auditService,
    metrics,
    mockMetadata: [
      {
        id: "teams-e2e-transcript-001",
        meetingId: teamsMeetingWithTranscript.meetingId,
        createdDateTime: "2026-08-09T10:00:00.000Z",
        expirationDateTime: "2026-10-09T10:00:00.000Z",
        contentFormat: "text/plain",
        speakerAttribution: "unavailable",
        availability: "available"
      }
    ],
    mockContent: {
      [`${teamsMeetingWithTranscript.meetingId}:teams-e2e-transcript-001`]: {
        body: "Alice will send the board packet by 2026-08-15.\nPlease review the vendor summary.",
        contentType: "text/plain"
      }
    },
    now,
    ...overrides
  });
}

async function runMockTeamsFlow() {
  const fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  const auditService = createAuditService();
  const metrics = new InMemoryMetricsRecorder();
  const repository = new InMemorySourceRecordRepository();
  const meetingService = new TeamsMeetingRetrievalService({ auditService, metrics, mockMeetings: [teamsMeetingWithTranscript] });
  const meetingResult = await meetingService.retrieveMeetings({
    userId: "user-teams-a",
    retrievalMode: "mock",
    ...range,
    correlationId: "corr-teams-e2e"
  });
  const meeting = meetingResult.meetings[0];
  if (!meeting) throw new Error("Mock Teams meeting fixture did not normalize.");

  const transcriptService = createTranscriptService(auditService, metrics);
  const transcriptMetadataResult = await transcriptService.retrieveTranscriptMetadata({
    userId: "user-teams-a",
    meetingId: meeting.meetingId,
    retrievalMode: "mock",
    correlationId: "corr-teams-e2e"
  });
  const transcriptMetadata = transcriptMetadataResult.transcripts[0]?.metadata;
  if (!transcriptMetadata) throw new Error("Mock Teams transcript fixture did not normalize.");
  const transcriptContentResult = await transcriptService.retrieveTranscriptContent({
    userId: "user-teams-a",
    meetingId: transcriptMetadata.meetingId,
    transcriptId: transcriptMetadata.transcriptId,
    retrievalMode: "mock",
    metadata: transcriptMetadata,
    format: "text/plain",
    correlationId: "corr-teams-e2e"
  });

  const persistence = new TeamsSourceRecordPersistenceService(repository, { auditService, metrics });
  const meetingPersistence = await persistence.persistMeeting({ userId: "user-teams-a", meeting, correlationId: "corr-teams-e2e" });
  const transcriptPersistence = await persistence.persistTranscript({ userId: "user-teams-a", evidence: transcriptContentResult.evidence, correlationId: "corr-teams-e2e" });
  const repeatedMeeting = await persistence.persistMeeting({ userId: "user-teams-a", meeting, correlationId: "corr-teams-e2e-repeat" });
  const repeatedTranscript = await persistence.persistTranscript({ userId: "user-teams-a", evidence: transcriptContentResult.evidence, correlationId: "corr-teams-e2e-repeat" });
  if (!meetingPersistence.sourceRecord || !transcriptPersistence.sourceRecord) throw new Error("Source Record persistence fixture failed.");

  const { gateway, requests } = createRecordingMockGateway(now);
  const advisory = new TeamsAdvisoryActionExtractionService({
    repository,
    aiGateway: gateway,
    auditService,
    metrics,
    now
  });
  const extraction = await advisory.extractFromSourceRecords({
    userId: "user-teams-a",
    sourceRecords: [meetingPersistence.sourceRecord, transcriptPersistence.sourceRecord, transcriptPersistence.sourceRecord],
    correlationId: "corr-teams-e2e"
  });

  return {
    fetchSpy,
    auditService,
    metrics,
    repository,
    meetingResult,
    transcriptMetadataResult,
    transcriptContentResult,
    meetingPersistence,
    transcriptPersistence,
    repeatedMeeting,
    repeatedTranscript,
    extraction,
    requests
  };
}

describe("Teams Phase 3 mock end-to-end workflow", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("verifies the complete bounded Teams path through advisory candidates", async () => {
    const flow = await runMockTeamsFlow();
    const first = flow.extraction.candidates.find((candidate) => candidate.owner === "Alice");
    const unattributed = flow.extraction.candidates.find((candidate) => candidate.owner === null);
    const auditEvents = flow.auditService.listEvents();
    const metricPoints = flow.metrics.list();
    const teamsHealth = getTeamsHealth({});
    const integrationStatus = getMicrosoftIntegrationStatus({});

    expect(flow.meetingResult.count).toBe(1);
    expect(flow.meetingResult.meetings[0].meetingId).toBe(teamsMeetingWithTranscript.meetingId);
    expect(flow.transcriptMetadataResult.count).toBe(1);
    expect(flow.transcriptContentResult.evidence.redactionApplied).toBe(true);
    expect(flow.transcriptContentResult.evidence.contentBytes).toBeLessThan(128_000);
    expect(flow.transcriptContentResult.evidence.segments.length).toBeLessThanOrEqual(500);
    expect(flow.meetingPersistence.status).toBe("Stored");
    expect(flow.transcriptPersistence.status).toBe("Stored");
    expect(flow.repeatedMeeting.status).toBe("Duplicate");
    expect(flow.repeatedTranscript.status).toBe("Duplicate");
    expect(flow.extraction.candidates).toHaveLength(2);
    expect(first).toMatchObject({
      owner: "Alice",
      assigneeEvidence: "explicit",
      dueDate: "2026-08-15",
      dueDateEvidence: "explicit",
      confidenceScore: expect.any(Number),
      explainability: expect.stringContaining("Assignee was explicit")
    });
    expect(unattributed).toMatchObject({ owner: null, dueDate: null, assigneeEvidence: "absent", dueDateEvidence: "absent" });
    expect(flow.extraction.candidates.every((candidate) => candidate.evidenceReferences.length > 0)).toBe(true);
    expect(new Set(flow.extraction.candidates.map((candidate) => candidate.candidateIdentity)).size).toBe(2);
    expect(flow.requests).toHaveLength(2);
    expect(flow.requests[0]?.metadata).toEqual(expect.objectContaining({ provider: "mock" }));
    expect(auditEvents.some((event) => event.action === "teams_meeting_retrieval_succeeded")).toBe(true);
    expect(auditEvents.some((event) => event.action === "teams_transcript_content_retrieval_succeeded")).toBe(true);
    expect(auditEvents.some((event) => event.action === "teams_source_record_persistence_duplicate")).toBe(true);
    expect(auditEvents.some((event) => event.eventType === "TaskCandidateExtracted")).toBe(true);
    expect(metricPoints.some((point) => point.name === "teams_advisory_extraction_count")).toBe(true);
    expect(metricPoints.every((point) => Object.keys(point.labels).every((key) => !/token|secret|tenant|user|email|content|prompt/i.test(key)))).toBe(true);
    expect(JSON.stringify(flow)).not.toContain("access_token");
    expect(JSON.stringify(flow)).not.toContain("refresh_token");
    expect(JSON.stringify(auditEvents)).not.toContain("Alice will send");
    expect(flow.fetchSpy).not.toHaveBeenCalled();
    expect(teamsHealth.teamsIntegration.status).toBe("mock_ready");
    expect(teamsHealth.teamsProductionReadiness.status).toBe("production_blocked");
    expect(integrationStatus.ingestion.teams.automaticTaskCreation).toBe(false);
    expect(integrationStatus.ingestion.teams.permissions.writePermissions).toBe("none");
    expect((first as { id?: string; taskId?: string }).id).toBeUndefined();
    expect((first as { id?: string; taskId?: string }).taskId).toBeUndefined();
  });

  it("keeps identical provider identifiers isolated across users and rejects cross-user access", async () => {
    const flow = await runMockTeamsFlow();
    const userBMeeting = await new TeamsSourceRecordPersistenceService(flow.repository).persistMeeting({
      userId: "user-teams-b",
      meeting: teamsMeetingWithTranscript,
      correlationId: "corr-user-b"
    });
    expect(userBMeeting.status).toBe("Stored");
    expect(userBMeeting.sourceRecord?.externalId).toBe(flow.meetingPersistence.sourceRecord?.externalId);
    expect(userBMeeting.sourceRecord?.userId).toBe("user-teams-b");
    expect(await flow.repository.getSourceRecord({ userId: "user-teams-b", recordId: flow.meetingPersistence.sourceRecord!.id })).toBeNull();

    const advisory = new TeamsAdvisoryActionExtractionService({ repository: flow.repository, now });
    await expect(advisory.extractFromRepository({
      userId: "user-teams-b",
      sourceRecordIds: [flow.transcriptPersistence.sourceRecord!.id],
      correlationId: "corr-cross-user"
    })).rejects.toMatchObject({ code: "source_record_not_found" });
    expect(flow.auditService.listEvents().some((event) => event.eventType === "ValidationFailed")).toBe(false);
  });

  it("handles bounded negative paths without mutation or live calls", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const emptyMeetingResult = await new TeamsMeetingRetrievalService({ mockMeetings: [] }).retrieveMeetings({
      userId: "user-teams-a",
      retrievalMode: "mock",
      ...range,
      correlationId: "corr-unavailable-meeting"
    });
    expect(emptyMeetingResult.count).toBe(0);

    const unavailableService = new TeamsTranscriptRetrievalService({
      mockMetadata: [{ ...teamsUnavailableTranscript, id: teamsUnavailableTranscript.transcriptId }],
      now
    });
    const unavailableMetadata = await unavailableService.retrieveTranscriptMetadata({
      userId: "user-teams-a",
      meetingId: teamsUnavailableTranscript.meetingId,
      retrievalMode: "mock",
      correlationId: "corr-unavailable-transcript"
    });
    await expect(unavailableService.retrieveTranscriptContent({
      userId: "user-teams-a",
      meetingId: unavailableMetadata.transcripts[0].metadata.meetingId,
      transcriptId: unavailableMetadata.transcripts[0].metadata.transcriptId,
      retrievalMode: "mock",
      metadata: unavailableMetadata.transcripts[0].metadata,
      correlationId: "corr-policy-blocked"
    })).rejects.toMatchObject({ code: "teams_transcript_expired_or_ineligible" });

    const expiredService = new TeamsTranscriptRetrievalService({ now });
    await expect(expiredService.retrieveTranscriptContent({
      userId: "user-teams-a",
      meetingId: "meeting-expired",
      transcriptId: "transcript-expired",
      retrievalMode: "mock",
      metadata: {
        meetingId: "meeting-expired",
        transcriptId: "transcript-expired",
        expiresAt: "2026-08-01T00:00:00.000Z",
        contentFormat: "text/plain",
        speakerAttribution: "unknown",
        availability: "available"
      },
      correlationId: "corr-expired"
    })).rejects.toMatchObject({ code: "teams_transcript_expired_or_ineligible" });

    await expect(unavailableService.retrieveTranscriptMetadata({
      userId: "user-teams-a",
      meetingId: "../unsafe",
      retrievalMode: "mock",
      correlationId: "corr-invalid-meeting-id"
    })).rejects.toMatchObject({ code: "teams_transcript_identifier_invalid" });
    await expect(unavailableService.retrieveTranscriptContent({
      userId: "user-teams-a",
      meetingId: "meeting-safe",
      transcriptId: "../unsafe",
      retrievalMode: "mock",
      correlationId: "corr-invalid-transcript-id"
    })).rejects.toMatchObject({ code: "teams_transcript_identifier_invalid" });

    const throttledGraph = {
      paginate: vi.fn().mockRejectedValue(new MicrosoftGraphRateLimitError({ message: "provider throttled", correlationId: "corr-throttle", statusCode: 429 }))
    };
    await expect(new TeamsMeetingRetrievalService({ graphClient: throttledGraph as never }).retrieveMeetings({
      userId: "user-teams-a",
      providerAccountId: "mock-account",
      retrievalMode: "live",
      ...range,
      correlationId: "corr-throttle"
    })).rejects.toBeInstanceOf(TeamsMeetingRetrievalError);

    const retryExhaustedGraph = {
      paginate: vi.fn().mockRejectedValue(new MicrosoftGraphRequestError({ message: "retry exhausted", correlationId: "corr-retry", statusCode: 503, retryable: true }))
    };
    await expect(new TeamsMeetingRetrievalService({ graphClient: retryExhaustedGraph as never }).retrieveMeetings({
      userId: "user-teams-a",
      providerAccountId: "mock-account",
      retrievalMode: "live",
      ...range,
      correlationId: "corr-retry"
    })).rejects.toMatchObject({ retrievalMode: "live", retryable: true });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("handles empty and zero-action transcripts without inventing candidates", async () => {
    const auditService = createAuditService();
    const repository = new InMemorySourceRecordRepository();
    const transcriptService = new TeamsTranscriptRetrievalService({
      now,
      mockMetadata: [{ id: "transcript-empty", meetingId: "meeting-empty", contentFormat: "text/plain", speakerAttribution: "unknown", availability: "available" }],
      mockContent: { "meeting-empty:transcript-empty": { body: "", contentType: "text/plain" } }
    });
    const metadata = await transcriptService.retrieveTranscriptMetadata({ userId: "user-teams-a", meetingId: "meeting-empty", retrievalMode: "mock", correlationId: "corr-empty" });
    const content = await transcriptService.retrieveTranscriptContent({ userId: "user-teams-a", meetingId: "meeting-empty", transcriptId: "transcript-empty", retrievalMode: "mock", metadata: metadata.transcripts[0].metadata, correlationId: "corr-empty" });
    const persistence = await new TeamsSourceRecordPersistenceService(repository).persistTranscript({ userId: "user-teams-a", evidence: content.evidence, correlationId: "corr-empty" });
    const extraction = await new TeamsAdvisoryActionExtractionService({ repository, auditService, now }).extractFromRepository({ userId: "user-teams-a", sourceRecordIds: [persistence.sourceRecord!.id], correlationId: "corr-empty" });
    expect(extraction.candidates).toHaveLength(0);

    const zeroActionService = new TeamsTranscriptRetrievalService({
      now,
      mockMetadata: [{ id: "transcript-zero", meetingId: "meeting-zero", contentFormat: "text/plain", speakerAttribution: "unknown", availability: "available" }],
      mockContent: { "meeting-zero:transcript-zero": { body: "The team discussed priorities and no action was assigned.", contentType: "text/plain" } }
    });
    const zeroMetadata = await zeroActionService.retrieveTranscriptMetadata({ userId: "user-teams-a", meetingId: "meeting-zero", retrievalMode: "mock", correlationId: "corr-zero" });
    const zeroContent = await zeroActionService.retrieveTranscriptContent({ userId: "user-teams-a", meetingId: "meeting-zero", transcriptId: "transcript-zero", retrievalMode: "mock", metadata: zeroMetadata.transcripts[0].metadata, correlationId: "corr-zero" });
    const zeroPersistence = await new TeamsSourceRecordPersistenceService(repository).persistTranscript({ userId: "user-teams-a", evidence: zeroContent.evidence, correlationId: "corr-zero" });
    const zeroExtraction = await new TeamsAdvisoryActionExtractionService({ repository, auditService, now }).extractFromRepository({ userId: "user-teams-a", sourceRecordIds: [zeroPersistence.sourceRecord!.id], correlationId: "corr-zero" });
    expect(zeroExtraction.candidates).toHaveLength(0);
  });

  it("rejects malformed AI output and gateway failures without Task creation", async () => {
    const flow = await runMockTeamsFlow();
    const transcriptId = flow.transcriptPersistence.sourceRecord!.id;
    const invalidGateway = {
      generateStructuredOutput: vi.fn().mockResolvedValue({ provider: "mock", modelProfile: "mock", modelName: "mock", rawOutputAvailable: false, validationStatus: "not_required", output: {}, requestId: "request", correlationId: "corr-invalid-ai", useCase: "teams_advisory_action_extraction", createdAt: now().toISOString() }),
      generateSummary: vi.fn(),
      classifyContent: vi.fn()
    } as never;
    await expect(new TeamsAdvisoryActionExtractionService({ repository: flow.repository, aiGateway: invalidGateway, now }).extractFromRepository({ userId: "user-teams-a", sourceRecordIds: [transcriptId], correlationId: "corr-invalid-ai" })).rejects.toMatchObject({ code: "invalid_ai_output" });

    const failingGateway = {
      generateStructuredOutput: vi.fn().mockRejectedValue(new Error("provider failure with access_token=unsafe")),
      generateSummary: vi.fn(),
      classifyContent: vi.fn()
    } as never;
    await expect(new TeamsAdvisoryActionExtractionService({ repository: flow.repository, aiGateway: failingGateway, now }).extractFromRepository({ userId: "user-teams-a", sourceRecordIds: [transcriptId], correlationId: "corr-ai-failure" })).rejects.toMatchObject({ code: "ai_gateway_failed" });
    expect(JSON.stringify(flow.auditService.listEvents())).not.toContain("access_token=unsafe");
  });
});
