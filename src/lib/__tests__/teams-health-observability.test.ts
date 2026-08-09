import { describe, expect, it } from "vitest";
import AdminHealthPage from "@/app/admin/health/page";
import { IntegrationCard } from "@/components/IntegrationCard";
import { collectReactText, expectNoUnsafeIntegrationLeak } from "@/domains/tests/integration/integration-test-helpers";
import { createAuditService } from "@/domains/audit";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import { getHealthSnapshot } from "@/lib/health";
import { getTeamsHealth } from "@/lib/integrations/teams-health";
import { TeamsMeetingRetrievalService } from "@/lib/integrations/teams-meeting-retrieval";
import { TeamsTranscriptRetrievalService } from "@/lib/integrations/teams-transcript-retrieval";
import { TeamsSourceRecordPersistenceService } from "@/lib/source-records/teams-source-record-service";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";
import { teamsAttributedTranscriptEvidence } from "@/lib/integrations/teams-mock-fixtures";
import { getMicrosoftIntegrationStatus } from "@/lib/integrations/microsoft-status";
import { integrations } from "@/lib/sample-data";

const env = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://pharmdiq:secret@db.internal:5432/pharmdiq",
  MICROSOFT_CLIENT_ID: "client-id",
  MICROSOFT_CLIENT_SECRET: "client-secret",
  MICROSOFT_TENANT_ID: "tenant-id",
  MICROSOFT_REDIRECT_URI: "http://localhost:3000/api/auth/microsoft/callback",
  MICROSOFT_SCOPES: "offline_access openid profile email User.Read Mail.Read Calendars.Read"
};

