export type LogLevel = "debug" | "info" | "warn" | "error";

export type OperationalStatus =
  | "started"
  | "succeeded"
  | "failed"
  | "blocked"
  | "skipped"
  | "degraded";

export type SafeMetadataValue =
  | string
  | number
  | boolean
  | null
  | SafeMetadataValue[]
  | { [key: string]: SafeMetadataValue };

export type SafeMetadata = Record<string, SafeMetadataValue>;

export interface StructuredLogEvent {
  timestamp: string;
  level: LogLevel;
  message: string;
  component: string;
  operation: string;
  requestId?: string;
  correlationId?: string;
  workflowId?: string;
  sourceRecordId?: string;
  taskCandidateId?: string;
  auditEventId?: string;
  status?: OperationalStatus;
  durationMs?: number;
  metadata?: SafeMetadata;
  warnings?: string[];
  errors?: string[];
}

export interface StructuredLogInput {
  level: LogLevel;
  message: string;
  component: string;
  operation: string;
  requestId?: string;
  correlationId?: string;
  workflowId?: string;
  sourceRecordId?: string;
  taskCandidateId?: string;
  auditEventId?: string;
  status?: OperationalStatus;
  durationMs?: number;
  metadata?: Record<string, unknown>;
  warnings?: string[];
  errors?: unknown[];
  timestamp?: Date;
}

export type LogSink = (event: StructuredLogEvent) => void;
