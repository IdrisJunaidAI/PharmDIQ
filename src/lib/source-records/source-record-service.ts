import type { NormalizedOutlookEmail, OutlookEmailRetrievalResult } from "@/lib/integrations/outlook-email-retrieval";
import { OUTLOOK_EMAIL_SOURCE_TYPE } from "@/lib/integrations/outlook-email-retrieval";
import {
  createSourceRecordRepository,
  type CreateSourceRecordInput,
  type SourceRecord,
  type SourceRecordIngestionStatus,
  type SourceRecordParticipant,
  type SourceRecordRepository
} from "@/lib/source-records/source-record-repository";

const PROVIDER = "MICROSOFT_GRAPH" as const;
const SOURCE_TYPE = OUTLOOK_EMAIL_SOURCE_TYPE as typeof OUTLOOK_EMAIL_SOURCE_TYPE;

const validStatusTransitions: Record<SourceRecordIngestionStatus, SourceRecordIngestionStatus[]> = {
  Pending: ["Stored", "Duplicate", "Skipped", "Error"],
  Stored: [],
  Duplicate: [],
  Skipped: [],
  Error: []
};

/** Safe typed error emitted by source record validation or persistence failures. */
export class SourceRecordPersistenceError extends Error {
  readonly code: string;
  readonly correlationId: string;
  readonly status: SourceRecordIngestionStatus;

  constructor(params: { code: string; message: string; correlationId: string; status?: SourceRecordIngestionStatus }) {
    super(params.message);
    this.name = "SourceRecordPersistenceError";
    this.code = params.code;
    this.correlationId = params.correlationId;
    this.status = params.status ?? "Error";
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      correlationId: this.correlationId,
      status: this.status
    };
  }
}

/** Result returned when persisting a single normalized Outlook email. */
export interface SourceRecordPersistenceResult {
  status: SourceRecordIngestionStatus;
  sourceRecord?: SourceRecord;
  duplicateOf?: SourceRecord;
  error?: SourceRecordPersistenceError;
  metadata: {
    correlationId: string;
    provider: typeof PROVIDER;
    sourceType: typeof OUTLOOK_EMAIL_SOURCE_TYPE;
  };
}

/** Result returned when persisting an Outlook email retrieval batch. */
export interface SourceRecordBatchPersistenceResult {
  status: SourceRecordIngestionStatus;
  attempted: number;
  stored: number;
  duplicates: number;
  skipped: number;
  errors: number;
  results: SourceRecordPersistenceResult[];
  metadata: {
    correlationId: string;
    provider: typeof PROVIDER;
    sourceType: typeof OUTLOOK_EMAIL_SOURCE_TYPE;
  };
}

/** Returns whether a source record ingestion status transition is valid. */
export function canTransitionSourceRecordStatus(
  from: SourceRecordIngestionStatus,
  to: SourceRecordIngestionStatus
) {
  return validStatusTransitions[from]?.includes(to) ?? false;
}

/** Resolves a source record ingestion status transition or throws a typed validation error. */
export function transitionSourceRecordStatus(
  from: SourceRecordIngestionStatus,
  to: SourceRecordIngestionStatus,
  correlationId: string
) {
  if (!canTransitionSourceRecordStatus(from, to)) {
    throw new SourceRecordPersistenceError({
      code: "invalid_source_record_status_transition",
      message: `Source record status cannot transition from ${from} to ${to}.`,
      correlationId
    });
  }

  return to;
}

