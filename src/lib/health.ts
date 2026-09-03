import packageJson from "../../package.json";
import { getAIGatewayHealth } from "@/domains/ai";
import { getAuditFrameworkHealth } from "@/domains/audit";
import {
  getConfidenceExplainabilityHealth,
  getTaskCandidateExtractionHealth,
  getTaskDeduplicationHealth
} from "@/domains/tasks";
import { operationalMetricsCatalog } from "@/domains/observability";
import { validateMicrosoftTokenEncryptionKey } from "@/lib/credentials/encryption-service";
import { getMicrosoftGraphClientHealth } from "@/lib/integrations/microsoft-graph-client";
import { validateMicrosoftOAuthEnv } from "@/lib/integrations/microsoft-graph";
import { getOutlookEmailRetrievalHealth } from "@/lib/integrations/outlook-email-retrieval";
import { getOutlookCalendarRetrievalHealth } from "@/lib/integrations/outlook-calendar-retrieval";
import { getSourceRecordPersistenceHealth } from "@/lib/source-records/source-record-service";
import { getTeamsHealth } from "@/lib/integrations/teams-health";
import { getZoomHealth } from "@/lib/integrations/zoom-health";
import { getTwilioHealth } from "@/lib/integrations/twilio-health";

export type ConfigurationStatus =
  | "configured"
  | "missing"
  | "placeholder"
  | "mock"
  | "mocked"
  | "healthy"
  | "unavailable"
  | "mock_ready"
  | "scope_required"
  | "tenant_policy_required"
  | "credential_unavailable"
  | "provider_unvalidated"
  | "download_security_ready"
  | "migration_dependency"
  | "production_blocked"
  | "ready_for_mock_validation";
export type OverallHealthStatus = "healthy" | "degraded";

export interface HealthComponent {
  status: ConfigurationStatus;
  message: string;
}

export interface HealthSnapshot {
  appName: "PharmDIQ";
  appVersion: string;
  environment: string;
  timestamp: string;
  nodeVersion: string;
  microsoftGraph: HealthComponent;
  database: HealthComponent;
  openAI: HealthComponent;
  credentialStorage: HealthComponent;
  encryption: HealthComponent;
  tokenRepository: HealthComponent;
  microsoftGraphClient: HealthComponent;
  retryPolicy: HealthComponent;
  paginationHelper: HealthComponent;
  tokenRefresh: HealthComponent;
  outlookEmailRetrieval: HealthComponent;
  retrievalMode: HealthComponent;
  liveMailboxAccess: HealthComponent;
  outlookCalendarRetrieval: HealthComponent;
  calendarRetrievalMode: HealthComponent;
  calendarReadScope: HealthComponent;
  liveCalendarAccess: HealthComponent;
  calendarLiveValidation: HealthComponent;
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
  twilioIntegration: HealthComponent;
  twilioContracts: HealthComponent;
  twilioMessageRetrieval: HealthComponent;
  twilioCallRetrieval: HealthComponent;
  twilioWebhookSignatureValidation: HealthComponent;
  twilioWebhookReplayProtection: HealthComponent;
  twilioWebhookIngress: HealthComponent;
  twilioSourceRecordPersistence: HealthComponent;
  twilioAdvisoryExtraction: HealthComponent;
  twilioMockValidation: HealthComponent;
  twilioReadPermissions: HealthComponent;
  twilioOutboundBlocked: HealthComponent;
  twilioCredentialReadiness: HealthComponent;
  twilioWebhookUrlConfiguration: HealthComponent;
  twilioProviderValidation: HealthComponent;
  twilioMigrationDependency: HealthComponent;
  twilioProductionReadiness: HealthComponent;
  sourceRecordRepository: HealthComponent;
  sourceRecordPersistence: HealthComponent;
  duplicateDetection: HealthComponent;
  aiGateway: HealthComponent;
  mockAIProvider: HealthComponent;
  providerRegistry: HealthComponent;
  aiConfiguration: HealthComponent;
  taskCandidateExtractor: HealthComponent;
  taskExtractionPromptBuilder: HealthComponent;
  taskCandidateValidator: HealthComponent;
  confidenceEngine: HealthComponent;
  explainabilityEngine: HealthComponent;
  businessRuleValidator: HealthComponent;
  aiDecisionTrace: HealthComponent;
  taskDeduplicationEngine: HealthComponent;
  similarityEngine: HealthComponent;
  batchDeduplication: HealthComponent;
  humanReviewRules: HealthComponent;
  auditFramework: HealthComponent;
  auditBuilder: HealthComponent;
  auditValidator: HealthComponent;
  auditService: HealthComponent;
  auditReadiness: HealthComponent;
  integrationTestReadiness: HealthComponent;
  integrationFixtures: HealthComponent;
  domainIntegrationCoverage: HealthComponent;
  securityBoundaryCoverage: HealthComponent;
  endToEndWorkflowTesting: HealthComponent;
  workflowTraceability: HealthComponent;
  advisoryPipelineSafety: HealthComponent;
  humanReviewRouting: HealthComponent;
  externalMutationProtection: HealthComponent;
  structuredLogging: HealthComponent;
  redactionUtility: HealthComponent;
  metricsCatalog: HealthComponent;
  traceContext: HealthComponent;
  operationsRunbooks: HealthComponent;
  incidentResponseReadiness: HealthComponent;
  observabilityReadiness: HealthComponent;
  scheduler: HealthComponent;
  buildMetadata: {
    packageVersion: string;
    commit: ConfigurationStatus;
    branch: ConfigurationStatus;
  };
  overallHealth: OverallHealthStatus;
}

