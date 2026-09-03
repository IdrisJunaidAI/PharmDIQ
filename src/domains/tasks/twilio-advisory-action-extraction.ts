import { createHash } from "crypto";
import {
  createAIGateway,
  createTwilioAdvisoryActionPromptBuilder,
  type AIGateway,
  type PromptPackage,
  type TwilioAdvisoryActionPromptBuilder,
  type TwilioAdvisoryPromptCall,
  type TwilioAdvisoryPromptMessage
} from "@/domains/ai";
import { createAuditService, type AuditService } from "@/domains/audit/audit-service";
import { createSafeLogger, type InMemoryMetricsRecorder, type StructuredLogEvent } from "@/domains/observability";
import { evaluateTaskCandidateConfidence } from "@/domains/tasks/confidence-engine";
import { generateTaskCandidateExplainabilityMetadata } from "@/domains/tasks/explainability-engine";
import { createTaskDeduplicationEngine } from "@/domains/tasks/task-deduplication-engine";
import {
  validateTaskCandidate,
  type TaskCandidate,
  type TaskCandidateStatusRecommendation
} from "@/domains/tasks/task-candidate-extractor";
import {
  TWILIO_CALL_SOURCE_TYPE,
  TWILIO_PROVIDER,
  TWILIO_SMS_SOURCE_TYPE,
  parseTwilioCallEvidence,
  parseTwilioSmsEvidence,
  type TwilioCallEvidenceContract,
  type TwilioSmsEvidenceContract
} from "@/lib/integrations/twilio-contracts";
import {
  createSourceRecordRepository,
  type SourceRecord,
  type SourceRecordRepository
} from "@/lib/source-records/source-record-repository";
import { maskTwilioPartyReference } from "@/lib/source-records/twilio-source-record-service";
import type { BusinessImpact, RiskLevel, TaskPriority } from "@/lib/types";

/**
 * Phase 5.5 advisory Twilio action-item extraction.
 *
 * Candidates are advisory only. Nothing here persists a candidate, creates or updates a Task,
 * sends an SMS, places a call, delivers a callback, or mutates any external system. Evidence is
 * read only from owner-scoped Twilio Source Records, and every candidate is linked back to the
 * record and the exact evidence that produced it.
 */

const OUTPUT_SCHEMA = {
  name: "pharmdiq_twilio_advisory_action_items",
  version: "twilio-action-items-v1",
  description: "Bounded advisory Twilio SMS and call action-item signals for human review. Never create Tasks.",
  requiredFields: ["actionItems"] as const
};

const ACTION_VERB_PATTERN =
  /\b(?:review|send|prepare|confirm|complete|provide|submit|schedule|share|draft|update|validate|check|follow\s+up|circulate|approve|escalate|deliver|document|finalize|collect|coordinate|sign|return|call\s+back|respond|reply)\b/i;
const AMBIGUOUS_PATTERN = /\b(?:should\s+consider|maybe|might|could\s+consider|not\s+sure|if\s+possible|when\s+you\s+can)\b/i;
const MAX_ACTION_TEXT = 240;
const MAX_EVIDENCE_EXCERPT = 240;

export type TwilioEvidenceKind = "sms_body_preview" | "call_metadata";

export interface TwilioEvidenceReference {
  sourceRecordId: string;
  evidenceKind: TwilioEvidenceKind;
  excerpt: string;
}

/** Advisory Twilio candidate with explicit owner and normalized evidence provenance. */
export interface TwilioAdvisoryActionItemCandidate extends TaskCandidate {
  ownerUserId: string;
  sourceRecordIds: string[];
  evidenceReferences: TwilioEvidenceReference[];
  candidateIdentity: string;
  signalType: "sms_action_language" | "missed_call_callback";
  assigneeEvidence: "explicit" | "absent";
  dueDateEvidence: "explicit" | "absent";
  explainability: string;
  confidenceBand: "Very High" | "High" | "Medium" | "Low";
  explainabilityMetadata: ReturnType<typeof generateTaskCandidateExplainabilityMetadata>;
}

