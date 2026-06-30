import type { AuditEvent } from "@/domains/audit/audit-event";
import type { AuditEventCategory, AuditEventStatus, AuditEventType, AuditMetadataValue } from "@/domains/audit/audit-types";

const allowedEventTypes = new Set<AuditEventType>([
  "TaskCandidateExtracted",
  "ConfidenceEvaluated",
  "ExplainabilityPrepared",
  "DeduplicationEvaluated",
  "PossibleDuplicateDetected",
  "PossibleUpdateDetected",
  "RelatedCandidateDetected",
  "HumanReviewRequired",
  "PromptBuilt",
  "AIGatewayInvoked",
  "MockProviderUsed",
  "ValidationPassed",
  "ValidationFailed",
  "HealthCheckEvaluated"
]);

const allowedCategories = new Set<AuditEventCategory>([
  "AI",
  "Prompt",
  "TaskIntelligence",
  "Confidence",
  "Explainability",
  "Deduplication",
  "HumanReview",
  "Validation",
  "Health"
]);

const allowedStatuses = new Set<AuditEventStatus>(["Succeeded", "Failed", "Warning", "Rejected", "Pending"]);

const secretValuePatterns = [
  /\bauthorization\s*:\s*bearer\s+[A-Za-z0-9._~+/=-]+/i,
  /\bbearer\s+[A-Za-z0-9._~+/=-]+/i,
  /\bsk-(?:live|proj|test)-[A-Za-z0-9_-]+/i,
  /\b(?:api[_-]?key|oauth[_-]?token|access[_-]?token|refresh[_-]?token|client[_-]?secret|encryption[_-]?key)\s*[:=]\s*["']?[^"'\s,;}]+/i
];

const unsafeKeyPattern =
  /(authorization|api.?key|oauth.?token|access.?token|refresh.?token|client.?secret|encryption.?key|encrypted.?access|encrypted.?refresh|credential|raw.?provider.?payload|provider.?payload|raw.?response|mailbox.?body|full.?email.?body|prompt.?text|system.?instructions|user.?instructions)/i;

const unsafeStringPatterns = [
  /"@odata\./i,
  /"body"\s*:/i,
  /"mimeContent"\s*:/i,
  /raw provider payload/i,
  /full email body/i,
  /mailbox body/i
];

/** Safe typed error emitted when audit event validation fails. */
export class AuditValidationError extends Error {
  readonly code: string;
  readonly field?: string;

  constructor(params: { code: string; message: string; field?: string }) {
    super(params.message);
    this.name = "AuditValidationError";
    this.code = params.code;
    this.field = params.field;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      field: this.field,
      message: this.message
    };
  }
}

function assert(condition: boolean, code: string, message: string, field?: string) {
  if (!condition) throw new AuditValidationError({ code, message, field });
}

function isSafeString(value: string) {
  return !secretValuePatterns.some((pattern) => pattern.test(value)) && !unsafeStringPatterns.some((pattern) => pattern.test(value));
}

function validateString(value: string, field: string) {
  assert(value.trim().length > 0, "missing_audit_field", "Audit event contains an empty required field.", field);
  assert(isSafeString(value), "unsafe_audit_value", "Audit event contains unsafe or secret-shaped text.", field);
}

function validateMetadataValue(value: AuditMetadataValue, field: string) {
  if (typeof value === "string") {
    validateString(value, field);
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      if (typeof item === "string") validateString(item, `${field}[${index}]`);
    });
    return;
  }

  assert(
    typeof value === "number" || typeof value === "boolean" || value === null,
    "invalid_audit_metadata",
    "Audit metadata values must be primitive or primitive arrays.",
    field
  );
}

function validateMetadata(event: AuditEvent) {
  Object.entries(event.metadata).forEach(([key, value]) => {
    assert(!unsafeKeyPattern.test(key), "unsafe_audit_key", "Audit metadata contains an unsafe key.", `metadata.${key}`);
    validateMetadataValue(value, `metadata.${key}`);
  });
}

function validateStringArray(values: string[], field: string) {
  values.forEach((value, index) => validateString(value, `${field}[${index}]`));
}

/** Validates an audit event and rejects unsafe secret-bearing values or malformed structure. */
export function validateAuditEvent(event: AuditEvent): AuditEvent {
  validateString(event.eventId, "eventId");
  validateString(event.correlationId, "correlationId");
  validateString(event.requestId, "requestId");
  validateString(event.provider, "provider");
  validateString(event.component, "component");
  validateString(event.action, "action");
  validateString(event.actor.label, "actor.label");
  if (event.actor.id) validateString(event.actor.id, "actor.id");

  assert(allowedEventTypes.has(event.eventType), "invalid_audit_event_type", "Audit event type is not supported.", "eventType");
  assert(allowedCategories.has(event.eventCategory), "invalid_audit_category", "Audit event category is not supported.", "eventCategory");
  assert(allowedStatuses.has(event.status), "invalid_audit_status", "Audit event status is not supported.", "status");
  assert(["system", "service", "user"].includes(event.actor.type), "invalid_audit_actor", "Audit actor type is invalid.", "actor.type");

  const parsedTimestamp = Date.parse(event.timestamp);
  assert(Number.isFinite(parsedTimestamp), "invalid_audit_timestamp", "Audit timestamp must be a valid ISO timestamp.", "timestamp");
  assert(new Date(event.timestamp).toISOString() === event.timestamp, "invalid_audit_timestamp", "Audit timestamp must be normalized ISO-8601.", "timestamp");

  if (event.confidenceScore !== undefined) {
    assert(
      Number.isFinite(event.confidenceScore) && event.confidenceScore >= 0 && event.confidenceScore <= 1,
      "invalid_audit_confidence",
      "Audit confidence score must be between 0 and 1.",
      "confidenceScore"
    );
  }

  validateStringArray(event.sourceRecordIds, "sourceRecordIds");
  validateStringArray(event.taskCandidateIds, "taskCandidateIds");
  validateStringArray(event.businessRulesApplied, "businessRulesApplied");
  validateStringArray(event.warnings, "warnings");
  validateStringArray(event.errors, "errors");
  validateMetadata(event);

  if (event.deduplicationOutcome) validateString(event.deduplicationOutcome, "deduplicationOutcome");

  return event;
}

