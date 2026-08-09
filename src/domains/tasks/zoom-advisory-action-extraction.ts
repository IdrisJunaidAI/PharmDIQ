import { createHash } from "crypto";
import {
  createAIGateway,
  createZoomAdvisoryActionPromptBuilder,
  type AIGateway,
  type PromptPackage,
  type ZoomAdvisoryActionPromptBuilder
} from "@/domains/ai";
import { createAuditService, type AuditService } from "@/domains/audit/audit-service";
import { createSafeLogger, type StructuredLogEvent, type InMemoryMetricsRecorder } from "@/domains/observability";
import { createTaskDeduplicationEngine } from "@/domains/tasks/task-deduplication-engine";
import { evaluateTaskCandidateConfidence } from "@/domains/tasks/confidence-engine";
import { generateTaskCandidateExplainabilityMetadata } from "@/domains/tasks/explainability-engine";
import {
  validateTaskCandidate,
  type TaskCandidate,
  type TaskCandidateStatusRecommendation
} from "@/domains/tasks/task-candidate-extractor";
import {
  parseZoomMeetingContract,
  parseZoomTranscriptEvidence,
  ZOOM_MEETING_SOURCE_TYPE,
  ZOOM_PROVIDER,
  ZOOM_TRANSCRIPT_SOURCE_TYPE,
  type ZoomTranscriptEvidenceContract,
  type ZoomTranscriptSegment
} from "@/lib/integrations/zoom-contracts";
import {
  createSourceRecordRepository,
  type SourceRecord,
  type SourceRecordRepository
} from "@/lib/source-records/source-record-repository";
import type { BusinessImpact, RiskLevel, TaskPriority } from "@/lib/types";

const OUTPUT_SCHEMA = {
  name: "pharmdiq_zoom_advisory_action_items",
  version: "zoom-action-items-v1",
  description: "Bounded advisory Zoom action-item signals for human review. Never create Tasks.",
  requiredFields: ["actionItems"] as const
};

const ACTION_VERB_PATTERN = /\b(?:review|send|prepare|confirm|complete|provide|submit|schedule|share|draft|update|validate|check|follow\s+up|circulate|approve|escalate|deliver|document|finalize|collect|coordinate|consider)\b/i;
const AMBIGUOUS_PATTERN = /\b(?:should\s+consider|maybe|might|could\s+consider|not\s+sure)\b/i;
const MAX_ACTION_TEXT = 240;
const MAX_EVIDENCE_EXCERPT = 240;

export interface ZoomEvidenceReference {
  sourceRecordId: string;
  segmentIndex: number;
  startOffsetMs?: number;
  endOffsetMs?: number;
  excerpt: string;
}

/** Advisory Zoom candidate with explicit owner and normalized evidence provenance. */
export interface ZoomAdvisoryActionItemCandidate extends TaskCandidate {
  ownerUserId: string;
  sourceRecordIds: string[];
  evidenceReferences: ZoomEvidenceReference[];
  candidateIdentity: string;
  assigneeEvidence: "explicit" | "absent";
  dueDateEvidence: "explicit" | "absent";
  explainability: string;
  confidenceBand: "Very High" | "High" | "Medium" | "Low";
  explainabilityMetadata: ReturnType<typeof generateTaskCandidateExplainabilityMetadata>;
}

export type ZoomAdvisoryOutcomeReason =
  | "usable_transcript"
  | "empty_transcript"
  | "transcript_unavailable"
  | "transcript_expired"
  | "meeting_context_only"
  | "no_explicit_action_signal";

export interface ZoomAdvisoryActionExtractionResult {
  candidates: ZoomAdvisoryActionItemCandidate[];
  promptPackages: PromptPackage[];
  metadata: {
    correlationId: string;
    ownerUserId: string;
    sourceRecordCount: number;
    transcriptCount: number;
    candidateCount: number;
    persistence: "not_persisted";
    deduplicationStatus: "owner_scoped_in_memory";
    outcomes: Array<{ sourceRecordId: string; reason: ZoomAdvisoryOutcomeReason }>;
  };
}