export type TwilioAdvisoryOutcomeReason =
  | "usable_sms"
  | "empty_sms"
  | "no_explicit_action_signal"
  | "missed_call_signal"
  | "call_metadata_only"
  | "undelivered_message_skipped";

export interface TwilioAdvisoryActionExtractionResult {
  candidates: TwilioAdvisoryActionItemCandidate[];
  promptPackages: PromptPackage[];
  metadata: {
    correlationId: string;
    ownerUserId: string;
    sourceRecordCount: number;
    smsCount: number;
    callCount: number;
    candidateCount: number;
    persistence: "not_persisted";
    deduplicationStatus: "owner_scoped_in_memory";
    outboundMessaging: "disabled";
    outcomes: Array<{ sourceRecordId: string; reason: TwilioAdvisoryOutcomeReason }>;
  };
}

export class TwilioAdvisoryActionExtractionError extends Error {
  readonly code: string;
  readonly correlationId: string;
  readonly sourceRecordId?: string;

  constructor(params: { code: string; message: string; correlationId: string; sourceRecordId?: string }) {
    super(params.message);
    this.name = "TwilioAdvisoryActionExtractionError";
    this.code = params.code;
    this.correlationId = params.correlationId;
    this.sourceRecordId = params.sourceRecordId;
  }

  toJSON() {
    return { name: this.name, code: this.code, message: this.message, correlationId: this.correlationId, sourceRecordId: this.sourceRecordId };
  }
}

interface TwilioAdvisoryOptions {
  repository?: SourceRecordRepository;
  aiGateway?: AIGateway;
  promptBuilder?: TwilioAdvisoryActionPromptBuilder;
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
  const match = normalized.match(
    /\b(?:please|need(?:s|ed)?\s+to|must|will|should|action\s+item|follow\s+up(?:\s+on)?|assigned\s+to|can\s+you|could\s+you)\b\s*[:,-]?\s*(.+)$/i
  );
  if (!match) return null;
  const action = match[1]
    .replace(/\b(?:by|before)\s+(?:tomorrow|20\d{2}-\d{2}-\d{2})\b.*$/i, "")
    .replace(/[.!?]+$/, "")
    .trim();
  if (!action || !ACTION_VERB_PATTERN.test(action)) return null;
  return safeText(action, "Review the explicit action item", MAX_ACTION_TEXT);
}

