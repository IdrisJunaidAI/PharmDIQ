import {
  redactError,
  redactOperationalMetadata,
  redactStringValue
} from "@/domains/observability/redaction";
import type { LogSink, StructuredLogEvent, StructuredLogInput } from "@/domains/observability/log-types";

const noopSink: LogSink = () => undefined;

export function createStructuredLogEvent(input: StructuredLogInput): StructuredLogEvent {
  const event: StructuredLogEvent = {
    timestamp: (input.timestamp ?? new Date()).toISOString(),
    level: input.level,
    message: redactStringValue(input.message),
    component: input.component,
    operation: input.operation
  };

  if (input.requestId) event.requestId = input.requestId;
  if (input.correlationId) event.correlationId = input.correlationId;
  if (input.workflowId) event.workflowId = input.workflowId;
  if (input.sourceRecordId) event.sourceRecordId = input.sourceRecordId;
  if (input.taskCandidateId) event.taskCandidateId = input.taskCandidateId;
  if (input.auditEventId) event.auditEventId = input.auditEventId;
  if (input.status) event.status = input.status;
  if (typeof input.durationMs === "number") event.durationMs = input.durationMs;
  if (input.metadata) event.metadata = redactOperationalMetadata(input.metadata);
  if (input.warnings?.length) event.warnings = input.warnings.map((warning) => redactStringValue(String(warning)));
  if (input.errors?.length) event.errors = input.errors.map(redactError);

  return event;
}

export function createSafeLogger(sink: LogSink = noopSink) {
  const emit = (input: StructuredLogInput) => {
    const event = createStructuredLogEvent(input);
    sink(event);
    return event;
  };

  return {
    emit,
    debug(input: Omit<StructuredLogInput, "level">) {
      return emit({ ...input, level: "debug" });
    },
    info(input: Omit<StructuredLogInput, "level">) {
      return emit({ ...input, level: "info" });
    },
    warn(input: Omit<StructuredLogInput, "level">) {
      return emit({ ...input, level: "warn" });
    },
    error(input: Omit<StructuredLogInput, "level">) {
      return emit({ ...input, level: "error" });
    }
  };
}
