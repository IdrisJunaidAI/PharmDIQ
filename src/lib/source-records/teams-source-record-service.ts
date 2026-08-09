import {
  TEAMS_MEETING_SOURCE_TYPE,
  TEAMS_PROVIDER,
  TEAMS_TRANSCRIPT_SOURCE_TYPE,
  buildTeamsMeetingSourceRecordIdentity,
  buildTeamsTranscriptSourceRecordIdentity,
  parseTeamsMeetingContract,
  parseTeamsTranscriptEvidence,
  type TeamsMeetingContract,
  type TeamsTranscriptEvidenceContract
} from "@/lib/integrations/teams-contracts";
import {
  createSourceRecordRepository,
  type CreateSourceRecordInput,
  type SourceRecord,
  type SourceRecordIngestionStatus,
  type SourceRecordRepository
} from "@/lib/source-records/source-record-repository";
import { SourceRecordPersistenceError, transitionSourceRecordStatus } from "@/lib/source-records/source-record-service";
import { recordTeamsAudit, incrementTeamsMetric } from "@/lib/integrations/teams-observability";
import type { AuditService } from "@/domains/audit";
import type { InMemoryMetricsRecorder } from "@/domains/observability";

export interface TeamsSourceRecordPersistenceResult {
  status: SourceRecordIngestionStatus;
  sourceRecord?: SourceRecord;
  duplicateOf?: SourceRecord;
  error?: SourceRecordPersistenceError;
  metadata: {
    correlationId: string;
    provider: typeof TEAMS_PROVIDER;
    sourceType: typeof TEAMS_MEETING_SOURCE_TYPE | typeof TEAMS_TRANSCRIPT_SOURCE_TYPE;
  };
}

