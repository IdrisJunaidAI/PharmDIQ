import { afterEach, describe, expect, it, vi } from "vitest";
import { createRecordingMockGateway, collectReactText, expectNoUnsafeIntegrationLeak } from "@/domains/tests/integration/integration-test-helpers";
import { createAuditService } from "@/domains/audit";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import { IntegrationCard } from "@/components/IntegrationCard";
import AdminHealthPage from "@/app/admin/health/page";
import { ZoomAdvisoryActionExtractionService } from "@/domains/tasks/zoom-advisory-action-extraction";
import {
  normalizeZoomTranscriptContent,
  validateZoomDownloadUrl,
  validateZoomRedirectChain,
  ZoomMockRecordingTranscriptTransport,
  ZoomRecordingTranscriptError,
  ZoomRecordingTranscriptRetrievalService
} from "@/lib/integrations/zoom-recording-transcript-retrieval";
import {
  ZoomMeetingRetrievalService,
  ZoomMockMeetingTransport
} from "@/lib/integrations/zoom-meeting-retrieval";
import {
  zoomExpiredTranscript,
  zoomMeetingWithTranscript,
  zoomTranscriptWithSpeakerAttribution
} from "@/lib/integrations/zoom-mock-fixtures";
import { normalizeZoomTranscriptEvidence } from "@/lib/integrations/zoom-contracts";
import { getZoomHealth, getZoomIntegrationStatus } from "@/lib/integrations/zoom-health";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";
import { ZoomSourceRecordPersistenceService } from "@/lib/source-records/zoom-source-record-service";
import { integrations } from "@/lib/sample-data";

const userA = "zoom-e2e-owner-a";
const userB = "zoom-e2e-owner-b";
const correlationId = "corr-zoom-e2e";
const now = () => new Date("2026-08-09T12:00:00.000Z");

const providerMeeting = {
  id: zoomMeetingWithTranscript.meetingId,
  uuid: zoomMeetingWithTranscript.meetingUuid,
  topic: zoomMeetingWithTranscript.title,
  startTime: zoomMeetingWithTranscript.start.dateTime,
  duration: zoomMeetingWithTranscript.scheduledDurationMinutes,
  timezone: zoomMeetingWithTranscript.timeZone,
  type: 2,
  hostName: zoomMeetingWithTranscript.hostDisplayName,
  createdAt: zoomMeetingWithTranscript.createdAt,
  recordingAvailable: true,
  transcriptAvailable: true
} as const;

const transcriptContent = [
  "WEBVTT",
  "",
  "00:00:00.000 --> 00:00:03.000",
  "<v Alice> Alice will send the board packet by 2026-08-15.",
  "",
  "00:00:03.000 --> 00:00:06.000",
  "Please review the vendor summary."
].join("\n");

function createFlow() {
  const auditService = createAuditService();
  const metrics = new InMemoryMetricsRecorder();
  const repository = new InMemorySourceRecordRepository();
  const meetingTransport = new ZoomMockMeetingTransport([providerMeeting]);
  const recordingTransport = new ZoomMockRecordingTranscriptTransport({ content: transcriptContent });
  return { auditService, metrics, repository, meetingTransport, recordingTransport };
}

