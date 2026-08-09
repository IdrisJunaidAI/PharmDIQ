import { createAuditService, type AuditService } from "@/domains/audit";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import { TEAMS_PROVIDER } from "@/lib/integrations/teams-contracts";

export type TeamsObservationStatus = "started" | "succeeded" | "failed" | "blocked" | "skipped";

export interface TeamsObservability {
  auditService: AuditService;
  metrics: InMemoryMetricsRecorder;
}

/** Creates the shared existing audit/metrics primitives for Teams workflows. */
export function createTeamsObservability(): TeamsObservability {
  return {
    auditService: createAuditService(),
    metrics: new InMemoryMetricsRecorder()
  };
}

/** Records only safe status/count metadata through the existing in-memory audit framework. */
export function recordTeamsAudit(input: {
  auditService: AuditService;
  action: string;
  status: TeamsObservationStatus;
  correlationId: string;
  sourceRecordIds?: string[];
  metadata?: Record<string, string | number | boolean | null | string[] | number[] | boolean[]>;
  warningCode?: string;
}) {
  const auditStatus = input.status === "succeeded" ? "Succeeded" : input.status === "blocked" ? "Rejected" : input.status === "failed" ? "Failed" : "Pending";
  input.auditService.record({
    eventType: input.status === "failed" || input.status === "blocked" ? "ValidationFailed" : "HealthCheckEvaluated",
    action: input.action,
    status: auditStatus,
    component: "teams-integration",
    provider: TEAMS_PROVIDER,
    correlationId: input.correlationId,
    sourceRecordIds: input.sourceRecordIds ?? [],
    metadata: {
      ...(input.metadata ?? {}),
      readOnly: true,
      ...(input.warningCode ? { warningCode: input.warningCode } : {})
    },
    errors: input.status === "failed" || input.status === "blocked" ? [input.warningCode ?? "safe_teams_boundary_failure"] : []
  });
}

export function incrementTeamsMetric(
  metrics: InMemoryMetricsRecorder,
  name: string,
  labels: Record<string, string | number | boolean> = {}
) {
  metrics.increment(name, labels);
}
