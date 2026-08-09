import type { HealthComponent } from "@/lib/health";
import {
  ZOOM_MEETING_DETAIL_PERMISSION,
  ZOOM_MEETING_LIST_PERMISSION
} from "@/lib/integrations/zoom-meeting-retrieval";
import {
  ZOOM_RECORDING_FILES_PERMISSION,
  ZOOM_TRANSCRIPT_PERMISSION
} from "@/lib/integrations/zoom-recording-transcript-retrieval";

export interface ZoomHealthSnapshot {
  zoomIntegration: HealthComponent;
  zoomContracts: HealthComponent;
  zoomMeetingDiscovery: HealthComponent;
  zoomMeetingDetailNormalization: HealthComponent;
  zoomRecordingMetadataRetrieval: HealthComponent;
  zoomTranscriptRetrieval: HealthComponent;
  zoomDownloadSecurity: HealthComponent;
  zoomSourceRecordPersistence: HealthComponent;
  zoomAdvisoryExtraction: HealthComponent;
  zoomMockValidation: HealthComponent;
  zoomMeetingListPermission: HealthComponent;
  zoomMeetingDetailPermission: HealthComponent;
  zoomRecordingFilesPermission: HealthComponent;
  zoomTranscriptPermission: HealthComponent;
  zoomCredentialReadiness: HealthComponent;
  zoomProviderValidation: HealthComponent;
  zoomMigrationDependency: HealthComponent;
  zoomProductionReadiness: HealthComponent;
}

function component(status: HealthComponent["status"], message: string): HealthComponent {
  return { status, message };
}

function scopesFromEnv(env: Record<string, string | undefined>) {
  return new Set((env.ZOOM_SCOPES ?? "").split(/[\s,]+/).filter(Boolean));
}

function configured(value: string | undefined) {
  return Boolean(value?.trim() && !/replace_with|your[_-]|example/i.test(value));
}

function permissionComponent(scopes: Set<string>, permission: string, label: string) {
  const present = scopes.has(permission);
  return component(
    present ? "configured" : "scope_required",
    present
      ? `${permission} is represented as approved read-only Zoom permission; live consent and provider validation remain separate gates.`
      : `${permission} is required for ${label}; no Zoom permission has been consented in the mock-first boundary.`
  );
}

/** Safe Zoom readiness diagnostics; this function never contacts Zoom. */
export function getZoomHealth(env: Record<string, string | undefined> = process.env): ZoomHealthSnapshot {
  const scopes = scopesFromEnv(env);
  const credentialsAvailable = configured(env.ZOOM_CLIENT_ID) && configured(env.ZOOM_CLIENT_SECRET);

  return {
    zoomIntegration: component(
      "mock_ready",
      "Zoom meeting, transcript, Source Record, and advisory capabilities are implemented and mock validated; live consent and validation remain pending."
    ),
    zoomContracts: component("mock_ready", "Provider-neutral Zoom contracts and bounded synthetic fixtures are implemented and mock validated."),
    zoomMeetingDiscovery: component("mock_ready", "Bounded read-only Zoom meeting discovery is implemented and mock validated."),
    zoomMeetingDetailNormalization: component("mock_ready", "Zoom meeting detail normalization is implemented and mock validated."),
    zoomRecordingMetadataRetrieval: component("mock_ready", "Bounded recording metadata retrieval is implemented and mock validated; media download remains disabled."),
    zoomTranscriptRetrieval: component(
      "mock_ready",
      "Bounded transcript metadata and normalized evidence retrieval is mock validated; live availability depends on Zoom policy and provider validation."
    ),
    zoomDownloadSecurity: component(
      "download_security_ready",
      "Safe download policy and mock redirect validation are implemented; live host policy, DNS controls, and OAuth bearer forwarding remain provider-unvalidated."
    ),
    zoomSourceRecordPersistence: component(
      "migration_dependency",
      "Owner-scoped immutable Zoom Source Record persistence is mock validated; the reviewed tenant-isolation migration remains NOT EXECUTED."
    ),
    zoomAdvisoryExtraction: component(
      "mock_ready",
      "Zoom advisory action extraction is mock validated, in-memory only, grounded in transcript evidence, and requires human review."
    ),
    zoomMockValidation: component(
      "ready_for_mock_validation",
      "The complete Zoom workflow is ready for continued mock-first validation without live Zoom or AI calls."
    ),
    zoomMeetingListPermission: permissionComponent(scopes, ZOOM_MEETING_LIST_PERMISSION, "meeting discovery"),
    zoomMeetingDetailPermission: permissionComponent(scopes, ZOOM_MEETING_DETAIL_PERMISSION, "meeting detail normalization"),
    zoomRecordingFilesPermission: permissionComponent(scopes, ZOOM_RECORDING_FILES_PERMISSION, "recording metadata retrieval"),
    zoomTranscriptPermission: permissionComponent(scopes, ZOOM_TRANSCRIPT_PERMISSION, "transcript retrieval"),
    zoomCredentialReadiness: component(
      credentialsAvailable ? "configured" : "credential_unavailable",
      credentialsAvailable
        ? "Zoom client configuration is present; mock validation did not access or use live credentials."
        : "Zoom client credentials are unavailable or placeholders; mock validation does not access credentials."
    ),
    zoomProviderValidation: component("provider_unvalidated", "Zoom API behavior, account policy, transcript eligibility, and live download handling have not been validated."),
    zoomMigrationDependency: component("migration_dependency", "The reviewed tenant-isolation migration artifact remains NOT EXECUTED."),
    zoomProductionReadiness: component("production_blocked", "Production readiness is blocked pending consent, provider, migration, staging, and release gates.")
  };
}

/** Provider-neutral Zoom status payload for integration surfaces. */
export function getZoomIntegrationStatus(env: Record<string, string | undefined> = process.env) {
  const health = getZoomHealth(env);
  return {
    provider: "Zoom",
    status: health.zoomIntegration.status,
    readiness: {
      meetingDiscovery: health.zoomMeetingDiscovery,
      meetingDetailNormalization: health.zoomMeetingDetailNormalization,
      recordingMetadataRetrieval: health.zoomRecordingMetadataRetrieval,
      transcriptRetrieval: health.zoomTranscriptRetrieval,
      sourceRecordPersistence: health.zoomSourceRecordPersistence,
      advisoryExtraction: health.zoomAdvisoryExtraction
    },
    permissions: {
      meetingList: health.zoomMeetingListPermission,
      meetingDetail: health.zoomMeetingDetailPermission,
      recordingFiles: health.zoomRecordingFilesPermission,
      transcript: health.zoomTranscriptPermission,
      writePermissions: "none",
      adminOrMasterScopes: "none"
    },
    credentials: health.zoomCredentialReadiness,
    downloadSecurity: health.zoomDownloadSecurity,
    liveConsent: { status: "provider_unvalidated" as const, message: "No live Zoom consent has been completed." },
    liveValidation: health.zoomProviderValidation,
    migration: health.zoomMigrationDependency,
    production: health.zoomProductionReadiness,
    mockValidation: health.zoomMockValidation,
    automaticTaskCreation: false,
    externalMutation: false
  };
}