const placeholderPatterns = ["replace_with", "your_", "your-", "example", "user:password", "localhost:5432/pharmdiq"];

export function getConfigurationStatus(value: string | undefined): ConfigurationStatus {
  if (!value?.trim()) return "missing";

  const normalized = value.toLowerCase();
  return placeholderPatterns.some((pattern) => normalized.includes(pattern)) ? "placeholder" : "configured";
}

function component(status: ConfigurationStatus, message: string): HealthComponent {
  return { status, message };
}

function summarizeMicrosoftGraph(env: Record<string, string | undefined>): HealthComponent {
  const validation = validateMicrosoftOAuthEnv(env);
  const requiredStatuses = [
    env.MICROSOFT_CLIENT_ID,
    env.MICROSOFT_CLIENT_SECRET,
    env.MICROSOFT_TENANT_ID,
    env.MICROSOFT_REDIRECT_URI,
    env.MICROSOFT_SCOPES
  ].map(getConfigurationStatus);

  if (requiredStatuses.includes("placeholder")) {
    return component("placeholder", "Microsoft Graph uses placeholder configuration values.");
  }

  if (!validation.ok) {
    return component("missing", "Microsoft Graph read-only OAuth configuration is incomplete.");
  }

  return component("configured", "Microsoft Graph read-only OAuth configuration is present.");
}

function summarizeCredentialStorage(env: Record<string, string | undefined>): HealthComponent {
  const databaseStatus = getConfigurationStatus(env.DATABASE_URL);
  const encryptionStatus = validateMicrosoftTokenEncryptionKey(env).status;

  if (databaseStatus === "missing" || encryptionStatus === "missing") {
    return component("missing", "Credential storage prerequisites are incomplete.");
  }

  if (databaseStatus === "placeholder" || encryptionStatus === "weak") {
    return component("placeholder", "Credential storage is not ready for live credentials.");
  }

  return component("configured", "Credential storage prerequisites are configured.");
}

