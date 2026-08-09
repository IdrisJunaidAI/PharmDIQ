import { describe, expect, it } from "vitest";
import AdminHealthPage from "@/app/admin/health/page";
import { IntegrationCard } from "@/components/IntegrationCard";
import { collectReactText, expectNoUnsafeIntegrationLeak } from "@/domains/tests/integration/integration-test-helpers";
import { createAuditService } from "@/domains/audit";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import { getHealthSnapshot } from "@/lib/health";
import { getZoomHealth, getZoomIntegrationStatus } from "@/lib/integrations/zoom-health";
import { createZoomObservability } from "@/lib/integrations/zoom-observability";
import { ZoomMeetingRetrievalService } from "@/lib/integrations/zoom-meeting-retrieval";
import { ZoomRecordingTranscriptRetrievalService, ZoomMockRecordingTranscriptTransport } from "@/lib/integrations/zoom-recording-transcript-retrieval";
import { ZoomSourceRecordPersistenceService } from "@/lib/source-records/zoom-source-record-service";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";
import { zoomAttributedTranscriptEvidence } from "@/lib/integrations/zoom-mock-fixtures";
import { integrations } from "@/lib/sample-data";

const env = {
  NODE_ENV: "test",
  ZOOM_CLIENT_ID: "zoom-client-id",
  ZOOM_CLIENT_SECRET: "zoom-client-secret"
};

