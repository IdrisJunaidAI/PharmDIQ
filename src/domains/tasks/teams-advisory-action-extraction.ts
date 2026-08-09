import { createHash } from "crypto";
import {
  createAIGateway,
  type AIGateway,
  type PromptPackage,
  createTeamsAdvisoryActionPromptBuilder,
  type TeamsAdvisoryActionPromptBuilder
} from "@/domains/ai";
import { createAuditService, type AuditService } from "@/domains/audit/audit-service";
import { createSafeLogger, type StructuredLogEvent } from "@/domains/observability";
import { incrementTeamsMetric } from "@/lib/integrations/teams-observability";
import type { InMemoryMetricsRecorder } from "@/domains/observability";
import { createTaskDeduplicationEngine } from "@/domains/tasks/task-deduplication-engine";
import {
  validateTaskCandidate,
  type TaskCandidate,
  type TaskCandidateStatusRecommendation
} from "@/domains/tasks/task-candidate-extractor";
import {
  parseTeamsMeetingContract,
  parseTeamsTranscriptEvidence,
  TEAMS_MEETING_SOURCE_TYPE,
  TEAMS_PROVIDER,
  TEAMS_TRANSCRIPT_SOURCE_TYPE,
  type TeamsTranscriptEvidenceContract,
  type TeamsTranscriptSegment
} from "@/lib/integrations/teams-contracts";
import {
  createSourceRecordRepository,
  type SourceRecord,
  type SourceRecordRepository
} from "@/lib/source-records/source-record-repository";
import type { BusinessImpact, RiskLevel, TaskPriority } from "@/lib/types";

const OUTPUT_SCHEMA = {
  name: "pharmdiq_teams_advisory_action_items",
  version: "teams-action-items-v1",
  description: "Bounded advisory action-item signals for human review. Never create Tasks.",
  requiredFields: ["actionItems"] as const
};

const ACTION_VERB_PATTERN = /\b(?:review|send|prepare|confirm|complete|provide|submit|schedule|share|draft|update|validate|check|follow\s+up|circulate|approve|escalate|deliver|document|finalize|collect|coordinate|consider)\b/i;
const AMBIGUOUS_PATTERN = /\b(?:should\s+consider|maybe|might|could\s+consider|not\s+sure)\b/i;
const MAX_ACTION_TEXT = 240;
const MAX_EVIDENCE_EXCERPT = 240;

export interface TeamsEvidenceReference {
  sourceRecordId: string;
  segmentIndex: number;
  startOffsetMs?: number;
  endOffsetMs?: number;
  excerpt: string;
}

/** Advisory candidate with explicit Teams evidence provenance and owner context. */
export interface TeamsAdvisoryActionItemCandidate extends TaskCandidate {
  ownerUserId: string;
  sourceRecordIds: string[];
  evidenceReferences: TeamsEvidenceReference[];
  candidateIdentity: string;
  assigneeEvidence: "explicit" | "absent";
  dueDateEvidence: "explicit" | "absent";
  explainability: string;
}

export type TeamsAdvisoryOutcomeReason =
  | "usable_transcript"
  | "empty_transcript"
  | "transcript_unavailable"
  | "transcript_expired"
  | "meeting_context_only"
  | "no_explicit_action_signal";

export interface TeamsAdvisoryActionExtractionResult {
  candidates: TeamsAdvisoryActionItemCandidate[];
  promptPackages: PromptPackage[];
  metadata: {
    correlationId: string;
    ownerUserId: string;
    sourceRecordCount: number;
    transcriptCount: number;
    candidateCount: number;
    persistence: "not_persisted";
    deduplicationStatus: "owner_scoped_in_memory";
    outcomes: Array<{ sourceRecordId: string; reason: TeamsAdvisoryOutcomeReason }>;
  };
}

export class TeamsAdvisoryActionExtractionError extends Error {
  readonly code: string;
  readonly correlationId: string;
  readonly sourceRecordId?: string;

