import type { TaskDeduplicationOutcomeType } from "@/domains/tasks/task-deduplication-engine";

/** Supported audit event types for AI and workflow governance. */
export type AuditEventType =
  | "TaskCandidateExtracted"
  | "ConfidenceEvaluated"
  | "ExplainabilityPrepared"
  | "DeduplicationEvaluated"
  | "PossibleDuplicateDetected"
  | "PossibleUpdateDetected"
  | "RelatedCandidateDetected"
  | "HumanReviewRequired"
  | "PromptBuilt"
  | "AIGatewayInvoked"
  | "MockProviderUsed"
  | "ValidationPassed"
  | "ValidationFailed"
  | "HealthCheckEvaluated";

/** High-level audit categories used for filtering and future compliance reporting. */
export type AuditEventCategory =
  | "AI"
  | "Prompt"
  | "TaskIntelligence"
  | "Confidence"
  | "Explainability"
  | "Deduplication"
  | "HumanReview"
  | "Validation"
  | "Health";

/** Audit event lifecycle status. */
export type AuditEventStatus = "Succeeded" | "Failed" | "Warning" | "Rejected" | "Pending";

/** Safe audit actor metadata. */
export interface AuditActor {
  type: "system" | "service" | "user";
  id?: string;
  label: string;
}

/** Safe metadata values allowed in audit events. */
export type AuditMetadataValue = string | number | boolean | null | string[] | number[] | boolean[];

/** Safe metadata map for audit events. */
export type AuditMetadata = Record<string, AuditMetadataValue>;

/** Input accepted when constructing an audit event. */
export interface CreateAuditEventInput {
  eventId?: string;
  correlationId?: string;
  requestId?: string;
  eventType: AuditEventType;
  eventCategory?: AuditEventCategory;
  provider?: string;
  component?: string;
  action: string;
  status?: AuditEventStatus;
  timestamp?: string;
  actor?: AuditActor;
  sourceRecordIds?: string[];
  taskCandidateIds?: string[];
  deduplicationOutcome?: TaskDeduplicationOutcomeType;
  confidenceScore?: number;
  humanReviewRequired?: boolean;
  businessRulesApplied?: string[];
  metadata?: AuditMetadata;
  warnings?: string[];
  errors?: string[];
}

/** Safe response returned after an audit event is accepted by the in-memory service. */
export interface AuditRecordResponse {
  accepted: true;
  eventId: string;
  correlationId: string;
  requestId: string;
  eventType: AuditEventType;
  eventCategory: AuditEventCategory;
  status: AuditEventStatus;
  timestamp: string;
  persistence: "in_memory";
}

/** Maps event types to stable audit categories. */
export function auditCategoryForEventType(eventType: AuditEventType): AuditEventCategory {
  switch (eventType) {
    case "PromptBuilt":
      return "Prompt";
    case "AIGatewayInvoked":
    case "MockProviderUsed":
      return "AI";
    case "ConfidenceEvaluated":
      return "Confidence";
    case "ExplainabilityPrepared":
      return "Explainability";
    case "DeduplicationEvaluated":
    case "PossibleDuplicateDetected":
    case "PossibleUpdateDetected":
    case "RelatedCandidateDetected":
      return "Deduplication";
    case "HumanReviewRequired":
      return "HumanReview";
    case "ValidationPassed":
    case "ValidationFailed":
      return "Validation";
    case "HealthCheckEvaluated":
      return "Health";
    case "TaskCandidateExtracted":
    default:
      return "TaskIntelligence";
  }
}

