import {
  createAIGateway,
  createTaskExtractionPromptBuilder,
  type AIGateway,
  type AIGatewayResponse,
  type PromptPackage,
  type TaskExtractionPromptBuilder
} from "@/domains/ai";
import {
  businessImpacts,
  riskLevels,
  taskPriorities,
  type BusinessImpact,
  type RiskLevel,
  type TaskPriority
} from "@/lib/types";
import {
  createSourceRecordRepository,
  type SourceRecord,
  type SourceRecordRepository
} from "@/lib/source-records/source-record-repository";

const TASK_CANDIDATE_OUTPUT_SCHEMA = {
  name: "pharmdiq_task_candidate_extraction",
  version: "task-candidate-v1",
  description: "Advisory TaskCandidate output for human review. This must not create Task records.",
  requiredFields: [
    "taskTitle",
    "summary",
    "description",
    "sourceRecordId",
    "priority",
    "statusRecommendation",
    "context",
    "nextAction",
    "riskLevel",
    "businessImpact",
    "confidenceScore",
    "extractionReason"
  ] as const
};

const taskSignalPatterns = [
  /\bplease\b/i,
  /\bneed(?:s|ed)?\b/i,
  /\bmust\b/i,
  /\breview\b/i,
  /\bprepare\b/i,
  /\bprovide\b/i,
  /\bconfirm\b/i,
  /\bsend\b/i,
  /\bcomplete\b/i,
  /\bsubmit\b/i
];

const followUpPatterns = [/\bfollow\s*up\b/i, /\bwaiting on\b/i, /\bunanswered\b/i, /\bcheck in\b/i];
const approvalPatterns = [/\bapproval\b/i, /\bapprove\b/i, /\bsign[- ]?off\b/i, /\bauthori[sz]e\b/i];
const escalationPatterns = [/\bescalat/i, /\bblocked\b/i, /\boverdue\b/i, /\bcritical\b/i, /\burgent\b/i];
const meetingPrepPatterns = [/\bmeeting\b/i, /\bboard packet\b/i, /\bagenda\b/i, /\bprep(?:are|aration)?\b/i];
const decisionPatterns = [/\bdecision\b/i, /\bdecide\b/i, /\bchoose\b/i, /\bconfirm direction\b/i];
const highRiskPatterns = [/\bpatient safety\b/i, /\bregulatory\b/i, /\bcompliance\b/i, /\binspection\b/i, /\baudit\b/i];

/** Task Candidate status recommendations emitted before Task creation exists. */
export type TaskCandidateStatusRecommendation =
  | "Candidate - Ready for Human Review"
  | "Candidate - Needs Human Review"
  | "Candidate - Low Confidence Review Required";

/** Structured advisory Task Candidate produced from immutable Source Records. */
export interface TaskCandidate {
  taskTitle: string;
  summary: string;
  description: string;
  sourceRecordId: string;
  company: string | null;
  businessUnit: string | null;
  owner: string | null;
  requestor: string | null;
  stakeholders: string[];
  priority: TaskPriority;
  dueDate: string | null;
  statusRecommendation: TaskCandidateStatusRecommendation;
  context: string;
  nextAction: string;
  dependencies: string[];
  riskLevel: RiskLevel;
  businessImpact: BusinessImpact;
  confidenceScore: number;
  extractionReason: string;
  llmProvider: string;
  modelProfile: string;
  modelVersion: string;
  promptVersion: string;
  createdAt: string;
}

/** Result returned when extracting candidates from Source Records. */
export interface TaskCandidateExtractionResult {
  candidates: TaskCandidate[];
  promptPackages: PromptPackage[];
  metadata: {
    correlationId: string;
    sourceRecordCount: number;
    candidateCount: number;
    persistence: "not_persisted";
    deduplicationStatus: "not_performed";
  };
}

/** Safe typed error emitted by task candidate extraction and validation. */
export class TaskCandidateExtractionError extends Error {
  readonly code: string;
  readonly correlationId: string;
  readonly sourceRecordId?: string;

  constructor(params: { code: string; message: string; correlationId: string; sourceRecordId?: string }) {
    super(params.message);
    this.name = "TaskCandidateExtractionError";
    this.code = params.code;
    this.correlationId = params.correlationId;
    this.sourceRecordId = params.sourceRecordId;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      correlationId: this.correlationId,
      sourceRecordId: this.sourceRecordId
    };
  }
}

interface TaskCandidateExtractorOptions {
  repository?: SourceRecordRepository;
  aiGateway?: AIGateway;
  promptBuilder?: TaskExtractionPromptBuilder;
  now?: () => Date;
  modelProfile?: string;
}

