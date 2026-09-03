import {
  TWILIO_CALL_SOURCE_TYPE,
  TWILIO_MAX_MESSAGE_PREVIEW_LENGTH,
  TWILIO_PROVIDER,
  TWILIO_SMS_SOURCE_TYPE,
  buildTwilioCallSourceRecordIdentity,
  buildTwilioSmsSourceRecordIdentity,
  parseTwilioCallEvidence,
  parseTwilioSmsEvidence,
  type TwilioCallEvidenceContract,
  type TwilioPartyReference,
  type TwilioSmsEvidenceContract
} from "@/lib/integrations/twilio-contracts";
import type { TwilioWebhookValidationResult } from "@/lib/integrations/twilio-webhook-validation";
import {
  createSourceRecordRepository,
  type CreateSourceRecordInput,
  type SourceRecord,
  type SourceRecordIngestionStatus,
  type SourceRecordRepository
} from "@/lib/source-records/source-record-repository";
import { SourceRecordPersistenceError, transitionSourceRecordStatus } from "@/lib/source-records/source-record-service";
import type { AuditService } from "@/domains/audit";
import type { InMemoryMetricsRecorder } from "@/domains/observability";
import { incrementTwilioMetric, recordTwilioAudit } from "@/lib/integrations/twilio-observability";

/**
 * Phase 5.4 Twilio Source Record persistence.
 *
 * Evidence is immutable and owner-scoped. Every read, write, duplicate lookup, and metadata
 * annotation is scoped to the authenticated PharmDIQ `userId`; the provider Account SID is never
 * treated as tenant authority. Duplicate ingestion annotates safe metadata only and never
 * overwrites evidence or links one owner's record to another owner's record.
 *
 * Webhook-derived evidence is persisted without the signature header, the raw body, or the
 * received parameter set, so no authentication material reaches durable storage.
 */

export type TwilioSourceType = typeof TWILIO_SMS_SOURCE_TYPE | typeof TWILIO_CALL_SOURCE_TYPE;

export interface TwilioSourceRecordPersistenceResult {
  status: SourceRecordIngestionStatus;
  sourceRecord?: SourceRecord;
  duplicateOf?: SourceRecord;
  error?: SourceRecordPersistenceError;
  metadata: {
    correlationId: string;
    provider: typeof TWILIO_PROVIDER;
    sourceType: TwilioSourceType;
  };
}

export interface TwilioSourceRecordBatchPersistenceResult {
  status: SourceRecordIngestionStatus;
  attempted: number;
  stored: number;
  duplicates: number;
  skipped: number;
  errors: number;
  results: TwilioSourceRecordPersistenceResult[];
  metadata: TwilioSourceRecordPersistenceResult["metadata"];
}

function safeUserId(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized || normalized.length > 256 || /[\r\n]/.test(normalized)) return undefined;
  return normalized;
}

function persistenceError(code: string, message: string, correlationId: string, status: SourceRecordIngestionStatus = "Skipped") {
  return new SourceRecordPersistenceError({ code, message, correlationId, status });
}

function validateUserId(userId: string, correlationId: string) {
  if (!safeUserId(userId)) {
    throw persistenceError("missing_source_record_owner", "A safe source record owner is required.", correlationId);
  }
}