function summarizeEncryption(env: Record<string, string | undefined>): HealthComponent {
  const validation = validateMicrosoftTokenEncryptionKey(env);

  if (validation.status === "configured") {
    return component("configured", "Microsoft token encryption key is configured.");
  }

  if (validation.status === "weak") {
    return component("placeholder", "Microsoft token encryption key is weak or uses a placeholder.");
  }

  return component("missing", "Microsoft token encryption key is missing.");
}

function summarizeTokenRepository(env: Record<string, string | undefined>): HealthComponent {
  const credentialStorage = summarizeCredentialStorage(env);

  if (credentialStorage.status === "configured") {
    return component("configured", "Provider-agnostic credential repository is available.");
  }

  return component("placeholder", "Credential repository falls back to non-persistent placeholder behavior.");
}

/** Returns safe health components for mock-first integration testing readiness. */
export function getIntegrationTestingHealth() {
  return {
    integrationTestReadiness: component(
      "healthy",
      "Mock-first integration tests verify Phase 2 domain boundaries without live providers or persistence side effects."
    ),
    integrationFixtures: component(
      "configured",
      "Deterministic integration fixtures are available for source records, task candidates, AI responses, deduplication, and audit events."
    ),
    domainIntegrationCoverage: component(
      "configured",
      "Source Record, AI, Task Intelligence, Deduplication, Audit, and Health boundaries have integration coverage."
    ),
    securityBoundaryCoverage: component(
      "configured",
      "Security boundary tests verify secret redaction, rejection, and safe health output."
    )
  };
}

/** Returns safe health components for mock-first end-to-end workflow validation readiness. */
export function getEndToEndWorkflowTestingHealth() {
  return {
    endToEndWorkflowTesting: component(
      "healthy",
      "End to End Workflow Testing validates the advisory executive intelligence workflow with mock-only dependencies."
    ),
    workflowTraceability: component(
      "configured",
      "Workflow traceability preserves request IDs, correlation IDs, source record IDs, task candidate IDs, and audit event IDs."
    ),
    advisoryPipelineSafety: component(
      "healthy",
      "Advisory pipeline safety verifies final workflow results remain advisory and do not create Tasks."
    ),
    humanReviewRouting: component(
      "configured",
      "Human review routing is validated for duplicate, update, related, low-confidence, and high-risk advisory outcomes."
    ),
    externalMutationProtection: component(
      "healthy",
      "External mutation protection verifies Outlook, Microsoft Graph, calendars, email, live AI providers, and production credentials are not used."
    )
  };
}

/** Returns safe health components for observability and operations readiness. */
export function getObservabilityOperationsHealth() {
  return {
    structuredLogging: component(
      "healthy",
      "Structured logging contract is available with safe operational fields and no backend dependency."
    ),
    redactionUtility: component(
      "healthy",
      "Reusable redaction utility protects tokens, secrets, database URLs, mailbox bodies, and raw provider payloads."
    ),
    metricsCatalog: component(
      operationalMetricsCatalog.length > 0 ? "configured" : "unavailable",
      "Operational metrics catalog is documented in code and does not connect to a vendor backend."
    ),
    traceContext: component(
      "configured",
      "Trace context conventions connect request IDs, correlation IDs, workflow IDs, source records, task candidates, and audit events."
    ),
    operationsRunbooks: component(
      "configured",
      "Operations runbook documentation is available for local validation, CI triage, health review, and escalation placeholders."
    ),
    incidentResponseReadiness: component(
      "placeholder",
      "Incident response plan is drafted but not validated in staging or production."
    ),
    observabilityReadiness: component(
      "configured",
      "Observability foundation is ready for controlled staging planning; production monitoring remains future work."
    )
  };
}

