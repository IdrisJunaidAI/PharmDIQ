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
  unavailable: "Unavailable"
};

const statusClassNames: Record<ConfigurationStatus, string> = {
  configured: "badge status-completed",
  missing: "badge status-overdue",
  placeholder: "badge status-scheduled",
  mock: "badge status-scheduled",
  mocked: "badge status-scheduled",
  healthy: "badge status-completed",
  unavailable: "badge status-overdue"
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
  scheduler: TimerReset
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