  constructor(params: { code: string; message: string; correlationId: string; sourceRecordId?: string }) {
    super(params.message);
    this.name = "TeamsAdvisoryActionExtractionError";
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

interface TeamsAdvisoryOptions {
  repository?: SourceRecordRepository;
  aiGateway?: AIGateway;
  promptBuilder?: TeamsAdvisoryActionPromptBuilder;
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
    return parseTeamsTranscriptEvidence(record.metadata.transcriptEvidence);
  } catch {
    throw new TeamsAdvisoryActionExtractionError({
      code: "invalid_transcript_evidence",
      message: "Teams transcript evidence is not a valid normalized contract.",
      correlationId,
      sourceRecordId: record.id
    });
  }
}

function meetingFromRecord(record: SourceRecord) {
  try {
    return parseTeamsMeetingContract(record.metadata.meeting);
  } catch {
    return undefined;
  }
}

function isExpired(evidence: TeamsTranscriptEvidenceContract, now: Date) {
  return Boolean(evidence.metadata.expiresAt && new Date(evidence.metadata.expiresAt).getTime() <= now.getTime());
}

function segmentsWithActions(evidence: TeamsTranscriptEvidenceContract) {
  return evidence.segments
    .map((segment, segmentIndex) => ({ segment, segmentIndex, action: extractActionText(segment.text) }))
    .filter((value): value is { segment: TeamsTranscriptSegment; segmentIndex: number; action: string } => Boolean(value.action));
}

function buildCandidate(params: {
  ownerUserId: string;
  transcriptRecord: SourceRecord;
  meetingRecord?: SourceRecord;
  evidence: TeamsTranscriptEvidenceContract;
  segment: TeamsTranscriptSegment;
  segmentIndex: number;
  action: string;
  now: Date;
  provider: string;
  modelProfile: string;
  modelName: string;
  promptVersion: string;
}): TeamsAdvisoryActionItemCandidate {
  const ambiguous = AMBIGUOUS_PATTERN.test(params.segment.text);
  const assignee = explicitAssignee(params.segment.text, params.segment.speaker);
  const dueDate = explicitDueDate(params.segment.text, params.now);
  const confidenceScore = Number((ambiguous ? 0.42 : assignee || dueDate ? 0.78 : 0.62).toFixed(2));
  const excerpt = safeText(params.segment.text, "", MAX_EVIDENCE_EXCERPT);
  const sourceRecordIds = [params.transcriptRecord.id, ...(params.meetingRecord ? [params.meetingRecord.id] : [])];
  const explainability = [
    "Action language was explicitly present in the normalized transcript segment.",
    assignee ? `Assignee was explicit: ${assignee}.` : "No explicit assignee was identified; none was inferred.",
    dueDate ? `Due date was explicit: ${dueDate}.` : "No explicit due date was identified; none was inferred.",
    ambiguous ? "Ambiguous language lowered confidence and requires human review." : "Meeting context was not used to infer task ownership."
  ].join(" ");

  const candidate: TeamsAdvisoryActionItemCandidate = {
    taskTitle: `Teams action item: ${safeText(params.action, "Review action item", 140)}`,
    summary: safeText(params.action, "Review action item", 180),
    description: excerpt,
    sourceRecordId: params.transcriptRecord.id,
    company: null,
    businessUnit: null,
    owner: assignee,
    requestor: params.segment.speaker ? safeText(params.segment.speaker, "", 120) || null : null,
    stakeholders: [],
    priority: priorityForConfidence(confidenceScore, dueDate),
    dueDate,
    statusRecommendation: statusForConfidence(confidenceScore),
    context: safeText(params.meetingRecord?.title ?? "Teams transcript evidence", "Teams transcript evidence", 500),
    nextAction: "Human reviewer must confirm whether this advisory candidate should become a task.",
    dependencies: [],
    riskLevel: riskForConfidence(confidenceScore),
    businessImpact: "Team Productivity" as BusinessImpact,
    confidenceScore,
    extractionReason: "Explicit action language extracted from bounded Teams transcript evidence.",
    llmProvider: params.provider,
    modelProfile: params.modelProfile,
    modelVersion: params.modelName,
    promptVersion: params.promptVersion,
    createdAt: params.now.toISOString(),
    ownerUserId: params.ownerUserId,
    sourceRecordIds,
    evidenceReferences: [
      {
        sourceRecordId: params.transcriptRecord.id,
        segmentIndex: params.segmentIndex,
        startOffsetMs: params.segment.startOffsetMs,
        endOffsetMs: params.segment.endOffsetMs,
        excerpt
      }
    ],
    candidateIdentity: candidateIdentity(params.ownerUserId, sourceRecordIds, params.action, dueDate),
    assigneeEvidence: assignee ? "explicit" : "absent",
    dueDateEvidence: dueDate ? "explicit" : "absent",
    explainability
  };

  validateTaskCandidate(candidate, params.transcriptRecord, `teams-advisory:${params.transcriptRecord.id}`);
  return candidate;
}

/** Mock-first Teams advisory extraction. It reads owner-scoped evidence and never persists candidates or Tasks. */
export class TeamsAdvisoryActionExtractionService {
  private readonly repository: SourceRecordRepository;
  private readonly aiGateway: AIGateway;
  private readonly promptBuilder: TeamsAdvisoryActionPromptBuilder;
  private readonly auditService: AuditService;
  private readonly logger: ReturnType<typeof createSafeLogger>;
  private readonly now: () => Date;
  private readonly modelProfile: string;
  private readonly metrics?: InMemoryMetricsRecorder;