interface SignalAnalysis {
  explicitTask: boolean;
  followUp: boolean;
  approval: boolean;
  deadline: boolean;
  meetingPreparation: boolean;
  waitingOnThirdParty: boolean;
  decisionRequest: boolean;
  highRiskCommitment: boolean;
  escalation: boolean;
  confidenceScore: number;
  extractionReason: string;
  dueDate: string | null;
}

function safeText(value: string | undefined, fallback: string, maxLength: number) {
  const normalized = value?.replace(/\s+/g, " ").trim();
  if (!normalized) return fallback;
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}...` : normalized;
}

function sourceText(sourceRecord: SourceRecord) {
  return [sourceRecord.title, sourceRecord.bodyPreview, sourceRecord.importance].filter(Boolean).join(" ");
}

function hasAny(patterns: RegExp[], value: string) {
  return patterns.some((pattern) => pattern.test(value));
}

function dateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

function safeDateFromMatch(value: string | undefined) {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : dateOnly(date);
}

function extractSafeDueDate(value: string, now: Date) {
  const isoDate = value.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  const parsedIsoDate = safeDateFromMatch(isoDate);
  if (parsedIsoDate) return parsedIsoDate;

  if (/\bby tomorrow\b|\bbefore tomorrow\b|\btomorrow\b/i.test(value)) {
    const tomorrow = new Date(now);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    return dateOnly(tomorrow);
  }

  return null;
}

function safeParticipantLabel(participant: SourceRecord["sender"]) {
  return safeText(participant.name ?? participant.email, "", 120) || null;
}

function safeStakeholders(sourceRecord: SourceRecord) {
  return sourceRecord.participants
    .map((participant) => safeText(participant.name ?? participant.email, "", 120))
    .filter((participant) => participant.length > 0);
}

function sourceMetadataString(sourceRecord: SourceRecord, key: string) {
  const value = sourceRecord.metadata[key];
  return typeof value === "string" && value.trim() ? safeText(value, "Unknown", 120) : null;
}

function analyzeSignals(sourceRecord: SourceRecord, now: Date): SignalAnalysis {
  const text = sourceText(sourceRecord);
  const explicitTask = hasAny(taskSignalPatterns, text);
  const followUp = hasAny(followUpPatterns, text);
  const approval = hasAny(approvalPatterns, text);
  const escalation = hasAny(escalationPatterns, text);
  const meetingPreparation = hasAny(meetingPrepPatterns, text);
  const decisionRequest = hasAny(decisionPatterns, text);
  const highRiskCommitment = hasAny(highRiskPatterns, text);
  const waitingOnThirdParty = /\bwaiting on\b/i.test(text);
  const dueDate = extractSafeDueDate(text, now);
  const deadline = Boolean(dueDate);
  const signalCount = [
    explicitTask,
    followUp,
    approval,
    escalation,
    meetingPreparation,
    decisionRequest,
    highRiskCommitment,
    waitingOnThirdParty,
    deadline
  ].filter(Boolean).length;

  const confidenceScore = Math.min(0.95, signalCount === 0 ? 0.28 : 0.42 + signalCount * 0.09);
  const reasons = [
    explicitTask ? "Task inferred from explicit request phrase." : undefined,
    followUp ? "Follow up inferred from follow-up or waiting language." : undefined,
    approval ? "Approval candidate inferred from approval language." : undefined,
    deadline ? "Deadline inferred from safe date language." : undefined,
    meetingPreparation ? "Meeting preparation inferred from meeting or board packet context." : undefined,
    decisionRequest ? "Executive decision request inferred from decision language." : undefined,
    highRiskCommitment ? "High risk commitment inferred from compliance or patient safety language." : undefined,
    escalation ? "Escalation inferred from urgent, blocked, overdue, or escalation language." : undefined
  ].filter((reason): reason is string => Boolean(reason));

  return {
    explicitTask,
    followUp,
    approval,
    deadline,
    meetingPreparation,
    waitingOnThirdParty,
    decisionRequest,
    highRiskCommitment,
    escalation,
    confidenceScore,
    extractionReason: reasons[0] ?? "Low confidence candidate created for future human review.",
    dueDate
  };
}

function priorityFromSignals(signals: SignalAnalysis, importance: string | undefined): TaskPriority {
  if (signals.confidenceScore < 0.5) return "Low";
  if (signals.highRiskCommitment && signals.escalation) return "Critical";
  if (signals.highRiskCommitment || signals.escalation || importance === "high") return "High";
  if (signals.deadline || signals.approval || signals.decisionRequest) return "Medium";
  return "Low";
}

function riskFromSignals(signals: SignalAnalysis): RiskLevel {
  if (signals.confidenceScore < 0.5) return "Low";
  if (signals.highRiskCommitment && /patient safety/i.test(signals.extractionReason)) return "Severe";
  if (signals.highRiskCommitment) return "High";
  if (signals.escalation || signals.approval || signals.deadline) return "Moderate";
  return "Low";
}

function businessImpactFromSignals(signals: SignalAnalysis, text: string): BusinessImpact {
  if (/investor|finance|budget|contract/i.test(text)) return "Financial Exposure";
  if (signals.highRiskCommitment) return "Compliance Exposure";
  if (signals.escalation) return "Operational Continuity";
  if (signals.decisionRequest) return "Strategic Outcome";
  return "Team Productivity";
}

function statusFromConfidence(confidenceScore: number): TaskCandidateStatusRecommendation {
  if (confidenceScore < 0.5) return "Candidate - Low Confidence Review Required";
  if (confidenceScore < 0.7) return "Candidate - Needs Human Review";
  return "Candidate - Ready for Human Review";
}

function nextActionFromSignals(signals: SignalAnalysis) {
  if (signals.confidenceScore < 0.5) return "Review the source record before deciding whether this should become a task.";
  if (signals.approval) return "Review the approval request and confirm whether an owner, deadline, and approval path are needed.";
  if (signals.meetingPreparation) return "Review meeting preparation needs and assign an owner if this becomes a task.";
  if (signals.followUp) return "Review follow-up context and confirm the appropriate owner and response path.";
  return "Review the candidate and confirm owner, deadline, and next action before task creation.";
}

function dependenciesFromSignals(signals: SignalAnalysis) {
  return signals.waitingOnThirdParty ? ["Third-party response"] : [];
}

function candidateTitle(sourceRecord: SourceRecord, signals: SignalAnalysis) {
  const title = safeText(sourceRecord.title, "Review source communication", 120);
  if (signals.approval) return `Review approval request: ${title}`;
  if (signals.followUp) return `Follow up: ${title}`;
  if (signals.meetingPreparation) return `Prepare for meeting: ${title}`;
  if (signals.decisionRequest) return `Review decision request: ${title}`;
  return title;
}

function parseGatewayOutput(output: unknown, correlationId: string, sourceRecordId: string) {
  if (typeof output !== "string") return null;

  try {
    return JSON.parse(output) as unknown;
  } catch {
    throw new TaskCandidateExtractionError({
      code: "invalid_ai_task_candidate_json",
      message: "AI Gateway returned invalid structured task candidate JSON.",
      correlationId,
      sourceRecordId
    });
  }
}

function isTaskCandidateLike(value: unknown): value is Partial<TaskCandidate> {
  return Boolean(value && typeof value === "object" && "taskTitle" in value && "sourceRecordId" in value);
}

function candidateFromGatewayOutput(output: unknown): Partial<TaskCandidate> | null {
  const parsed = typeof output === "string" ? null : output;
  if (isTaskCandidateLike(parsed)) return parsed;

  if (parsed && typeof parsed === "object" && "candidate" in parsed) {
    const candidate = (parsed as { candidate?: unknown }).candidate;
    return isTaskCandidateLike(candidate) ? candidate : null;
  }

  return null;
}

function assertAllowed<T extends readonly string[]>(value: string, allowed: T, fieldName: string, correlationId: string) {
  if (!(allowed as readonly string[]).includes(value)) {
    throw new TaskCandidateExtractionError({
      code: "invalid_task_candidate_field",
      message: `Task Candidate ${fieldName} is outside allowed values.`,
      correlationId
    });
  }
}

/** Validates a Task Candidate before it can leave the extraction boundary. */
export function validateTaskCandidate(candidate: TaskCandidate, sourceRecord: SourceRecord, correlationId: string) {
  const requiredStringFields = [
    "taskTitle",
    "summary",
    "description",
    "sourceRecordId",
    "priority",
    "statusRecommendation",
    "context",
    "nextAction",
    "riskLevel",
    "businessImpact",
    "extractionReason",
    "llmProvider",
    "modelProfile",
    "modelVersion",
    "promptVersion",
    "createdAt"
  ] as const;

  const missingField = requiredStringFields.find((field) => !candidate[field]?.trim());
  if (missingField) {
    throw new TaskCandidateExtractionError({
      code: "missing_task_candidate_field",
      message: `Task Candidate is missing required field ${missingField}.`,
      correlationId,
      sourceRecordId: sourceRecord.id
    });
  }

  assertAllowed(candidate.priority, taskPriorities, "priority", correlationId);
  assertAllowed(candidate.riskLevel, riskLevels, "riskLevel", correlationId);
  assertAllowed(candidate.businessImpact, businessImpacts, "businessImpact", correlationId);

  if (candidate.sourceRecordId !== sourceRecord.id) {
    throw new TaskCandidateExtractionError({
      code: "invalid_task_candidate_source_link",
      message: "Task Candidate source record linkage is invalid.",
      correlationId,
      sourceRecordId: sourceRecord.id
    });
  }

  if (!Number.isFinite(candidate.confidenceScore) || candidate.confidenceScore < 0 || candidate.confidenceScore > 1) {
    throw new TaskCandidateExtractionError({
      code: "invalid_task_candidate_confidence",
      message: "Task Candidate confidence score must be between 0 and 1.",
      correlationId,
      sourceRecordId: sourceRecord.id
    });
  }

  if (candidate.dueDate && !safeDateFromMatch(candidate.dueDate)) {
    throw new TaskCandidateExtractionError({
      code: "invalid_task_candidate_due_date",
      message: "Task Candidate due date is not a safe ISO date.",
      correlationId,
      sourceRecordId: sourceRecord.id
    });
  }

  if (
    candidate.confidenceScore < 0.5 &&
    (candidate.priority === "Critical" || candidate.riskLevel === "Severe" || Boolean(candidate.dueDate))
  ) {
    throw new TaskCandidateExtractionError({
      code: "low_confidence_critical_fields",
      message: "Low-confidence Task Candidates must not invent critical priority, severe risk, or due dates.",
      correlationId,
      sourceRecordId: sourceRecord.id
    });
  }
}

/** In-memory Task Candidate extractor that reads immutable Source Records and does not create Tasks. */
export class TaskCandidateExtractor {
  private readonly repository: SourceRecordRepository;
  private readonly aiGateway: AIGateway;
  private readonly promptBuilder: TaskExtractionPromptBuilder;
  private readonly now: () => Date;
  private readonly modelProfile: string;

  constructor(options: TaskCandidateExtractorOptions = {}) {
    this.repository = options.repository ?? createSourceRecordRepository();
    this.aiGateway = options.aiGateway ?? createAIGateway();
    this.promptBuilder = options.promptBuilder ?? createTaskExtractionPromptBuilder(options.now);
    this.now = options.now ?? (() => new Date());
    this.modelProfile = options.modelProfile ?? "mock";
  }

  async extractFromSourceRecord(sourceRecord: SourceRecord, correlationId: string): Promise<{
    candidate: TaskCandidate | null;
    promptPackage: PromptPackage;
  }> {
    const promptPackage = this.promptBuilder.buildFromSourceRecord({ sourceRecord, correlationId });
    const gatewayResponse = await this.aiGateway.generateStructuredOutput({
      requestId: `task-candidate:${sourceRecord.id}:${correlationId}`,
      correlationId,
      useCase: "task_candidate_extraction",
      modelProfile: this.modelProfile,
      input: promptPackage,
      outputSchema: TASK_CANDIDATE_OUTPUT_SCHEMA,
      metadata: {
        provider: "mock",
        promptVersion: promptPackage.promptVersion,
        sourceRecordId: sourceRecord.id
      }
    });

    const parsedOutput = parseGatewayOutput(gatewayResponse.output, correlationId, sourceRecord.id);
    const gatewayCandidate = candidateFromGatewayOutput(parsedOutput ?? gatewayResponse.output);
    const candidate = this.buildCandidate(sourceRecord, promptPackage, gatewayResponse, gatewayCandidate);

    validateTaskCandidate(candidate, sourceRecord, correlationId);

    return {
      candidate,
      promptPackage
    };
  }

  async extractFromSourceRecords(sourceRecords: SourceRecord[], correlationId: string): Promise<TaskCandidateExtractionResult> {
    const results = await Promise.all(
      sourceRecords.map((sourceRecord) => this.extractFromSourceRecord(sourceRecord, correlationId))
    );
    const candidates = results.map((result) => result.candidate).filter((candidate): candidate is TaskCandidate => Boolean(candidate));

    return {
      candidates,
      promptPackages: results.map((result) => result.promptPackage),
      metadata: {
        correlationId,
        sourceRecordCount: sourceRecords.length,
        candidateCount: candidates.length,
        persistence: "not_persisted",
        deduplicationStatus: "not_performed"
      }
    };
  }

  async extractFromRepository(input: {
    userId: string;
    sourceRecordIds?: string[];
    limit?: number;
    correlationId: string;
  }): Promise<TaskCandidateExtractionResult> {
    const sourceRecords = input.sourceRecordIds?.length
      ? await Promise.all(
          input.sourceRecordIds.map((id) => this.loadSourceRecord(input.userId, id, input.correlationId))
        )
      : await this.repository.listSourceRecords({
          userId: input.userId,
          ingestionStatus: "Stored",
          limit: input.limit ?? 25
        });

    return this.extractFromSourceRecords(sourceRecords, input.correlationId);
  }

  private async loadSourceRecord(userId: string, sourceRecordId: string, correlationId: string) {
    const sourceRecord = await this.repository.getSourceRecord({ userId, recordId: sourceRecordId });
    if (!sourceRecord) {
      throw new TaskCandidateExtractionError({
        code: "source_record_not_found",
        message: "Source record was not found for task candidate extraction.",
        correlationId,
        sourceRecordId
      });
    }

    return sourceRecord;
  }

  private buildCandidate(
    sourceRecord: SourceRecord,
    promptPackage: PromptPackage,
    gatewayResponse: AIGatewayResponse,
    gatewayCandidate: Partial<TaskCandidate> | null
  ): TaskCandidate {
    if (gatewayCandidate) {
      return {
        ...this.heuristicCandidate(sourceRecord, promptPackage, gatewayResponse),
        ...gatewayCandidate,
        sourceRecordId: sourceRecord.id,
        llmProvider: gatewayResponse.provider,
        modelProfile: gatewayResponse.modelProfile,
        modelVersion: gatewayResponse.modelName,
        promptVersion: promptPackage.promptVersion,
        createdAt: this.now().toISOString()
      };
    }

    return this.heuristicCandidate(sourceRecord, promptPackage, gatewayResponse);
  }

  private heuristicCandidate(
    sourceRecord: SourceRecord,
    promptPackage: PromptPackage,
    gatewayResponse: AIGatewayResponse
  ): TaskCandidate {
    const now = this.now();
    const signals = analyzeSignals(sourceRecord, now);
    const text = sourceText(sourceRecord);
    const priority = priorityFromSignals(signals, sourceRecord.importance);
    const riskLevel = riskFromSignals(signals);
    const confidenceScore = Number(signals.confidenceScore.toFixed(2));

    return {
      taskTitle: candidateTitle(sourceRecord, signals),
      summary: safeText(sourceRecord.title, "Review source communication", 180),
      description: safeText(sourceRecord.bodyPreview, sourceRecord.title, 800),
      sourceRecordId: sourceRecord.id,
      company: sourceMetadataString(sourceRecord, "company") ?? sourceMetadataString(sourceRecord, "companyHint"),
      businessUnit: sourceMetadataString(sourceRecord, "businessUnit"),
      owner: null,
      requestor: safeParticipantLabel(sourceRecord.sender),
      stakeholders: safeStakeholders(sourceRecord),
      priority,
      dueDate: signals.confidenceScore < 0.5 ? null : signals.dueDate,
      statusRecommendation: statusFromConfidence(confidenceScore),
      context: safeText(text, "Source record context unavailable.", 1000),
      nextAction: nextActionFromSignals(signals),
      dependencies: signals.confidenceScore < 0.5 ? [] : dependenciesFromSignals(signals),
      riskLevel,
      businessImpact: businessImpactFromSignals(signals, text),
      confidenceScore,
      extractionReason: signals.extractionReason,
      llmProvider: gatewayResponse.provider,
      modelProfile: gatewayResponse.modelProfile,
      modelVersion: gatewayResponse.modelName,
      promptVersion: promptPackage.promptVersion,
      createdAt: now.toISOString()
    };
  }
}

/** Creates the default in-memory Task Candidate extractor. */
export function createTaskCandidateExtractor(options: TaskCandidateExtractorOptions = {}) {
  return new TaskCandidateExtractor(options);
}

/** Returns safe health components for Task Candidate Extraction readiness. */
export function getTaskCandidateExtractionHealth() {
  return {
    taskCandidateExtractor: {
      status: "healthy" as const,
      message: "Task Candidate Extractor is available for in-memory advisory extraction."
    },
    taskExtractionPromptBuilder: {
      status: "configured" as const,
      message: "Task Extraction Prompt Builder is configured for safe prompt packages."
    },
    taskCandidateValidator: {
      status: "healthy" as const,
      message: "Task Candidate Validator checks required fields, allowed values, date safety, confidence, and source linkage."
    }
  };
}