function safeString(value: string | undefined, maxLength: number) {
  const normalized = value?.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}...` : normalized;
}

function parseDate(value: string | undefined) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function participantsFromEmail(email: NormalizedOutlookEmail): SourceRecordParticipant[] {
  return [
    ...email.recipients.map((participant) => ({ ...participant, role: "recipient" as const })),
    ...email.ccRecipients.map((participant) => ({ ...participant, role: "cc" as const }))
  ];
}

function buildMetadata(email: NormalizedOutlookEmail, correlationId: string): Record<string, unknown> {
  return {
    correlationId,
    internetMessageId: safeString(email.internetMessageId, 512),
    hasAttachments: email.hasAttachments,
    selectedFields: [...email.metadata.selectedFields],
    normalizedAt: email.metadata.normalizedAt,
    provider: email.metadata.provider
  };
}

function validateOutlookEmail(email: NormalizedOutlookEmail, correlationId: string) {
  if (email.sourceType !== OUTLOOK_EMAIL_SOURCE_TYPE) {
    throw new SourceRecordPersistenceError({
      code: "unsupported_source_type",
      message: "Only normalized Outlook email records can be persisted in this service.",
      correlationId,
      status: "Skipped"
    });
  }

  if (!safeString(email.messageId, 512) || email.messageId === "unknown-message") {
    throw new SourceRecordPersistenceError({
      code: "missing_external_id",
      message: "Normalized Outlook email is missing a safe external message ID.",
      correlationId,
      status: "Skipped"
    });
  }

  if (!safeString(email.subject, 300)) {
    throw new SourceRecordPersistenceError({
      code: "missing_title",
      message: "Normalized Outlook email is missing a safe title.",
      correlationId,
      status: "Skipped"
    });
  }
}

function toCreateInput(userId: string, email: NormalizedOutlookEmail, correlationId: string): CreateSourceRecordInput {
  return {
    userId,
    provider: PROVIDER,
    sourceType: email.sourceType,
    externalId: safeString(email.messageId, 512) as string,
    conversationId: safeString(email.conversationId, 512),
    title: safeString(email.subject, 300) as string,
    sender: {
      name: safeString(email.senderName, 120),
      email: safeString(email.senderEmail, 254),
      role: "sender"
    },
    participants: participantsFromEmail(email),
    receivedAt: parseDate(email.receivedDateTime),
    bodyPreview: safeString(email.bodyPreview, 500),
    importance: email.importance,
    webLink: safeString(email.webLink, 1024),
    metadata: buildMetadata(email, correlationId),
    ingestionStatus: "Stored"
  };
}

/** Service that validates normalized Outlook emails and persists immutable source records. */
export class SourceRecordPersistenceService {
  constructor(private readonly repository: SourceRecordRepository = createSourceRecordRepository()) {}

  async persistOutlookEmail(input: {
    userId: string;
    email: NormalizedOutlookEmail;
    correlationId: string;
  }): Promise<SourceRecordPersistenceResult> {
    try {
      validateOutlookEmail(input.email, input.correlationId);
      transitionSourceRecordStatus("Pending", "Stored", input.correlationId);

      const createInput = toCreateInput(input.userId, input.email, input.correlationId);
      const duplicate = await this.repository.exists({
        provider: createInput.provider,
        sourceType: createInput.sourceType,
        externalId: createInput.externalId,
        conversationId: createInput.conversationId,
        internetMessageId: createInput.metadata?.internetMessageId as string | undefined
      });

      if (duplicate) {
        transitionSourceRecordStatus("Pending", "Duplicate", input.correlationId);
        await this.repository.updateMetadata(duplicate.id, {
          ...duplicate.metadata,
          duplicateDetection: {
            lastDuplicateCorrelationId: input.correlationId,
            lastDuplicateDetectedAt: new Date().toISOString()
          }
        });

        return {
          status: "Duplicate",
          duplicateOf: duplicate,
          metadata: this.resultMetadata(input.correlationId)
        };
      }

      const sourceRecord = await this.repository.createSourceRecord(createInput);

      return {
        status: "Stored",
        sourceRecord,
        metadata: this.resultMetadata(input.correlationId)
      };
    } catch (error) {
      const safeError =
        error instanceof SourceRecordPersistenceError
          ? error
          : new SourceRecordPersistenceError({
              code: "source_record_persistence_failed",
              message: "Source record persistence failed safely.",
              correlationId: input.correlationId
            });

      return {
        status: safeError.status,
        error: safeError,
        metadata: this.resultMetadata(input.correlationId)
      };
    }
  }

  async persistOutlookRetrieval(input: {
    userId: string;
    retrieval: OutlookEmailRetrievalResult;
    correlationId: string;
  }): Promise<SourceRecordBatchPersistenceResult> {
    const results = await Promise.all(
      input.retrieval.emails.map((email) =>
        this.persistOutlookEmail({
          userId: input.userId,
          email,
          correlationId: input.correlationId
        })
      )
    );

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
      metadata: this.resultMetadata(input.correlationId)
    };
  }

  private resultMetadata(correlationId: string) {
    return {
      correlationId,
      provider: PROVIDER,
      sourceType: SOURCE_TYPE
    };
  }
}

/** Creates the default source record persistence service. */
export function createSourceRecordPersistenceService() {
  return new SourceRecordPersistenceService(createSourceRecordRepository());
}

function hasConfiguredDatabase(env: Record<string, string | undefined>) {
  const value = env.DATABASE_URL?.toLowerCase();
  return Boolean(value && !value.includes("replace_with") && !value.includes("user:password"));
}

/** Returns safe health components for source record persistence readiness. */
export function getSourceRecordPersistenceHealth(env: Record<string, string | undefined> = process.env) {
  const databaseConfigured = hasConfiguredDatabase(env);

  return {
    sourceRecordRepository: {
      status: databaseConfigured ? ("configured" as const) : ("placeholder" as const),
      message: databaseConfigured
        ? "Source record repository is configured for database-backed persistence."
        : "Source record repository will use placeholder behavior until DATABASE_URL is configured."
    },
    sourceRecordPersistence: {
      status: databaseConfigured ? ("configured" as const) : ("placeholder" as const),
      message: databaseConfigured
        ? "Source record persistence can write immutable source records."
        : "Source record persistence is not ready for live database writes."
    },
    duplicateDetection: {
      status: "healthy" as const,
      message: "Duplicate detection checks provider, source type, external ID, and internet message ID."
    }
  };
}
