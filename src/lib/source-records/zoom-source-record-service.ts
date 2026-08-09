import {
  ZOOM_MAX_SEGMENT_TEXT_LENGTH,
  ZOOM_MAX_TEXT_PREVIEW_LENGTH,
  ZOOM_MAX_TRANSCRIPT_BYTES,
  ZOOM_MAX_TRANSCRIPT_SEGMENTS,
  ZOOM_MEETING_SOURCE_TYPE,
  ZOOM_PROVIDER,
  ZOOM_TRANSCRIPT_SOURCE_TYPE,
  buildZoomMeetingSourceRecordIdentity,
  buildZoomTranscriptSourceRecordIdentity,
  parseZoomMeetingContract,
  parseZoomTranscriptEvidence,
  type ZoomMeetingContract,
  type ZoomTranscriptEvidenceContract,
  type ZoomTranscriptMetadataContract
} from "@/lib/integrations/zoom-contracts";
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
import { incrementZoomMetric, recordZoomAudit } from "@/lib/integrations/zoom-observability";

export interface ZoomSourceRecordPersistenceResult {
  status: SourceRecordIngestionStatus;
  sourceRecord?: SourceRecord;
  duplicateOf?: SourceRecord;
  error?: SourceRecordPersistenceError;
  metadata: {
    correlationId: string;
    provider: typeof ZOOM_PROVIDER;
    sourceType: typeof ZOOM_MEETING_SOURCE_TYPE | typeof ZOOM_TRANSCRIPT_SOURCE_TYPE;
  };
}

export interface ZoomSourceRecordBatchPersistenceResult {
  status: SourceRecordIngestionStatus;
  attempted: number;
  stored: number;
  duplicates: number;
  skipped: number;
  errors: number;
  results: ZoomSourceRecordPersistenceResult[];
  metadata: ZoomSourceRecordPersistenceResult["metadata"];
}

function safeUserId(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized || normalized.length > 256 || /[\r\n]/.test(normalized)) return undefined;
  return normalized;
}