async function runMockZoomFlow() {
  const { auditService, metrics, repository, meetingTransport, recordingTransport } = createFlow();
  const meetingService = new ZoomMeetingRetrievalService({ transport: meetingTransport, auditService, metrics });
  const meetingResult = await meetingService.retrieveMeetings({
    userId: userA,
    retrievalMode: "mock",
    includeDetails: true,
    limit: 1,
    correlationId
  });
  const meeting = meetingResult.meetings[0];
  if (!meeting) throw new Error("Zoom meeting fixture did not normalize.");
  const detail = await meetingService.retrieveMeetingDetail({
    userId: userA,
    retrievalMode: "mock",
    meetingId: meeting.meetingId,
    correlationId
  });
  const recordingService = new ZoomRecordingTranscriptRetrievalService({ transport: recordingTransport, auditService, metrics, sleep: async () => undefined });
  const recordingMetadata = await recordingService.retrieveRecordingMetadata({ userId: userA, meetingId: meeting.meetingId, meetingUuid: meeting.meetingUuid, retrievalMode: "mock", correlationId });
  const transcript = await recordingService.retrieveTranscript({ userId: userA, meetingId: meeting.meetingId, meetingUuid: meeting.meetingUuid, retrievalMode: "mock", correlationId });
  if (!transcript.evidence) throw new Error("Zoom transcript fixture did not normalize.");
  const persistence = new ZoomSourceRecordPersistenceService(repository, { auditService, metrics });
  const meetingPersistence = await persistence.persistMeeting({ userId: userA, meeting, correlationId });
  const transcriptPersistence = await persistence.persistTranscript({ userId: userA, evidence: transcript.evidence, correlationId });
  if (!meetingPersistence.sourceRecord || !transcriptPersistence.sourceRecord) throw new Error("Zoom Source Record persistence fixture failed.");
  const repeatedMeeting = await persistence.persistMeeting({ userId: userA, meeting, correlationId: `${correlationId}-repeat` });
  const repeatedTranscript = await persistence.persistTranscript({ userId: userA, evidence: transcript.evidence, correlationId: `${correlationId}-repeat` });
  const { gateway, requests } = createRecordingMockGateway(now);
  const extraction = await new ZoomAdvisoryActionExtractionService({ repository, aiGateway: gateway, auditService, metrics, now }).extractFromSourceRecords({
    userId: userA,
    sourceRecords: [meetingPersistence.sourceRecord, transcriptPersistence.sourceRecord, transcriptPersistence.sourceRecord],
    correlationId
  });
  return { auditService, metrics, repository, meetingResult, detail, recordingMetadata, transcript, meetingPersistence, transcriptPersistence, repeatedMeeting, repeatedTranscript, extraction, requests };
}

