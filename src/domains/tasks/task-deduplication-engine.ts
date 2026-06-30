import { assignConfidenceBand, type ConfidenceBand } from "@/domains/tasks/confidence-engine";
import type { TaskCandidate } from "@/domains/tasks/task-candidate-extractor";
import type { BusinessImpact, RiskLevel, TaskIntelligence } from "@/lib/types";

/** Advisory deduplication outcomes returned before Task persistence exists. */
export type TaskDeduplicationOutcomeType =
  | "new_candidate"
  | "possible_duplicate"
  | "related_candidate"
  | "possible_update"
  | "requires_human_review";

/** Safe task-like record used for advisory comparisons without mutating Task records. */
export interface TaskLikeDeduplicationRecord {
  id: string;
  sourceRecordId?: string | null;
  sourceReference?: string | null;
  conversationId?: string | null;
  externalMessageId?: string | null;
  internetMessageId?: string | null;
  title: string;
  nextAction: string;
  owner?: string | null;
  requestor?: string | null;
  company?: string | null;
  businessUnit?: string | null;
  dueDate?: string | null;
  riskLevel?: RiskLevel | null;
  businessImpact?: BusinessImpact | null;
  context?: string | null;
  dependencies?: string[];
  stakeholders?: string[];
  status?: string | null;
}

/** Optional source and candidate metadata used by deterministic deduplication comparisons. */
export interface TaskCandidateDeduplicationMetadata {
  candidateId?: string;
  sourceRecordId?: string;
  conversationId?: string | null;
  externalMessageId?: string | null;
  internetMessageId?: string | null;
  sourceEvidenceAvailable?: boolean;
}

/** Safe, structured evidence for a deterministic deduplication signal. */
export interface TaskDeduplicationEvidence {
  signal: string;
  score: number;
  weight: number;
  matchedRecordId?: string;
  matchedCandidateId?: string;
}

/** Advisory in-memory deduplication result. */
export interface TaskDeduplicationOutcome {
  candidateId?: string;
  sourceRecordId: string;
  outcome: TaskDeduplicationOutcomeType;
  matchedRecordIds: string[];
  matchedCandidateIds: string[];
  similarityScore: number;
  deduplicationConfidence: number;
  deduplicationConfidenceBand: ConfidenceBand;
  humanReviewRequired: boolean;
  humanReviewReason: string[];
  evidence: TaskDeduplicationEvidence[];
  recommendedAction: string;
  createdAt: string;
}

/** Input for deduplicating a batch of Task Candidates without persistence. */
export interface DeduplicateTaskCandidatesInput {
  candidates: TaskCandidate[];
  existingRecords?: TaskLikeDeduplicationRecord[];
  candidateMetadata?: Record<string, TaskCandidateDeduplicationMetadata>;
  now?: () => Date;
}

interface ComparableTaskCandidate {
  candidate: TaskCandidate;
  candidateId?: string;
  sourceRecordId: string;
  conversationId?: string | null;
  externalMessageId?: string | null;
  internetMessageId?: string | null;
  sourceEvidenceAvailable: boolean;
}

interface ComparisonTarget {
  type: "record" | "candidate";
  id?: string;
  sourceRecordId?: string | null;
  sourceReference?: string | null;
  conversationId?: string | null;
  externalMessageId?: string | null;
  internetMessageId?: string | null;
  title: string;
  nextAction: string;
  owner?: string | null;
  requestor?: string | null;
  company?: string | null;
  businessUnit?: string | null;
  dueDate?: string | null;
  riskLevel?: RiskLevel | null;
  businessImpact?: BusinessImpact | null;
  context?: string | null;
  dependencies: string[];
  stakeholders: string[];
  candidateId?: string;
  status?: string | null;
}

interface ComparisonResult {
  target: ComparisonTarget;
  similarityScore: number;
  evidence: TaskDeduplicationEvidence[];
  humanReviewReason: string[];
  exactSourceMatch: boolean;
  sameConversation: boolean;
  ownerConflict: boolean;
  dueDateConflict: boolean;
  sameSourceDifferentAction: boolean;
}

