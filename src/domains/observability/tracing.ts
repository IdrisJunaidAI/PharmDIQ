import { randomUUID } from "node:crypto";

export interface TraceContext {
  requestId: string;
  correlationId: string;
  workflowId?: string;
  sourceRecordId?: string;
  taskCandidateId?: string;
  auditEventId?: string;
}

export interface TraceContextInput {
  requestId?: string;
  correlationId?: string;
  workflowId?: string;
  sourceRecordId?: string;
  taskCandidateId?: string;
  auditEventId?: string;
}

function createId(prefix: string) {
  return `${prefix}_${randomUUID()}`;
}

export function createTraceContext(input: TraceContextInput = {}): TraceContext {
  const requestId = input.requestId ?? createId("req");

  return {
    requestId,
    correlationId: input.correlationId ?? requestId,
    workflowId: input.workflowId,
    sourceRecordId: input.sourceRecordId,
    taskCandidateId: input.taskCandidateId,
    auditEventId: input.auditEventId
  };
}

export function extendTraceContext(
  context: TraceContext,
  input: Omit<TraceContextInput, "requestId" | "correlationId">
): TraceContext {
  return {
    ...context,
    ...input
  };
}

export function isValidTraceContext(context: Partial<TraceContext>): context is TraceContext {
  return Boolean(context.requestId?.trim() && context.correlationId?.trim());
}
