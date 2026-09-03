import {
  Activity,
  BrainCircuit,
  Database,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  Repeat2,
  ServerCog,
  ShieldCheck,
  TimerReset
} from "lucide-react";
import { getHealthSnapshot, type ConfigurationStatus, type HealthComponent } from "@/lib/health";

export const dynamic = "force-dynamic";

const statusLabels: Record<ConfigurationStatus, string> = {
  configured: "Configured",
  missing: "Missing",
  placeholder: "Placeholder",
  mock: "Mock",
  mocked: "Mocked",
  healthy: "Healthy",
  unavailable: "Unavailable",
  mock_ready: "Mock Ready",
  scope_required: "Scope Required",
  tenant_policy_required: "Tenant Policy Required",
  credential_unavailable: "Credential Unavailable",
  provider_unvalidated: "Provider Unvalidated",
  download_security_ready: "Download Security Ready",
  migration_dependency: "Migration Dependency",
  production_blocked: "Production Blocked",
  ready_for_mock_validation: "Ready for Mock Validation"
};

const statusClassNames: Record<ConfigurationStatus, string> = {
  configured: "badge status-completed",
  missing: "badge status-overdue",
  placeholder: "badge status-scheduled",
  mock: "badge status-scheduled",
  mocked: "badge status-scheduled",
  healthy: "badge status-completed",
  unavailable: "badge status-overdue",
  mock_ready: "badge status-scheduled",
  scope_required: "badge status-scheduled",
  tenant_policy_required: "badge status-scheduled",
  credential_unavailable: "badge status-overdue",
  provider_unvalidated: "badge status-scheduled",
  download_security_ready: "badge status-completed",
  migration_dependency: "badge status-scheduled",
  production_blocked: "badge status-overdue",
  ready_for_mock_validation: "badge status-scheduled"
};

const componentIcons = {
  microsoftGraph: ShieldCheck,
  database: Database,
  openAI: Activity,
  credentialStorage: KeyRound,
  encryption: LockKeyhole,
  tokenRepository: KeyRound,
  microsoftGraphClient: ShieldCheck,
  retryPolicy: Repeat2,
  paginationHelper: ServerCog,
  tokenRefresh: RefreshCw,
  outlookEmailRetrieval: Activity,
  retrievalMode: Repeat2,
  liveMailboxAccess: ShieldCheck,
  outlookCalendarRetrieval: Activity,
  calendarRetrievalMode: Repeat2,
  calendarReadScope: ShieldCheck,
  liveCalendarAccess: KeyRound,
  calendarLiveValidation: ShieldCheck,
  sourceRecordRepository: Database,
  sourceRecordPersistence: ServerCog,
  duplicateDetection: Repeat2,
  aiGateway: BrainCircuit,
  mockAIProvider: BrainCircuit,
  providerRegistry: ServerCog,
  aiConfiguration: KeyRound,
  taskCandidateExtractor: BrainCircuit,
  taskExtractionPromptBuilder: ServerCog,
  taskCandidateValidator: ShieldCheck,
  confidenceEngine: ShieldCheck,
  explainabilityEngine: BrainCircuit,
  businessRuleValidator: ShieldCheck,
  aiDecisionTrace: ServerCog,
  taskDeduplicationEngine: Repeat2,
  similarityEngine: BrainCircuit,
  batchDeduplication: ServerCog,
  humanReviewRules: ShieldCheck,
  auditFramework: ShieldCheck,
  auditBuilder: ServerCog,
  auditValidator: ShieldCheck,
  auditService: Database,
  auditReadiness: Activity,
  integrationTestReadiness: ShieldCheck,
  integrationFixtures: ServerCog,
  domainIntegrationCoverage: Repeat2,
  securityBoundaryCoverage: LockKeyhole,
  endToEndWorkflowTesting: ShieldCheck,
  workflowTraceability: Repeat2,
  advisoryPipelineSafety: ShieldCheck,
  humanReviewRouting: ServerCog,
  externalMutationProtection: LockKeyhole,
  structuredLogging: ServerCog,
  redactionUtility: LockKeyhole,
  metricsCatalog: Activity,
  traceContext: Repeat2,
  operationsRunbooks: ServerCog,
  incidentResponseReadiness: ShieldCheck,
  observabilityReadiness: Activity,
  scheduler: TimerReset,
  teamsIntegration: ShieldCheck,
  teamsContracts: ServerCog,
  teamsMeetingDiscovery: Activity,
  teamsTranscriptRetrieval: Activity,
  teamsSourceRecordPersistence: Database,
  teamsAdvisoryExtraction: BrainCircuit,
  teamsMockValidation: ShieldCheck,
  teamsCalendarsReadPermission: ShieldCheck,
  teamsOnlineMeetingsReadPermission: ShieldCheck,
  teamsTranscriptPermission: ShieldCheck,
  teamsTranscriptTenantPolicy: ShieldCheck,
  teamsCredentialReadiness: KeyRound,
  teamsProviderValidation: ShieldCheck,
  teamsMigrationDependency: Database,
  teamsProductionReadiness: ShieldCheck,
  zoomIntegration: ShieldCheck,
  zoomContracts: ServerCog,
  zoomMeetingDiscovery: Activity,
  zoomMeetingDetailNormalization: Activity,
  zoomRecordingMetadataRetrieval: Activity,
  zoomTranscriptRetrieval: Activity,
  zoomDownloadSecurity: LockKeyhole,
  zoomSourceRecordPersistence: Database,
  zoomAdvisoryExtraction: BrainCircuit,
  zoomMockValidation: ShieldCheck,
  zoomMeetingListPermission: ShieldCheck,
  zoomMeetingDetailPermission: ShieldCheck,
  zoomRecordingFilesPermission: ShieldCheck,
  zoomTranscriptPermission: ShieldCheck,
  zoomCredentialReadiness: KeyRound,
  zoomProviderValidation: ShieldCheck,
  zoomMigrationDependency: Database,
  zoomProductionReadiness: ShieldCheck,
  twilioIntegration: ShieldCheck,
  twilioContracts: ServerCog,
  twilioMessageRetrieval: Activity,
  twilioCallRetrieval: Activity,
  twilioWebhookSignatureValidation: LockKeyhole,
  twilioWebhookReplayProtection: LockKeyhole,
  twilioWebhookIngress: ShieldCheck,
  twilioSourceRecordPersistence: Database,
  twilioAdvisoryExtraction: BrainCircuit,
  twilioMockValidation: ShieldCheck,
  twilioReadPermissions: ShieldCheck,
  twilioOutboundBlocked: LockKeyhole,
  twilioCredentialReadiness: KeyRound,
  twilioWebhookUrlConfiguration: KeyRound,
  twilioProviderValidation: ShieldCheck,
  twilioMigrationDependency: Database,
  twilioProductionReadiness: ShieldCheck
};