function parseInstant(value: string | undefined) {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * Masks a party reference for display and annotation surfaces.
 *
 * Full values remain available inside normalized evidence, which is the only place a phone
 * number is retained. Titles, participants, logs, metrics, audit, and UI use the masked form.
 */
export function maskTwilioPartyReference(party: TwilioPartyReference | undefined) {
  if (!party) return undefined;
  const value = party.value;
  if (party.type !== "phone") return `${value.slice(0, 3)}***`;
  const digits = value.replace(/[^0-9]/g, "");
  if (digits.length <= 4) return "***";
  return `${value.startsWith("+") ? "+" : ""}${digits.slice(0, 2)}***${digits.slice(-4)}`;
}

function smsCreateInput(userId: string, evidence: TwilioSmsEvidenceContract, correlationId: string, receipt?: Record<string, unknown>): CreateSourceRecordInput {
  const identity = buildTwilioSmsSourceRecordIdentity(evidence.messageSid);
  return {
    userId,
    provider: identity.provider,
    sourceType: identity.sourceType,
    externalId: identity.externalId,
    conversationId: evidence.conversationId,
    title: evidence.direction === "inbound" ? "Inbound SMS message" : "Outbound SMS message",
    sender: { role: evidence.direction === "inbound" ? "sender" : "unknown" },
    participants: [],
    receivedAt: parseInstant(evidence.sentAt ?? evidence.createdAt),
    bodyPreview: evidence.bodyPreview.slice(0, TWILIO_MAX_MESSAGE_PREVIEW_LENGTH),
    metadata: {
      correlationId,
      provider: TWILIO_PROVIDER,
      sourceType: TWILIO_SMS_SOURCE_TYPE,
      identity,
      smsEvidence: { ...evidence },
      direction: evidence.direction,
      status: evidence.status,
      senderMasked: maskTwilioPartyReference(evidence.sender) ?? null,
      recipientMasked: maskTwilioPartyReference(evidence.recipient) ?? null,
      callbackIndicator: evidence.callbackIndicator?.status ?? "none",
      urgentApprovalIndicator: evidence.urgentApprovalIndicator?.status ?? "none",
      readOnly: true,
      normalizedEvidence: true,
      rawProviderPayload: "disabled",
      mediaPersistence: "disabled",
      outboundActionCapability: "disabled",
      ...(receipt ? { webhookReceipt: receipt } : {})
    },
    ingestionStatus: "Stored"
  };
}

function callCreateInput(userId: string, evidence: TwilioCallEvidenceContract, correlationId: string, receipt?: Record<string, unknown>): CreateSourceRecordInput {
  const identity = buildTwilioCallSourceRecordIdentity(evidence.callSid);
  return {
    userId,
    provider: identity.provider,
    sourceType: identity.sourceType,
    externalId: identity.externalId,
    conversationId: evidence.parentCallSid ?? evidence.callSid,
    title: evidence.missedCall ? "Missed inbound call" : evidence.direction === "inbound" ? "Inbound call log" : "Outbound call log",
    sender: { role: evidence.direction === "inbound" ? "sender" : "unknown" },
    participants: [],
    receivedAt: parseInstant(evidence.startedAt),
    metadata: {
      correlationId,
      provider: TWILIO_PROVIDER,
      sourceType: TWILIO_CALL_SOURCE_TYPE,
      identity,
      callEvidence: { ...evidence },
      direction: evidence.direction,
      status: evidence.status,
      missedCall: evidence.missedCall,
      durationSeconds: evidence.durationSeconds ?? null,
      callerMasked: maskTwilioPartyReference(evidence.caller) ?? null,
      calledMasked: maskTwilioPartyReference(evidence.called) ?? null,
      parentCallSid: evidence.parentCallSid ?? null,
      voicemailReferenceAvailable: evidence.voicemailReference?.available ?? false,
      transcriptReferenceAvailable: evidence.transcriptReference?.available ?? false,
      callbackIndicator: evidence.callbackIndicator?.status ?? "none",
      urgentApprovalIndicator: evidence.urgentApprovalIndicator?.status ?? "none",
      readOnly: true,
      normalizedEvidence: true,
      rawProviderPayload: "disabled",
      recordingMediaPersistence: "disabled",
      voicemailAudioPersistence: "disabled",
      transcriptContentPersistence: "disabled",
      outboundActionCapability: "disabled",
      ...(receipt ? { webhookReceipt: receipt } : {})
    },
    ingestionStatus: "Stored"
  };
}

/**
 * Reduces an accepted webhook validation result to safe receipt metadata.
 *
 * The signature header, raw body, and received parameter set are deliberately dropped. Only the
 * non-secret hashed replay key and provider-neutral outcome fields are retained.
 */
export function toTwilioWebhookReceiptMetadata(validation: TwilioWebhookValidationResult) {
  return {
    eventType: validation.eventType,
    authenticity: validation.authenticity,
    replay: validation.replay,
    replayKey: validation.replayKey ?? null,
    replayStorage: validation.metadata.replayStorage,
    signatureValidator: validation.metadata.signatureValidator,
    signedUrlSource: validation.metadata.signedUrlSource,
    signatureHeaderPersistence: "disabled",
    rawPayloadPersistence: "disabled"
  } as const;
}

function ensureDuplicateOwner(inputUserId: string, record: SourceRecord, correlationId: string) {
  if (record.userId !== inputUserId) {
    throw persistenceError("duplicate_owner_mismatch", "Duplicate source record ownership did not match the authenticated owner.", correlationId, "Error");
  }
}

export class TwilioSourceRecordPersistenceService {
  constructor(
    private readonly repository: SourceRecordRepository = createSourceRecordRepository(),
    private readonly options: { auditService?: AuditService; metrics?: InMemoryMetricsRecorder } = {}
  ) {}

  async persistSms(input: { userId: string; evidence: TwilioSmsEvidenceContract; correlationId: string; webhookReceipt?: Record<string, unknown> }) {
    return this.persistNormalized({
      userId: input.userId,
      sourceType: TWILIO_SMS_SOURCE_TYPE,
      correlationId: input.correlationId,
      buildInput: () => smsCreateInput(input.userId, parseTwilioSmsEvidence(input.evidence), input.correlationId, input.webhookReceipt)
    });
  }

  async persistCall(input: { userId: string; evidence: TwilioCallEvidenceContract; correlationId: string; webhookReceipt?: Record<string, unknown> }) {
    return this.persistNormalized({
      userId: input.userId,
      sourceType: TWILIO_CALL_SOURCE_TYPE,
      correlationId: input.correlationId,
      buildInput: () => callCreateInput(input.userId, parseTwilioCallEvidence(input.evidence), input.correlationId, input.webhookReceipt)
    });
  }

  async persistSmsBatch(input: { userId: string; evidence: readonly TwilioSmsEvidenceContract[]; correlationId: string }) {
    const results = await Promise.all(input.evidence.map((evidence) => this.persistSms({ userId: input.userId, evidence, correlationId: input.correlationId })));
    return this.batchResult(results, input.correlationId, TWILIO_SMS_SOURCE_TYPE);
  }

  async persistCallBatch(input: { userId: string; evidence: readonly TwilioCallEvidenceContract[]; correlationId: string }) {
    const results = await Promise.all(input.evidence.map((evidence) => this.persistCall({ userId: input.userId, evidence, correlationId: input.correlationId })));
    return this.batchResult(results, input.correlationId, TWILIO_CALL_SOURCE_TYPE);
  }

  /** Persists evidence produced by an accepted webhook validation result. */
  async persistWebhookEvent(input: { userId: string; validation: TwilioWebhookValidationResult; correlationId: string }): Promise<TwilioSourceRecordPersistenceResult> {
    const sourceType = input.validation.evidence?.kind === "sms" ? TWILIO_SMS_SOURCE_TYPE : TWILIO_CALL_SOURCE_TYPE;
    if (input.validation.outcome !== "accepted" || input.validation.authenticity !== "verified" || !input.validation.evidence) {
      const error = persistenceError("webhook_not_authenticated", "Only authentic accepted Twilio webhook events may be persisted.", input.correlationId);
      if (this.options.auditService) {
        recordTwilioAudit({
          auditService: this.options.auditService,
          action: "twilio_source_record_webhook_rejected",
          status: "blocked",
          correlationId: input.correlationId,
          metadata: { sourceType, outcome: input.validation.outcome, authenticity: input.validation.authenticity },
          warningCode: error.code
        });
      }
      if (this.options.metrics) incrementTwilioMetric(this.options.metrics, "twilio_source_record_persistence_count", { status: "blocked", sourceType });
      return { status: error.status, error, metadata: { correlationId: input.correlationId, provider: TWILIO_PROVIDER, sourceType } };
    }

    const receipt = toTwilioWebhookReceiptMetadata(input.validation) as unknown as Record<string, unknown>;
    if (input.validation.evidence.kind === "sms" && input.validation.evidence.sms) {
      return this.persistSms({ userId: input.userId, evidence: input.validation.evidence.sms, correlationId: input.correlationId, webhookReceipt: receipt });
    }
    if (input.validation.evidence.call) {
      return this.persistCall({ userId: input.userId, evidence: input.validation.evidence.call, correlationId: input.correlationId, webhookReceipt: receipt });
    }
    const error = persistenceError("webhook_evidence_missing", "Twilio webhook evidence was unavailable for persistence.", input.correlationId);
    return { status: error.status, error, metadata: { correlationId: input.correlationId, provider: TWILIO_PROVIDER, sourceType } };
  }

  async getRelatedSms(input: { userId: string; messageSid: string }) {
    const identity = buildTwilioSmsSourceRecordIdentity(input.messageSid);
    return this.repository.exists({ userId: input.userId, provider: TWILIO_PROVIDER, sourceType: TWILIO_SMS_SOURCE_TYPE, externalId: identity.externalId });
  }

  async getRelatedCall(input: { userId: string; callSid: string }) {
    const identity = buildTwilioCallSourceRecordIdentity(input.callSid);
    return this.repository.exists({ userId: input.userId, provider: TWILIO_PROVIDER, sourceType: TWILIO_CALL_SOURCE_TYPE, externalId: identity.externalId });
  }

  private async persistNormalized(input: {
    userId: string;
    sourceType: TwilioSourceType;
    correlationId: string;
    buildInput: () => CreateSourceRecordInput;
  }): Promise<TwilioSourceRecordPersistenceResult> {
    if (this.options.auditService) {
      recordTwilioAudit({ auditService: this.options.auditService, action: "twilio_source_record_persistence_started", status: "started", correlationId: input.correlationId, metadata: { sourceType: input.sourceType } });
    }
    if (this.options.metrics) incrementTwilioMetric(this.options.metrics, "twilio_source_record_persistence_count", { status: "started", sourceType: input.sourceType });

    try {
      validateUserId(input.userId, input.correlationId);
      transitionSourceRecordStatus("Pending", "Stored", input.correlationId);
      const createInput = input.buildInput();
      const persistence = await this.repository.createSourceRecordIdempotently({ sourceRecord: createInput });
      ensureDuplicateOwner(input.userId, persistence.sourceRecord, input.correlationId);

      if (!persistence.created) {
        transitionSourceRecordStatus("Pending", "Duplicate", input.correlationId);
        const duplicate = persistence.sourceRecord;
        const updated = await this.repository.updateMetadata({
          userId: input.userId,
          recordId: duplicate.id,
          metadata: {
            ...duplicate.metadata,
            duplicateDetection: {
              lastDuplicateCorrelationId: input.correlationId,
              lastDuplicateDetectedAt: new Date().toISOString(),
              strategy: "twilio-source-record-identity"
            }
          }
        });
        ensureDuplicateOwner(input.userId, updated, input.correlationId);
        if (this.options.auditService) {
          recordTwilioAudit({ auditService: this.options.auditService, action: "twilio_source_record_persistence_duplicate", status: "succeeded", correlationId: input.correlationId, sourceRecordIds: [updated.id], metadata: { sourceType: input.sourceType, duplicate: true } });
        }
        if (this.options.metrics) incrementTwilioMetric(this.options.metrics, "twilio_source_record_persistence_count", { status: "duplicate", sourceType: input.sourceType });
        return { status: "Duplicate", duplicateOf: updated, metadata: this.resultMetadata(input.correlationId, input.sourceType) };
      }

      if (this.options.auditService) {
        recordTwilioAudit({ auditService: this.options.auditService, action: "twilio_source_record_persistence_stored", status: "succeeded", correlationId: input.correlationId, sourceRecordIds: [persistence.sourceRecord.id], metadata: { sourceType: input.sourceType, stored: true } });
      }
      if (this.options.metrics) incrementTwilioMetric(this.options.metrics, "twilio_source_record_persistence_count", { status: "stored", sourceType: input.sourceType });
      return { status: "Stored", sourceRecord: persistence.sourceRecord, metadata: this.resultMetadata(input.correlationId, input.sourceType) };
    } catch (error) {
      const safeError =
        error instanceof SourceRecordPersistenceError
          ? error
          : new SourceRecordPersistenceError({ code: "twilio_source_record_persistence_failed", message: "Twilio source record persistence failed safely.", correlationId: input.correlationId });
      if (this.options.auditService) {
        recordTwilioAudit({
          auditService: this.options.auditService,
          action: safeError.code === "duplicate_owner_mismatch" ? "twilio_source_record_ownership_rejected" : "twilio_source_record_persistence_failed",
          status: "failed",
          correlationId: input.correlationId,
          metadata: { sourceType: input.sourceType, status: safeError.status },
          warningCode: safeError.code
        });
      }
      if (this.options.metrics) incrementTwilioMetric(this.options.metrics, "twilio_source_record_persistence_count", { status: safeError.status.toLowerCase(), sourceType: input.sourceType });
      return { status: safeError.status, error: safeError, metadata: this.resultMetadata(input.correlationId, input.sourceType) };
    }
  }

  private batchResult(results: TwilioSourceRecordPersistenceResult[], correlationId: string, sourceType: TwilioSourceType): TwilioSourceRecordBatchPersistenceResult {
    return {
      status: results.some((result) => result.status === "Error")
        ? "Error"
        : results.some((result) => result.status === "Stored")
          ? "Stored"
          : results.some((result) => result.status === "Duplicate")
            ? "Duplicate"
            : "Skipped",
      attempted: results.length,
      stored: results.filter((result) => result.status === "Stored").length,
      duplicates: results.filter((result) => result.status === "Duplicate").length,
      skipped: results.filter((result) => result.status === "Skipped").length,
      errors: results.filter((result) => result.status === "Error").length,
      results,
      metadata: this.resultMetadata(correlationId, sourceType)
    };
  }

  private resultMetadata(correlationId: string, sourceType: TwilioSourceType) {
    return { correlationId, provider: TWILIO_PROVIDER, sourceType } as const;
  }
}

export function createTwilioSourceRecordPersistenceService() {
  return new TwilioSourceRecordPersistenceService(createSourceRecordRepository());
}
