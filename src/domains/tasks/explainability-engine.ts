import {
  createAIDecisionTrace,
  redactSensitiveDecisionTraceText,
  type AIDecisionTrace
} from "@/domains/tasks/ai-decision-trace";
import {
  evaluateTaskCandidateConfidence,
  type TaskCandidateConfidenceEvaluation
} from "@/domains/tasks/confidence-engine";
import type { TaskCandidate } from "@/domains/tasks/task-candidate-extractor";
import type { TaskCandidateEvidence } from "@/domains/tasks/task-candidate-business-rules";

/** Structured explanation metadata prepared for future human review and audit. */
export interface TaskCandidateExplainabilityMetadata {
  taskCandidateId?: string;
  sourceEvidence: {
    sourceRecordIds: string[];
    evidenceAvailable: boolean;
  };
  extractionReason: string;
  confidence: {
    score: number;
    adjustedScore: number;
    band: TaskCandidateConfidenceEvaluation["confidenceBand"];
  };
  businessRulesApplied: string[];
  validationWarnings: string[];
  humanReview: {
    requiresHumanReview: boolean;
    reviewReason: string[];
    reviewPriority: TaskCandidateConfidenceEvaluation["reviewPriority"];
  };
  aiDecisionTrace: AIDecisionTrace;
}

/** Input accepted by the Explainability Engine. */
export interface GenerateTaskCandidateExplanationInput {
  candidate: TaskCandidate;
  evidence?: TaskCandidateEvidence;
  confidenceEvaluation?: TaskCandidateConfidenceEvaluation;
  taskCandidateId?: string;
  traceId?: string;
  createdAt?: string;
}

function sourceRecordIds(candidate: TaskCandidate, evidence: TaskCandidateEvidence | undefined) {
  return [...(evidence?.sourceRecordIds ?? [candidate.sourceRecordId])];
}

/** Generates structured explanation metadata and an in-memory AI decision trace for a Task Candidate. */
export function generateTaskCandidateExplainabilityMetadata(
  input: GenerateTaskCandidateExplanationInput
): TaskCandidateExplainabilityMetadata {
  const confidenceEvaluation =
    input.confidenceEvaluation ?? evaluateTaskCandidateConfidence(input.candidate, input.evidence);
  const ids = sourceRecordIds(input.candidate, input.evidence);
  const extractionReason = redactSensitiveDecisionTraceText(input.candidate.extractionReason);
  const aiDecisionTrace = createAIDecisionTrace({
    traceId: input.traceId,
    taskCandidateId: input.taskCandidateId,
    sourceRecordIds: ids,
    promptVersion: input.candidate.promptVersion,
    modelProfile: input.candidate.modelProfile,
    provider: input.candidate.llmProvider,
    modelName: input.candidate.modelVersion,
    confidenceScore: confidenceEvaluation.adjustedConfidenceScore,
    confidenceBand: confidenceEvaluation.confidenceBand,
    extractionReason,
    businessRulesApplied: confidenceEvaluation.businessRulesApplied,
    warnings: confidenceEvaluation.warnings,
    validationStatus: confidenceEvaluation.validationStatus,
    createdAt: input.createdAt
  });

  return {
    taskCandidateId: input.taskCandidateId,
    sourceEvidence: {
      sourceRecordIds: ids,
      evidenceAvailable: ids.length > 0 && ids.includes(input.candidate.sourceRecordId)
    },
    extractionReason,
    confidence: {
      score: confidenceEvaluation.normalizedConfidenceScore,
      adjustedScore: confidenceEvaluation.adjustedConfidenceScore,
      band: confidenceEvaluation.confidenceBand
    },
    businessRulesApplied: confidenceEvaluation.businessRulesApplied,
    validationWarnings: confidenceEvaluation.warnings,
    humanReview: {
      requiresHumanReview: confidenceEvaluation.requiresHumanReview,
      reviewReason: confidenceEvaluation.reviewReason,
      reviewPriority: confidenceEvaluation.reviewPriority
    },
    aiDecisionTrace
  };
}