  constructor(options: TeamsAdvisoryOptions = {}) {
    this.repository = options.repository ?? createSourceRecordRepository();
    this.aiGateway = options.aiGateway ?? createAIGateway();
    this.promptBuilder = options.promptBuilder ?? createTeamsAdvisoryActionPromptBuilder();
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
  }): Promise<TeamsAdvisoryActionExtractionResult> {
    const records = input.sourceRecordIds?.length
      ? await Promise.all(input.sourceRecordIds.map((recordId) => this.loadOwned(input.userId, recordId, input.correlationId)))
      : [
          ...(await this.repository.listSourceRecords({
            userId: input.userId,
            provider: TEAMS_PROVIDER,
            sourceType: TEAMS_TRANSCRIPT_SOURCE_TYPE,
            limit: input.limit ?? 25
          })),
          ...(await this.repository.listSourceRecords({
            userId: input.userId,
            provider: TEAMS_PROVIDER,
            sourceType: TEAMS_MEETING_SOURCE_TYPE,
            limit: input.limit ?? 25
          }))
        ];
    return this.extractFromSourceRecords({
      userId: input.userId,
      sourceRecords: records,
      correlationId: input.correlationId
    });
  }

  async extractFromSourceRecords(input: {
    userId: string;
    sourceRecords: SourceRecord[];
    correlationId: string;
  }): Promise<TeamsAdvisoryActionExtractionResult> {
    const startedAt = this.now().getTime();
    if (this.metrics) incrementTeamsMetric(this.metrics, "teams_advisory_extraction_count", { status: "started" });
    for (const record of input.sourceRecords) {
      if (record.userId !== input.userId) {
        audit(this.auditService, {
          eventType: "ValidationFailed",
          action: "Teams advisory ownership rejected",
          status: "Rejected",
          component: "teams-advisory-action-extraction",
          provider: TEAMS_PROVIDER,
          sourceRecordIds: [record.id],
          errors: ["Source record ownership did not match authenticated user."],
          metadata: { reason: "ownership_rejected" }
        });
        throw new TeamsAdvisoryActionExtractionError({
          code: "source_record_ownership_rejected",
          message: "Teams evidence ownership did not match the authenticated user.",
          correlationId: input.correlationId,
          sourceRecordId: record.id
        });
      }
      if (record.provider !== TEAMS_PROVIDER || ![TEAMS_MEETING_SOURCE_TYPE, TEAMS_TRANSCRIPT_SOURCE_TYPE].includes(record.sourceType as typeof TEAMS_MEETING_SOURCE_TYPE | typeof TEAMS_TRANSCRIPT_SOURCE_TYPE)) {
        throw new TeamsAdvisoryActionExtractionError({
          code: "unsupported_teams_source_record",
          message: "Only normalized Teams meeting and transcript Source Records are supported.",
          correlationId: input.correlationId,
          sourceRecordId: record.id
        });
      }
    }

    const transcriptRecords = input.sourceRecords.filter((record) => record.sourceType === TEAMS_TRANSCRIPT_SOURCE_TYPE);
    const meetingRecords = new Map<string, SourceRecord>();
    for (const record of input.sourceRecords.filter((value) => value.sourceType === TEAMS_MEETING_SOURCE_TYPE)) {
      const meeting = meetingFromRecord(record);
      if (meeting) meetingRecords.set(meeting.meetingId, record);
    }

    const candidates: TeamsAdvisoryActionItemCandidate[] = [];
    const promptPackages: PromptPackage[] = [];
    const outcomes: Array<{ sourceRecordId: string; reason: TeamsAdvisoryOutcomeReason }> = [];

    if (!transcriptRecords.length) {
      for (const meetingRecord of input.sourceRecords.filter((record) => record.sourceType === TEAMS_MEETING_SOURCE_TYPE)) {
        outcomes.push({ sourceRecordId: meetingRecord.id, reason: "meeting_context_only" });
      }
    }

    for (const transcriptRecord of transcriptRecords) {
      const evidence = evidenceFromRecord(transcriptRecord, input.correlationId);
      const meetingRecord = meetingRecords.get(evidence.metadata.meetingId);
      const meeting = meetingRecord ? meetingFromRecord(meetingRecord) : undefined;
      if (evidence.metadata.availability !== "available") {
        outcomes.push({ sourceRecordId: transcriptRecord.id, reason: "transcript_unavailable" });
        continue;
      }
      if (isExpired(evidence, this.now())) {
        outcomes.push({ sourceRecordId: transcriptRecord.id, reason: "transcript_expired" });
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
        transcript: evidence
      });
      promptPackages.push(promptPackage);
      audit(this.auditService, {
        eventType: "PromptBuilt",
        action: "Teams advisory prompt built",
        component: "teams-advisory-action-extraction",
        provider: TEAMS_PROVIDER,
        correlationId: input.correlationId,
        sourceRecordIds: promptPackage.sourceRecordIds,
        metadata: { bounded: true, redactionApplied: promptPackage.redactionApplied, sourceRecordCount: promptPackage.sourceRecordIds.length }
      });

      let gatewayResponse;
      try {
        gatewayResponse = await this.aiGateway.generateStructuredOutput({
          requestId: `teams-advisory:${transcriptRecord.id}:${input.correlationId}`,
          correlationId: input.correlationId,
          useCase: "teams_advisory_action_extraction",
          modelProfile: this.modelProfile,
          input: promptPackage,
          outputSchema: OUTPUT_SCHEMA,
          metadata: { provider: "mock", promptVersion: promptPackage.promptVersion, sourceRecordCount: promptPackage.sourceRecordIds.length }
        });
      } catch {
        audit(this.auditService, {
          eventType: "ValidationFailed",
          action: "Teams advisory AI Gateway failure",
          status: "Failed",
          component: "teams-advisory-action-extraction",
          provider: TEAMS_PROVIDER,
          correlationId: input.correlationId,
          sourceRecordIds: promptPackage.sourceRecordIds,
          errors: ["AI Gateway request failed safely."],
          metadata: { reason: "ai_gateway_failed" }
        });
        throw new TeamsAdvisoryActionExtractionError({
          code: "ai_gateway_failed",
          message: "Teams advisory AI Gateway request failed safely.",
          correlationId: input.correlationId,
          sourceRecordId: transcriptRecord.id
        });
      }
      if (gatewayResponse.rawOutputAvailable || gatewayResponse.validationStatus !== "validated") {
        throw new TeamsAdvisoryActionExtractionError({
          code: "invalid_ai_output",
          message: "Teams advisory AI output did not satisfy the structured-output boundary.",
          correlationId: input.correlationId,
          sourceRecordId: transcriptRecord.id
        });
      }
      audit(this.auditService, {
        eventType: "AIGatewayInvoked",
        action: "Teams advisory AI Gateway invoked",
        component: "teams-advisory-action-extraction",
        provider: gatewayResponse.provider,
        correlationId: input.correlationId,
        sourceRecordIds: promptPackage.sourceRecordIds,
        metadata: { mockOnly: gatewayResponse.provider === "mock", validationStatus: gatewayResponse.validationStatus }
      });
      if (gatewayResponse.provider === "mock") {
        audit(this.auditService, {
          eventType: "MockProviderUsed",
          action: "Teams advisory mock provider used",
          component: "teams-advisory-action-extraction",
          provider: gatewayResponse.provider,
          correlationId: input.correlationId,
          sourceRecordIds: promptPackage.sourceRecordIds,
          metadata: { mockOnly: true }
        });
      }

      const extracted = segmentsWithActions(evidence);
      if (!extracted.length) {
        outcomes.push({ sourceRecordId: transcriptRecord.id, reason: "no_explicit_action_signal" });
        continue;
      }
      for (const item of extracted) {
        try {
          candidates.push(
            buildCandidate({
              ownerUserId: input.userId,
              transcriptRecord,
              meetingRecord,
              evidence,
              segment: item.segment,
              segmentIndex: item.segmentIndex,
              action: item.action,
              now: this.now(),
              provider: gatewayResponse.provider,
              modelProfile: gatewayResponse.modelProfile,
              modelName: gatewayResponse.modelName,
              promptVersion: promptPackage.promptVersion
            })
          );
        } catch {
          audit(this.auditService, {
            eventType: "ValidationFailed",
            action: "Teams advisory candidate validation failed",
            status: "Failed",
            component: "teams-advisory-action-extraction",
            provider: TEAMS_PROVIDER,
            correlationId: input.correlationId,
            sourceRecordIds: [transcriptRecord.id],
            errors: ["Advisory candidate did not satisfy the safe candidate contract."],
            metadata: { reason: "candidate_validation_failed" }
          });
          throw new TeamsAdvisoryActionExtractionError({
            code: "candidate_validation_failed",
            message: "Teams advisory candidate failed safe validation.",
            correlationId: input.correlationId,
            sourceRecordId: transcriptRecord.id
          });
        }
      }
      outcomes.push({ sourceRecordId: transcriptRecord.id, reason: "usable_transcript" });
    }

