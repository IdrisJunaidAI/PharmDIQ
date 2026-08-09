import { randomUUID } from "crypto";
import { sanitizePromptText } from "@/domains/ai/prompt-builders/prompt-sanitizer";
import type { ConfidenceBand } from "@/domains/tasks/confidence-engine";
import type { TaskCandidateValidationStatus } from "@/domains/tasks/task-candidate-business-rules";

/** In-memory AI decision trace prepared for future audit persistence. */
export interface AIDecisionTrace {
  traceId: string;
  taskCandidateId?: string;
  sourceRecordIds: string[];
  promptVersion: string;
  modelProfile: string;
  provider: string;
  modelName: string;
  confidenceScore: number;
  confidenceBand: ConfidenceBand;
  extractionReason: string;
  businessRulesApplied: string[];
  warnings: string[];
  validationStatus: TaskCandidateValidationStatus;
  createdAt: string;
}

/** Input for creating a safe AI decision trace. */
export interface CreateAIDecisionTraceInput extends Omit<AIDecisionTrace, "traceId" | "createdAt"> {
  traceId?: string;
  createdAt?: string;
}

/** Redacts secret-like text before it enters explainability metadata or decision traces. */
export function redactSensitiveDecisionTraceText(value: string) {
  return sanitizePromptText(value).value;
}

/** Creates an in-memory AI decision trace without persisting audit data. */
export function createAIDecisionTrace(input: CreateAIDecisionTraceInput): AIDecisionTrace {
  return {
    traceId: input.traceId ?? randomUUID(),
    taskCandidateId: input.taskCandidateId,
    sourceRecordIds: [...input.sourceRecordIds],
    promptVersion: input.promptVersion,
    modelProfile: input.modelProfile,
    provider: input.provider,
    modelName: input.modelName,
    confidenceScore: input.confidenceScore,
    confidenceBand: input.confidenceBand,
    extractionReason: redactSensitiveDecisionTraceText(input.extractionReason),
    businessRulesApplied: [...input.businessRulesApplied],
    warnings: input.warnings.map(redactSensitiveDecisionTraceText),
    validationStatus: input.validationStatus,
    createdAt: input.createdAt ?? new Date().toISOString()
  };
}
