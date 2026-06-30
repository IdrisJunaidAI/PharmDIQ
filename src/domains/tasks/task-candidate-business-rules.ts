import type { TaskCandidate } from "@/domains/tasks/task-candidate-extractor";

/** Human review priority assigned by task candidate business rules. */
export type HumanReviewPriority = "Low" | "Medium" | "High" | "Critical";

/** Validation status for evaluated AI task candidates and decision traces. */
export type TaskCandidateValidationStatus = "passed" | "warning" | "requires_review" | "failed";

/** Source evidence available to the business rule validator. */
export interface TaskCandidateEvidence {
  sourceRecordIds?: readonly string[];
  sourceText?: string;
  dueDateEvidence?: string | null;
  ownerEvidence?: string | null;
}

/** Human review flags produced by the business rule validator. */
export interface HumanReviewFlags {
  requiresHumanReview: boolean;
  reviewReason: string[];
  reviewPriority: HumanReviewPriority;
}

/** Business rule validation result for a Task Candidate. */
export interface TaskCandidateBusinessRuleEvaluation extends HumanReviewFlags {
  businessRulesApplied: string[];
  warnings: string[];
  validationStatus: TaskCandidateValidationStatus;
}

const priorityRank: Record<HumanReviewPriority, number> = {
  Low: 1,
  Medium: 2,
  High: 3,
  Critical: 4
};

function maxPriority(current: HumanReviewPriority, next: HumanReviewPriority) {
  return priorityRank[next] > priorityRank[current] ? next : current;
}

function addReview(
  evaluation: TaskCandidateBusinessRuleEvaluation,
  reason: string,
  priority: HumanReviewPriority,
  warning = reason
) {
  evaluation.requiresHumanReview = true;
  evaluation.reviewReason.push(reason);
  evaluation.reviewPriority = maxPriority(evaluation.reviewPriority, priority);
  evaluation.warnings.push(warning);
}

function sourceText(candidate: TaskCandidate, evidence: TaskCandidateEvidence) {
  return [evidence.sourceText, candidate.context, candidate.description, candidate.summary, candidate.extractionReason]
    .filter(Boolean)
    .join(" ");
}

function sourceEvidenceIds(candidate: TaskCandidate, evidence: TaskCandidateEvidence) {
  return evidence.sourceRecordIds ?? [candidate.sourceRecordId];
}

function hasDateEvidence(candidate: TaskCandidate, evidence: TaskCandidateEvidence) {
  if (!candidate.dueDate) return true;
  if (evidence.dueDateEvidence?.trim()) return true;
  return new RegExp(candidate.dueDate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(sourceText(candidate, evidence));
}

function hasOwnerEvidence(candidate: TaskCandidate, evidence: TaskCandidateEvidence) {
  if (!candidate.owner) return true;
  if (evidence.ownerEvidence?.trim()) return true;
  return sourceText(candidate, evidence).toLowerCase().includes(candidate.owner.toLowerCase());
}

function isVagueNextAction(value: string) {
  const normalized = value.toLowerCase().replace(/\s+/g, " ").trim();
  return (
    normalized.length < 24 ||
    normalized === "follow up" ||
    normalized === "review" ||
    normalized === "review source" ||
    normalized === "review the source" ||
    normalized.includes("review the candidate")
  );
}

function hasEscalationLanguage(value: string) {
  return /\bescalat|\burgent\b|\bcritical\b|\bblocked\b|\boverdue\b/i.test(value);
}

function hasExecutiveApprovalLanguage(value: string) {
  return /\bapproval\b|\bapprove\b|\bsign[- ]?off\b|\bfounder approval\b|\bexecutive approval\b/i.test(value);
}

function hasComplianceLanguage(value: string) {
  return /\bcompliance\b|\bregulatory\b|\bpatient safety\b|\binspection\b|\baudit\b|\bquality\b/i.test(value);
}

/** Applies business validation rules and human review flags to a Task Candidate. */
export function evaluateTaskCandidateBusinessRules(
  candidate: TaskCandidate,
  evidence: TaskCandidateEvidence = {}
): TaskCandidateBusinessRuleEvaluation {
  const evaluation: TaskCandidateBusinessRuleEvaluation = {
    requiresHumanReview: false,
    reviewReason: [],
    reviewPriority: "Low",
    businessRulesApplied: [
      "source_evidence_required",
      "due_date_evidence_required",
      "owner_evidence_required",
      "next_action_specificity_required",
      "escalation_language_review",
      "executive_approval_review",
      "compliance_language_review"
    ],
    warnings: [],
    validationStatus: "passed"
  };
  const ids = sourceEvidenceIds(candidate, evidence);
  const text = sourceText(candidate, evidence);

  if (ids.length === 0 || !ids.includes(candidate.sourceRecordId)) {
    addReview(evaluation, "Missing source evidence", "High", "High confidence is not allowed without source evidence.");
  }

  if (!candidate.owner) {
    addReview(evaluation, "Missing owner", "Medium", "Candidate requires human review because owner is missing.");
  } else if (!hasOwnerEvidence(candidate, evidence)) {
    addReview(evaluation, "Inferred owner", "Medium", "Owner appears inferred and needs human review.");
  }

  if (candidate.dueDate && !hasDateEvidence(candidate, evidence)) {
    addReview(evaluation, "Inferred deadline", "Medium", "Due date appears inferred without direct due date evidence.");
  }

  if (isVagueNextAction(candidate.nextAction)) {
    addReview(evaluation, "Vague next action", "Medium", "Next action is too vague for confident execution.");
  }

  if (hasEscalationLanguage(text)) {
    addReview(evaluation, "Possible escalation language", "High", "Candidate contains possible escalation language.");
  }

  if (hasExecutiveApprovalLanguage(text)) {
    addReview(evaluation, "Executive approval required", "High", "Candidate contains executive approval language.");
  }

  if (hasComplianceLanguage(text)) {
    addReview(evaluation, "Possible compliance sensitivity", "High", "Candidate contains compliance-sensitive language.");
  }

  if (candidate.confidenceScore < 0.5) {
    addReview(evaluation, "Low confidence", "Medium", "Candidate confidence is below the medium threshold.");
  }

  evaluation.reviewReason = [...new Set(evaluation.reviewReason)];
  evaluation.warnings = [...new Set(evaluation.warnings)];
  evaluation.validationStatus = evaluation.requiresHumanReview ? "requires_review" : "passed";

  return evaluation;
}