    const uniqueCandidates = [...new Map(candidates.map((candidate) => [candidate.candidateIdentity, candidate])).values()];
    if (uniqueCandidates.length) {
      createTaskDeduplicationEngine().deduplicateCandidates({ candidates: uniqueCandidates, now: this.now });
    }
    for (const candidate of uniqueCandidates) {
      audit(this.auditService, {
        eventType: "TaskCandidateExtracted",
        action: "Teams advisory action candidate extracted",
        component: "teams-advisory-action-extraction",
        provider: candidate.llmProvider,
        correlationId: input.correlationId,
        sourceRecordIds: candidate.sourceRecordIds,
        confidenceScore: candidate.confidenceScore,
        humanReviewRequired: true,
        taskCandidateIds: [candidate.candidateIdentity],
        metadata: { persistence: "not_persisted", ownerScoped: true }
      });
      audit(this.auditService, {
        eventType: "HumanReviewRequired",
        action: "Teams advisory candidate requires human review",
        component: "teams-advisory-action-extraction",
        provider: candidate.llmProvider,
        correlationId: input.correlationId,
        sourceRecordIds: candidate.sourceRecordIds,
        taskCandidateIds: [candidate.candidateIdentity],
        confidenceScore: candidate.confidenceScore,
        humanReviewRequired: true,
        metadata: { automaticTaskCreation: false }
      });
    }
    audit(this.auditService, {
      eventType: "DeduplicationEvaluated",
      action: "Teams advisory candidates deduplicated in memory",
      component: "teams-advisory-action-extraction",
      provider: TEAMS_PROVIDER,
      correlationId: input.correlationId,
      sourceRecordIds: transcriptRecords.map((record) => record.id),
      metadata: { beforeCount: candidates.length, afterCount: uniqueCandidates.length, ownerScoped: true }
    });
    audit(this.auditService, {
      eventType: "ValidationPassed",
      action: "Teams advisory extraction completed",
      component: "teams-advisory-action-extraction",
      provider: TEAMS_PROVIDER,
      correlationId: input.correlationId,
      sourceRecordIds: input.sourceRecords.map((record) => record.id),
      metadata: { candidateCount: uniqueCandidates.length, persistence: "not_persisted" }
    });
    this.logger.info({
      message: "Teams advisory action extraction completed",
      component: "teams-advisory-action-extraction",
      operation: "extract",
      correlationId: input.correlationId,
      status: "succeeded",
      durationMs: Math.max(0, this.now().getTime() - startedAt),
      metadata: { sourceRecordCount: input.sourceRecords.length, transcriptCount: transcriptRecords.length, candidateCount: uniqueCandidates.length }
    });
    if (this.metrics) incrementTeamsMetric(this.metrics, "teams_advisory_extraction_count", { status: "succeeded", candidateCount: uniqueCandidates.length });

    return {
      candidates: uniqueCandidates,
      promptPackages,
      metadata: {
        correlationId: input.correlationId,
        ownerUserId: input.userId,
        sourceRecordCount: input.sourceRecords.length,
        transcriptCount: transcriptRecords.length,
        candidateCount: uniqueCandidates.length,
        persistence: "not_persisted",
        deduplicationStatus: "owner_scoped_in_memory",
        outcomes
      }
    };
  }

  getAuditEvents() {
    return this.auditService.listEvents();
  }

  private async loadOwned(userId: string, recordId: string, correlationId: string) {
    const record = await this.repository.getSourceRecord({ userId, recordId });
    if (!record) {
      throw new TeamsAdvisoryActionExtractionError({
        code: "source_record_not_found",
        message: "Teams source record was not found for the authenticated user.",
        correlationId,
        sourceRecordId: recordId
      });
    }
    return record;
  }
}

export function createTeamsAdvisoryActionExtractionService(options: TeamsAdvisoryOptions = {}) {
  return new TeamsAdvisoryActionExtractionService(options);
}