describe("Phase 4.7 Zoom mock end-to-end workflow", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("verifies the complete bounded Zoom path through advisory candidates and readiness UI", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const flow = await runMockZoomFlow();
    const attributed = flow.extraction.candidates.find((candidate) => candidate.owner === "Alice");
    const unattributed = flow.extraction.candidates.find((candidate) => candidate.owner === null);
    const auditEvents = flow.auditService.listEvents();
    const metrics = flow.metrics.list();
    const health = getZoomHealth({});
    const status = getZoomIntegrationStatus({});
    const cardText = collectReactText(IntegrationCard({ integration: integrations.find((item) => item.id === "zoom")! })).join(" ");
    const healthText = collectReactText(AdminHealthPage()).join(" ");

    expect(flow.meetingResult.count).toBe(1);
    expect(flow.meetingResult.meetings[0]).toMatchObject({ meetingId: zoomMeetingWithTranscript.meetingId, meetingUuid: zoomMeetingWithTranscript.meetingUuid });
    expect(flow.detail.meeting.meetingUuid).toBe(zoomMeetingWithTranscript.meetingUuid);
    expect(flow.recordingMetadata.recordings).toHaveLength(1);
    expect(flow.transcript.downloadStatus).toBe("succeeded");
    expect(flow.transcript.evidence?.contentBytes).toBeLessThan(128_000);
    expect(flow.transcript.evidence?.segments.length).toBeLessThanOrEqual(500);
    expect(flow.meetingPersistence.status).toBe("Stored");
    expect(flow.transcriptPersistence.status).toBe("Stored");
    expect(flow.repeatedMeeting.status).toBe("Duplicate");
    expect(flow.repeatedTranscript.status).toBe("Duplicate");
    expect(flow.extraction.candidates).toHaveLength(2);
    expect(attributed).toMatchObject({ owner: "Alice", dueDate: "2026-08-15", assigneeEvidence: "explicit", dueDateEvidence: "explicit", confidenceScore: expect.any(Number), confidenceBand: expect.any(String) });
    expect(unattributed).toMatchObject({ owner: null, dueDate: null, assigneeEvidence: "absent", dueDateEvidence: "absent" });
    expect(flow.extraction.candidates.every((candidate) => candidate.evidenceReferences.length > 0 && candidate.explainabilityMetadata)).toBe(true);
    expect(new Set(flow.extraction.candidates.map((candidate) => candidate.candidateIdentity)).size).toBe(2);
    expect(flow.requests).toHaveLength(2);
    expect(flow.requests[0]?.metadata).toEqual(expect.objectContaining({ provider: "mock" }));
    expect(auditEvents.some((event) => event.action === "zoom_meeting_retrieval_succeeded")).toBe(true);
    expect(auditEvents.some((event) => event.action === "zoom_meeting_detail_retrieval_succeeded")).toBe(true);
    expect(auditEvents.some((event) => event.action === "zoom_download_validation_succeeded")).toBe(true);
    expect(auditEvents.some((event) => event.action === "zoom_source_record_persistence_duplicate")).toBe(true);
    expect(auditEvents.some((event) => event.action === "Zoom advisory action candidate extracted")).toBe(true);
    expect(metrics.some((point) => point.name === "zoom_meeting_retrieval_count")).toBe(true);
    expect(metrics.some((point) => point.name === "zoom_transcript_availability_count")).toBe(true);
    expect(metrics.some((point) => point.name === "zoom_advisory_extraction_count")).toBe(true);
    expect(metrics.every((point) => Object.keys(point.labels).every((key) => !/token|secret|tenant|user|email|transcript|topic|host|uuid|url|content|prompt/i.test(key)))).toBe(true);
    expect(JSON.stringify(auditEvents)).not.toContain("Alice will send");
    expect(JSON.stringify(auditEvents)).not.toMatch(/access_token|refresh_token|zoom\.example|downloadUrl/i);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(health.zoomIntegration.status).toBe("mock_ready");
    expect(health.zoomProductionReadiness.status).toBe("production_blocked");
    expect(status.permissions.writePermissions).toBe("none");
    expect(status.automaticTaskCreation).toBe(false);
    expect(cardText).toContain("Safe transcript download boundary");
    expect(cardText).toContain("No live Zoom consent");
    expect(healthText).toContain("Zoom Production Readiness");
    expectNoUnsafeIntegrationLeak({ auditEvents, metrics, status });
    expect((attributed as { id?: string; taskId?: string }).id).toBeUndefined();
    expect((attributed as { id?: string; taskId?: string }).taskId).toBeUndefined();
  });

  it("isolates identical provider identities across users and rejects cross-user access", async () => {
    const flow = await runMockZoomFlow();
    const persistence = new ZoomSourceRecordPersistenceService(flow.repository);
    const userBResult = await persistence.persistMeeting({ userId: userB, meeting: zoomMeetingWithTranscript, correlationId: "corr-zoom-owner-b" });
    expect(userBResult.status).toBe("Stored");
    expect(userBResult.sourceRecord?.externalId).toBe(flow.meetingPersistence.sourceRecord?.externalId);
    expect(userBResult.sourceRecord?.id).not.toBe(flow.meetingPersistence.sourceRecord?.id);
    await expect(flow.repository.getSourceRecord({ userId: userB, recordId: flow.meetingPersistence.sourceRecord!.id })).resolves.toBeNull();
    await expect(new ZoomAdvisoryActionExtractionService({ repository: flow.repository, now }).extractFromRepository({ userId: userB, sourceRecordIds: [flow.transcriptPersistence.sourceRecord!.id], correlationId: "corr-zoom-cross-user" })).rejects.toMatchObject({ code: "source_record_not_found" });
  });

  it("covers unavailable, restricted, expired, empty, malformed, oversized, and zero-action paths", async () => {
    const unavailableTransport = new ZoomMockRecordingTranscriptTransport({ transcripts: [{ meetingId: "zoom-unavailable-e2e", transcriptId: "zoom-unavailable-transcript", canDownload: false, downloadRestrictionReason: "NOT_READY", contentFormat: "unknown" }] });
    const unavailable = await new ZoomRecordingTranscriptRetrievalService({ transport: unavailableTransport }).retrieveTranscript({ userId: userA, meetingId: "zoom-unavailable-e2e", retrievalMode: "mock", correlationId: "corr-unavailable" });
    expect(unavailable.downloadStatus).toBe("not_attempted");
    const expiredTransport = new ZoomMockRecordingTranscriptTransport({ transcripts: [{ meetingId: "zoom-expired-e2e", meetingUuid: zoomExpiredTranscript.meetingUuid, transcriptId: "zoom-expired-transcript", transcriptCreatedTime: "2026-07-01T15:05:00Z", autoDeleteDate: "2026-08-01T15:05:00Z", canDownload: false, downloadRestrictionReason: "DELETED_OR_TRASHED", contentFormat: "text/plain" }] });
    const expired = await new ZoomRecordingTranscriptRetrievalService({ transport: expiredTransport }).retrieveTranscript({ userId: userA, meetingId: "zoom-expired-e2e", meetingUuid: zoomExpiredTranscript.meetingUuid, retrievalMode: "mock", correlationId: "corr-expired" });
    expect(expired.metadata.availability).toBe("expired");
    expect(normalizeZoomTranscriptContent({ metadata: zoomTranscriptWithSpeakerAttribution, content: "", contentType: "text/plain" }).contentStatus).toBe("empty");
    expect(() => normalizeZoomTranscriptContent({ metadata: zoomExpiredTranscript, content: "unsafe", contentType: "application/octet-stream" })).toThrow(ZoomRecordingTranscriptError);
    expect(() => normalizeZoomTranscriptContent({ metadata: zoomExpiredTranscript, content: "x".repeat(128_001), contentType: "text/plain" })).toThrow();
    expect(() => normalizeZoomTranscriptContent({ metadata: zoomExpiredTranscript, content: "WEBVTT\n\nnot a cue", contentType: "text/vtt" })).toThrow();

    const repository = new InMemorySourceRecordRepository();
    const emptyEvidence = normalizeZoomTranscriptEvidence({ metadata: { ...zoomTranscriptWithSpeakerAttribution, transcriptId: "zoom-empty-e2e", downloadReference: undefined }, segments: [], normalizedAt: now().toISOString() });
    const emptyPersistence = await new ZoomSourceRecordPersistenceService(repository).persistTranscript({ userId: userA, evidence: emptyEvidence, correlationId: "corr-empty" });
    const emptyExtraction = await new ZoomAdvisoryActionExtractionService({ repository, now }).extractFromRepository({ userId: userA, sourceRecordIds: [emptyPersistence.sourceRecord!.id], correlationId: "corr-empty" });
    expect(emptyExtraction.candidates).toHaveLength(0);
    const zeroEvidence = normalizeZoomTranscriptEvidence({ metadata: { ...zoomTranscriptWithSpeakerAttribution, transcriptId: "zoom-zero-action-e2e", downloadReference: undefined }, segments: [{ text: "The team discussed priorities without assigning an action." }], normalizedAt: now().toISOString() });
    const zeroPersistence = await new ZoomSourceRecordPersistenceService(repository).persistTranscript({ userId: userA, evidence: zeroEvidence, correlationId: "corr-zero" });
    const zeroExtraction = await new ZoomAdvisoryActionExtractionService({ repository, now }).extractFromRepository({ userId: userA, sourceRecordIds: [zeroPersistence.sourceRecord!.id], correlationId: "corr-zero" });
    expect(zeroExtraction.candidates).toHaveLength(0);
  });

  it("covers download SSRF, redirect, forwarding, timeout, throttling, and retry boundaries", async () => {
    expect(validateZoomDownloadUrl("https://zoom.us/rec/download", "future").ok).toBe(true);
    for (const url of ["http://zoom.us/rec/download", "https://user:pass@zoom.us/rec/download", "https://localhost/rec/download", "https://127.0.0.1/rec/download", "https://169.254.169.254/rec/download", "https://metadata.google.internal/rec/download", "https://zoom.us/rec/download?access_token=secret"]) {
      expect(validateZoomDownloadUrl(url, "future").ok).toBe(false);
    }
    expect(validateZoomRedirectChain("https://zoom.us/rec/download", ["https://evil.example.test/rec/final"], "future")).toMatchObject({ ok: false });
    expect(validateZoomRedirectChain("https://zoom.us/rec/download", ["https://zoom.us/rec/1", "https://zoom.us/rec/2", "https://zoom.us/rec/3", "https://zoom.us/rec/4"], "future")).toMatchObject({ ok: false });
    expect(validateZoomRedirectChain("https://zoom.us/rec/download", ["https://api.zoom.us/rec/final"], "future")).toMatchObject({ ok: true, authorizationForwarding: "blocked-across-hosts" });

    const request = { userId: userA, meetingId: zoomMeetingWithTranscript.meetingId, meetingUuid: zoomMeetingWithTranscript.meetingUuid, retrievalMode: "mock" as const, correlationId: "corr-download-negative" };
    await expect(new ZoomRecordingTranscriptRetrievalService({ transport: new ZoomMockRecordingTranscriptTransport({ scenario: "disallowed_redirect" }) }).retrieveTranscript(request)).rejects.toMatchObject({ code: "zoom_download_url_host" });
    await expect(new ZoomRecordingTranscriptRetrievalService({ transport: new ZoomMockRecordingTranscriptTransport({ scenario: "multiple_redirects" }) }).retrieveTranscript(request)).rejects.toMatchObject({ code: "zoom_download_redirect_limit" });
    await expect(new ZoomRecordingTranscriptRetrievalService({ transport: new ZoomMockRecordingTranscriptTransport({ scenario: "timeout" }) }).retrieveTranscript(request)).rejects.toMatchObject({ code: "zoom_download_timeout" });
    await expect(new ZoomRecordingTranscriptRetrievalService({ transport: new ZoomMockRecordingTranscriptTransport({ scenario: "retry_exhausted" }), sleep: async () => undefined }).retrieveTranscript(request)).rejects.toMatchObject({ statusCode: 429 });
  });

  it("covers empty meetings, malformed AI output, gateway failure, and no live calls", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const empty = await new ZoomMeetingRetrievalService({ transport: new ZoomMockMeetingTransport([]) }).retrieveMeetings({ userId: userA, retrievalMode: "mock", correlationId: "corr-empty-meetings" });
    expect(empty.count).toBe(0);
    const flow = await runMockZoomFlow();
    const transcriptId = flow.transcriptPersistence.sourceRecord!.id;
    const invalidGateway = { generateStructuredOutput: vi.fn().mockResolvedValue({ provider: "mock", modelProfile: "mock", modelName: "mock", rawOutputAvailable: false, validationStatus: "not_required", output: {}, requestId: "request", correlationId: "corr-invalid-ai", useCase: "zoom_advisory_action_extraction", createdAt: now().toISOString() }), generateSummary: vi.fn(), classifyContent: vi.fn() } as never;
    await expect(new ZoomAdvisoryActionExtractionService({ repository: flow.repository, aiGateway: invalidGateway, now }).extractFromRepository({ userId: userA, sourceRecordIds: [transcriptId], correlationId: "corr-invalid-ai" })).rejects.toMatchObject({ code: "invalid_ai_output" });
    const failingGateway = { generateStructuredOutput: vi.fn().mockRejectedValue(new Error("provider failure with access_token=unsafe")), generateSummary: vi.fn(), classifyContent: vi.fn() } as never;
    await expect(new ZoomAdvisoryActionExtractionService({ repository: flow.repository, aiGateway: failingGateway, now }).extractFromRepository({ userId: userA, sourceRecordIds: [transcriptId], correlationId: "corr-ai-failure" })).rejects.toMatchObject({ code: "ai_gateway_failed" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