describe("Phase 4.6 Zoom health, audit, observability, and integration UI", () => {
  it("represents mock readiness without claiming live readiness", () => {
    const health = getZoomHealth(env);
    expect(health.zoomIntegration.status).toBe("mock_ready");
    expect(health.zoomMeetingDiscovery.status).toBe("mock_ready");
    expect(health.zoomMeetingDetailNormalization.status).toBe("mock_ready");
    expect(health.zoomRecordingMetadataRetrieval.status).toBe("mock_ready");
    expect(health.zoomTranscriptRetrieval.status).toBe("mock_ready");
    expect(health.zoomSourceRecordPersistence.status).toBe("migration_dependency");
    expect(health.zoomAdvisoryExtraction.status).toBe("mock_ready");
    expect(health.zoomDownloadSecurity.status).toBe("download_security_ready");
    expect(health.zoomMockValidation.status).toBe("ready_for_mock_validation");
    expect(health.zoomCredentialReadiness.status).toBe("configured");
    expect(health.zoomProviderValidation.status).toBe("provider_unvalidated");
    expect(health.zoomMigrationDependency.status).toBe("migration_dependency");
    expect(health.zoomProductionReadiness.status).toBe("production_blocked");
    expect(JSON.stringify(health)).not.toMatch(/zoom-client-secret|access_token|refresh_token/i);
  });

  it("reports all four read-only permissions and no write/admin boundary", () => {
    const status = getZoomIntegrationStatus({ ...env, ZOOM_SCOPES: "meeting:read:list_meetings" });
    expect(status.permissions.meetingList.status).toBe("configured");
    expect(status.permissions.meetingDetail.status).toBe("scope_required");
    expect(status.permissions.recordingFiles.status).toBe("scope_required");
    expect(status.permissions.transcript.status).toBe("scope_required");
    expect(status.permissions.writePermissions).toBe("none");
    expect(status.permissions.adminOrMasterScopes).toBe("none");
    expect(status.liveConsent.status).toBe("provider_unvalidated");
    expect(status.downloadSecurity.message).toContain("mock redirect validation");
    expectNoUnsafeIntegrationLeak(status);
  });

  it("exposes Zoom readiness through health and the existing integration UI", () => {
    const snapshot = getHealthSnapshot(env, new Date("2026-08-09T12:00:00.000Z"));
    expect(snapshot.zoomIntegration.status).toBe("mock_ready");
    expect(snapshot.zoomDownloadSecurity.status).toBe("download_security_ready");
    const cardText = collectReactText(IntegrationCard({ integration: integrations.find((item) => item.id === "zoom")! })).join(" ");
    const healthText = collectReactText(AdminHealthPage()).join(" ");
    expect(cardText).toContain("Meeting discovery");
    expect(cardText).toContain("Safe transcript download boundary");
    expect(cardText).toContain("meeting:read:list_meetings");
    expect(cardText).toContain("No write permission is requested");
    expect(cardText).toContain("No live Zoom consent");
    expect(cardText).not.toMatch(/download token|access token|refresh token|transcript content|create task|execute migration|deploy/i);
    expect(healthText).toContain("Zoom Download Security");
    expect(healthText).toContain("Zoom Production Readiness");
    expect(healthText).not.toMatch(/zoom-client-secret|access_token|refresh_token/i);
  });

  it("records safe retrieval, transcript, download, persistence, duplicate, and advisory outcomes", async () => {
    const audit = createAuditService();
    const metrics = new InMemoryMetricsRecorder();
    const meetings = await new ZoomMeetingRetrievalService({ auditService: audit, metrics }).retrieveMeetings({
      userId: "zoom-owner-a",
      retrievalMode: "mock",
      correlationId: "zoom-health-correlation",
      limit: 2
    });
    const recordingService = new ZoomRecordingTranscriptRetrievalService({ auditService: audit, metrics });
    const transcript = await recordingService.retrieveTranscript({
      userId: "zoom-owner-a",
      meetingId: zoomAttributedTranscriptEvidence.metadata.meetingId,
      meetingUuid: zoomAttributedTranscriptEvidence.metadata.meetingUuid,
      retrievalMode: "mock",
      correlationId: "zoom-health-correlation"
    });
    const repository = new InMemorySourceRecordRepository();
    const persistence = new ZoomSourceRecordPersistenceService(repository, { auditService: audit, metrics });
    await persistence.persistTranscript({ userId: "zoom-owner-a", evidence: zoomAttributedTranscriptEvidence, correlationId: "zoom-health-correlation" });
    await persistence.persistTranscript({ userId: "zoom-owner-a", evidence: zoomAttributedTranscriptEvidence, correlationId: "zoom-health-correlation" });

    expect(meetings.count).toBeGreaterThan(0);
    expect(transcript.downloadStatus).toBe("succeeded");
    const actions = audit.listEvents().map((event) => event.action);
    expect(actions).toEqual(expect.arrayContaining([
      "zoom_meeting_retrieval_started",
      "zoom_meeting_retrieval_succeeded",
      "zoom_transcript_retrieval_succeeded",
      "zoom_download_validation_succeeded",
      "zoom_source_record_persistence_stored",
      "zoom_source_record_persistence_duplicate"
    ]));
    expect(metrics.list()).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "zoom_meeting_retrieval_count" }),
      expect.objectContaining({ name: "zoom_transcript_availability_count" }),
      expect.objectContaining({ name: "zoom_download_validation_count" }),
      expect.objectContaining({ name: "zoom_source_record_persistence_count", labels: expect.objectContaining({ status: "duplicate" }) })
    ]));
    expect(JSON.stringify(audit.listEvents())).not.toMatch(/Synthetic owner|zoom\.example|downloadUrl|access_token|refresh_token|rawPayload|prompt/i);
  });

  it("records blocked redirect validation without leaking destinations", async () => {
    const audit = createAuditService();
    const metrics = new InMemoryMetricsRecorder();
    const service = new ZoomRecordingTranscriptRetrievalService({
      auditService: audit,
      metrics,
      transport: new ZoomMockRecordingTranscriptTransport({ scenario: "disallowed_redirect" })
    });
    await expect(service.retrieveTranscript({
      userId: "zoom-owner-a",
      meetingId: zoomAttributedTranscriptEvidence.metadata.meetingId,
      meetingUuid: zoomAttributedTranscriptEvidence.metadata.meetingUuid,
      retrievalMode: "mock",
      correlationId: "zoom-redirect-correlation"
    })).rejects.toMatchObject({ code: "zoom_download_url_host" });
    expect(audit.listEvents().map((event) => event.action)).toContain("zoom_download_redirect_validation_failed");
    expect(metrics.list()).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "zoom_download_redirect_rejection_count", labels: expect.objectContaining({ status: "blocked" }) })
    ]));
    expect(JSON.stringify(audit.listEvents())).not.toMatch(/evil\.example|redirectChain|downloadUrl|authorization/i);
  });

  it("keeps metrics status/count-only and rejects sensitive labels through shared filtering", () => {
    const { metrics } = createZoomObservability();
    metrics.increment("zoom_transcript_availability_count", {
      status: "succeeded",
      count: 1,
      transcriptId: "sensitive-transcript-id",
      meetingTopic: "sensitive-topic",
      userEmail: "owner@example.test"
    });
    const point = metrics.list()[0];
    expect(point.labels).toEqual({ status: "succeeded", count: 1 });
    expect(JSON.stringify(point)).not.toMatch(/sensitive-transcript|sensitive-topic|owner@example/i);
  });

  it("reports credential-unavailable state without changing mock readiness", () => {
    const health = getZoomHealth({ ZOOM_CLIENT_ID: "replace_with_zoom_client_id" });
    expect(health.zoomCredentialReadiness.status).toBe("credential_unavailable");
    expect(health.zoomIntegration.status).toBe("mock_ready");
    expect(health.zoomProviderValidation.status).toBe("provider_unvalidated");
  });
});
