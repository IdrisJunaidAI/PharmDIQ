export type MetricCategory =
  | "application_health"
  | "ai_workflow"
  | "task_intelligence"
  | "audit_logging"
  | "security"
  | "ci_cd"
  | "performance"
  | "external_provider_readiness";

export interface OperationalMetricDefinition {
  name: string;
  description: string;
  category: MetricCategory;
  source: string;
  frequency: string;
  owner: string;
  stage: "implemented" | "documented" | "future";
  currentStatus: "available" | "documented" | "not_started";
  futureBackend: string;
  sensitivity: "public" | "internal" | "sensitive";
}

export const operationalMetricsCatalog: OperationalMetricDefinition[] = [
  {
    name: "health_check_status",
    description: "Current safe health status from /api/health.",
    category: "application_health",
    source: "/api/health",
    frequency: "On request and future scheduled probe",
    owner: "Operations",
    stage: "implemented",
    currentStatus: "available",
    futureBackend: "Future metrics backend",
    sensitivity: "internal"
  },
  {
    name: "ci_validation_status",
    description: "GitHub Actions validation outcome for quality gates.",
    category: "ci_cd",
    source: ".github/workflows/ci.yml",
    frequency: "Per pull request and branch push",
    owner: "Engineering",
    stage: "implemented",
    currentStatus: "available",
    futureBackend: "GitHub Actions and future release dashboard",
    sensitivity: "internal"
  },
  {
    name: "task_candidate_extraction_count",
    description: "Number of in-memory task candidates produced by approved mock-first workflows.",
    category: "task_intelligence",
    source: "Task Candidate Extraction Engine",
    frequency: "Per workflow",
    owner: "Tasks Domain",
    stage: "documented",
    currentStatus: "documented",
    futureBackend: "Future metrics backend",
    sensitivity: "internal"
  },
  {
    name: "ai_gateway_request_count",
    description: "Count of AI Gateway requests by provider mode without prompt or payload contents.",
    category: "ai_workflow",
    source: "AI Gateway",
    frequency: "Per request",
    owner: "AI Domain",
    stage: "documented",
    currentStatus: "documented",
    futureBackend: "Future metrics backend",
    sensitivity: "internal"
  },
  {
    name: "mock_provider_usage_count",
    description: "Count of deterministic mock provider invocations.",
    category: "ai_workflow",
    source: "Mock AI Provider",
    frequency: "Per invocation",
    owner: "AI Domain",
    stage: "documented",
    currentStatus: "documented",
    futureBackend: "Future metrics backend",
    sensitivity: "internal"
  },
  {
    name: "human_review_required_count",
    description: "Count of advisory outcomes that require human review.",
    category: "task_intelligence",
    source: "Confidence and Deduplication Engines",
    frequency: "Per workflow",
    owner: "Tasks Domain",
    stage: "documented",
    currentStatus: "documented",
    futureBackend: "Future metrics backend",
    sensitivity: "internal"
  },
  {
    name: "audit_event_count",
    description: "Count of accepted safe audit events without raw payloads.",
    category: "audit_logging",
    source: "Audit Service",
    frequency: "Per workflow",
    owner: "Audit Domain",
    stage: "documented",
    currentStatus: "documented",
    futureBackend: "Durable audit store and metrics backend",
    sensitivity: "internal"
  },
  {
    name: "error_count",
    description: "Count of safe operational errors by component and operation.",
    category: "application_health",
    source: "Structured logger",
    frequency: "Per error",
    owner: "Operations",
    stage: "documented",
    currentStatus: "documented",
    futureBackend: "Future error monitoring backend",
    sensitivity: "internal"
  },
  {
    name: "validation_failure_count",
    description: "Count of safe validation failures without raw input payloads.",
    category: "security",
    source: "Validators",
    frequency: "Per failure",
    owner: "Security",
    stage: "documented",
    currentStatus: "documented",
    futureBackend: "Future metrics backend",
    sensitivity: "internal"
  },
  {
    name: "average_workflow_duration_ms",
    description: "Average duration for advisory mock-first workflows.",
    category: "performance",
    source: "Workflow harness and future runtime instrumentation",
    frequency: "Per workflow",
    owner: "Operations",
    stage: "future",
    currentStatus: "not_started",
    futureBackend: "Future metrics backend",
    sensitivity: "internal"
  },
  {
    name: "external_mutation_protection_status",
    description: "Safe status proving workflows did not mutate external providers.",
    category: "external_provider_readiness",
    source: "E2E workflow assertions",
    frequency: "Per test run",
    owner: "Security",
    stage: "implemented",
    currentStatus: "available",
    futureBackend: "Quality Dashboard and future metrics backend",
    sensitivity: "internal"
  },
  {
    name: "outlook_calendar_event_retrieval_count",
    description: "Count of normalized read-only Outlook calendar event previews without attendee or body content.",
    category: "external_provider_readiness",
    source: "Outlook Calendar Retrieval Service",
    frequency: "Per bounded retrieval",
    owner: "Integrations Domain",
    stage: "documented",
    currentStatus: "documented",
    futureBackend: "Future metrics backend",
    sensitivity: "internal"
  },
  {
    name: "outlook_calendar_duplicate_count",
    description: "Count of duplicate calendar occurrences detected by immutable Source Record persistence.",
    category: "external_provider_readiness",
    source: "Calendar Source Record Persistence Service",
    frequency: "Per persistence batch",
    owner: "Source Records Domain",
    stage: "documented",
    currentStatus: "documented",
    futureBackend: "Future metrics backend",
    sensitivity: "internal"
  }
];

export function getMetricByName(name: string) {
  return operationalMetricsCatalog.find((metric) => metric.name === name);
}