export interface TeamsSourceRecordBatchPersistenceResult {
  status: SourceRecordIngestionStatus;
  attempted: number;
  stored: number;
  duplicates: number;
  skipped: number;
  errors: number;
  results: TeamsSourceRecordPersistenceResult[];
  metadata: TeamsSourceRecordPersistenceResult["metadata"];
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
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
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

function validateMeeting(meeting: TeamsMeetingContract) {
  const parsed = parseTeamsMeetingContract(meeting);
  if (parsed.transcriptAvailability === "unavailable") {
    // Unavailable transcript state is valid meeting evidence and remains persistable.
  }
  return parsed;
}

function validateTranscript(evidence: TeamsTranscriptEvidenceContract, correlationId: string) {
  if (evidence.redactionApplied !== true) {
    throw persistenceError(
      "transcript_redaction_required",
      "Teams transcript evidence must be explicitly redacted before persistence.",
      correlationId
    );
  }
  const parsed = parseTeamsTranscriptEvidence(evidence);
  return parsed;
}

function meetingCreateInput(userId: string, meeting: TeamsMeetingContract, correlationId: string): CreateSourceRecordInput {
  const identity = buildTeamsMeetingSourceRecordIdentity(meeting.meetingId);
  return {
    userId,
    provider: identity.provider,
    sourceType: identity.sourceType,
    externalId: identity.externalId,
    conversationId: meeting.meetingId,
    title: safeString(meeting.title, 300) ?? "(No subject)",
    sender: {
      name: safeString(meeting.organizerDisplayName, 120),
      role: "sender"
    },
    participants: [],
    receivedAt: parseInstant(meeting.start.instant),
    webLink: safeString(meeting.joinReference, 1024),
    metadata: {
      correlationId,
      provider: TEAMS_PROVIDER,
      sourceType: TEAMS_MEETING_SOURCE_TYPE,
      identity,
      meeting,
      readOnly: true,
      normalizedEvidence: true
    },
    ingestionStatus: "Stored"
  };
}

function transcriptCreateInput(
  userId: string,
  evidence: TeamsTranscriptEvidenceContract,
  correlationId: string
): CreateSourceRecordInput {
  const identity = buildTeamsTranscriptSourceRecordIdentity(evidence.metadata.meetingId, evidence.metadata.transcriptId);
  const createdAt = evidence.metadata.createdAt ?? evidence.normalizedAt;
  return {
    userId,
    provider: identity.provider,
    sourceType: identity.sourceType,
    externalId: identity.externalId,
    conversationId: evidence.metadata.meetingId,
    title: "Teams transcript",
    sender: { role: "unknown" },
    participants: [],
    receivedAt: parseInstant(createdAt),
    bodyPreview: evidence.textPreview,
    metadata: {
      correlationId,
      provider: TEAMS_PROVIDER,
      sourceType: TEAMS_TRANSCRIPT_SOURCE_TYPE,
      identity,
      meetingId: evidence.metadata.meetingId,
      transcriptId: evidence.metadata.transcriptId,
      transcriptEvidence: {
        metadata: evidence.metadata,
        segments: evidence.segments.map((segment) => ({ ...segment })),
        textPreview: evidence.textPreview,
        contentBytes: evidence.contentBytes,
        normalizedAt: evidence.normalizedAt,
        redactionApplied: evidence.redactionApplied
      },
      readOnly: true,
      normalizedEvidence: true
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

export class TeamsSourceRecordPersistenceService {
  constructor(
    private readonly repository: SourceRecordRepository = createSourceRecordRepository(),
    private readonly observability: { auditService?: AuditService; metrics?: InMemoryMetricsRecorder } = {}
  ) {}

  async persistMeeting(input: {
    userId: string;
    meeting: TeamsMeetingContract;
    correlationId: string;
  }): Promise<TeamsSourceRecordPersistenceResult> {
    return this.persistNormalized({
      userId: input.userId,
      sourceType: TEAMS_MEETING_SOURCE_TYPE,
      correlationId: input.correlationId,
      buildInput: () => meetingCreateInput(input.userId, validateMeeting(input.meeting), input.correlationId)
    });
  }

  async persistTranscript(input: {
    userId: string;
    evidence: TeamsTranscriptEvidenceContract;
    correlationId: string;
  }): Promise<TeamsSourceRecordPersistenceResult> {
    return this.persistNormalized({
      userId: input.userId,
      sourceType: TEAMS_TRANSCRIPT_SOURCE_TYPE,
      correlationId: input.correlationId,
      buildInput: () => transcriptCreateInput(input.userId, validateTranscript(input.evidence, input.correlationId), input.correlationId)
    });
  }

  async persistMeetings(input: {
    userId: string;
    meetings: TeamsMeetingContract[];
    correlationId: string;
  }): Promise<TeamsSourceRecordBatchPersistenceResult> {
    const results = await Promise.all(
      input.meetings.map((meeting) => this.persistMeeting({ userId: input.userId, meeting, correlationId: input.correlationId }))
    );
    return this.batchResult(results, input.correlationId, TEAMS_MEETING_SOURCE_TYPE);
  }

  async persistTranscripts(input: {
    userId: string;
    evidence: TeamsTranscriptEvidenceContract[];
    correlationId: string;
  }): Promise<TeamsSourceRecordBatchPersistenceResult> {
    const results = await Promise.all(
      input.evidence.map((evidence) =>
        this.persistTranscript({ userId: input.userId, evidence, correlationId: input.correlationId })
      )
    );
    return this.batchResult(results, input.correlationId, TEAMS_TRANSCRIPT_SOURCE_TYPE);
  }

  private async persistNormalized(input: {
    userId: string;
    sourceType: typeof TEAMS_MEETING_SOURCE_TYPE | typeof TEAMS_TRANSCRIPT_SOURCE_TYPE;
    correlationId: string;
    buildInput: () => CreateSourceRecordInput;
  }): Promise<TeamsSourceRecordPersistenceResult> {
    try {
      validateUserId(input.userId, input.correlationId);
      transitionSourceRecordStatus("Pending", "Stored", input.correlationId);
      const createInput = input.buildInput();
      const persistence = await this.repository.createSourceRecordIdempotently({ sourceRecord: createInput });

      ensureDuplicateOwner(input.userId, persistence.sourceRecord, input.correlationId);
      if (!persistence.created) {
        transitionSourceRecordStatus("Pending", "Duplicate", input.correlationId);
        const duplicate = persistence.sourceRecord;
        const duplicateMetadata = {
          ...duplicate.metadata,
          duplicateDetection: {
            lastDuplicateCorrelationId: input.correlationId,
            lastDuplicateDetectedAt: new Date().toISOString(),
            strategy: "teams-source-record-identity"
          }
        };
        const updated = await this.repository.updateMetadata({
          userId: input.userId,
          recordId: duplicate.id,
          metadata: duplicateMetadata
        });
        ensureDuplicateOwner(input.userId, updated, input.correlationId);
        this.recordOutcome(input, "Duplicate");
        return {
          status: "Duplicate",
          duplicateOf: updated,
          metadata: this.resultMetadata(input.correlationId, input.sourceType)
        };
      }

      this.recordOutcome(input, "Stored");
      return {
        status: "Stored",
        sourceRecord: persistence.sourceRecord,
        metadata: this.resultMetadata(input.correlationId, input.sourceType)
      };
    } catch (error) {
      const safeError =
        error instanceof SourceRecordPersistenceError
          ? error
          : new SourceRecordPersistenceError({
              code: "teams_source_record_persistence_failed",
              message: "Teams source record persistence failed safely.",
              correlationId: input.correlationId
          });
      this.recordOutcome(input, safeError.status, safeError.code);
      return {
        status: safeError.status,
        error: safeError,
        metadata: this.resultMetadata(input.correlationId, input.sourceType)
      };
    }
  }

  private recordOutcome(
    input: { correlationId: string; sourceType: typeof TEAMS_MEETING_SOURCE_TYPE | typeof TEAMS_TRANSCRIPT_SOURCE_TYPE },
    status: SourceRecordIngestionStatus,
    warningCode?: string
  ) {
    if (this.observability.metrics) {
      incrementTeamsMetric(this.observability.metrics, "teams_source_record_persistence_count", {
        sourceType: input.sourceType,
        status
      });
    }
    if (this.observability.auditService) {
      recordTeamsAudit({
        auditService: this.observability.auditService,
        action: `teams_source_record_persistence_${status.toLowerCase()}`,
        status: status === "Error" ? "failed" : status === "Skipped" ? "blocked" : "succeeded",
        correlationId: input.correlationId,
        metadata: { sourceType: input.sourceType, persistenceStatus: status },
        warningCode
      });
    }
  }

  private batchResult(
    results: TeamsSourceRecordPersistenceResult[],
    correlationId: string,
    sourceType: typeof TEAMS_MEETING_SOURCE_TYPE | typeof TEAMS_TRANSCRIPT_SOURCE_TYPE
  ): TeamsSourceRecordBatchPersistenceResult {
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
    sourceType: typeof TEAMS_MEETING_SOURCE_TYPE | typeof TEAMS_TRANSCRIPT_SOURCE_TYPE
  ) {
    return { correlationId, provider: TEAMS_PROVIDER, sourceType } as const;
  }
}

export function createTeamsSourceRecordPersistenceService() {
  return new TeamsSourceRecordPersistenceService(createSourceRecordRepository());
}