function explicitAssignee(text: string) {
  const named = text.match(/\b([A-Z][A-Za-z.'-]{1,60})\s+will\b/);
  if (named && !/^(I|We|You|They)$/i.test(named[1])) return named[1].trim();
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

function priorityForConfidence(score: number, dueDate: string | null, urgent: boolean): TaskPriority {
  if (score < 0.5) return "Low";
  if (urgent) return "High";
  return dueDate ? "Medium" : "Low";
}

function riskForConfidence(score: number, urgent: boolean): RiskLevel {
  if (score < 0.5) return "Low";
  return urgent ? "High" : "Moderate";
}

function audit(service: AuditService, params: Parameters<AuditService["record"]>[0]) {
  service.record(params);
}

function smsEvidenceFromRecord(record: SourceRecord, correlationId: string): TwilioSmsEvidenceContract {
  try {
    return parseTwilioSmsEvidence(record.metadata.smsEvidence);
  } catch {
    throw new TwilioAdvisoryActionExtractionError({
      code: "invalid_sms_evidence",
      message: "Twilio SMS evidence is not a valid normalized contract.",
      correlationId,
      sourceRecordId: record.id
    });
  }
}

function callEvidenceFromRecord(record: SourceRecord, correlationId: string): TwilioCallEvidenceContract {
  try {
    return parseTwilioCallEvidence(record.metadata.callEvidence);
  } catch {
    throw new TwilioAdvisoryActionExtractionError({
      code: "invalid_call_evidence",
      message: "Twilio call evidence is not a valid normalized contract.",
      correlationId,
      sourceRecordId: record.id
    });
  }
}

function buildCandidate(params: {
  ownerUserId: string;
  record: SourceRecord;
  signalType: TwilioAdvisoryActionItemCandidate["signalType"];
  evidenceKind: TwilioEvidenceKind;
  action: string;
  excerpt: string;
  ownerEvidenceText: string | null;
  dueDate: string | null;
  ambiguous: boolean;
  urgent: boolean;
  contextLabel: string;
  extractionReason: string;
  explainabilityLines: readonly string[];
  baseScore: number;
  businessImpact: BusinessImpact;
  now: Date;
  provider: string;
  modelProfile: string;
  modelName: string;
  promptVersion: string;
}): TwilioAdvisoryActionItemCandidate {
  const assignee = params.ownerEvidenceText ? explicitAssignee(params.ownerEvidenceText) : null;
  const sourceRecordIds = [params.record.id];
  const initialScore = Number(params.baseScore.toFixed(2));
  const candidate = {
    taskTitle: `Twilio action item: ${safeText(params.action, "Review communication evidence", 140)}`,
    summary: safeText(params.action, "Review communication evidence", 180),
    description: params.excerpt,
    sourceRecordId: params.record.id,
    company: null,
    businessUnit: null,
    owner: assignee,
    requestor: null,
    stakeholders: [],
    priority: priorityForConfidence(initialScore, params.dueDate, params.urgent),
    dueDate: params.dueDate,
    statusRecommendation: statusForConfidence(initialScore),
    context: params.contextLabel,
    nextAction: "Human reviewer must confirm whether this advisory candidate should become a task.",
    dependencies: [],
    riskLevel: riskForConfidence(initialScore, params.urgent),
    businessImpact: params.businessImpact,
    confidenceScore: initialScore,
    extractionReason: params.extractionReason,
    llmProvider: params.provider,
    modelProfile: params.modelProfile,
    modelVersion: params.modelName,
    promptVersion: params.promptVersion,
    createdAt: params.now.toISOString(),
    ownerUserId: params.ownerUserId,
    sourceRecordIds,
    evidenceReferences: [{ sourceRecordId: params.record.id, evidenceKind: params.evidenceKind, excerpt: params.excerpt }],
    candidateIdentity: candidateIdentity(params.ownerUserId, sourceRecordIds, params.action, params.dueDate),
    signalType: params.signalType,
    assigneeEvidence: assignee ? ("explicit" as const) : ("absent" as const),
    dueDateEvidence: params.dueDate ? ("explicit" as const) : ("absent" as const),
    explainability: [
      ...params.explainabilityLines,
      assignee ? `Assignee was explicit: ${assignee}.` : "No explicit assignee was identified; none was inferred.",
      params.dueDate ? `Due date was explicit: ${params.dueDate}.` : "No explicit due date was identified; none was inferred.",
      params.ambiguous ? "Ambiguous language lowered confidence and requires human review." : "Party references were masked and never used to infer ownership."
    ].join(" "),
    confidenceBand: "Low" as const,
    explainabilityMetadata: undefined as never
  } as TwilioAdvisoryActionItemCandidate;

  const evidence = {
    sourceRecordIds,
    sourceText: params.excerpt,
    ownerEvidence: assignee ? params.ownerEvidenceText : null,
    dueDateEvidence: params.dueDate ? params.ownerEvidenceText : null
  };
  const confidenceEvaluation = evaluateTaskCandidateConfidence(candidate, evidence);
  candidate.confidenceScore = confidenceEvaluation.adjustedConfidenceScore;
  candidate.confidenceBand = confidenceEvaluation.confidenceBand;
  candidate.statusRecommendation = statusForConfidence(candidate.confidenceScore);
  candidate.priority = priorityForConfidence(candidate.confidenceScore, params.dueDate, params.urgent);
  candidate.riskLevel = riskForConfidence(candidate.confidenceScore, params.urgent);
  candidate.explainabilityMetadata = generateTaskCandidateExplainabilityMetadata({
    candidate,
    evidence,
    confidenceEvaluation,
    taskCandidateId: candidate.candidateIdentity,
    traceId: `twilio-advisory:${candidate.candidateIdentity}`,
    createdAt: candidate.createdAt
  });
  validateTaskCandidate(candidate, params.record, `twilio-advisory:${params.record.id}`);
  return candidate;
}

/** Mock-first Twilio advisory extraction over owner-scoped Source Records. */
export class TwilioAdvisoryActionExtractionService {
  private readonly repository: SourceRecordRepository;
  private readonly aiGateway: AIGateway;
  private readonly promptBuilder: TwilioAdvisoryActionPromptBuilder;
  private readonly auditService: AuditService;
  private readonly logger: ReturnType<typeof createSafeLogger>;
  private readonly now: () => Date;
  private readonly modelProfile: string;
  private readonly metrics?: InMemoryMetricsRecorder;

  constructor(options: TwilioAdvisoryOptions = {}) {
    this.repository = options.repository ?? createSourceRecordRepository();
    this.aiGateway = options.aiGateway ?? createAIGateway();
    this.promptBuilder = options.promptBuilder ?? createTwilioAdvisoryActionPromptBuilder();
    this.auditService = options.auditService ?? createAuditService();
    this.logger = options.logger ?? createSafeLogger(options.logSink);
    this.metrics = options.metrics;
    this.now = options.now ?? (() => new Date());
    this.modelProfile = options.modelProfile ?? "mock";
  }

  async extractFromRepository(input: { userId: string; sourceRecordIds?: string[]; limit?: number; correlationId: string }) {
    const records = input.sourceRecordIds?.length
      ? await Promise.all(input.sourceRecordIds.map((recordId) => this.loadOwned(input.userId, recordId, input.correlationId)))
      : [
          ...(await this.repository.listSourceRecords({ userId: input.userId, provider: TWILIO_PROVIDER, sourceType: TWILIO_SMS_SOURCE_TYPE, limit: input.limit ?? 25 })),
          ...(await this.repository.listSourceRecords({ userId: input.userId, provider: TWILIO_PROVIDER, sourceType: TWILIO_CALL_SOURCE_TYPE, limit: input.limit ?? 25 }))
        ];
    return this.extractFromSourceRecords({ userId: input.userId, sourceRecords: records, correlationId: input.correlationId });
  }

  async extractFromSourceRecords(input: {
    userId: string;
    sourceRecords: SourceRecord[];
    correlationId: string;
  }): Promise<TwilioAdvisoryActionExtractionResult> {
    const startedAt = this.now().getTime();
    this.metrics?.increment("twilio_advisory_extraction_count", { status: "started" });
    audit(this.auditService, {
      eventType: "HealthCheckEvaluated",
      action: "Twilio advisory extraction requested",
      status: "Pending",
      component: "twilio-advisory-action-extraction",
      provider: TWILIO_PROVIDER,
      correlationId: input.correlationId,
      sourceRecordIds: input.sourceRecords.map((record) => record.id),
      metadata: { readOnly: true, persistence: "not_persisted", outboundMessaging: "disabled" }
    });

    for (const record of input.sourceRecords) {
      if (record.userId !== input.userId) {
        audit(this.auditService, {
          eventType: "ValidationFailed",
          action: "Twilio advisory ownership rejected",
          status: "Rejected",
          component: "twilio-advisory-action-extraction",
          provider: TWILIO_PROVIDER,
          correlationId: input.correlationId,
          sourceRecordIds: [record.id],
          errors: ["Source record ownership did not match authenticated user."],
          metadata: { reason: "ownership_rejected" }
        });
        this.metrics?.increment("twilio_advisory_extraction_count", { status: "ownership_rejected" });
        throw new TwilioAdvisoryActionExtractionError({
          code: "source_record_ownership_rejected",
          message: "Twilio evidence ownership did not match the authenticated user.",
          correlationId: input.correlationId,
          sourceRecordId: record.id
        });
      }
      if (record.provider !== TWILIO_PROVIDER || ![TWILIO_SMS_SOURCE_TYPE, TWILIO_CALL_SOURCE_TYPE].includes(record.sourceType as TwilioSourceTypeLiteral)) {
        throw new TwilioAdvisoryActionExtractionError({
          code: "unsupported_twilio_source_record",
          message: "Only normalized Twilio SMS and call-log Source Records are supported.",
          correlationId: input.correlationId,
          sourceRecordId: record.id
        });
      }
    }

    const smsRecords = input.sourceRecords.filter((record) => record.sourceType === TWILIO_SMS_SOURCE_TYPE);
    const callRecords = input.sourceRecords.filter((record) => record.sourceType === TWILIO_CALL_SOURCE_TYPE);
    const outcomes: Array<{ sourceRecordId: string; reason: TwilioAdvisoryOutcomeReason }> = [];
    const promptPackages: PromptPackage[] = [];
    const candidates: TwilioAdvisoryActionItemCandidate[] = [];

    if (!smsRecords.length && !callRecords.length) {
      return this.emptyResult(input, startedAt, outcomes);
    }

    const smsEvidence = smsRecords.map((record) => ({ record, evidence: smsEvidenceFromRecord(record, input.correlationId) }));
    const callEvidence = callRecords.map((record) => ({ record, evidence: callEvidenceFromRecord(record, input.correlationId) }));

    const promptMessages: TwilioAdvisoryPromptMessage[] = smsEvidence.map(({ record, evidence }) => ({
      sourceRecordId: record.id,
      direction: evidence.direction,
      status: evidence.status,
      bodyPreview: evidence.bodyPreview,
      senderMasked: maskTwilioPartyReference(evidence.sender),
      recipientMasked: maskTwilioPartyReference(evidence.recipient),
      callbackIndicator: evidence.callbackIndicator?.status ?? "none",
      urgentApprovalIndicator: evidence.urgentApprovalIndicator?.status ?? "none",
      occurredAt: evidence.sentAt ?? evidence.createdAt
    }));

    const promptCalls: TwilioAdvisoryPromptCall[] = callEvidence.map(({ record, evidence }) => ({
      sourceRecordId: record.id,
      direction: evidence.direction,
      status: evidence.status,
      missedCall: evidence.missedCall,
      durationSeconds: evidence.durationSeconds,
      callerMasked: maskTwilioPartyReference(evidence.caller),
      calledMasked: maskTwilioPartyReference(evidence.called),
      callbackIndicator: evidence.callbackIndicator?.status ?? "none",
      urgentApprovalIndicator: evidence.urgentApprovalIndicator?.status ?? "none",
      voicemailReferenceAvailable: evidence.voicemailReference?.available ?? false,
      transcriptReferenceAvailable: evidence.transcriptReference?.available ?? false,
      occurredAt: evidence.startedAt
    }));

    const promptPackage = this.promptBuilder.build({
      correlationId: input.correlationId,
      sourceRecordIds: input.sourceRecords.map((record) => record.id),
      messages: promptMessages,
      calls: promptCalls
    });
    promptPackages.push(promptPackage);
    audit(this.auditService, {
      eventType: "PromptBuilt",
      action: "Twilio advisory prompt built",
      provider: TWILIO_PROVIDER,
      component: "twilio-advisory-action-extraction",
      correlationId: input.correlationId,
      sourceRecordIds: promptPackage.sourceRecordIds,
      metadata: { bounded: true, redactionApplied: promptPackage.redactionApplied, partyReferences: "masked", noMediaOrTranscriptContent: true }
    });

    let gatewayResponse;
    try {
      gatewayResponse = await this.aiGateway.generateStructuredOutput({
        requestId: `twilio-advisory:${input.correlationId}`,
        correlationId: input.correlationId,
        useCase: "twilio_advisory_action_extraction",
        modelProfile: this.modelProfile,
        input: promptPackage,
        outputSchema: OUTPUT_SCHEMA,
        metadata: { provider: "mock", promptVersion: promptPackage.promptVersion, sourceRecordCount: promptPackage.sourceRecordIds.length }
      });
    } catch {
      audit(this.auditService, {
        eventType: "ValidationFailed",
        action: "Twilio advisory AI Gateway failure",
        status: "Failed",
        component: "twilio-advisory-action-extraction",
        provider: TWILIO_PROVIDER,
        correlationId: input.correlationId,
        sourceRecordIds: promptPackage.sourceRecordIds,
        errors: ["AI Gateway request failed safely."],
        metadata: { reason: "ai_gateway_failed" }
      });
      throw new TwilioAdvisoryActionExtractionError({ code: "ai_gateway_failed", message: "Twilio advisory AI Gateway request failed safely.", correlationId: input.correlationId });
    }

    if (gatewayResponse.rawOutputAvailable || gatewayResponse.validationStatus !== "validated") {
      throw new TwilioAdvisoryActionExtractionError({ code: "invalid_ai_output", message: "Twilio advisory AI output did not satisfy the structured-output boundary.", correlationId: input.correlationId });
    }
    audit(this.auditService, {
      eventType: "AIGatewayInvoked",
      action: "Twilio advisory AI Gateway invoked",
      provider: gatewayResponse.provider,
      component: "twilio-advisory-action-extraction",
      correlationId: input.correlationId,
      sourceRecordIds: promptPackage.sourceRecordIds,
      metadata: { mockOnly: gatewayResponse.provider === "mock", validationStatus: gatewayResponse.validationStatus }
    });
    if (gatewayResponse.provider === "mock") {
      audit(this.auditService, {
        eventType: "MockProviderUsed",
        action: "Twilio advisory mock provider used",
        provider: gatewayResponse.provider,
        component: "twilio-advisory-action-extraction",
        correlationId: input.correlationId,
        sourceRecordIds: promptPackage.sourceRecordIds,
        metadata: { mockOnly: true }
      });
    }

    const modelContext = { provider: gatewayResponse.provider, modelProfile: gatewayResponse.modelProfile, modelName: gatewayResponse.modelName, promptVersion: promptPackage.promptVersion };

    for (const { record, evidence } of smsEvidence) {
      if (evidence.status === "failed" || evidence.status === "undelivered") {
        outcomes.push({ sourceRecordId: record.id, reason: "undelivered_message_skipped" });
        continue;
      }
      const bodyPreview = evidence.bodyPreview.trim();
      if (!bodyPreview) {
        outcomes.push({ sourceRecordId: record.id, reason: "empty_sms" });
        continue;
      }
      const action = extractActionText(bodyPreview);
      if (!action) {
        outcomes.push({ sourceRecordId: record.id, reason: "no_explicit_action_signal" });
        continue;
      }
      const urgent = evidence.urgentApprovalIndicator?.status === "present";
      const ambiguous = AMBIGUOUS_PATTERN.test(bodyPreview);
      const dueDate = explicitDueDate(bodyPreview, this.now());
      candidates.push(
        buildCandidate({
          ownerUserId: input.userId,
          record,
          signalType: "sms_action_language",
          evidenceKind: "sms_body_preview",
          action,
          excerpt: safeText(bodyPreview, "", MAX_EVIDENCE_EXCERPT),
          ownerEvidenceText: bodyPreview,
          dueDate,
          ambiguous,
          urgent,
          contextLabel: `Twilio ${evidence.direction} SMS evidence`,
          extractionReason: "Explicit action language extracted from bounded Twilio SMS evidence.",
          explainabilityLines: [
            "Action language was explicitly present in the normalized SMS body preview.",
            urgent ? "The provider supplied an urgent-approval indicator, which raised priority and risk for human review." : "No urgent-approval indicator was supplied."
          ],
          baseScore: ambiguous ? 0.42 : dueDate ? 0.78 : 0.62,
          businessImpact: urgent ? "Operational Continuity" : "Team Productivity",
          now: this.now(),
          ...modelContext
        })
      );
      outcomes.push({ sourceRecordId: record.id, reason: "usable_sms" });
    }

    for (const { record, evidence } of callEvidence) {
      if (!evidence.missedCall) {
        outcomes.push({ sourceRecordId: record.id, reason: "call_metadata_only" });
        continue;
      }
      const callbackRequested = evidence.callbackIndicator?.status === "present";
      const urgent = evidence.urgentApprovalIndicator?.status === "present";
      const excerpt = [
        `Missed inbound call with status ${evidence.status}.`,
        callbackRequested ? "Provider metadata indicates a callback requirement." : "No callback requirement was supplied by the provider.",
        evidence.voicemailReference?.available ? "A voicemail reference exists; its audio is not retrieved or retained." : "No voicemail reference was supplied.",
        evidence.transcriptReference?.available ? "A transcript reference exists; its content is not retrieved or retained." : "No transcript reference was supplied."
      ].join(" ");
      candidates.push(
        buildCandidate({
          ownerUserId: input.userId,
          record,
          signalType: "missed_call_callback",
          evidenceKind: "call_metadata",
          action: callbackRequested ? "Return the missed inbound call flagged for callback" : "Review the missed inbound call",
          excerpt: safeText(excerpt, "", MAX_EVIDENCE_EXCERPT),
          ownerEvidenceText: null,
          dueDate: null,
          ambiguous: !callbackRequested,
          urgent,
          contextLabel: "Twilio inbound call-log metadata",
          extractionReason: "Missed inbound call metadata produced an advisory callback signal. No call content was available or used.",
          explainabilityLines: [
            "This candidate is derived from call metadata only; no voicemail audio, recording, or transcript content was retrieved or used.",
            callbackRequested ? "The provider supplied an explicit callback indicator." : "No explicit callback indicator was supplied, which lowered confidence."
          ],
          baseScore: callbackRequested ? 0.6 : 0.45,
          businessImpact: urgent ? "Operational Continuity" : "Customer Relationship",
          now: this.now(),
          ...modelContext
        })
      );
      outcomes.push({ sourceRecordId: record.id, reason: "missed_call_signal" });
    }

    const uniqueCandidates = [...new Map(candidates.map((candidate) => [candidate.candidateIdentity, candidate])).values()];
    createTaskDeduplicationEngine().deduplicateCandidates({ candidates: uniqueCandidates, now: this.now });

    if (!uniqueCandidates.length) {
      audit(this.auditService, {
        eventType: "ValidationPassed",
        action: "Twilio advisory extraction returned zero candidates",
        provider: TWILIO_PROVIDER,
        component: "twilio-advisory-action-extraction",
        correlationId: input.correlationId,
        sourceRecordIds: input.sourceRecords.map((record) => record.id),
        metadata: { candidateCount: 0, zeroCandidateResult: true, persistence: "not_persisted" }
      });
    }
    for (const candidate of uniqueCandidates) {
      audit(this.auditService, {
        eventType: "TaskCandidateExtracted",
        action: "Twilio advisory action candidate extracted",
        provider: candidate.llmProvider,
        component: "twilio-advisory-action-extraction",
        correlationId: input.correlationId,
        sourceRecordIds: candidate.sourceRecordIds,
        confidenceScore: candidate.confidenceScore,
        humanReviewRequired: true,
        taskCandidateIds: [candidate.candidateIdentity],
        metadata: { persistence: "not_persisted", ownerScoped: true, signalType: candidate.signalType }
      });
      audit(this.auditService, {
        eventType: "HumanReviewRequired",
        action: "Twilio advisory candidate requires human review",
        provider: candidate.llmProvider,
        component: "twilio-advisory-action-extraction",
        correlationId: input.correlationId,
        sourceRecordIds: candidate.sourceRecordIds,
        taskCandidateIds: [candidate.candidateIdentity],
        confidenceScore: candidate.confidenceScore,
        humanReviewRequired: true,
        metadata: { automaticTaskCreation: false, outboundMessaging: "disabled" }
      });
    }
    audit(this.auditService, {
      eventType: "DeduplicationEvaluated",
      action: "Twilio advisory candidates deduplicated in memory",
      provider: TWILIO_PROVIDER,
      component: "twilio-advisory-action-extraction",
      correlationId: input.correlationId,
      sourceRecordIds: input.sourceRecords.map((record) => record.id),
      metadata: { beforeCount: candidates.length, afterCount: uniqueCandidates.length, ownerScoped: true }
    });
    audit(this.auditService, {
      eventType: "ValidationPassed",
      action: "Twilio advisory extraction completed",
      provider: TWILIO_PROVIDER,
      component: "twilio-advisory-action-extraction",
      correlationId: input.correlationId,
      sourceRecordIds: input.sourceRecords.map((record) => record.id),
      metadata: { candidateCount: uniqueCandidates.length, persistence: "not_persisted" }
    });
    this.logger.info({
      message: "Twilio advisory action extraction completed",
      component: "twilio-advisory-action-extraction",
      operation: "extract",
      correlationId: input.correlationId,
      status: "succeeded",
      durationMs: Math.max(0, this.now().getTime() - startedAt),
      metadata: { sourceRecordCount: input.sourceRecords.length, smsCount: smsRecords.length, callCount: callRecords.length, candidateCount: uniqueCandidates.length }
    });
    this.metrics?.increment("twilio_advisory_extraction_count", { status: "succeeded", candidateCount: uniqueCandidates.length });

    return {
      candidates: uniqueCandidates,
      promptPackages,
      metadata: {
        correlationId: input.correlationId,
        ownerUserId: input.userId,
        sourceRecordCount: input.sourceRecords.length,
        smsCount: smsRecords.length,
        callCount: callRecords.length,
        candidateCount: uniqueCandidates.length,
        persistence: "not_persisted",
        deduplicationStatus: "owner_scoped_in_memory",
        outboundMessaging: "disabled",
        outcomes
      }
    };
  }

  getAuditEvents() {
    return this.auditService.listEvents();
  }

  private emptyResult(
    input: { userId: string; sourceRecords: SourceRecord[]; correlationId: string },
    startedAt: number,
    outcomes: Array<{ sourceRecordId: string; reason: TwilioAdvisoryOutcomeReason }>
  ): TwilioAdvisoryActionExtractionResult {
    this.logger.info({
      message: "Twilio advisory action extraction completed with no evidence in scope",
      component: "twilio-advisory-action-extraction",
      operation: "extract",
      correlationId: input.correlationId,
      status: "succeeded",
      durationMs: Math.max(0, this.now().getTime() - startedAt),
      metadata: { sourceRecordCount: 0, candidateCount: 0 }
    });
    this.metrics?.increment("twilio_advisory_extraction_count", { status: "zero_candidates" });
    return {
      candidates: [],
      promptPackages: [],
      metadata: {
        correlationId: input.correlationId,
        ownerUserId: input.userId,
        sourceRecordCount: 0,
        smsCount: 0,
        callCount: 0,
        candidateCount: 0,
        persistence: "not_persisted",
        deduplicationStatus: "owner_scoped_in_memory",
        outboundMessaging: "disabled",
        outcomes
      }
    };
  }

  private async loadOwned(userId: string, recordId: string, correlationId: string) {
    const record = await this.repository.getSourceRecord({ userId, recordId });
    if (!record) {
      throw new TwilioAdvisoryActionExtractionError({
        code: "source_record_not_found",
        message: "Twilio source record was not found for the authenticated user.",
        correlationId,
        sourceRecordId: recordId
      });
    }
    return record;
  }
}

type TwilioSourceTypeLiteral = typeof TWILIO_SMS_SOURCE_TYPE | typeof TWILIO_CALL_SOURCE_TYPE;

export function createTwilioAdvisoryActionExtractionService(options: TwilioAdvisoryOptions = {}) {
  return new TwilioAdvisoryActionExtractionService(options);
}