describe("Phase 3.6 Teams readiness and observability", () => {
  it("distinguishes mock readiness from scope, policy, provider, migration, and production states", () => {
    const health = getTeamsHealth(env);
    expect(health.teamsIntegration.status).toBe("mock_ready");
    expect(health.teamsMeetingDiscovery.status).toBe("mock_ready");
    expect(health.teamsTranscriptRetrieval.status).toBe("mock_ready");
    expect(health.teamsOnlineMeetingsReadPermission.status).toBe("scope_required");
    expect(health.teamsTranscriptPermission.status).toBe("scope_required");
    expect(health.teamsTranscriptTenantPolicy.status).toBe("tenant_policy_required");
    expect(health.teamsProviderValidation.status).toBe("provider_unvalidated");
    expect(health.teamsMigrationDependency.status).toBe("migration_dependency");
    expect(health.teamsProductionReadiness.status).toBe("production_blocked");
    expect(health.teamsMockValidation.status).toBe("ready_for_mock_validation");
    expect(JSON.stringify(health)).not.toContain("client-secret");
    expect(JSON.stringify(health)).not.toContain("pharmdiq:secret");
  });

  it("exposes Teams states through the existing health snapshot and Microsoft status payload", () => {
    const snapshot = getHealthSnapshot(env, new Date("2026-08-09T12:00:00.000Z"));
    expect(snapshot.teamsIntegration.status).toBe("mock_ready");
    expect(snapshot.teamsTranscriptTenantPolicy.message).toContain("Permission alone does not guarantee");
    const status = getMicrosoftIntegrationStatus(env);
    expect(status.ingestion.teams.permissions.writePermissions).toBe("none");
    expect(status.ingestion.teams.liveValidation.status).toBe("provider_unvalidated");
    expect(status.ingestion.teams.tenantTranscriptPolicy.status).toBe("tenant_policy_required");
    expectNoUnsafeIntegrationLeak(status);
  });

  it("renders the existing integration and admin health surfaces without mutation controls or secrets", () => {
    const integrationText = collectReactText(IntegrationCard({ integration: integrations.find((item) => item.id === "teams")! })).join(" ");
    const healthText = collectReactText(AdminHealthPage()).join(" ");
    expect(integrationText).toContain("Microsoft Teams");
    expect(integrationText).toContain("Meeting discovery");
    expect(integrationText).toContain("Transcript retrieval");
    expect(integrationText).toContain("OnlineMeetings.Read");
    expect(integrationText).toContain("No write permission is requested");
    expect(integrationText).toContain("permission alone does not guarantee transcript access");
    expect(integrationText).not.toMatch(/create task|send message|modify meeting|execute migration|deploy/i);
    expect(healthText).toContain("Teams Production Readiness");
    expect(healthText).toContain("Teams Transcript Tenant Policy");
    expect(healthText).not.toContain("client-secret");
  });

  it("emits safe meeting, transcript, and persistence audit/metric outcomes", async () => {
    const audit = createAuditService();
    const metrics = new InMemoryMetricsRecorder();
    const meeting = await new TeamsMeetingRetrievalService({ auditService: audit, metrics }).retrieveMeetings({
      userId: "user-a",
      retrievalMode: "mock",
      start: "2026-08-01T00:00:00Z",
      end: "2026-08-10T00:00:00Z",
      correlationId: "corr-health-observability"
    });
    const transcriptService = new TeamsTranscriptRetrievalService({ auditService: audit, metrics });
    const transcript = await transcriptService.retrieveTranscriptMetadata({
      userId: "user-a",
      meetingId: "synthetic-online-meeting-with-transcript-001",
      retrievalMode: "mock",
      correlationId: "corr-health-observability"
    });
    const content = await transcriptService.retrieveTranscriptContent({
      userId: "user-a",
      meetingId: transcript.transcripts[0].metadata.meetingId,
      transcriptId: transcript.transcripts[0].metadata.transcriptId,
      retrievalMode: "mock",
      metadata: transcript.transcripts[0].metadata,
      correlationId: "corr-health-observability"
    });
    const repository = new InMemorySourceRecordRepository();
    const persistence = new TeamsSourceRecordPersistenceService(repository, { auditService: audit, metrics });
    await persistence.persistTranscript({ userId: "user-a", evidence: content.evidence, correlationId: "corr-health-observability" });
    await persistence.persistTranscript({ userId: "user-a", evidence: content.evidence, correlationId: "corr-health-observability" });

    const eventActions = audit.listEvents().map((event) => event.action);
    expect(eventActions).toEqual(expect.arrayContaining([
      "teams_meeting_retrieval_started",
      "teams_meeting_retrieval_succeeded",
      "teams_transcript_metadata_retrieval_succeeded",
      "teams_transcript_content_retrieval_succeeded",
      "teams_source_record_persistence_stored",
      "teams_source_record_persistence_duplicate"
    ]));
    expect(metrics.list().some((point) => point.name === "teams_meeting_retrieval_count")).toBe(true);
    expect(metrics.list().some((point) => point.name === "teams_transcript_retrieval_count")).toBe(true);
    expect(metrics.list().some((point) => point.name === "teams_source_record_persistence_count" && point.labels.status === "Duplicate")).toBe(true);
    expect(JSON.stringify(audit.listEvents())).not.toContain(teamsAttributedTranscriptEvidence.textPreview);
    expect(JSON.stringify(audit.listEvents())).not.toMatch(/access_token|refresh_token|authorization|tenant-id|client-secret/i);
    expect(meeting.count).toBeGreaterThan(0);
  });

  it("records policy-blocked transcript outcomes without provider error payloads", async () => {
    const audit = createAuditService();
    const metrics = new InMemoryMetricsRecorder();
    const service = new TeamsTranscriptRetrievalService({ auditService: audit, metrics });
    await expect(
      service.retrieveTranscriptContent({
        userId: "user-a",
        meetingId: "meeting-policy-blocked",
        transcriptId: "transcript-policy-blocked",
        retrievalMode: "mock",
        metadata: {
          meetingId: "meeting-policy-blocked",
          transcriptId: "transcript-policy-blocked",
          contentFormat: "text/plain",
          speakerAttribution: "unknown",
          availability: "unavailable"
        },
        correlationId: "corr-policy-blocked"
      })
    ).rejects.toMatchObject({ code: "teams_transcript_expired_or_ineligible" });
    expect(audit.listEvents().map((event) => event.action)).toContain("teams_transcript_availability_blocked");
    expect(metrics.list()).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "teams_transcript_retrieval_count", labels: expect.objectContaining({ status: "policy_blocked" }) })
    ]));
    expect(JSON.stringify(audit.listEvents())).not.toMatch(/access_token|refresh_token|raw|payload|transcript text/i);
  });
});