function safeString(value: string | undefined, maxLength: number) {
  const normalized = value?.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}...` : normalized;
}

function parseInstant(value: string | undefined) {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function persistenceError(
  code: string,
  message: string,
  correlationId: string,
  status: SourceRecordIngestionStatus = "Skipped"
) {
  return new SourceRecordPersistenceError({ code, message, correlationId, status });
}

function validateUserId(userId: string, correlationId: string) {
  if (!safeUserId(userId)) {
    throw persistenceError("missing_source_record_owner", "A safe source record owner is required.", correlationId);
  }
}

function validateMeeting(meeting: ZoomMeetingContract) {
  return parseZoomMeetingContract(meeting);
}

function validateTranscript(evidence: ZoomTranscriptEvidenceContract, correlationId: string) {
  if (evidence.redactionApplied !== true) {
    throw persistenceError(
      "transcript_redaction_required",
      "Zoom transcript evidence must be explicitly redacted before persistence.",
      correlationId
    );
  }

  const parsed = parseZoomTranscriptEvidence(evidence);
  if (parsed.contentBytes > ZOOM_MAX_TRANSCRIPT_BYTES) {
    throw persistenceError("transcript_byte_limit_exceeded", "Zoom transcript evidence exceeds the byte limit.", correlationId);
  }
  if (parsed.segments.length > ZOOM_MAX_TRANSCRIPT_SEGMENTS) {
    throw persistenceError("transcript_segment_limit_exceeded", "Zoom transcript evidence exceeds the segment limit.", correlationId);
  }
  if (parsed.segments.some((segment) => segment.text.length > ZOOM_MAX_SEGMENT_TEXT_LENGTH)) {
    throw persistenceError("transcript_segment_text_limit_exceeded", "Zoom transcript evidence exceeds the segment text limit.", correlationId);
  }
  if (parsed.textPreview.length > ZOOM_MAX_TEXT_PREVIEW_LENGTH) {
    throw persistenceError("transcript_preview_limit_exceeded", "Zoom transcript preview exceeds the safety limit.", correlationId);
  }
  return parsed;
}

function safeTranscriptMetadata(metadata: ZoomTranscriptMetadataContract): ZoomTranscriptMetadataContract {
  const withoutDownloadReference = { ...metadata };
  delete withoutDownloadReference.downloadReference;
  return withoutDownloadReference;
}

function meetingCreateInput(userId: string, meeting: ZoomMeetingContract, correlationId: string): CreateSourceRecordInput {
  const identity = buildZoomMeetingSourceRecordIdentity({ meetingId: meeting.meetingId, meetingUuid: meeting.meetingUuid });
  return {
    userId,
    provider: identity.provider,
    sourceType: identity.sourceType,
    externalId: identity.externalId,
    conversationId: identity.externalId,
    title: safeString(meeting.title, 300) ?? "(No subject)",
    sender: { name: safeString(meeting.hostDisplayName, 120), role: "sender" },
    participants: [],
    receivedAt: parseInstant(meeting.start.instant),
    metadata: {
      correlationId,
      provider: ZOOM_PROVIDER,
      sourceType: ZOOM_MEETING_SOURCE_TYPE,
      identity,
      meeting,
      meetingId: meeting.meetingId,
      meetingUuid: meeting.meetingUuid,
      title: meeting.title,
      start: meeting.start,
      scheduledDurationMinutes: meeting.scheduledDurationMinutes,
      timeZone: meeting.timeZone,
      meetingType: meeting.meetingType,
      hostDisplayName: meeting.hostDisplayName,
      createdAt: meeting.createdAt,
      recurrence: meeting.recurrence,
      recordingAvailability: meeting.recordingAvailability,
      transcriptAvailability: meeting.transcriptAvailability,
      readOnly: true,
      normalizedEvidence: true,
      recordingMetadataPersistence: "disabled"
    },
    ingestionStatus: "Stored"
  };
}

function transcriptCreateInput(userId: string, evidence: ZoomTranscriptEvidenceContract, correlationId: string): CreateSourceRecordInput {
  const metadata = safeTranscriptMetadata(evidence.metadata);
  const meetingIdentity = buildZoomMeetingSourceRecordIdentity({
    meetingId: metadata.meetingId,
    meetingUuid: metadata.meetingUuid
  });
  const identity = buildZoomTranscriptSourceRecordIdentity({
    meetingId: metadata.meetingId,
    meetingUuid: metadata.meetingUuid,
    transcriptId: metadata.transcriptId,
    recordingId: metadata.recordingId,
    createdAt: metadata.createdAt
  });
  const createdAt = metadata.createdAt ?? evidence.normalizedAt;

  return {
    userId,
    provider: identity.provider,
    sourceType: identity.sourceType,
    externalId: identity.externalId,
    conversationId: meetingIdentity.externalId,
    title: "Zoom transcript",
    sender: { role: "unknown" },
    participants: [],
    receivedAt: parseInstant(createdAt),
    bodyPreview: evidence.textPreview,
    metadata: {
      correlationId,
      provider: ZOOM_PROVIDER,
      sourceType: ZOOM_TRANSCRIPT_SOURCE_TYPE,
      identity,
      meetingIdentity,
      transcriptMetadata: metadata,
      transcriptEvidence: {
        metadata,
        segments: evidence.segments.map((segment) => ({ ...segment })),
        textPreview: evidence.textPreview,
        contentBytes: evidence.contentBytes,
        contentStatus: evidence.contentStatus,
        normalizedAt: evidence.normalizedAt,
        redactionApplied: true
      },
      readOnly: true,
      normalizedEvidence: true,
      rawProviderPayload: "disabled",
      rawTranscriptRetention: "disabled",
      recordingMediaPersistence: "disabled",
      downloadReferencePersistence: "disabled"
    },
    ingestionStatus: "Stored"
  };
}

function ensureDuplicateOwner(inputUserId: string, record: SourceRecord, correlationId: string) {
  if (record.userId !== inputUserId) {
    throw persistenceError(
      "duplicate_owner_mismatch",
      "Duplicate source record ownership did not match the authenticated owner.",
      correlationId,
      "Error"
    );
  }
}

export class ZoomSourceRecordPersistenceService {
  constructor(
    private readonly repository: SourceRecordRepository = createSourceRecordRepository(),
    private readonly options: { auditService?: AuditService; metrics?: InMemoryMetricsRecorder } = {}
  ) {}

  async persistMeeting(input: {
    userId: string;
    meeting: ZoomMeetingContract;
    correlationId: string;
  }): Promise<ZoomSourceRecordPersistenceResult> {
    return this.persistNormalized({
      userId: input.userId,
      sourceType: ZOOM_MEETING_SOURCE_TYPE,
      correlationId: input.correlationId,
      buildInput: () => meetingCreateInput(input.userId, validateMeeting(input.meeting), input.correlationId)
    });
  }

  async persistTranscript(input: {
    userId: string;
    evidence: ZoomTranscriptEvidenceContract;
    correlationId: string;
  }): Promise<ZoomSourceRecordPersistenceResult> {
    return this.persistNormalized({
      userId: input.userId,
      sourceType: ZOOM_TRANSCRIPT_SOURCE_TYPE,
      correlationId: input.correlationId,
      buildInput: () => transcriptCreateInput(input.userId, validateTranscript(input.evidence, input.correlationId), input.correlationId)
    });
  }

  async persistMeetings(input: {
    userId: string;
    meetings: ZoomMeetingContract[];
    correlationId: string;
  }): Promise<ZoomSourceRecordBatchPersistenceResult> {
    const results = await Promise.all(
      input.meetings.map((meeting) => this.persistMeeting({ userId: input.userId, meeting, correlationId: input.correlationId }))
    );
    return this.batchResult(results, input.correlationId, ZOOM_MEETING_SOURCE_TYPE);
  }

  async persistTranscripts(input: {
    userId: string;
    evidence: ZoomTranscriptEvidenceContract[];
    correlationId: string;
  }): Promise<ZoomSourceRecordBatchPersistenceResult> {
    const results = await Promise.all(
      input.evidence.map((evidence) => this.persistTranscript({ userId: input.userId, evidence, correlationId: input.correlationId }))
    );
    return this.batchResult(results, input.correlationId, ZOOM_TRANSCRIPT_SOURCE_TYPE);
  }

  async getRelatedMeeting(input: {
    userId: string;
    meetingId: string;
    meetingUuid?: string;
  }) {
    const identity = buildZoomMeetingSourceRecordIdentity({ meetingId: input.meetingId, meetingUuid: input.meetingUuid });
    return this.repository.exists({
      userId: input.userId,
      provider: ZOOM_PROVIDER,
      sourceType: ZOOM_MEETING_SOURCE_TYPE,
      externalId: identity.externalId
    });
  }

  private async persistNormalized(input: {
    userId: string;
    sourceType: typeof ZOOM_MEETING_SOURCE_TYPE | typeof ZOOM_TRANSCRIPT_SOURCE_TYPE;
    correlationId: string;
    buildInput: () => CreateSourceRecordInput;
  }): Promise<ZoomSourceRecordPersistenceResult> {
    if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_source_record_persistence_started", status: "started", correlationId: input.correlationId, metadata: { sourceType: input.sourceType } });
    if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_source_record_persistence_count", { status: "started", sourceType: input.sourceType });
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
              strategy: "zoom-source-record-identity"
            }
          }
        });
        ensureDuplicateOwner(input.userId, updated, input.correlationId);
        const result: ZoomSourceRecordPersistenceResult = {
          status: "Duplicate",
          duplicateOf: updated,
          metadata: this.resultMetadata(input.correlationId, input.sourceType)
        };
        if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_source_record_persistence_duplicate", status: "succeeded", correlationId: input.correlationId, sourceRecordIds: [updated.id], metadata: { sourceType: input.sourceType, duplicate: true } });
        if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_source_record_persistence_count", { status: "duplicate", sourceType: input.sourceType });
        return result;
      }

      const result: ZoomSourceRecordPersistenceResult = {
        status: "Stored",
        sourceRecord: persistence.sourceRecord,
        metadata: this.resultMetadata(input.correlationId, input.sourceType)
      };
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_source_record_persistence_stored", status: "succeeded", correlationId: input.correlationId, sourceRecordIds: [persistence.sourceRecord.id], metadata: { sourceType: input.sourceType, stored: true } });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_source_record_persistence_count", { status: "stored", sourceType: input.sourceType });
      return result;
    } catch (error) {
      const safeError =
        error instanceof SourceRecordPersistenceError
          ? error
          : new SourceRecordPersistenceError({
              code: "zoom_source_record_persistence_failed",
              message: "Zoom source record persistence failed safely.",
              correlationId: input.correlationId
            });
      const result: ZoomSourceRecordPersistenceResult = {
        status: safeError.status,
        error: safeError,
        metadata: this.resultMetadata(input.correlationId, input.sourceType)
      };
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: safeError.code === "duplicate_owner_mismatch" ? "zoom_source_record_ownership_rejected" : "zoom_source_record_persistence_failed", status: "failed", correlationId: input.correlationId, metadata: { sourceType: input.sourceType, status: safeError.status }, warningCode: safeError.code });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_source_record_persistence_count", { status: safeError.status.toLowerCase(), sourceType: input.sourceType });
      return result;
    }
  }

  private batchResult(
    results: ZoomSourceRecordPersistenceResult[],
    correlationId: string,
    sourceType: typeof ZOOM_MEETING_SOURCE_TYPE | typeof ZOOM_TRANSCRIPT_SOURCE_TYPE
  ): ZoomSourceRecordBatchPersistenceResult {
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

  private resultMetadata(
    correlationId: string,
    sourceType: typeof ZOOM_MEETING_SOURCE_TYPE | typeof ZOOM_TRANSCRIPT_SOURCE_TYPE
  ) {
    return { correlationId, provider: ZOOM_PROVIDER, sourceType } as const;
  }
}

export function createZoomSourceRecordPersistenceService() {
  return new ZoomSourceRecordPersistenceService(createSourceRecordRepository());
}
