import { type AuditEvent } from "@/domains/audit/audit-event";
import { buildAuditEvent } from "@/domains/audit/audit-builder";
import type { AuditRecordResponse, CreateAuditEventInput } from "@/domains/audit/audit-types";
import { validateAuditEvent } from "@/domains/audit/audit-validator";

function isAuditEvent(event: AuditEvent | CreateAuditEventInput): event is AuditEvent {
  return "eventCategory" in event && "timestamp" in event && "actor" in event && "sourceRecordIds" in event;
}

/** In-memory audit service that validates events and prepares for future persistence. */
export class AuditService {
  private readonly events: AuditEvent[] = [];

  /** Records an audit event in memory after validation. */
  record(event: AuditEvent | CreateAuditEventInput): AuditRecordResponse {
    const auditEvent = isAuditEvent(event) ? validateAuditEvent(event) : buildAuditEvent(event);
    this.events.push(this.cloneEvent(auditEvent));

    return {
      accepted: true,
      eventId: auditEvent.eventId,
      correlationId: auditEvent.correlationId,
      requestId: auditEvent.requestId,
      eventType: auditEvent.eventType,
      eventCategory: auditEvent.eventCategory,
      status: auditEvent.status,
      timestamp: auditEvent.timestamp,
      persistence: "in_memory"
    };
  }

  /** Records multiple audit events in memory after validation. */
  recordMany(events: Array<AuditEvent | CreateAuditEventInput>) {
    return events.map((event) => this.record(event));
  }

  /** Returns cloned in-memory audit events for tests and future review workflows. */
  listEvents() {
    return this.events.map((event) => this.cloneEvent(event));
  }

  /** Clears in-memory audit events for local tests. */
  clear() {
    this.events.splice(0, this.events.length);
  }

  private cloneEvent(event: AuditEvent): AuditEvent {
    return {
      ...event,
      actor: { ...event.actor },
      sourceRecordIds: [...event.sourceRecordIds],
      taskCandidateIds: [...event.taskCandidateIds],
      businessRulesApplied: [...event.businessRulesApplied],
      metadata: { ...event.metadata },
      warnings: [...event.warnings],
      errors: [...event.errors]
    };
  }
}

/** Creates the default in-memory Audit Service. */
export function createAuditService() {
  return new AuditService();
}

/** Returns safe health components for audit framework readiness. */
export function getAuditFrameworkHealth() {
  return {
    auditFramework: {
      status: "healthy" as const,
      message: "Audit Framework can build, validate, and accept provider-agnostic audit events."
    },
    auditBuilder: {
      status: "configured" as const,
      message: "Audit Builder creates strongly typed audit events with request and correlation IDs."
    },
    auditValidator: {
      status: "healthy" as const,
      message: "Audit Validator rejects invalid events, secret-shaped values, and unsafe payload fields."
    },
    auditService: {
      status: "placeholder" as const,
      message: "Audit Service is in-memory only until durable audit persistence is approved."
    },
    auditReadiness: {
      status: "configured" as const,
      message: "Audit readiness is configured for advisory AI and workflow traceability."
    }
  };
}
