import type { TaskCandidate } from "@/domains/tasks/task-candidate-extractor";
import {
  evaluateTaskCandidateBusinessRules,
  type HumanReviewFlags,
  type TaskCandidateBusinessRuleEvaluation,
  type TaskCandidateEvidence,
  type TaskCandidateValidationStatus
} from "@/domains/tasks/task-candidate-business-rules";

/** Confidence bands for AI-generated Task Candidates. */
export type ConfidenceBand = "Very High" | "High" | "Medium" | "Low";

/** Evaluated Task Candidate with confidence, business rules, and human review flags. */
export interface TaskCandidateConfidenceEvaluation extends HumanReviewFlags {
  confidenceScore: number;
  normalizedConfidenceScore: number;
  adjustedConfidenceScore: number;
  confidenceBand: ConfidenceBand;
  isLowConfidence: boolean;
  businessRulesApplied: string[];
  warnings: string[];
  validationStatus: TaskCandidateValidationStatus;
  businessRuleEvaluation: TaskCandidateBusinessRuleEvaluation;
}

/** Safe typed error emitted when AI confidence values are invalid. */
export class ConfidenceValidationError extends Error {
  readonly code: string;

  constructor(params: { code: string; message: string }) {
    super(params.message);
    this.name = "ConfidenceValidationError";
    this.code = params.code;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message
    };
  }
}

/** Normalizes a Task Candidate confidence score to two decimal places. */
export function normalizeConfidenceScore(score: number) {
  if (!Number.isFinite(score)) {
    throw new ConfidenceValidationError({
      code: "invalid_confidence_score",
      message: "Confidence score must be a finite number."
    });
  }

  if (score < 0 || score > 1) {
    throw new ConfidenceValidationError({
      code: "confidence_score_out_of_range",
      message: "Confidence score must be between 0 and 1."
    });
  }

  return Number(score.toFixed(2));
}

/** Assigns a confidence band for a normalized confidence score. */
export function assignConfidenceBand(score: number): ConfidenceBand {
  const normalized = normalizeConfidenceScore(score);
  if (normalized >= 0.9) return "Very High";
  if (normalized >= 0.75) return "High";
  if (normalized >= 0.5) return "Medium";
  return "Low";
}

function applyBusinessRuleConfidenceCaps(score: number, rules: TaskCandidateBusinessRuleEvaluation) {
  const warnings = rules.warnings.join(" ");

  if (/source evidence/i.test(warnings)) return Math.min(score, 0.74);
  if (/due date appears inferred/i.test(warnings)) return Math.min(score, 0.74);
  return score;
}

/** Evaluates confidence, confidence band, business rules, and human review flags for a Task Candidate. */
export function evaluateTaskCandidateConfidence(
  candidate: TaskCandidate,
  evidence: TaskCandidateEvidence = {}
): TaskCandidateConfidenceEvaluation {
  const normalizedConfidenceScore = normalizeConfidenceScore(candidate.confidenceScore);
  const businessRuleEvaluation = evaluateTaskCandidateBusinessRules(candidate, evidence);
  const adjustedConfidenceScore = normalizeConfidenceScore(
    applyBusinessRuleConfidenceCaps(normalizedConfidenceScore, businessRuleEvaluation)
  );
  const confidenceBand = assignConfidenceBand(adjustedConfidenceScore);
  const isLowConfidence = confidenceBand === "Low";
  const reviewReason = [...businessRuleEvaluation.reviewReason];

  if (isLowConfidence && !reviewReason.includes("Low confidence")) {
    reviewReason.push("Low confidence");
  }

  return {
    confidenceScore: candidate.confidenceScore,
    normalizedConfidenceScore,
    adjustedConfidenceScore,
    confidenceBand,
    isLowConfidence,
    requiresHumanReview: businessRuleEvaluation.requiresHumanReview || isLowConfidence,
    reviewReason,
    reviewPriority: businessRuleEvaluation.reviewPriority,
    businessRulesApplied: businessRuleEvaluation.businessRulesApplied,
    warnings: businessRuleEvaluation.warnings,
    validationStatus: businessRuleEvaluation.requiresHumanReview || isLowConfidence ? "requires_review" : "passed",
    businessRuleEvaluation
  };
}

/** Returns safe health components for confidence and explainability readiness. */
export function getConfidenceExplainabilityHealth() {
  return {
    confidenceEngine: {
      status: "healthy" as const,
      message: "Confidence Engine can normalize confidence, assign bands, and apply human review flags."
    },
    explainabilityEngine: {
      status: "healthy" as const,
      message: "Explainability Engine can prepare structured explanation metadata for future audit traces."
    },
    businessRuleValidator: {
      status: "healthy" as const,
      message: "Business Rule Validator can flag missing evidence, inferred fields, escalation, and approval language."
    },
    aiDecisionTrace: {
      status: "configured" as const,
      message: "AI Decision Trace structure is available in memory and is not persisted."
    }
  };
}
