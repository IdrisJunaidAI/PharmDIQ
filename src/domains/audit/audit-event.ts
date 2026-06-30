import { randomUUID } from "crypto";
import {
  auditCategoryForEventType,
  type AuditActor,
  type AuditEventCategory,
  type AuditEventStatus,
  type AuditEventType,
  type AuditMetadata,
  type CreateAuditEventInput
} from "@/domains/audit/audit-types";
import type { TaskDeduplicationOutcomeType } from "@/domains/tasks/task-deduplication-engine";

/** Strongly typed audit event for AI and workflow governance. */
export interface AuditEvent {
  eventId: string;
  correlationId: string;
  requestId: string;
  eventType: AuditEventType;
  eventCategory: AuditEventCategory;
  provider: string;
  component: string;
  action: string;
  status: AuditEventStatus;
  timestamp: string;
  actor: AuditActor;
  sourceRecordIds: string[];
  taskCandidateIds: string[];
  deduplicationOutcome?: TaskDeduplicationOutcomeType;
  confidenceScore?: number;
  humanReviewRequired: boolean;
  businessRulesApplied: string[];
  metadata: AuditMetadata;
  warnings: string[];
  errors: string[];
}

/** Creates a complete audit event with safe defaults but does not validate it. */
export function createAuditEvent(input: CreateAuditEventInput, now: () => Date = () => new Date()): AuditEvent {
  const correlationId = input.correlationId ?? randomUUID();
  const requestId = input.requestId ?? `audit:${randomUUID()}`;

  return {
    eventId: input.eventId ?? randomUUID(),
    correlationId,
    requestId,
    eventType: input.eventType,
    eventCategory: input.eventCategory ?? auditCategoryForEventType(input.eventType),
    provider: input.provider ?? "internal",
    component: input.component ?? "audit-framework",
    action: input.action,
    status: input.status ?? "Succeeded",
    timestamp: input.timestamp ?? now().toISOString(),
    actor: input.actor ?? {
      type: "system",
      label: "PharmDIQ"
    },
    sourceRecordIds: [...(input.sourceRecordIds ?? [])],
    taskCandidateIds: [...(input.taskCandidateIds ?? [])],
    deduplicationOutcome: input.deduplicationOutcome,
    confidenceScore: input.confidenceScore,
    humanReviewRequired: input.humanReviewRequired ?? false,
    businessRulesApplied: [...(input.businessRulesApplied ?? [])],
    metadata: { ...(input.metadata ?? {}) },
    warnings: [...(input.warnings ?? [])],
    errors: [...(input.errors ?? [])]
  };
}

