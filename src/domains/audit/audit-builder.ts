import { createAuditEvent, type AuditEvent } from "@/domains/audit/audit-event";
import type { AuditActor, AuditEventStatus, AuditMetadata, CreateAuditEventInput } from "@/domains/audit/audit-types";
import { validateAuditEvent } from "@/domains/audit/audit-validator";
import type { TaskDeduplicationOutcomeType } from "@/domains/tasks/task-deduplication-engine";

/** Fluent builder for creating validated, strongly typed audit events. */
export class AuditEventBuilder {
  private readonly input: CreateAuditEventInput;
  private readonly now: () => Date;

  constructor(input: Pick<CreateAuditEventInput, "eventType" | "action"> & Partial<CreateAuditEventInput>, now: () => Date = () => new Date()) {
    this.input = { ...input };
    this.now = now;
  }

  /** Adds request and correlation IDs for end-to-end traceability. */
  withCorrelation(params: { requestId?: string; correlationId?: string }) {
    this.input.requestId = params.requestId;
    this.input.correlationId = params.correlationId;
    return this;
  }

  /** Sets provider and component identity without exposing credentials. */
  withComponent(params: { provider?: string; component?: string }) {
    this.input.provider = params.provider;
    this.input.component = params.component;
    return this;
  }

  /** Sets the safe actor metadata for the event. */
  withActor(actor: AuditActor) {
    this.input.actor = actor;
    return this;
  }

  /** Adds source and candidate IDs for traceability. */
  withTraceIds(params: { sourceRecordIds?: string[]; taskCandidateIds?: string[] }) {
    this.input.sourceRecordIds = params.sourceRecordIds;
    this.input.taskCandidateIds = params.taskCandidateIds;
    return this;
  }

  /** Adds deduplication outcome metadata for review decisions. */
  withDeduplicationOutcome(outcome: TaskDeduplicationOutcomeType) {
    this.input.deduplicationOutcome = outcome;
    return this;
  }

  /** Adds confidence and human review state for AI governance events. */
  withDecisionState(params: { confidenceScore?: number; humanReviewRequired?: boolean; businessRulesApplied?: string[] }) {
    this.input.confidenceScore = params.confidenceScore;
    this.input.humanReviewRequired = params.humanReviewRequired;
    this.input.businessRulesApplied = params.businessRulesApplied;
    return this;
  }

  /** Adds safe bounded metadata values for future filtering and reporting. */
  withMetadata(metadata: AuditMetadata) {
    this.input.metadata = {
      ...(this.input.metadata ?? {}),
      ...metadata
    };
    return this;
  }

  /** Adds warnings without accepting raw payloads or secret-bearing text. */
  withWarnings(warnings: string[]) {
    this.input.warnings = warnings;
    return this;
  }

  /** Adds safe error summaries without accepting raw payloads or secret-bearing text. */
  withErrors(errors: string[]) {
    this.input.errors = errors;
    return this;
  }

  /** Sets the event status. */
  withStatus(status: AuditEventStatus) {
    this.input.status = status;
    return this;
  }

  /** Builds and validates the final audit event. */
  build(): AuditEvent {
    return validateAuditEvent(createAuditEvent(this.input, this.now));
  }
}

/** Creates a fluent audit event builder. */
export function createAuditEventBuilder(
  input: Pick<CreateAuditEventInput, "eventType" | "action"> & Partial<CreateAuditEventInput>,
  now?: () => Date
) {
  return new AuditEventBuilder(input, now);
}

/** Builds and validates a single audit event without using the fluent API. */
export function buildAuditEvent(input: CreateAuditEventInput, now?: () => Date) {
  return createAuditEventBuilder(input, now).build();
}
