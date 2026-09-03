import { createAuditService, type AuditService } from "@/domains/audit";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import { TWILIO_PROVIDER } from "@/lib/integrations/twilio-contracts";

export type TwilioObservationStatus = "started" | "succeeded" | "failed" | "blocked" | "skipped";

export interface TwilioObservability {
  auditService: AuditService;
  metrics: InMemoryMetricsRecorder;
}

/** Creates the existing in-memory audit and metrics primitives for Twilio workflows. */
export function createTwilioObservability(): TwilioObservability {
  return { auditService: createAuditService(), metrics: new InMemoryMetricsRecorder() };
}

/**
 * Records status and count metadata only.
 *
 * Message bodies, call transcripts, phone numbers, Auth Tokens, API keys, signature header
 * values, raw provider payloads, and webhook URLs are never passed to this boundary.
 */
export function recordTwilioAudit(input: {
  auditService: AuditService;
  action: string;
  status: TwilioObservationStatus;
  correlationId: string;
  sourceRecordIds?: string[];
  metadata?: Record<string, string | number | boolean | null | string[] | number[] | boolean[]>;
  warningCode?: string;
}) {
  const failed = input.status === "failed" || input.status === "blocked";
  const auditStatus =
    input.status === "succeeded" ? "Succeeded" : input.status === "blocked" ? "Rejected" : input.status === "failed" ? "Failed" : "Pending";
  input.auditService.record({
    eventType: failed ? "ValidationFailed" : "HealthCheckEvaluated",
    action: input.action,
    status: auditStatus,
    component: "twilio-integration",
    provider: TWILIO_PROVIDER,
    correlationId: input.correlationId,
    sourceRecordIds: input.sourceRecordIds ?? [],
    metadata: {
      ...(input.metadata ?? {}),
      readOnly: true,
      ...(input.warningCode ? { warningCode: input.warningCode } : {})
    },
    errors: failed ? [input.warningCode ?? "safe_twilio_boundary_failure"] : []
  });
}

/** Increments only status and count labels; sensitive identifiers are filtered by the shared recorder. */
export function incrementTwilioMetric(
  metrics: InMemoryMetricsRecorder,
  name: string,
  labels: Record<string, string | number | boolean> = {}
) {
  metrics.increment(name, labels);
}