export class ZoomAdvisoryActionExtractionError extends Error {
  readonly code: string;
  readonly correlationId: string;
  readonly sourceRecordId?: string;

  constructor(params: { code: string; message: string; correlationId: string; sourceRecordId?: string }) {
    super(params.message);
    this.name = "ZoomAdvisoryActionExtractionError";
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

interface ZoomAdvisoryOptions {
  repository?: SourceRecordRepository;
  aiGateway?: AIGateway;
  promptBuilder?: ZoomAdvisoryActionPromptBuilder;
  auditService?: AuditService;
  logger?: ReturnType<typeof createSafeLogger>;
  logSink?: (event: StructuredLogEvent) => void;
  metrics?: InMemoryMetricsRecorder;
  now?: () => Date;
  modelProfile?: string;
}

function safeText(value: string | undefined, fallback: string, maxLength: number) {
  const normalized = value?.replace(/\s+/g, " ").trim();
  if (!normalized) return fallback;
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}...` : normalized;
}

function dateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

function explicitDueDate(text: string, now: Date) {
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  if (iso && !Number.isNaN(new Date(`${iso}T00:00:00Z`).getTime())) return iso;
  if (/\bby\s+tomorrow\b|\btomorrow\b/i.test(text)) {
    const tomorrow = new Date(now);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    return dateOnly(tomorrow);
  }
  return null;
}

function extractActionText(text: string) {
  const normalized = text.replace(/\s+/g, " ").trim();
  const match = normalized.match(/\b(?:please|need(?:s|ed)?\s+to|must|will|should|action\s+item|follow\s+up(?:\s+on)?|assigned\s+to)\b\s*[:,-]?\s*(.+)$/i);
  if (!match) return null;
  const action = match[1]
    .replace(/\b(?:by|before)\s+(?:tomorrow|20\d{2}-\d{2}-\d{2})\b.*$/i, "")
    .replace(/[.!?]+$/, "")
    .trim();
  if (!action || !ACTION_VERB_PATTERN.test(action)) return null;
  return safeText(action, "Review the explicit action item", MAX_ACTION_TEXT);
}

function explicitAssignee(text: string, speaker: string | undefined) {
  const named = text.match(/\b([A-Z][A-Za-z.'-]{1,60})\s+will\b/);
  if (named && !/^(I|We|You|They)$/i.test(named[1])) return named[1].trim();
  if (speaker && /\b(?:I|we)\s+will\b|\bplease\b/i.test(text)) return safeText(speaker, "", 120) || null;
  const assigned = text.match(/\bassigned\s+to\s+([A-Z][A-Za-z.' -]{1,60})/i)?.[1];
  return assigned ? safeText(assigned, "", 120) || null : null;
}

function candidateIdentity(ownerUserId: string, sourceRecordIds: string[], action: string, dueDate: string | null) {
  return createHash("sha256")
    .update(`${ownerUserId}|${sourceRecordIds.slice().sort().join(",")}|${action.toLowerCase()}|${dueDate ?? ""}`)
    .digest("hex")
    .slice(0, 24);
}

function statusForConfidence(score: number): TaskCandidateStatusRecommendation {
  if (score < 0.5) return "Candidate - Low Confidence Review Required";
  if (score < 0.7) return "Candidate - Needs Human Review";
  return "Candidate - Ready for Human Review";
}

function priorityForConfidence(score: number, dueDate: string | null): TaskPriority {
  if (score < 0.5) return "Low";
  return dueDate ? "Medium" : "Low";
}

function riskForConfidence(score: number): RiskLevel {
  return score < 0.5 ? "Low" : "Moderate";
}

function audit(service: AuditService, params: Parameters<AuditService["record"]>[0]) {
  service.record(params);
}

function evidenceFromRecord(record: SourceRecord, correlationId: string) {
  try {
    return parseZoomTranscriptEvidence(record.metadata.transcriptEvidence);
  } catch {
    throw new ZoomAdvisoryActionExtractionError({
      code: "invalid_transcript_evidence",
      message: "Zoom transcript evidence is not a valid normalized contract.",
      correlationId,
      sourceRecordId: record.id
    });
  }
}

function meetingFromRecord(record: SourceRecord) {
  try {
    return parseZoomMeetingContract(record.metadata.meeting);
  } catch {
    return undefined;
  }
}

function isExpired(evidence: ZoomTranscriptEvidenceContract, now: Date) {
  return evidence.metadata.availability === "expired" || Boolean(evidence.metadata.expiresAt && new Date(evidence.metadata.expiresAt).getTime() <= now.getTime());
}

function segmentsWithActions(evidence: ZoomTranscriptEvidenceContract) {
  return evidence.segments
    .map((segment, segmentIndex) => ({ segment, segmentIndex, action: extractActionText(segment.text) }))
    .filter((value): value is { segment: ZoomTranscriptSegment; segmentIndex: number; action: string } => Boolean(value.action));
}

function buildCandidate(params: {
  ownerUserId: string;
  transcriptRecord: SourceRecord;
  meetingRecord?: SourceRecord;
  segment: ZoomTranscriptSegment;
  segmentIndex: number;
  action: string;
  now: Date;
  provider: string;
  modelProfile: string;
  modelName: string;
  promptVersion: string;
}): ZoomAdvisoryActionItemCandidate {
  const ambiguous = AMBIGUOUS_PATTERN.test(params.segment.text);
  const assignee = explicitAssignee(params.segment.text, params.segment.speaker);
  const dueDate = explicitDueDate(params.segment.text, params.now);
  const initialScore = Number((ambiguous ? 0.42 : assignee || dueDate ? 0.78 : 0.62).toFixed(2));
  const excerpt = safeText(params.segment.text, "", MAX_EVIDENCE_EXCERPT);
  const sourceRecordIds = [params.transcriptRecord.id, ...(params.meetingRecord ? [params.meetingRecord.id] : [])];
  const explainability = [
    "Action language was explicitly present in the normalized Zoom transcript segment.",
    assignee ? `Assignee was explicit: ${assignee}.` : "No explicit assignee was identified; none was inferred.",
    dueDate ? `Due date was explicit: ${dueDate}.` : "No explicit due date was identified; none was inferred.",
    ambiguous ? "Ambiguous language lowered confidence and requires human review." : "Meeting context was used only as bounded context and not to infer ownership."
  ].join(" ");
  const candidate = {
    taskTitle: `Zoom action item: ${safeText(params.action, "Review action item", 140)}`,
    summary: safeText(params.action, "Review action item", 180),
    description: excerpt,
    sourceRecordId: params.transcriptRecord.id,
    company: null,
    businessUnit: null,
    owner: assignee,
    requestor: params.segment.speaker ? safeText(params.segment.speaker, "", 120) || null : null,
    stakeholders: [],
    priority: priorityForConfidence(initialScore, dueDate),
    dueDate,
    statusRecommendation: statusForConfidence(initialScore),
    context: safeText(params.meetingRecord?.title ?? "Zoom transcript evidence", "Zoom transcript evidence", 500),
    nextAction: "Human reviewer must confirm whether this advisory candidate should become a task.",
    dependencies: [],
    riskLevel: riskForConfidence(initialScore),
    businessImpact: "Team Productivity" as BusinessImpact,
    confidenceScore: initialScore,
    extractionReason: "Explicit action language extracted from bounded Zoom transcript evidence.",
    llmProvider: params.provider,
    modelProfile: params.modelProfile,
    modelVersion: params.modelName,
    promptVersion: params.promptVersion,
    createdAt: params.now.toISOString(),
    ownerUserId: params.ownerUserId,
    sourceRecordIds,
    evidenceReferences: [{
      sourceRecordId: params.transcriptRecord.id,
      segmentIndex: params.segmentIndex,
      startOffsetMs: params.segment.startOffsetMs,
      endOffsetMs: params.segment.endOffsetMs,
      excerpt
    }],
    candidateIdentity: candidateIdentity(params.ownerUserId, sourceRecordIds, params.action, dueDate),
    assigneeEvidence: assignee ? "explicit" as const : "absent" as const,
    dueDateEvidence: dueDate ? "explicit" as const : "absent" as const,
    explainability,
    confidenceBand: "Low" as const,
    explainabilityMetadata: undefined as never
  } as ZoomAdvisoryActionItemCandidate;

  const confidenceEvaluation = evaluateTaskCandidateConfidence(candidate, {
    sourceRecordIds,
    sourceText: excerpt,
    ownerEvidence: assignee ? params.segment.text : null,
    dueDateEvidence: dueDate ? params.segment.text : null
  });
  candidate.confidenceScore = confidenceEvaluation.adjustedConfidenceScore;
  candidate.confidenceBand = confidenceEvaluation.confidenceBand;
  candidate.statusRecommendation = statusForConfidence(candidate.confidenceScore);
  candidate.priority = priorityForConfidence(candidate.confidenceScore, dueDate);
  candidate.riskLevel = riskForConfidence(candidate.confidenceScore);
  candidate.explainabilityMetadata = generateTaskCandidateExplainabilityMetadata({
    candidate,
    evidence: { sourceRecordIds, sourceText: excerpt, ownerEvidence: assignee ? params.segment.text : null, dueDateEvidence: dueDate ? params.segment.text : null },
    confidenceEvaluation,
    taskCandidateId: candidate.candidateIdentity,
    traceId: `zoom-advisory:${candidate.candidateIdentity}`,
    createdAt: candidate.createdAt
  });
  validateTaskCandidate(candidate, params.transcriptRecord, `zoom-advisory:${params.transcriptRecord.id}`);
  return candidate;
}

/** Mock-first Zoom advisory extraction. It reads owner-scoped evidence and never persists candidates or Tasks. */
export class ZoomAdvisoryActionExtractionService {
  private readonly repository: SourceRecordRepository;
  private readonly aiGateway: AIGateway;
  private readonly promptBuilder: ZoomAdvisoryActionPromptBuilder;
  private readonly auditService: AuditService;
  private readonly logger: ReturnType<typeof createSafeLogger>;
  private readonly now: () => Date;
  private readonly modelProfile: string;
  private readonly metrics?: InMemoryMetricsRecorder;

  constructor(options: ZoomAdvisoryOptions = {}) {
    this.repository = options.repository ?? createSourceRecordRepository();
    this.aiGateway = options.aiGateway ?? createAIGateway();
    this.promptBuilder = options.promptBuilder ?? createZoomAdvisoryActionPromptBuilder();
    this.auditService = options.auditService ?? createAuditService();
    this.logger = options.logger ?? createSafeLogger(options.logSink);
    this.metrics = options.metrics;
    this.now = options.now ?? (() => new Date());
    this.modelProfile = options.modelProfile ?? "mock";
  }

  async extractFromRepository(input: {
    userId: string;
    sourceRecordIds?: string[];
    limit?: number;
    correlationId: string;
  }): Promise<ZoomAdvisoryActionExtractionResult> {
    const records = input.sourceRecordIds?.length
      ? await Promise.all(input.sourceRecordIds.map((recordId) => this.loadOwned(input.userId, recordId, input.correlationId)))
      : [
          ...(await this.repository.listSourceRecords({ userId: input.userId, provider: ZOOM_PROVIDER, sourceType: ZOOM_TRANSCRIPT_SOURCE_TYPE, limit: input.limit ?? 25 })),
          ...(await this.repository.listSourceRecords({ userId: input.userId, provider: ZOOM_PROVIDER, sourceType: ZOOM_MEETING_SOURCE_TYPE, limit: input.limit ?? 25 }))
        ];
    return this.extractFromSourceRecords({ userId: input.userId, sourceRecords: records, correlationId: input.correlationId });
  }

  async extractFromSourceRecords(input: {
    userId: string;
    sourceRecords: SourceRecord[];
    correlationId: string;
  }): Promise<ZoomAdvisoryActionExtractionResult> {
    const startedAt = this.now().getTime();
    this.metrics?.increment("zoom_advisory_extraction_count", { status: "started" });
    this.auditService.record({ eventType: "HealthCheckEvaluated", action: "Zoom advisory extraction requested", status: "Pending", component: "zoom-advisory-action-extraction", provider: ZOOM_PROVIDER, correlationId: input.correlationId, sourceRecordIds: input.sourceRecords.map((record) => record.id), metadata: { readOnly: true, persistence: "not_persisted" } });

    for (const record of input.sourceRecords) {
      if (record.userId !== input.userId) {
        audit(this.auditService, { eventType: "ValidationFailed", action: "Zoom advisory ownership rejected", status: "Rejected", component: "zoom-advisory-action-extraction", provider: ZOOM_PROVIDER, correlationId: input.correlationId, sourceRecordIds: [record.id], errors: ["Source record ownership did not match authenticated user."], metadata: { reason: "ownership_rejected" } });
        this.metrics?.increment("zoom_advisory_extraction_count", { status: "ownership_rejected" });
        throw new ZoomAdvisoryActionExtractionError({ code: "source_record_ownership_rejected", message: "Zoom evidence ownership did not match the authenticated user.", correlationId: input.correlationId, sourceRecordId: record.id });
      }
      if (record.provider !== ZOOM_PROVIDER || ![ZOOM_MEETING_SOURCE_TYPE, ZOOM_TRANSCRIPT_SOURCE_TYPE].includes(record.sourceType as typeof ZOOM_MEETING_SOURCE_TYPE | typeof ZOOM_TRANSCRIPT_SOURCE_TYPE)) {
        throw new ZoomAdvisoryActionExtractionError({ code: "unsupported_zoom_source_record", message: "Only normalized Zoom meeting and transcript Source Records are supported.", correlationId: input.correlationId, sourceRecordId: record.id });
      }
    }

    const transcriptRecords = input.sourceRecords.filter((record) => record.sourceType === ZOOM_TRANSCRIPT_SOURCE_TYPE);
    const meetingRecords = new Map(input.sourceRecords.filter((record) => record.sourceType === ZOOM_MEETING_SOURCE_TYPE).map((record) => [record.conversationId ?? record.externalId, record]));
    const candidates: ZoomAdvisoryActionItemCandidate[] = [];
    const promptPackages: PromptPackage[] = [];
    const outcomes: Array<{ sourceRecordId: string; reason: ZoomAdvisoryOutcomeReason }> = [];

    if (!transcriptRecords.length) {
      for (const meetingRecord of input.sourceRecords.filter((record) => record.sourceType === ZOOM_MEETING_SOURCE_TYPE)) outcomes.push({ sourceRecordId: meetingRecord.id, reason: "meeting_context_only" });
    }

    for (const transcriptRecord of transcriptRecords) {
      const evidence = evidenceFromRecord(transcriptRecord, input.correlationId);
      const meetingRecord = meetingRecords.get(transcriptRecord.conversationId ?? "");
      const meeting = meetingRecord ? meetingFromRecord(meetingRecord) : undefined;
      if (isExpired(evidence, this.now())) {
        outcomes.push({ sourceRecordId: transcriptRecord.id, reason: "transcript_expired" });
        continue;
      }
      if (evidence.metadata.availability !== "available") {
        outcomes.push({ sourceRecordId: transcriptRecord.id, reason: "transcript_unavailable" });
        continue;
      }
      if (!evidence.segments.length || !evidence.textPreview.trim()) {
        outcomes.push({ sourceRecordId: transcriptRecord.id, reason: "empty_transcript" });
        continue;
      }

      const promptPackage = this.promptBuilder.build({
        correlationId: input.correlationId,
        sourceRecordIds: [transcriptRecord.id, ...(meetingRecord ? [meetingRecord.id] : [])],
        meetingTitle: meeting?.title,
        meetingTiming: meeting?.start.instant,
        transcript: evidence
      });
      promptPackages.push(promptPackage);
      audit(this.auditService, { eventType: "PromptBuilt", action: "Zoom advisory prompt built", provider: ZOOM_PROVIDER, component: "zoom-advisory-action-extraction", correlationId: input.correlationId, sourceRecordIds: promptPackage.sourceRecordIds, metadata: { bounded: true, redactionApplied: promptPackage.redactionApplied, noDownloadReference: true } });

      let gatewayResponse;
      try {
        gatewayResponse = await this.aiGateway.generateStructuredOutput({ requestId: `zoom-advisory:${transcriptRecord.id}:${input.correlationId}`, correlationId: input.correlationId, useCase: "zoom_advisory_action_extraction", modelProfile: this.modelProfile, input: promptPackage, outputSchema: OUTPUT_SCHEMA, metadata: { provider: "mock", promptVersion: promptPackage.promptVersion, sourceRecordCount: promptPackage.sourceRecordIds.length } });
      } catch {
        audit(this.auditService, { eventType: "ValidationFailed", action: "Zoom advisory AI Gateway failure", status: "Failed", component: "zoom-advisory-action-extraction", provider: ZOOM_PROVIDER, correlationId: input.correlationId, sourceRecordIds: promptPackage.sourceRecordIds, errors: ["AI Gateway request failed safely."], metadata: { reason: "ai_gateway_failed" } });
        throw new ZoomAdvisoryActionExtractionError({ code: "ai_gateway_failed", message: "Zoom advisory AI Gateway request failed safely.", correlationId: input.correlationId, sourceRecordId: transcriptRecord.id });
      }
      if (gatewayResponse.rawOutputAvailable || gatewayResponse.validationStatus !== "validated") throw new ZoomAdvisoryActionExtractionError({ code: "invalid_ai_output", message: "Zoom advisory AI output did not satisfy the structured-output boundary.", correlationId: input.correlationId, sourceRecordId: transcriptRecord.id });
      audit(this.auditService, { eventType: "AIGatewayInvoked", action: "Zoom advisory AI Gateway invoked", provider: gatewayResponse.provider, component: "zoom-advisory-action-extraction", correlationId: input.correlationId, sourceRecordIds: promptPackage.sourceRecordIds, metadata: { mockOnly: gatewayResponse.provider === "mock", validationStatus: gatewayResponse.validationStatus } });
      if (gatewayResponse.provider === "mock") audit(this.auditService, { eventType: "MockProviderUsed", action: "Zoom advisory mock provider used", provider: gatewayResponse.provider, component: "zoom-advisory-action-extraction", correlationId: input.correlationId, sourceRecordIds: promptPackage.sourceRecordIds, metadata: { mockOnly: true } });

      const extracted = segmentsWithActions(evidence);
      if (!extracted.length) {
        outcomes.push({ sourceRecordId: transcriptRecord.id, reason: "no_explicit_action_signal" });
        this.metrics?.increment("zoom_advisory_extraction_count", { status: "zero_candidates" });
        continue;
      }
      for (const item of extracted) {
        try {
          candidates.push(buildCandidate({ ownerUserId: input.userId, transcriptRecord, meetingRecord, segment: item.segment, segmentIndex: item.segmentIndex, action: item.action, now: this.now(), provider: gatewayResponse.provider, modelProfile: gatewayResponse.modelProfile, modelName: gatewayResponse.modelName, promptVersion: promptPackage.promptVersion }));
        } catch {
          audit(this.auditService, { eventType: "ValidationFailed", action: "Zoom advisory candidate validation failed", status: "Failed", component: "zoom-advisory-action-extraction", provider: ZOOM_PROVIDER, correlationId: input.correlationId, sourceRecordIds: [transcriptRecord.id], errors: ["Advisory candidate did not satisfy the safe candidate contract."], metadata: { reason: "candidate_validation_failed" } });
          throw new ZoomAdvisoryActionExtractionError({ code: "candidate_validation_failed", message: "Zoom advisory candidate failed safe validation.", correlationId: input.correlationId, sourceRecordId: transcriptRecord.id });
        }
      }
      outcomes.push({ sourceRecordId: transcriptRecord.id, reason: "usable_transcript" });
    }

    const uniqueCandidates = [...new Map(candidates.map((candidate) => [candidate.candidateIdentity, candidate])).values()];
    createTaskDeduplicationEngine().deduplicateCandidates({ candidates: uniqueCandidates, now: this.now });
    if (!uniqueCandidates.length) {
      audit(this.auditService, {
        eventType: "ValidationPassed",
        action: "Zoom advisory extraction returned zero candidates",
        provider: ZOOM_PROVIDER,
        component: "zoom-advisory-action-extraction",
        correlationId: input.correlationId,
        sourceRecordIds: transcriptRecords.map((record) => record.id),
        metadata: { candidateCount: 0, zeroCandidateResult: true, persistence: "not_persisted" }
      });
    }
    for (const candidate of uniqueCandidates) {
      audit(this.auditService, { eventType: "TaskCandidateExtracted", action: "Zoom advisory action candidate extracted", provider: candidate.llmProvider, component: "zoom-advisory-action-extraction", correlationId: input.correlationId, sourceRecordIds: candidate.sourceRecordIds, confidenceScore: candidate.confidenceScore, humanReviewRequired: true, taskCandidateIds: [candidate.candidateIdentity], metadata: { persistence: "not_persisted", ownerScoped: true } });
      audit(this.auditService, { eventType: "HumanReviewRequired", action: "Zoom advisory candidate requires human review", provider: candidate.llmProvider, component: "zoom-advisory-action-extraction", correlationId: input.correlationId, sourceRecordIds: candidate.sourceRecordIds, taskCandidateIds: [candidate.candidateIdentity], confidenceScore: candidate.confidenceScore, humanReviewRequired: true, metadata: { automaticTaskCreation: false } });
    }
    audit(this.auditService, { eventType: "DeduplicationEvaluated", action: "Zoom advisory candidates deduplicated in memory", provider: ZOOM_PROVIDER, component: "zoom-advisory-action-extraction", correlationId: input.correlationId, sourceRecordIds: transcriptRecords.map((record) => record.id), metadata: { beforeCount: candidates.length, afterCount: uniqueCandidates.length, ownerScoped: true } });
    audit(this.auditService, { eventType: "ValidationPassed", action: "Zoom advisory extraction completed", provider: ZOOM_PROVIDER, component: "zoom-advisory-action-extraction", correlationId: input.correlationId, sourceRecordIds: input.sourceRecords.map((record) => record.id), metadata: { candidateCount: uniqueCandidates.length, persistence: "not_persisted" } });
    this.logger.info({ message: "Zoom advisory action extraction completed", component: "zoom-advisory-action-extraction", operation: "extract", correlationId: input.correlationId, status: "succeeded", durationMs: Math.max(0, this.now().getTime() - startedAt), metadata: { sourceRecordCount: input.sourceRecords.length, transcriptCount: transcriptRecords.length, candidateCount: uniqueCandidates.length } });
    this.metrics?.increment("zoom_advisory_extraction_count", { status: "succeeded", candidateCount: uniqueCandidates.length });

    return { candidates: uniqueCandidates, promptPackages, metadata: { correlationId: input.correlationId, ownerUserId: input.userId, sourceRecordCount: input.sourceRecords.length, transcriptCount: transcriptRecords.length, candidateCount: uniqueCandidates.length, persistence: "not_persisted", deduplicationStatus: "owner_scoped_in_memory", outcomes } };
  }

  getAuditEvents() {
    return this.auditService.listEvents();
  }

  private async loadOwned(userId: string, recordId: string, correlationId: string) {
    const record = await this.repository.getSourceRecord({ userId, recordId });
    if (!record) throw new ZoomAdvisoryActionExtractionError({ code: "source_record_not_found", message: "Zoom source record was not found for the authenticated user.", correlationId, sourceRecordId: recordId });
    return record;
  }
}

export function createZoomAdvisoryActionExtractionService(options: ZoomAdvisoryOptions = {}) {
  return new ZoomAdvisoryActionExtractionService(options);
}
