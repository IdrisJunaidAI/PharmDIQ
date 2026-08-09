import type {
  NormalizedOutlookCalendarEvent,
  OutlookCalendarRetrievalResult
} from "@/lib/integrations/outlook-calendar-retrieval";
import { OUTLOOK_CALENDAR_SOURCE_TYPE } from "@/lib/integrations/outlook-calendar-retrieval";
import {
  createSourceRecordRepository,
  type CreateSourceRecordInput,
  type SourceRecord,
  type SourceRecordIngestionStatus,
  type SourceRecordRepository
} from "@/lib/source-records/source-record-repository";
import { SourceRecordPersistenceError, transitionSourceRecordStatus } from "@/lib/source-records/source-record-service";

const PROVIDER = "MICROSOFT_GRAPH" as const;

export interface CalendarSourceRecordPersistenceResult {
  status: SourceRecordIngestionStatus;
  sourceRecord?: SourceRecord;
  duplicateOf?: SourceRecord;
  error?: SourceRecordPersistenceError;
  metadata: {
    correlationId: string;
    provider: typeof PROVIDER;
    sourceType: typeof OUTLOOK_CALENDAR_SOURCE_TYPE;
  };
}

export interface CalendarSourceRecordBatchPersistenceResult {
  status: SourceRecordIngestionStatus;
  attempted: number;
  stored: number;
  duplicates: number;
  skipped: number;
  errors: number;
  results: CalendarSourceRecordPersistenceResult[];
  metadata: CalendarSourceRecordPersistenceResult["metadata"];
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

function validateCalendarEvent(event: NormalizedOutlookCalendarEvent, correlationId: string) {
  if (event.sourceType !== OUTLOOK_CALENDAR_SOURCE_TYPE) {
    throw new SourceRecordPersistenceError({
      code: "unsupported_calendar_source_type",
      message: "Only normalized Outlook calendar records can be persisted in this service.",
      correlationId,
      status: "Skipped"
    });
  }
  if (!safeString(event.eventId, 512) || event.eventId === "unknown-event") {
    throw new SourceRecordPersistenceError({
      code: "missing_calendar_event_id",
      message: "Normalized calendar event is missing a safe provider event ID.",
      correlationId,
      status: "Skipped"
    });
  }
  if (!safeString(event.occurrenceKey, 1600) || event.start.dateTime === "unknown-start") {
    throw new SourceRecordPersistenceError({
      code: "missing_calendar_occurrence_identity",
      message: "Normalized calendar event is missing a stable occurrence identity.",
      correlationId,
      status: "Skipped"
    });
  }
}

function toCreateInput(
  userId: string,
  event: NormalizedOutlookCalendarEvent,
  correlationId: string
): CreateSourceRecordInput {
  return {
    userId,
    provider: PROVIDER,
    sourceType: OUTLOOK_CALENDAR_SOURCE_TYPE,
    externalId: safeString(event.occurrenceKey, 1600) as string,
    conversationId: safeString(event.seriesMasterId, 512),
    title: safeString(event.subject, 300) ?? "(No subject)",
    sender: {
      name: safeString(event.organizerName, 120),
      role: "sender"
    },
    participants: [],
    receivedAt: parseInstant(event.start.instant),
    webLink: safeString(event.webLink, 1024),
    metadata: {
      correlationId,
      provider: event.metadata.provider,
      providerEventId: event.eventId,
      occurrenceId: event.occurrenceId,
      occurrenceKey: event.occurrenceKey,
      calendarId: event.calendarId,
      start: event.start,
      end: event.end,
      isAllDay: event.isAllDay,
      organizerName: safeString(event.organizerName, 120),
      location: safeString(event.location, 300),
      eventType: event.eventType,
      seriesMasterId: safeString(event.seriesMasterId, 512),
      lastModifiedDateTime: safeString(event.lastModifiedDateTime, 64),
      selectedFields: [...event.metadata.selectedFields],
      normalizedAt: event.metadata.normalizedAt,
      readOnly: true
    },
    ingestionStatus: "Stored"
  };
}

export class CalendarSourceRecordPersistenceService {
  constructor(private readonly repository: SourceRecordRepository = createSourceRecordRepository()) {}

  async persistCalendarEvent(input: {
    userId: string;
    event: NormalizedOutlookCalendarEvent;
    correlationId: string;
  }): Promise<CalendarSourceRecordPersistenceResult> {
    try {
      validateCalendarEvent(input.event, input.correlationId);
      transitionSourceRecordStatus("Pending", "Stored", input.correlationId);
      const createInput = toCreateInput(input.userId, input.event, input.correlationId);
      const persistence = await this.repository.createSourceRecordIdempotently({
        sourceRecord: createInput
      });

      if (!persistence.created) {
        const duplicate = persistence.sourceRecord;
        transitionSourceRecordStatus("Pending", "Duplicate", input.correlationId);
        await this.repository.updateMetadata({
          userId: input.userId,
          recordId: duplicate.id,
          metadata: {
            ...duplicate.metadata,
            duplicateDetection: {
              lastDuplicateCorrelationId: input.correlationId,
              lastDuplicateDetectedAt: new Date().toISOString(),
              strategy: "calendar-event-occurrence"
            }
          }
        });
        return { status: "Duplicate", duplicateOf: duplicate, metadata: this.resultMetadata(input.correlationId) };
      }

      return {
        status: "Stored",
        sourceRecord: persistence.sourceRecord,
        metadata: this.resultMetadata(input.correlationId)
      };
    } catch (error) {
      const safeError =
        error instanceof SourceRecordPersistenceError
          ? error
          : new SourceRecordPersistenceError({
              code: "calendar_source_record_persistence_failed",
              message: "Calendar source record persistence failed safely.",
              correlationId: input.correlationId
            });
      return { status: safeError.status, error: safeError, metadata: this.resultMetadata(input.correlationId) };
    }
  }

  async persistCalendarRetrieval(input: {
    userId: string;
    retrieval: OutlookCalendarRetrievalResult;
    correlationId: string;
  }): Promise<CalendarSourceRecordBatchPersistenceResult> {
    const results = await Promise.all(
      input.retrieval.events.map((event) =>
        this.persistCalendarEvent({ userId: input.userId, event, correlationId: input.correlationId })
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
    return { correlationId, provider: PROVIDER, sourceType: OUTLOOK_CALENDAR_SOURCE_TYPE } as const;
  }
}

export function createCalendarSourceRecordPersistenceService() {
  return new CalendarSourceRecordPersistenceService(createSourceRecordRepository());
}
