import { createAuditService, type AuditService } from "@/domains/audit";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import { ZOOM_PROVIDER } from "@/lib/integrations/zoom-contracts";

export type ZoomObservationStatus = "started" | "succeeded" | "failed" | "blocked" | "skipped";

export interface ZoomObservability {
  auditService: AuditService;
  metrics: InMemoryMetricsRecorder;
}

/** Creates the existing in-memory audit and metrics primitives for Zoom workflows. */
export function createZoomObservability(): ZoomObservability {
  return { auditService: createAuditService(), metrics: new InMemoryMetricsRecorder() };
}

/** Records status/count metadata only; transcript, URLs, prompts, and provider payloads are excluded. */
export function recordZoomAudit(input: {
  auditService: AuditService;
  action: string;
  status: ZoomObservationStatus;
  correlationId: string;
  sourceRecordIds?: string[];
  metadata?: Record<string, string | number | boolean | null | string[] | number[] | boolean[]>;
  warningCode?: string;
}) {
  const failed = input.status === "failed" || input.status === "blocked";
  const auditStatus = input.status === "succeeded" ? "Succeeded" : input.status === "blocked" ? "Rejected" : input.status === "failed" ? "Failed" : "Pending";
  input.auditService.record({
    eventType: failed ? "ValidationFailed" : "HealthCheckEvaluated",
    action: input.action,
    status: auditStatus,
    component: "zoom-integration",
    provider: ZOOM_PROVIDER,
    correlationId: input.correlationId,
    sourceRecordIds: input.sourceRecordIds ?? [],
    metadata: {
      ...(input.metadata ?? {}),
      readOnly: true,
      ...(input.warningCode ? { warningCode: input.warningCode } : {})
    },
    errors: failed ? [input.warningCode ?? "safe_zoom_boundary_failure"] : []
  });
}

/** Increments only status/count labels; sensitive IDs and content are filtered by the shared recorder. */
export function incrementZoomMetric(
  metrics: InMemoryMetricsRecorder,
  name: string,
  labels: Record<string, string | number | boolean> = {}
) {
  metrics.increment(name, labels);
}
