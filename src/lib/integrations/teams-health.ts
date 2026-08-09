import type { HealthComponent } from "@/lib/health";

export interface TeamsHealthSnapshot {
  teamsIntegration: HealthComponent;
  teamsContracts: HealthComponent;
  teamsMeetingDiscovery: HealthComponent;
  teamsTranscriptRetrieval: HealthComponent;
  teamsSourceRecordPersistence: HealthComponent;
  teamsAdvisoryExtraction: HealthComponent;
  teamsMockValidation: HealthComponent;
  teamsCalendarsReadPermission: HealthComponent;
  teamsOnlineMeetingsReadPermission: HealthComponent;
  teamsTranscriptPermission: HealthComponent;
  teamsTranscriptTenantPolicy: HealthComponent;
  teamsCredentialReadiness: HealthComponent;
  teamsProviderValidation: HealthComponent;
  teamsMigrationDependency: HealthComponent;
  teamsProductionReadiness: HealthComponent;
}

function component(status: HealthComponent["status"], message: string): HealthComponent {
  return { status, message };
}

function scopesFromEnv(env: Record<string, string | undefined>) {
  return new Set((env.MICROSOFT_SCOPES ?? "").split(/[\s,]+/).filter(Boolean));
}

function configured(value: string | undefined) {
  return Boolean(value?.trim() && !value.includes("replace_with"));
}

/** Safe Teams readiness diagnostics; this function never contacts Microsoft Graph. */
export function getTeamsHealth(env: Record<string, string | undefined> = process.env): TeamsHealthSnapshot {
  const scopes = scopesFromEnv(env);
  const credentialsAvailable = ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT_ID"]
    .every((key) => configured(env[key]));

  return {
    teamsIntegration: component(
      "mock_ready",
      "Teams meeting, transcript, Source Record, and advisory extraction capabilities are implemented and mock validated; live validation is pending."
    ),
    teamsContracts: component("mock_ready", "Provider-neutral Teams contracts and bounded fixtures are implemented and mock validated."),
    teamsMeetingDiscovery: component("mock_ready", "Bounded read-only Teams meeting discovery is implemented and mock validated."),
    teamsTranscriptRetrieval: component(
      "mock_ready",
      "Bounded transcript metadata/content normalization is mock validated; live Graph access remains unvalidated."
    ),
    teamsSourceRecordPersistence: component(
      "migration_dependency",
      "Teams Source Record persistence is mock validated; production tenant-isolation migration remains a separate unexecuted dependency."
    ),
    teamsAdvisoryExtraction: component(
      "mock_ready",
      "Teams advisory action extraction is mock validated, in-memory only, and requires human review."
    ),
    teamsMockValidation: component(
      "ready_for_mock_validation",
      "The complete Teams workflow is ready for continued mock-first validation without live provider calls."
    ),
    teamsCalendarsReadPermission: component(
      scopes.has("Calendars.Read") ? "configured" : "scope_required",
      scopes.has("Calendars.Read")
        ? "Calendars.Read is already supported for bounded meeting discovery."
        : "Calendars.Read is required for bounded meeting discovery."
    ),
    teamsOnlineMeetingsReadPermission: component(
      scopes.has("OnlineMeetings.Read") ? "configured" : "scope_required",
      scopes.has("OnlineMeetings.Read")
        ? "OnlineMeetings.Read is present; live consent and provider validation remain separate gates."
        : "OnlineMeetings.Read is documented for future live use and is not currently consented."
    ),
    teamsTranscriptPermission: component(
      scopes.has("OnlineMeetingTranscript.Read.All") ? "configured" : "scope_required",
      scopes.has("OnlineMeetingTranscript.Read.All")
        ? "Transcript permission is present; tenant policy and live eligibility remain unvalidated."
        : "OnlineMeetingTranscript.Read.All is documented for future live use and is not currently consented."
    ),
    teamsTranscriptTenantPolicy: component(
      "tenant_policy_required",
      "Permission alone does not guarantee transcript availability; tenant policy, eligibility, expiration, and speaker attribution require live validation."
    ),
    teamsCredentialReadiness: component(
      credentialsAvailable ? "configured" : "credential_unavailable",
      credentialsAvailable
        ? "Microsoft credential configuration is present; no live Teams credential was accessed by mock validation."
        : "Live Teams credential access is unavailable or not approved; mock validation does not access credentials."
    ),
    teamsProviderValidation: component(
      "provider_unvalidated",
      "Microsoft Graph and Teams tenant behavior have not been live validated."
    ),
    teamsMigrationDependency: component(
      "migration_dependency",
      "The reviewed tenant-isolation migration artifact remains NOT EXECUTED."
    ),
    teamsProductionReadiness: component(
      "production_blocked",
      "Production readiness is blocked pending consent, tenant-policy, provider, migration, staging, and release gates."
    )
  };
}

/** Provider-neutral integration status payload used by the existing Microsoft status route and UI. */
export function getTeamsIntegrationStatus(env: Record<string, string | undefined> = process.env) {
  const health = getTeamsHealth(env);
  return {
    provider: "Microsoft Teams",
    status: health.teamsIntegration.status,
    readiness: {
      contracts: health.teamsContracts,
      meetingDiscovery: health.teamsMeetingDiscovery,
      transcriptRetrieval: health.teamsTranscriptRetrieval,
      sourceRecordPersistence: health.teamsSourceRecordPersistence,
      advisoryExtraction: health.teamsAdvisoryExtraction
    },
    permissions: {
      calendarsRead: health.teamsCalendarsReadPermission,
      onlineMeetingsRead: health.teamsOnlineMeetingsReadPermission,
      transcriptReadAll: health.teamsTranscriptPermission,
      writePermissions: "none"
    },
    tenantTranscriptPolicy: health.teamsTranscriptTenantPolicy,
    liveValidation: health.teamsProviderValidation,
    migration: health.teamsMigrationDependency,
    production: health.teamsProductionReadiness,
    mockValidation: health.teamsMockValidation,
    automaticTaskCreation: false,
    externalMutation: false
  };
}