const STOP_WORDS = new Set(["a", "an", "and", "are", "before", "for", "in", "of", "on", "or", "the", "to", "with"]);

function normalizeText(value: string | null | undefined) {
  return (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizedTokens(value: string | null | undefined) {
  return normalizeText(value)
    .split(" ")
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

function textSimilarity(left: string | null | undefined, right: string | null | undefined) {
  const leftTokens = new Set(normalizedTokens(left));
  const rightTokens = new Set(normalizedTokens(right));
  if (!leftTokens.size || !rightTokens.size) return 0;

  const intersection = [...leftTokens].filter((token) => rightTokens.has(token)).length;
  const union = new Set([...leftTokens, ...rightTokens]).size;
  return intersection / union;
}

function overlapScore(left: string[] | undefined, right: string[] | undefined) {
  const leftTokens = new Set((left ?? []).flatMap(normalizedTokens));
  const rightTokens = new Set((right ?? []).flatMap(normalizedTokens));
  if (!leftTokens.size || !rightTokens.size) return 0;

  const intersection = [...leftTokens].filter((token) => rightTokens.has(token)).length;
  const union = new Set([...leftTokens, ...rightTokens]).size;
  return intersection / union;
}

function exactNormalizedMatch(left: string | null | undefined, right: string | null | undefined) {
  const normalizedLeft = normalizeText(left);
  const normalizedRight = normalizeText(right);
  return Boolean(normalizedLeft && normalizedRight && normalizedLeft === normalizedRight);
}

function roundedScore(value: number) {
  return Number(Math.min(Math.max(value, 0), 1).toFixed(2));
}

function firstString(...values: Array<string | null | undefined>) {
  return values.find((value) => Boolean(value?.trim()));
}

function metadataForCandidate(
  candidate: TaskCandidate,
  metadata: Record<string, TaskCandidateDeduplicationMetadata> | undefined
): TaskCandidateDeduplicationMetadata {
  return metadata?.[candidate.sourceRecordId] ?? {};
}

function comparableCandidate(
  candidate: TaskCandidate,
  metadata: Record<string, TaskCandidateDeduplicationMetadata> | undefined
): ComparableTaskCandidate {
  const candidateMetadata = metadataForCandidate(candidate, metadata);

  return {
    candidate,
    candidateId: candidateMetadata.candidateId,
    sourceRecordId: candidateMetadata.sourceRecordId ?? candidate.sourceRecordId,
    conversationId: candidateMetadata.conversationId,
    externalMessageId: candidateMetadata.externalMessageId,
    internetMessageId: candidateMetadata.internetMessageId,
    sourceEvidenceAvailable: candidateMetadata.sourceEvidenceAvailable ?? Boolean(candidate.sourceRecordId)
  };
}

function candidateTarget(candidate: ComparableTaskCandidate): ComparisonTarget {
  return {
    type: "candidate",
    id: candidate.candidateId,
    candidateId: candidate.candidateId,
    sourceRecordId: candidate.sourceRecordId,
    conversationId: candidate.conversationId,
    externalMessageId: candidate.externalMessageId,
    internetMessageId: candidate.internetMessageId,
    title: candidate.candidate.taskTitle,
    nextAction: candidate.candidate.nextAction,
    owner: candidate.candidate.owner,
    requestor: candidate.candidate.requestor,
    company: candidate.candidate.company,
    businessUnit: candidate.candidate.businessUnit,
    dueDate: candidate.candidate.dueDate,
    riskLevel: candidate.candidate.riskLevel,
    businessImpact: candidate.candidate.businessImpact,
    context: candidate.candidate.context,
    dependencies: candidate.candidate.dependencies,
    stakeholders: candidate.candidate.stakeholders
  };
}

function recordTarget(record: TaskLikeDeduplicationRecord): ComparisonTarget {
  return {
    type: "record",
    id: record.id,
    sourceRecordId: record.sourceRecordId,
    sourceReference: record.sourceReference,
    conversationId: record.conversationId,
    externalMessageId: record.externalMessageId,
    internetMessageId: record.internetMessageId,
    title: record.title,
    nextAction: record.nextAction,
    owner: record.owner,
    requestor: record.requestor,
    company: record.company,
    businessUnit: record.businessUnit,
    dueDate: record.dueDate,
    riskLevel: record.riskLevel,
    businessImpact: record.businessImpact,
    context: record.context,
    dependencies: record.dependencies ?? [],
    stakeholders: record.stakeholders ?? [],
    status: record.status
  };
}

function compareSignal(
  evidence: TaskDeduplicationEvidence[],
  signal: string,
  score: number,
  weight: number,
  target: ComparisonTarget
) {
  const rounded = roundedScore(score);
  if (rounded <= 0) return 0;

  evidence.push({
    signal,
    score: rounded,
    weight,
    matchedRecordId: target.type === "record" ? target.id : undefined,
    matchedCandidateId: target.type === "candidate" ? target.candidateId : undefined
  });

  return rounded * weight;
}

function hasHighBusinessImpact(candidate: TaskCandidate) {
  return ["Compliance Exposure", "Financial Exposure", "Strategic Outcome", "Operational Continuity"].includes(
    candidate.businessImpact
  );
}

function hasHighRisk(candidate: TaskCandidate) {
  return candidate.riskLevel === "High" || candidate.riskLevel === "Severe" || candidate.priority === "Critical";
}

function conflictingField(left: string | null | undefined, right: string | null | undefined) {
  return Boolean(left && right && !exactNormalizedMatch(left, right));
}

function compareCandidateToTarget(candidate: ComparableTaskCandidate, target: ComparisonTarget): ComparisonResult {
  const evidence: TaskDeduplicationEvidence[] = [];
  const reviewReasons: string[] = [];
  const task = candidate.candidate;
  const targetSourceReference = firstString(target.sourceRecordId, target.sourceReference);
  const exactSourceMatch =
    exactNormalizedMatch(candidate.sourceRecordId, targetSourceReference) ||
    exactNormalizedMatch(candidate.externalMessageId, firstString(target.externalMessageId, target.internetMessageId));
  const sameConversation = exactNormalizedMatch(candidate.conversationId, target.conversationId);
  const titleScore = textSimilarity(task.taskTitle, target.title);
  const actionScore = textSimilarity(task.nextAction, target.nextAction);
  const contextScore = textSimilarity(task.context, target.context);
  const dependencyScore = overlapScore(task.dependencies, target.dependencies);
  const stakeholderScore = overlapScore(task.stakeholders, target.stakeholders);
  const ownerConflict = conflictingField(task.owner, target.owner);
  const dueDateConflict = Boolean(task.dueDate && target.dueDate && task.dueDate.slice(0, 10) !== target.dueDate.slice(0, 10));
  const sameSourceDifferentAction = exactSourceMatch && actionScore < 0.55;

  let weightedScore = 0;
  weightedScore += compareSignal(evidence, "exact_source_record_match", exactSourceMatch ? 1 : 0, 0.55, target);
  weightedScore += compareSignal(
    evidence,
    "same_conversation",
    sameConversation && !exactSourceMatch ? 1 : sameConversation ? 0.7 : 0,
    0.24,
    target
  );
  weightedScore += compareSignal(evidence, "similar_title", titleScore, 0.28, target);
  weightedScore += compareSignal(evidence, "similar_next_action", actionScore, 0.24, target);
  weightedScore += compareSignal(evidence, "same_owner", exactNormalizedMatch(task.owner, target.owner) ? 1 : 0, 0.08, target);
  weightedScore += compareSignal(
    evidence,
    "same_requestor",
    exactNormalizedMatch(task.requestor, target.requestor) ? 1 : 0,
    0.05,
    target
  );
  weightedScore += compareSignal(
    evidence,
    "same_company_or_business_unit",
    exactNormalizedMatch(task.company, target.company) || exactNormalizedMatch(task.businessUnit, target.businessUnit)
      ? 1
      : 0,
    0.06,
    target
  );
  weightedScore += compareSignal(
    evidence,
    "same_due_date",
    task.dueDate && target.dueDate && task.dueDate.slice(0, 10) === target.dueDate.slice(0, 10) ? 1 : 0,
    0.08,
    target
  );
  weightedScore += compareSignal(evidence, "similar_context", contextScore, 0.12, target);
  weightedScore += compareSignal(evidence, "same_dependency", dependencyScore, 0.04, target);
  weightedScore += compareSignal(evidence, "same_stakeholder", stakeholderScore, 0.04, target);

  if (ownerConflict) reviewReasons.push("Owner conflicts with a matched item.");
  if (dueDateConflict) reviewReasons.push("Due date conflicts with a matched item.");
  if (sameSourceDifferentAction) reviewReasons.push("Same source has different next actions.");

  const similarityScore = roundedScore(
    exactSourceMatch ? Math.max(weightedScore, 0.9) : sameConversation ? Math.max(weightedScore, 0.5) : weightedScore
  );

  return {
    target,
    similarityScore,
    evidence,
    humanReviewReason: reviewReasons,
    exactSourceMatch,
    sameConversation,
    ownerConflict,
    dueDateConflict,
    sameSourceDifferentAction
  };
}

function outcomeFromComparison(
  candidate: ComparableTaskCandidate,
  comparison: ComparisonResult | undefined,
  reviewReasons: string[]
): TaskDeduplicationOutcomeType {
  const score = comparison?.similarityScore ?? 0;

  if (comparison?.sameSourceDifferentAction || candidate.candidate.confidenceScore < 0.5) return "requires_human_review";
  if (!comparison || score < 0.5) return reviewReasons.length ? "requires_human_review" : "new_candidate";
  if (comparison.ownerConflict || comparison.dueDateConflict) return "possible_update";
  if (score >= 0.85 || comparison.exactSourceMatch) return "possible_duplicate";
  if (comparison.target.type === "record" && score >= 0.65) return "possible_update";
  if (comparison.sameConversation || score >= 0.5) return "related_candidate";
  return "new_candidate";
}

function recommendedAction(outcome: TaskDeduplicationOutcomeType, reviewRequired: boolean) {
  if (outcome === "new_candidate" && !reviewRequired) return "Treat as a new advisory candidate for future review.";
  if (outcome === "possible_duplicate") return "Review matched evidence before allowing any future task creation.";
  if (outcome === "possible_update") return "Review whether this candidate updates an existing task-like item.";
  if (outcome === "related_candidate") return "Review related context before deciding whether to create a separate task.";
  return "Route to human review before any future task creation or merge decision.";
}

function taskCandidateReviewReasons(candidate: ComparableTaskCandidate, comparison?: ComparisonResult) {
  const reasons = [...(comparison?.humanReviewReason ?? [])];

  if (!candidate.sourceEvidenceAvailable) reasons.push("Source evidence is missing.");
  if ((comparison?.similarityScore ?? 0) >= 0.5 && (comparison?.similarityScore ?? 0) < 0.75) {
    reasons.push("Similarity is medium but not decisive.");
  }
  if (comparison?.target.type === "record" && comparison.similarityScore >= 0.5 && comparison.similarityScore < 0.85) {
    reasons.push("Candidate may update an existing item.");
  }
  if (comparison?.sameConversation && comparison.similarityScore < 0.85) {
    reasons.push("Candidate is related by conversation but not a decisive duplicate.");
  }
  if (hasHighBusinessImpact(candidate.candidate)) reasons.push("Business impact is high.");
  if (hasHighRisk(candidate.candidate)) reasons.push("Risk level or priority is high.");
  if (candidate.candidate.confidenceScore < 0.5) reasons.push("Candidate confidence is low.");

  return [...new Set(reasons)];
}

function bestComparison(comparisons: ComparisonResult[]) {
  return comparisons.sort((left, right) => right.similarityScore - left.similarityScore)[0];
}

/** Converts an existing TaskIntelligence fixture into a task-like deduplication record. */
export function taskLikeRecordFromTaskIntelligence(task: TaskIntelligence): TaskLikeDeduplicationRecord {
  return {
    id: task.id,
    sourceReference: task.sourceReference,
    title: task.title,
    nextAction: task.nextAction,
    owner: task.owner,
    requestor: task.requestor,
    company: task.companyOrBusinessUnit,
    businessUnit: task.companyOrBusinessUnit,
    dueDate: task.dueDate,
    riskLevel: task.riskLevel,
    businessImpact: task.businessImpact,
    context: task.context,
    dependencies: task.dependencies,
    stakeholders: task.stakeholders,
    status: task.status
  };
}

/** Deterministic, advisory Task Candidate deduplication engine. */
export class TaskDeduplicationEngine {
  deduplicateCandidates(input: DeduplicateTaskCandidatesInput): TaskDeduplicationOutcome[] {
    const now = input.now ?? (() => new Date());
    const candidates = input.candidates.map((candidate) => comparableCandidate(candidate, input.candidateMetadata));
    const recordTargets = (input.existingRecords ?? []).map(recordTarget);
    const candidateTargets = candidates.map(candidateTarget);

    return candidates.map((candidate, index) => {
      const comparisonTargets = [
        ...recordTargets,
        ...candidateTargets.filter((_, targetIndex) => targetIndex !== index)
      ];
      const comparisons = comparisonTargets.map((target) => compareCandidateToTarget(candidate, target));
      const comparison = bestComparison(comparisons);
      const reviewReasons = taskCandidateReviewReasons(candidate, comparison);
      const outcome = outcomeFromComparison(candidate, comparison, reviewReasons);
      const humanReviewRequired = outcome !== "new_candidate" || reviewReasons.length > 0;
      const similarityScore = comparison?.similarityScore ?? 0;
      const deduplicationConfidence = roundedScore(
        outcome === "new_candidate" && !humanReviewRequired ? Math.max(0.75, 1 - similarityScore) : similarityScore
      );

      return {
        candidateId: candidate.candidateId,
        sourceRecordId: candidate.sourceRecordId,
        outcome,
        matchedRecordIds:
          comparison?.target.type === "record" && comparison.target.id && comparison.similarityScore >= 0.5
            ? [comparison.target.id]
            : [],
        matchedCandidateIds:
          comparison?.target.type === "candidate" && comparison.target.candidateId && comparison.similarityScore >= 0.5
            ? [comparison.target.candidateId]
            : [],
        similarityScore,
        deduplicationConfidence,
        deduplicationConfidenceBand: assignConfidenceBand(deduplicationConfidence),
        humanReviewRequired,
        humanReviewReason: humanReviewRequired ? reviewReasons : [],
        evidence: comparison?.similarityScore ? comparison.evidence : [],
        recommendedAction: recommendedAction(outcome, humanReviewRequired),
        createdAt: now().toISOString()
      };
    });
  }
}

/** Creates the default advisory Task Deduplication Engine. */
export function createTaskDeduplicationEngine() {
  return new TaskDeduplicationEngine();
}

/** Returns safe health components for advisory task deduplication readiness. */
export function getTaskDeduplicationHealth() {
  return {
    taskDeduplicationEngine: {
      status: "healthy" as const,
      message: "Task Deduplication Engine can return in-memory advisory recommendations."
    },
    similarityEngine: {
      status: "healthy" as const,
      message: "Similarity Engine uses deterministic source, conversation, text, owner, date, and stakeholder signals."
    },
    batchDeduplication: {
      status: "configured" as const,
      message: "Batch Deduplication can compare candidates in the same extraction batch without creating Tasks."
    },
    humanReviewRules: {
      status: "healthy" as const,
      message: "Human Review Rules flag medium similarity, conflicts, updates, related candidates, high risk, and low confidence."
    }
  };
}