export function getHealthSnapshot(
  env: Record<string, string | undefined> = process.env,
  now: Date = new Date()
): HealthSnapshot {
  const microsoftGraph = summarizeMicrosoftGraph(env);
  const database = component(
    getConfigurationStatus(env.DATABASE_URL),
    "Database connectivity is represented by configuration status only."
  );
  const openAI = component(getConfigurationStatus(env.OPENAI_API_KEY), "OpenAI configuration status only.");
  const credentialStorage = summarizeCredentialStorage(env);
  const encryption = summarizeEncryption(env);
  const tokenRepository = summarizeTokenRepository(env);
  const graphClientHealth = getMicrosoftGraphClientHealth();
  const outlookEmailHealth = getOutlookEmailRetrievalHealth(env);
  const outlookCalendarHealth = getOutlookCalendarRetrievalHealth(env);
  const teamsHealth = getTeamsHealth(env);
  const zoomHealth = getZoomHealth(env);
  const twilioHealth = getTwilioHealth(env);
  const sourceRecordHealth = getSourceRecordPersistenceHealth(env);
  const aiGatewayHealth = getAIGatewayHealth(env);
  const taskCandidateHealth = getTaskCandidateExtractionHealth();
  const confidenceHealth = getConfidenceExplainabilityHealth();
  const deduplicationHealth = getTaskDeduplicationHealth();
  const auditHealth = getAuditFrameworkHealth();
  const integrationTestingHealth = getIntegrationTestingHealth();
  const e2eWorkflowHealth = getEndToEndWorkflowTestingHealth();
  const observabilityHealth = getObservabilityOperationsHealth();
  const scheduler = component("placeholder", "Scheduler status is a placeholder until production cron is configured.");
  const buildMetadata = {
    packageVersion: packageJson.version,
    commit: getConfigurationStatus(env.VERCEL_GIT_COMMIT_SHA ?? env.GIT_COMMIT_SHA),
    branch: getConfigurationStatus(env.VERCEL_GIT_COMMIT_REF ?? env.GIT_BRANCH)
  };

  const statuses = [
    microsoftGraph,
    database,
    openAI,
    credentialStorage,
    encryption,
    tokenRepository,
    graphClientHealth.graphClient,
    graphClientHealth.retryPolicy,
    graphClientHealth.paginationHelper,
    graphClientHealth.tokenRefresh,
    outlookEmailHealth.outlookEmailRetrieval,
    outlookEmailHealth.retrievalMode,
    outlookEmailHealth.liveMailboxAccess,
    outlookCalendarHealth.outlookCalendarRetrieval,
    outlookCalendarHealth.calendarRetrievalMode,
    outlookCalendarHealth.calendarReadScope,
    outlookCalendarHealth.liveCalendarAccess,
    outlookCalendarHealth.calendarLiveValidation,
    teamsHealth.teamsIntegration,
    teamsHealth.teamsContracts,
    teamsHealth.teamsMeetingDiscovery,
    teamsHealth.teamsTranscriptRetrieval,
    teamsHealth.teamsSourceRecordPersistence,
    teamsHealth.teamsAdvisoryExtraction,
    teamsHealth.teamsMockValidation,
    teamsHealth.teamsCalendarsReadPermission,
    teamsHealth.teamsOnlineMeetingsReadPermission,
    teamsHealth.teamsTranscriptPermission,
    teamsHealth.teamsTranscriptTenantPolicy,
    teamsHealth.teamsCredentialReadiness,
    teamsHealth.teamsProviderValidation,
    teamsHealth.teamsMigrationDependency,
    teamsHealth.teamsProductionReadiness,
    zoomHealth.zoomIntegration,
    zoomHealth.zoomContracts,
    zoomHealth.zoomMeetingDiscovery,
    zoomHealth.zoomMeetingDetailNormalization,
    zoomHealth.zoomRecordingMetadataRetrieval,
    zoomHealth.zoomTranscriptRetrieval,
    zoomHealth.zoomDownloadSecurity,
    zoomHealth.zoomSourceRecordPersistence,
    zoomHealth.zoomAdvisoryExtraction,
    zoomHealth.zoomMockValidation,
    zoomHealth.zoomMeetingListPermission,
    zoomHealth.zoomMeetingDetailPermission,
    zoomHealth.zoomRecordingFilesPermission,
    zoomHealth.zoomTranscriptPermission,
    zoomHealth.zoomCredentialReadiness,
    zoomHealth.zoomProviderValidation,
    zoomHealth.zoomMigrationDependency,
    zoomHealth.zoomProductionReadiness,
    twilioHealth.twilioIntegration,
    twilioHealth.twilioContracts,
    twilioHealth.twilioMessageRetrieval,
    twilioHealth.twilioCallRetrieval,
    twilioHealth.twilioWebhookSignatureValidation,
    twilioHealth.twilioWebhookReplayProtection,
    twilioHealth.twilioWebhookIngress,
    twilioHealth.twilioSourceRecordPersistence,
    twilioHealth.twilioAdvisoryExtraction,
    twilioHealth.twilioMockValidation,
    twilioHealth.twilioReadPermissions,
    twilioHealth.twilioOutboundBlocked,
    twilioHealth.twilioCredentialReadiness,
    twilioHealth.twilioWebhookUrlConfiguration,
    twilioHealth.twilioProviderValidation,
    twilioHealth.twilioMigrationDependency,
    twilioHealth.twilioProductionReadiness,
    sourceRecordHealth.sourceRecordRepository,
    sourceRecordHealth.sourceRecordPersistence,
    sourceRecordHealth.duplicateDetection,
    aiGatewayHealth.aiGateway,
    aiGatewayHealth.mockAIProvider,
    aiGatewayHealth.providerRegistry,
    aiGatewayHealth.aiConfiguration,
    taskCandidateHealth.taskCandidateExtractor,
    taskCandidateHealth.taskExtractionPromptBuilder,
    taskCandidateHealth.taskCandidateValidator,
    confidenceHealth.confidenceEngine,
    confidenceHealth.explainabilityEngine,
    confidenceHealth.businessRuleValidator,
    confidenceHealth.aiDecisionTrace,
    deduplicationHealth.taskDeduplicationEngine,
    deduplicationHealth.similarityEngine,
    deduplicationHealth.batchDeduplication,
    deduplicationHealth.humanReviewRules,
    auditHealth.auditFramework,
    auditHealth.auditBuilder,
    auditHealth.auditValidator,
    auditHealth.auditService,
    auditHealth.auditReadiness,
    integrationTestingHealth.integrationTestReadiness,
    integrationTestingHealth.integrationFixtures,
    integrationTestingHealth.domainIntegrationCoverage,
    integrationTestingHealth.securityBoundaryCoverage,
    e2eWorkflowHealth.endToEndWorkflowTesting,
    e2eWorkflowHealth.workflowTraceability,
    e2eWorkflowHealth.advisoryPipelineSafety,
    e2eWorkflowHealth.humanReviewRouting,
    e2eWorkflowHealth.externalMutationProtection,
    observabilityHealth.structuredLogging,
    observabilityHealth.redactionUtility,
    observabilityHealth.metricsCatalog,
    observabilityHealth.traceContext,
    observabilityHealth.operationsRunbooks,
    observabilityHealth.incidentResponseReadiness,
    observabilityHealth.observabilityReadiness,
    scheduler
  ];
  const overallHealth: OverallHealthStatus = statuses.every((item) => item.status === "configured")
    ? "healthy"
    : "degraded";

  return {
    appName: "PharmDIQ",
    appVersion: packageJson.version,
    environment: env.NODE_ENV ?? "development",
    timestamp: now.toISOString(),
    nodeVersion: process.version,
    microsoftGraph,
    database,
    openAI,
    credentialStorage,
    encryption,
    tokenRepository,
    microsoftGraphClient: graphClientHealth.graphClient,
    retryPolicy: graphClientHealth.retryPolicy,
    paginationHelper: graphClientHealth.paginationHelper,
    tokenRefresh: graphClientHealth.tokenRefresh,
    outlookEmailRetrieval: outlookEmailHealth.outlookEmailRetrieval,
    retrievalMode: outlookEmailHealth.retrievalMode,
    liveMailboxAccess: outlookEmailHealth.liveMailboxAccess,
    outlookCalendarRetrieval: outlookCalendarHealth.outlookCalendarRetrieval,
    calendarRetrievalMode: outlookCalendarHealth.calendarRetrievalMode,
    calendarReadScope: outlookCalendarHealth.calendarReadScope,
    liveCalendarAccess: outlookCalendarHealth.liveCalendarAccess,
    calendarLiveValidation: outlookCalendarHealth.calendarLiveValidation,
    teamsIntegration: teamsHealth.teamsIntegration,
    teamsContracts: teamsHealth.teamsContracts,
    teamsMeetingDiscovery: teamsHealth.teamsMeetingDiscovery,
    teamsTranscriptRetrieval: teamsHealth.teamsTranscriptRetrieval,
    teamsSourceRecordPersistence: teamsHealth.teamsSourceRecordPersistence,
    teamsAdvisoryExtraction: teamsHealth.teamsAdvisoryExtraction,
    teamsMockValidation: teamsHealth.teamsMockValidation,
    teamsCalendarsReadPermission: teamsHealth.teamsCalendarsReadPermission,
    teamsOnlineMeetingsReadPermission: teamsHealth.teamsOnlineMeetingsReadPermission,
    teamsTranscriptPermission: teamsHealth.teamsTranscriptPermission,
    teamsTranscriptTenantPolicy: teamsHealth.teamsTranscriptTenantPolicy,
    teamsCredentialReadiness: teamsHealth.teamsCredentialReadiness,
    teamsProviderValidation: teamsHealth.teamsProviderValidation,
    teamsMigrationDependency: teamsHealth.teamsMigrationDependency,
    teamsProductionReadiness: teamsHealth.teamsProductionReadiness,
    zoomIntegration: zoomHealth.zoomIntegration,
    zoomContracts: zoomHealth.zoomContracts,
    zoomMeetingDiscovery: zoomHealth.zoomMeetingDiscovery,
    zoomMeetingDetailNormalization: zoomHealth.zoomMeetingDetailNormalization,
    zoomRecordingMetadataRetrieval: zoomHealth.zoomRecordingMetadataRetrieval,
    zoomTranscriptRetrieval: zoomHealth.zoomTranscriptRetrieval,
    zoomDownloadSecurity: zoomHealth.zoomDownloadSecurity,
    zoomSourceRecordPersistence: zoomHealth.zoomSourceRecordPersistence,
    zoomAdvisoryExtraction: zoomHealth.zoomAdvisoryExtraction,
    zoomMockValidation: zoomHealth.zoomMockValidation,
    zoomMeetingListPermission: zoomHealth.zoomMeetingListPermission,
    zoomMeetingDetailPermission: zoomHealth.zoomMeetingDetailPermission,
    zoomRecordingFilesPermission: zoomHealth.zoomRecordingFilesPermission,
    zoomTranscriptPermission: zoomHealth.zoomTranscriptPermission,
    zoomCredentialReadiness: zoomHealth.zoomCredentialReadiness,
    zoomProviderValidation: zoomHealth.zoomProviderValidation,
    zoomMigrationDependency: zoomHealth.zoomMigrationDependency,
    zoomProductionReadiness: zoomHealth.zoomProductionReadiness,
    twilioIntegration: twilioHealth.twilioIntegration,
    twilioContracts: twilioHealth.twilioContracts,
    twilioMessageRetrieval: twilioHealth.twilioMessageRetrieval,
    twilioCallRetrieval: twilioHealth.twilioCallRetrieval,
    twilioWebhookSignatureValidation: twilioHealth.twilioWebhookSignatureValidation,
    twilioWebhookReplayProtection: twilioHealth.twilioWebhookReplayProtection,
    twilioWebhookIngress: twilioHealth.twilioWebhookIngress,
    twilioSourceRecordPersistence: twilioHealth.twilioSourceRecordPersistence,
    twilioAdvisoryExtraction: twilioHealth.twilioAdvisoryExtraction,
    twilioMockValidation: twilioHealth.twilioMockValidation,
    twilioReadPermissions: twilioHealth.twilioReadPermissions,
    twilioOutboundBlocked: twilioHealth.twilioOutboundBlocked,
    twilioCredentialReadiness: twilioHealth.twilioCredentialReadiness,
    twilioWebhookUrlConfiguration: twilioHealth.twilioWebhookUrlConfiguration,
    twilioProviderValidation: twilioHealth.twilioProviderValidation,
    twilioMigrationDependency: twilioHealth.twilioMigrationDependency,
    twilioProductionReadiness: twilioHealth.twilioProductionReadiness,
    sourceRecordRepository: sourceRecordHealth.sourceRecordRepository,
    sourceRecordPersistence: sourceRecordHealth.sourceRecordPersistence,
    duplicateDetection: sourceRecordHealth.duplicateDetection,
    aiGateway: aiGatewayHealth.aiGateway,
    mockAIProvider: aiGatewayHealth.mockAIProvider,
    providerRegistry: aiGatewayHealth.providerRegistry,
    aiConfiguration: aiGatewayHealth.aiConfiguration,
    taskCandidateExtractor: taskCandidateHealth.taskCandidateExtractor,
    taskExtractionPromptBuilder: taskCandidateHealth.taskExtractionPromptBuilder,
    taskCandidateValidator: taskCandidateHealth.taskCandidateValidator,
    confidenceEngine: confidenceHealth.confidenceEngine,
    explainabilityEngine: confidenceHealth.explainabilityEngine,
    businessRuleValidator: confidenceHealth.businessRuleValidator,
    aiDecisionTrace: confidenceHealth.aiDecisionTrace,
    taskDeduplicationEngine: deduplicationHealth.taskDeduplicationEngine,
    similarityEngine: deduplicationHealth.similarityEngine,
    batchDeduplication: deduplicationHealth.batchDeduplication,
    humanReviewRules: deduplicationHealth.humanReviewRules,
    auditFramework: auditHealth.auditFramework,
    auditBuilder: auditHealth.auditBuilder,
    auditValidator: auditHealth.auditValidator,
    auditService: auditHealth.auditService,
    auditReadiness: auditHealth.auditReadiness,
    integrationTestReadiness: integrationTestingHealth.integrationTestReadiness,
    integrationFixtures: integrationTestingHealth.integrationFixtures,
    domainIntegrationCoverage: integrationTestingHealth.domainIntegrationCoverage,
    securityBoundaryCoverage: integrationTestingHealth.securityBoundaryCoverage,
    endToEndWorkflowTesting: e2eWorkflowHealth.endToEndWorkflowTesting,
    workflowTraceability: e2eWorkflowHealth.workflowTraceability,
    advisoryPipelineSafety: e2eWorkflowHealth.advisoryPipelineSafety,
    humanReviewRouting: e2eWorkflowHealth.humanReviewRouting,
    externalMutationProtection: e2eWorkflowHealth.externalMutationProtection,
    structuredLogging: observabilityHealth.structuredLogging,
    redactionUtility: observabilityHealth.redactionUtility,
    metricsCatalog: observabilityHealth.metricsCatalog,
    traceContext: observabilityHealth.traceContext,
    operationsRunbooks: observabilityHealth.operationsRunbooks,
    incidentResponseReadiness: observabilityHealth.incidentResponseReadiness,
    observabilityReadiness: observabilityHealth.observabilityReadiness,
    scheduler,
    buildMetadata,
    overallHealth
  };
}