function HealthCard({
  title,
  component,
  icon
}: {
  title: string;
  component: HealthComponent;
  icon: keyof typeof componentIcons;
}) {
  const Icon = componentIcons[icon];

  return (
    <article className="health-card">
      <div className="panel-header">
        <div className="health-title">
          <span className="health-icon">
            <Icon size={17} aria-hidden="true" />
          </span>
          <h3>{title}</h3>
        </div>
        <span className={statusClassNames[component.status]}>{statusLabels[component.status]}</span>
      </div>
      <p>{component.message}</p>
    </article>
  );
}

export default function AdminHealthPage() {
  const health = getHealthSnapshot();

  return (
    <div className="page-stack">
      <section className="page-heading">
        <p className="eyebrow">Internal System Health</p>
        <h2>PharmDIQ health check</h2>
        <p>Safe diagnostics for local configuration, service readiness, and build metadata.</p>
      </section>

      <section className="detail-header">
        <div>
          <p className="eyebrow">{health.appName}</p>
          <h2>{health.overallHealth === "healthy" ? "System healthy" : "System degraded"}</h2>
          <p>
            Version {health.appVersion} | {health.environment} | {health.timestamp}
          </p>
        </div>
        <span className={health.overallHealth === "healthy" ? "badge status-completed" : "badge status-scheduled"}>
          {health.overallHealth}
        </span>
      </section>

      <section className="health-grid">
        <HealthCard title="Microsoft Graph" component={health.microsoftGraph} icon="microsoftGraph" />
        <HealthCard title="Database" component={health.database} icon="database" />
        <HealthCard title="OpenAI" component={health.openAI} icon="openAI" />
        <HealthCard title="Credential Storage" component={health.credentialStorage} icon="credentialStorage" />
        <HealthCard title="Encryption" component={health.encryption} icon="encryption" />
        <HealthCard title="Token Repository" component={health.tokenRepository} icon="tokenRepository" />
        <HealthCard title="Microsoft Graph Client" component={health.microsoftGraphClient} icon="microsoftGraphClient" />
        <HealthCard title="Retry Policy" component={health.retryPolicy} icon="retryPolicy" />
        <HealthCard title="Pagination Helper" component={health.paginationHelper} icon="paginationHelper" />
        <HealthCard title="Token Refresh" component={health.tokenRefresh} icon="tokenRefresh" />
        <HealthCard title="Outlook Email Retrieval" component={health.outlookEmailRetrieval} icon="outlookEmailRetrieval" />
        <HealthCard title="Retrieval Mode" component={health.retrievalMode} icon="retrievalMode" />
        <HealthCard title="Live Mailbox Access" component={health.liveMailboxAccess} icon="liveMailboxAccess" />
        <HealthCard title="Outlook Calendar Retrieval" component={health.outlookCalendarRetrieval} icon="outlookCalendarRetrieval" />
        <HealthCard title="Calendar Retrieval Mode" component={health.calendarRetrievalMode} icon="calendarRetrievalMode" />
        <HealthCard title="Calendar Read Scope" component={health.calendarReadScope} icon="calendarReadScope" />
        <HealthCard title="Live Calendar Access" component={health.liveCalendarAccess} icon="liveCalendarAccess" />
        <HealthCard title="Calendar Live Validation" component={health.calendarLiveValidation} icon="calendarLiveValidation" />
        <HealthCard title="Teams Integration" component={health.teamsIntegration} icon="teamsIntegration" />
        <HealthCard title="Teams Contracts" component={health.teamsContracts} icon="teamsContracts" />
        <HealthCard title="Teams Meeting Discovery" component={health.teamsMeetingDiscovery} icon="teamsMeetingDiscovery" />
        <HealthCard title="Teams Transcript Retrieval" component={health.teamsTranscriptRetrieval} icon="teamsTranscriptRetrieval" />
        <HealthCard title="Teams Source Record Persistence" component={health.teamsSourceRecordPersistence} icon="teamsSourceRecordPersistence" />
        <HealthCard title="Teams Advisory Extraction" component={health.teamsAdvisoryExtraction} icon="teamsAdvisoryExtraction" />
        <HealthCard title="Teams Mock Validation" component={health.teamsMockValidation} icon="teamsMockValidation" />
        <HealthCard title="Teams Calendars.Read" component={health.teamsCalendarsReadPermission} icon="teamsCalendarsReadPermission" />
        <HealthCard title="Teams OnlineMeetings.Read" component={health.teamsOnlineMeetingsReadPermission} icon="teamsOnlineMeetingsReadPermission" />
        <HealthCard title="Teams Transcript Permission" component={health.teamsTranscriptPermission} icon="teamsTranscriptPermission" />
        <HealthCard title="Teams Transcript Tenant Policy" component={health.teamsTranscriptTenantPolicy} icon="teamsTranscriptTenantPolicy" />
        <HealthCard title="Teams Credential Readiness" component={health.teamsCredentialReadiness} icon="teamsCredentialReadiness" />
        <HealthCard title="Teams Provider Validation" component={health.teamsProviderValidation} icon="teamsProviderValidation" />
        <HealthCard title="Teams Migration Dependency" component={health.teamsMigrationDependency} icon="teamsMigrationDependency" />
        <HealthCard title="Teams Production Readiness" component={health.teamsProductionReadiness} icon="teamsProductionReadiness" />
        <HealthCard title="Zoom Integration" component={health.zoomIntegration} icon="zoomIntegration" />
        <HealthCard title="Zoom Contracts" component={health.zoomContracts} icon="zoomContracts" />
        <HealthCard title="Zoom Meeting Discovery" component={health.zoomMeetingDiscovery} icon="zoomMeetingDiscovery" />
        <HealthCard title="Zoom Meeting Detail Normalization" component={health.zoomMeetingDetailNormalization} icon="zoomMeetingDetailNormalization" />
        <HealthCard title="Zoom Recording Metadata Retrieval" component={health.zoomRecordingMetadataRetrieval} icon="zoomRecordingMetadataRetrieval" />
        <HealthCard title="Zoom Transcript Retrieval" component={health.zoomTranscriptRetrieval} icon="zoomTranscriptRetrieval" />
        <HealthCard title="Zoom Download Security" component={health.zoomDownloadSecurity} icon="zoomDownloadSecurity" />
        <HealthCard title="Zoom Source Record Persistence" component={health.zoomSourceRecordPersistence} icon="zoomSourceRecordPersistence" />
        <HealthCard title="Zoom Advisory Extraction" component={health.zoomAdvisoryExtraction} icon="zoomAdvisoryExtraction" />
        <HealthCard title="Zoom Mock Validation" component={health.zoomMockValidation} icon="zoomMockValidation" />
        <HealthCard title="Zoom Meeting List Permission" component={health.zoomMeetingListPermission} icon="zoomMeetingListPermission" />
        <HealthCard title="Zoom Meeting Detail Permission" component={health.zoomMeetingDetailPermission} icon="zoomMeetingDetailPermission" />
        <HealthCard title="Zoom Recording Files Permission" component={health.zoomRecordingFilesPermission} icon="zoomRecordingFilesPermission" />
        <HealthCard title="Zoom Transcript Permission" component={health.zoomTranscriptPermission} icon="zoomTranscriptPermission" />
        <HealthCard title="Zoom Credential Readiness" component={health.zoomCredentialReadiness} icon="zoomCredentialReadiness" />
        <HealthCard title="Zoom Provider Validation" component={health.zoomProviderValidation} icon="zoomProviderValidation" />
        <HealthCard title="Zoom Migration Dependency" component={health.zoomMigrationDependency} icon="zoomMigrationDependency" />
        <HealthCard title="Zoom Production Readiness" component={health.zoomProductionReadiness} icon="zoomProductionReadiness" />
        <HealthCard title="Twilio Integration" component={health.twilioIntegration} icon="twilioIntegration" />
        <HealthCard title="Twilio Contracts" component={health.twilioContracts} icon="twilioContracts" />
        <HealthCard title="Twilio Message Retrieval" component={health.twilioMessageRetrieval} icon="twilioMessageRetrieval" />
        <HealthCard title="Twilio Call Retrieval" component={health.twilioCallRetrieval} icon="twilioCallRetrieval" />
        <HealthCard title="Twilio Webhook Signature Validation" component={health.twilioWebhookSignatureValidation} icon="twilioWebhookSignatureValidation" />
        <HealthCard title="Twilio Webhook Replay Protection" component={health.twilioWebhookReplayProtection} icon="twilioWebhookReplayProtection" />
        <HealthCard title="Twilio Webhook Ingress" component={health.twilioWebhookIngress} icon="twilioWebhookIngress" />
        <HealthCard title="Twilio Source Record Persistence" component={health.twilioSourceRecordPersistence} icon="twilioSourceRecordPersistence" />
        <HealthCard title="Twilio Advisory Extraction" component={health.twilioAdvisoryExtraction} icon="twilioAdvisoryExtraction" />
        <HealthCard title="Twilio Mock Validation" component={health.twilioMockValidation} icon="twilioMockValidation" />
        <HealthCard title="Twilio Read Permissions" component={health.twilioReadPermissions} icon="twilioReadPermissions" />
        <HealthCard title="Twilio Outbound Actions" component={health.twilioOutboundBlocked} icon="twilioOutboundBlocked" />
        <HealthCard title="Twilio Credential Readiness" component={health.twilioCredentialReadiness} icon="twilioCredentialReadiness" />
        <HealthCard title="Twilio Webhook URL Configuration" component={health.twilioWebhookUrlConfiguration} icon="twilioWebhookUrlConfiguration" />
        <HealthCard title="Twilio Provider Validation" component={health.twilioProviderValidation} icon="twilioProviderValidation" />
        <HealthCard title="Twilio Migration Dependency" component={health.twilioMigrationDependency} icon="twilioMigrationDependency" />
        <HealthCard title="Twilio Production Readiness" component={health.twilioProductionReadiness} icon="twilioProductionReadiness" />
        <HealthCard title="Source Record Repository" component={health.sourceRecordRepository} icon="sourceRecordRepository" />
        <HealthCard title="Source Record Persistence" component={health.sourceRecordPersistence} icon="sourceRecordPersistence" />
        <HealthCard title="Duplicate Detection" component={health.duplicateDetection} icon="duplicateDetection" />
        <HealthCard title="AI Gateway" component={health.aiGateway} icon="aiGateway" />
        <HealthCard title="Mock AI Provider" component={health.mockAIProvider} icon="mockAIProvider" />
        <HealthCard title="Provider Registry" component={health.providerRegistry} icon="providerRegistry" />
        <HealthCard title="AI Configuration" component={health.aiConfiguration} icon="aiConfiguration" />
        <HealthCard title="Task Candidate Extractor" component={health.taskCandidateExtractor} icon="taskCandidateExtractor" />
        <HealthCard title="Task Extraction Prompt Builder" component={health.taskExtractionPromptBuilder} icon="taskExtractionPromptBuilder" />
        <HealthCard title="Task Candidate Validator" component={health.taskCandidateValidator} icon="taskCandidateValidator" />
        <HealthCard title="Confidence Engine" component={health.confidenceEngine} icon="confidenceEngine" />
        <HealthCard title="Explainability Engine" component={health.explainabilityEngine} icon="explainabilityEngine" />
        <HealthCard title="Business Rule Validator" component={health.businessRuleValidator} icon="businessRuleValidator" />
        <HealthCard title="AI Decision Trace" component={health.aiDecisionTrace} icon="aiDecisionTrace" />
        <HealthCard title="Task Deduplication Engine" component={health.taskDeduplicationEngine} icon="taskDeduplicationEngine" />
        <HealthCard title="Similarity Engine" component={health.similarityEngine} icon="similarityEngine" />
        <HealthCard title="Batch Deduplication" component={health.batchDeduplication} icon="batchDeduplication" />
        <HealthCard title="Human Review Rules" component={health.humanReviewRules} icon="humanReviewRules" />
        <HealthCard title="Audit Framework" component={health.auditFramework} icon="auditFramework" />
        <HealthCard title="Audit Builder" component={health.auditBuilder} icon="auditBuilder" />
        <HealthCard title="Audit Validator" component={health.auditValidator} icon="auditValidator" />
        <HealthCard title="Audit Service" component={health.auditService} icon="auditService" />
        <HealthCard title="Audit Readiness" component={health.auditReadiness} icon="auditReadiness" />
        <HealthCard title="Integration Test Readiness" component={health.integrationTestReadiness} icon="integrationTestReadiness" />
        <HealthCard title="Integration Fixtures" component={health.integrationFixtures} icon="integrationFixtures" />
        <HealthCard title="Domain Integration Coverage" component={health.domainIntegrationCoverage} icon="domainIntegrationCoverage" />
        <HealthCard title="Security Boundary Coverage" component={health.securityBoundaryCoverage} icon="securityBoundaryCoverage" />
        <HealthCard title="End to End Workflow Testing" component={health.endToEndWorkflowTesting} icon="endToEndWorkflowTesting" />
        <HealthCard title="Workflow Traceability" component={health.workflowTraceability} icon="workflowTraceability" />
        <HealthCard title="Advisory Pipeline Safety" component={health.advisoryPipelineSafety} icon="advisoryPipelineSafety" />
        <HealthCard title="Human Review Routing" component={health.humanReviewRouting} icon="humanReviewRouting" />
        <HealthCard title="External Mutation Protection" component={health.externalMutationProtection} icon="externalMutationProtection" />
        <HealthCard title="Structured Logging" component={health.structuredLogging} icon="structuredLogging" />
        <HealthCard title="Redaction Utility" component={health.redactionUtility} icon="redactionUtility" />
        <HealthCard title="Metrics Catalog" component={health.metricsCatalog} icon="metricsCatalog" />
        <HealthCard title="Trace Context" component={health.traceContext} icon="traceContext" />
        <HealthCard title="Operations Runbooks" component={health.operationsRunbooks} icon="operationsRunbooks" />
        <HealthCard
          title="Incident Response Readiness"
          component={health.incidentResponseReadiness}
          icon="incidentResponseReadiness"
        />
        <HealthCard title="Observability Readiness" component={health.observabilityReadiness} icon="observabilityReadiness" />
        <HealthCard title="Scheduler" component={health.scheduler} icon="scheduler" />
      </section>

      <section className="panel">
        <div className="panel-header">
          <h3>Runtime and build metadata</h3>
          <ServerCog size={19} aria-hidden="true" />
        </div>
        <dl className="settings-list">
          <div>
            <dt>Node.js</dt>
            <dd>{health.nodeVersion}</dd>
          </div>
          <div>
            <dt>Package version</dt>
            <dd>{health.buildMetadata.packageVersion}</dd>
          </div>
          <div>
            <dt>Commit metadata</dt>
            <dd>{statusLabels[health.buildMetadata.commit]}</dd>
          </div>
          <div>
            <dt>Branch metadata</dt>
            <dd>{statusLabels[health.buildMetadata.branch]}</dd>
          </div>
          <div>
            <dt>API endpoint</dt>
            <dd>/api/health</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
