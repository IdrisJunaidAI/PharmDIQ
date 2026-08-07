import { createEncryptionServiceFromEnv } from "@/lib/credentials/encryption-service";
import { createCredentialRepository } from "@/lib/credentials/credential-repository";
import {
  MicrosoftGraphClient,
  MicrosoftGraphRequestError,
  type MicrosoftGraphPaginationResult
} from "@/lib/integrations/microsoft-graph-client";

export const OUTLOOK_CALENDAR_SOURCE_TYPE = "outlook_calendar";
export const OUTLOOK_CALENDAR_DEFAULT_LIMIT = 25;
export const OUTLOOK_CALENDAR_MAX_LIMIT = 100;
export const OUTLOOK_CALENDAR_DEFAULT_PAGE_SIZE = 25;
export const OUTLOOK_CALENDAR_MAX_PAGE_SIZE = 50;
export const OUTLOOK_CALENDAR_MAX_WINDOW_DAYS = 31;
export const OUTLOOK_CALENDAR_DEFAULT_CALENDAR_ID = "primary";

export const OUTLOOK_CALENDAR_SELECT_FIELDS = [
  "id",
  "subject",
  "start",
  "end",
  "isAllDay",
  "organizer",
  "location",
  "webLink",
  "type",
  "seriesMasterId",
  "lastModifiedDateTime"
] as const;

export type OutlookCalendarRetrievalMode = "mock" | "live";
export type OutlookCalendarSourceType = typeof OUTLOOK_CALENDAR_SOURCE_TYPE;

export interface NormalizedCalendarDateTime {
  dateTime: string;
  timeZone: string;
  instant?: string;
}

export interface NormalizedOutlookCalendarEvent {
  eventId: string;
  occurrenceId: string;
  occurrenceKey: string;
  calendarId: string;
  subject: string;
  start: NormalizedCalendarDateTime;
  end: NormalizedCalendarDateTime;
  isAllDay: boolean;
  organizerName?: string;
  location?: string;
  webLink?: string;
  eventType: "single_instance" | "occurrence" | "exception" | "series_master" | "unknown";
  seriesMasterId?: string;
  lastModifiedDateTime?: string;
  sourceType: OutlookCalendarSourceType;
  metadata: {
    provider: "MICROSOFT_GRAPH";
    selectedFields: readonly string[];
    normalizedAt: string;
    readOnly: true;
  };
}

export interface OutlookCalendarRetrievalRequest {
  userId: string;
  providerAccountId?: string;
  retrievalMode: OutlookCalendarRetrievalMode;
  start: string;
  end: string;
  calendarId?: string;
  limit?: number;
  pageSize?: number;
  correlationId: string;
}

export interface OutlookCalendarRetrievalResult {
  source: OutlookCalendarSourceType;
  retrievalMode: OutlookCalendarRetrievalMode;
  count: number;
  events: NormalizedOutlookCalendarEvent[];
  metadata: {
    retrievalMode: OutlookCalendarRetrievalMode;
    correlationId: string;
    start: string;
    end: string;
    calendarId: string;
    pageSize: number;
    limit: number;
    maxWindowDays: number;
    selectedFields: readonly string[];
    liveCalendarAccess: "disabled" | "attempted";
    readOnly: true;
    nextLink?: string;
  };
}

export class OutlookCalendarRetrievalError extends Error {
  readonly source = OUTLOOK_CALENDAR_SOURCE_TYPE;
  readonly code: string;
  readonly statusCode: number;
  readonly correlationId: string;
  readonly retrievalMode: OutlookCalendarRetrievalMode;
  readonly retryable: boolean;

  constructor(params: {
    code: string;
    message: string;
    statusCode: number;
    correlationId: string;
    retrievalMode: OutlookCalendarRetrievalMode;
    retryable?: boolean;
  }) {
    super(params.message);
    this.name = "OutlookCalendarRetrievalError";
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.correlationId = params.correlationId;
    this.retrievalMode = params.retrievalMode;
    this.retryable = params.retryable ?? false;
  }

  toJSON() {
    return {
      name: this.name,
      source: this.source,
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
      correlationId: this.correlationId,
      retrievalMode: this.retrievalMode,
      retryable: this.retryable
    };
  }
}

interface MicrosoftGraphDateTimeTimeZone {
  dateTime?: string | null;
  timeZone?: string | null;
}

interface MicrosoftGraphCalendarEvent {
  id?: string | null;
  subject?: string | null;
  start?: MicrosoftGraphDateTimeTimeZone | null;
  end?: MicrosoftGraphDateTimeTimeZone | null;
  isAllDay?: boolean | null;
  organizer?: { emailAddress?: { name?: string | null; address?: string | null } | null } | null;
  location?: { displayName?: string | null } | null;
  webLink?: string | null;
  type?: string | null;
  seriesMasterId?: string | null;
  lastModifiedDateTime?: string | null;
  calendarId?: string | null;
}

interface CalendarGraphClient {
  paginate<TItem>(request: {
    userId: string;
    providerAccountId: string;
    path: string;
    query?: Record<string, string | number | boolean | undefined>;
    correlationId: string;
    pageLimit?: number;
    itemLimit?: number;
    timeoutMs?: number;
    maxRetries?: number;
  }): Promise<MicrosoftGraphPaginationResult<TItem>>;
}

interface CalendarSafeLogger {
  info?(input: {
    message: string;
    component: string;
    operation: string;
    correlationId: string;
    status: "started" | "succeeded" | "failed";
    metadata?: Record<string, unknown>;
    errors?: unknown[];
  }): unknown;
  error?(input: {
    message: string;
    component: string;
    operation: string;
    correlationId: string;
    status: "failed";
    metadata?: Record<string, unknown>;
    errors?: unknown[];
  }): unknown;
}

const mockEvents: MicrosoftGraphCalendarEvent[] = [
  {
    id: "mock-calendar-event-001",
    subject: "Quality review preparation",
    start: { dateTime: "2026-07-15T14:00:00.000Z", timeZone: "UTC" },
    end: { dateTime: "2026-07-15T14:30:00.000Z", timeZone: "UTC" },
    isAllDay: false,
    organizer: { emailAddress: { name: "Operations Lead", address: "not-returned@example.test" } },
    location: { displayName: "Microsoft Teams" },
    webLink: "https://outlook.office.com/calendar/item/mock-calendar-event-001",
    type: "singleInstance",
    lastModifiedDateTime: "2026-07-10T12:00:00.000Z",
    calendarId: OUTLOOK_CALENDAR_DEFAULT_CALENDAR_ID
  },
  {
    id: "mock-calendar-event-002",
    subject: "Weekly executive priorities",
    start: { dateTime: "2026-07-16T09:00:00-05:00", timeZone: "America/Chicago" },
    end: { dateTime: "2026-07-16T09:45:00-05:00", timeZone: "America/Chicago" },
    isAllDay: false,
    organizer: { emailAddress: { name: "Founder" } },
    location: { displayName: "Executive conference room" },
    type: "occurrence",
    seriesMasterId: "mock-series-001",
    lastModifiedDateTime: "2026-07-09T16:00:00.000Z",
    calendarId: OUTLOOK_CALENDAR_DEFAULT_CALENDAR_ID
  }
];

function safeText(value: string | null | undefined, maxLength: number) {
  const normalized = value?.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}...` : normalized;
}

function boundedNumber(value: number | undefined, fallback: number, max: number) {
  if (value === undefined || !Number.isInteger(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function normalizeEventType(value: string | null | undefined): NormalizedOutlookCalendarEvent["eventType"] {
  if (value === "singleInstance") return "single_instance";
  if (value === "occurrence") return "occurrence";
  if (value === "exception") return "exception";
  if (value === "seriesMaster") return "series_master";
  return "unknown";
}

function normalizeInstant(dateTime: string, timeZone: string) {
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(dateTime);
  const candidate = hasOffset ? dateTime : timeZone.toUpperCase() === "UTC" ? `${dateTime}Z` : undefined;
  if (!candidate) return undefined;
  const parsed = new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function normalizeDateTime(
  value: MicrosoftGraphDateTimeTimeZone | null | undefined,
  fallback: string
): NormalizedCalendarDateTime {
  const dateTime = safeText(value?.dateTime, 64) ?? fallback;
  const timeZone = safeText(value?.timeZone, 120) ?? "UTC";
  const instant = normalizeInstant(dateTime, timeZone);
  return { dateTime, timeZone, ...(instant ? { instant } : {}) };
}

function safeCalendarId(value: string | null | undefined) {
  return safeText(value, 256) ?? OUTLOOK_CALENDAR_DEFAULT_CALENDAR_ID;
}

export function buildCalendarOccurrenceKey(input: {
  calendarId: string;
  eventId: string;
  startDateTime: string;
}) {
  return `${input.calendarId}::${input.eventId}::${input.startDateTime}`;
}

export function normalizeOutlookCalendarEvent(
  event: MicrosoftGraphCalendarEvent,
  requestedCalendarId = OUTLOOK_CALENDAR_DEFAULT_CALENDAR_ID,
  now: Date = new Date()
): NormalizedOutlookCalendarEvent {
  const eventId = safeText(event.id, 512) ?? "unknown-event";
  const calendarId = safeCalendarId(event.calendarId ?? requestedCalendarId);
  const start = normalizeDateTime(event.start, "unknown-start");
  const end = normalizeDateTime(event.end, "unknown-end");
  const occurrenceId = eventId;

  return {
    eventId,
    occurrenceId,
    occurrenceKey: buildCalendarOccurrenceKey({ calendarId, eventId: occurrenceId, startDateTime: start.dateTime }),
    calendarId,
    subject: safeText(event.subject, 300) ?? "(No subject)",
    start,
    end,
    isAllDay: Boolean(event.isAllDay),
    organizerName: safeText(event.organizer?.emailAddress?.name, 120),
    location: safeText(event.location?.displayName, 300),
    webLink: safeText(event.webLink, 1024),
    eventType: normalizeEventType(event.type),
    seriesMasterId: safeText(event.seriesMasterId, 512),
    lastModifiedDateTime: safeText(event.lastModifiedDateTime, 64),
    sourceType: OUTLOOK_CALENDAR_SOURCE_TYPE,
    metadata: {
      provider: "MICROSOFT_GRAPH",
      selectedFields: OUTLOOK_CALENDAR_SELECT_FIELDS,
      normalizedAt: now.toISOString(),
      readOnly: true
    }
  };
}

export function buildOutlookCalendarViewQuery(input: {
  start: string;
  end: string;
  limit?: number;
  pageSize?: number;
}) {
  const limit = boundedNumber(input.limit, OUTLOOK_CALENDAR_DEFAULT_LIMIT, OUTLOOK_CALENDAR_MAX_LIMIT);
  const pageSize = boundedNumber(
    input.pageSize,
    OUTLOOK_CALENDAR_DEFAULT_PAGE_SIZE,
    OUTLOOK_CALENDAR_MAX_PAGE_SIZE
  );

  return {
    startDateTime: input.start,
    endDateTime: input.end,
    "$select": OUTLOOK_CALENDAR_SELECT_FIELDS.join(","),
    "$orderby": "start/dateTime",
    "$top": Math.min(limit, pageSize)
  };
}

export type OutlookCalendarQueryValidation =
  | {
      ok: true;
      start: string;
      end: string;
      calendarId: string;
      limit: number;
      pageSize: number;
      persist: boolean;
    }
  | {
      ok: false;
      statusCode: 400;
      code: "invalid_outlook_calendar_query";
      message: string;
    };

function queryError(message: string): OutlookCalendarQueryValidation {
  return { ok: false, statusCode: 400, code: "invalid_outlook_calendar_query", message };
}

function parseInteger(value: string | null, field: string, fallback: number, max: number) {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return queryError(`${field} must be a positive integer.`);
  return Math.min(parsed, max);
}

function parseRequiredInstant(value: string | null, field: "start" | "end") {
  if (!value) return queryError(`${field} is required and must be an ISO 8601 timestamp with a timezone.`);
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    return queryError(`${field} must include an explicit timezone offset.`);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return queryError(`${field} must be a valid ISO 8601 timestamp.`);
  return parsed;
}

export function validateOutlookCalendarRetrievalQuery(searchParams: URLSearchParams): OutlookCalendarQueryValidation {
  const start = parseRequiredInstant(searchParams.get("start"), "start");
  if (!(start instanceof Date)) return start;
  const end = parseRequiredInstant(searchParams.get("end"), "end");
  if (!(end instanceof Date)) return end;
  if (end <= start) return queryError("end must be after start.");

  const windowMs = end.getTime() - start.getTime();
  if (windowMs > OUTLOOK_CALENDAR_MAX_WINDOW_DAYS * 24 * 60 * 60 * 1000) {
    return queryError(`The calendar window cannot exceed ${OUTLOOK_CALENDAR_MAX_WINDOW_DAYS} days.`);
  }

  const limit = parseInteger(searchParams.get("limit"), "limit", OUTLOOK_CALENDAR_DEFAULT_LIMIT, OUTLOOK_CALENDAR_MAX_LIMIT);
  if (typeof limit !== "number") return limit;
  const pageSize = parseInteger(
    searchParams.get("pageSize"),
    "pageSize",
    OUTLOOK_CALENDAR_DEFAULT_PAGE_SIZE,
    OUTLOOK_CALENDAR_MAX_PAGE_SIZE
  );
  if (typeof pageSize !== "number") return pageSize;

  const persistValue = searchParams.get("persist")?.toLowerCase();
  if (persistValue && persistValue !== "true" && persistValue !== "false") {
    return queryError("persist must be true or false.");
  }

  const calendarId = safeCalendarId(searchParams.get("calendarId"));
  if (calendarId.includes("/") || calendarId.includes("\\") || calendarId.includes("..")) {
    return queryError("calendarId contains unsafe characters.");
  }

  return {
    ok: true,
    start: start.toISOString(),
    end: end.toISOString(),
    calendarId,
    limit,
    pageSize,
    persist: persistValue === "true"
  };
}

export function getOutlookCalendarRetrievalMode(
  env: Record<string, string | undefined> = process.env
): OutlookCalendarRetrievalMode {
  return env.OUTLOOK_CALENDAR_RETRIEVAL_MODE?.toLowerCase() === "live" ? "live" : "mock";
}

function hasUsableProviderAccount(value: string | undefined) {
  if (!value?.trim()) return false;
  const normalized = value.toLowerCase();
  return !normalized.includes("replace_with") && !normalized.includes("example");
}

function configuredScopes(env: Record<string, string | undefined>) {
  return new Set((env.MICROSOFT_SCOPES ?? "").split(/\s+/).filter(Boolean));
}

export function validateOutlookCalendarReadOnlyScopes(env: Record<string, string | undefined>) {
  const scopes = configuredScopes(env);
  const calendarScopes = [...scopes].filter((scope) => scope.toLowerCase().startsWith("calendars."));
  return {
    ok: scopes.has("Calendars.Read") && calendarScopes.every((scope) => scope === "Calendars.Read"),
    calendarScopes
  };
}

export function getOutlookCalendarRetrievalHealth(env: Record<string, string | undefined> = process.env) {
  const retrievalMode = getOutlookCalendarRetrievalMode(env);
  const scopeValidation = validateOutlookCalendarReadOnlyScopes(env);
  const providerAccountReady = hasUsableProviderAccount(env.MICROSOFT_GRAPH_PROVIDER_ACCOUNT_ID);

  return {
    outlookCalendarRetrieval: {
      status: "configured" as const,
      message: "Bounded read-only Outlook calendar preview retrieval is available."
    },
    calendarRetrievalMode: {
      status: retrievalMode === "mock" ? ("mocked" as const) : ("configured" as const),
      message:
        retrievalMode === "mock"
          ? "Outlook calendar retrieval is mock-first and does not call Microsoft Graph."
          : "Outlook calendar retrieval is configured for a future approved live validation."
    },
    calendarReadScope: {
      status: scopeValidation.ok ? ("configured" as const) : ("missing" as const),
      message:
        scopeValidation.ok
          ? "Calendars.Read is configured and Calendars.ReadWrite remains blocked."
          : "Calendar scope readiness requires Calendars.Read and forbids Calendars.ReadWrite."
    },
    liveCalendarAccess: {
      status:
        retrievalMode === "mock"
          ? ("placeholder" as const)
          : providerAccountReady && scopeValidation.ok
            ? ("configured" as const)
            : ("unavailable" as const),
      message:
        retrievalMode === "mock"
          ? "Live calendar access is disabled."
          : providerAccountReady
            ? "Live calendar access still requires separately approved provider validation."
            : "An encrypted provider credential is unavailable for live calendar access."
    },
    calendarLiveValidation: {
      status: "placeholder" as const,
      message: "Outlook calendar ingestion is mock validated only; live tenant behavior is not validated."
    }
  };
}

export function toOutlookCalendarRetrievalError(
  error: unknown,
  correlationId: string,
  retrievalMode: OutlookCalendarRetrievalMode
) {
  if (error instanceof OutlookCalendarRetrievalError) return error;
  if (error instanceof MicrosoftGraphRequestError) {
    return new OutlookCalendarRetrievalError({
      code: error.name.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase(),
      message: error.message,
      statusCode: error.statusCode ?? 502,
      correlationId: error.correlationId,
      retrievalMode,
      retryable: error.retryable
    });
  }
  return new OutlookCalendarRetrievalError({
    code: "outlook_calendar_retrieval_failed",
    message: "Outlook calendar retrieval failed safely.",
    statusCode: 500,
    correlationId,
    retrievalMode
  });
}

export class OutlookCalendarRetrievalService {
  constructor(
    private readonly options: {
      graphClient?: CalendarGraphClient;
      mockEvents?: MicrosoftGraphCalendarEvent[];
      now?: () => Date;
      logger?: CalendarSafeLogger;
    } = {}
  ) {}

  async retrieveCalendarEvents(request: OutlookCalendarRetrievalRequest): Promise<OutlookCalendarRetrievalResult> {
    const validation = validateOutlookCalendarRetrievalQuery(
      new URLSearchParams({
        start: request.start,
        end: request.end,
        calendarId: request.calendarId ?? OUTLOOK_CALENDAR_DEFAULT_CALENDAR_ID,
        limit: String(request.limit ?? OUTLOOK_CALENDAR_DEFAULT_LIMIT),
        pageSize: String(request.pageSize ?? OUTLOOK_CALENDAR_DEFAULT_PAGE_SIZE)
      })
    );
    if (!validation.ok) {
      throw new OutlookCalendarRetrievalError({
        code: validation.code,
        message: validation.message,
        statusCode: validation.statusCode,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode
      });
    }

    this.options.logger?.info?.({
      message: "Outlook calendar retrieval started.",
      component: "outlook-calendar-retrieval",
      operation: "retrieve-calendar-view",
      correlationId: request.correlationId,
      status: "started",
      metadata: { retrievalMode: request.retrievalMode, calendarId: validation.calendarId }
    });

    try {
      const graphEvents =
        request.retrievalMode === "mock"
          ? this.retrieveMockEvents(validation)
          : await this.retrieveLiveEvents(request, validation);
      const normalizedAt = this.options.now?.() ?? new Date();
      const events = graphEvents
        .slice(0, validation.limit)
        .map((event) => normalizeOutlookCalendarEvent(event, validation.calendarId, normalizedAt));

      this.options.logger?.info?.({
        message: "Outlook calendar retrieval succeeded.",
        component: "outlook-calendar-retrieval",
        operation: "retrieve-calendar-view",
        correlationId: request.correlationId,
        status: "succeeded",
        metadata: { retrievalMode: request.retrievalMode, eventCount: events.length }
      });

      return {
        source: OUTLOOK_CALENDAR_SOURCE_TYPE,
        retrievalMode: request.retrievalMode,
        count: events.length,
        events,
        metadata: {
          retrievalMode: request.retrievalMode,
          correlationId: request.correlationId,
          start: validation.start,
          end: validation.end,
          calendarId: validation.calendarId,
          pageSize: validation.pageSize,
          limit: validation.limit,
          maxWindowDays: OUTLOOK_CALENDAR_MAX_WINDOW_DAYS,
          selectedFields: OUTLOOK_CALENDAR_SELECT_FIELDS,
          liveCalendarAccess: request.retrievalMode === "live" ? "attempted" : "disabled",
          readOnly: true
        }
      };
    } catch (error) {
      const safeError = toOutlookCalendarRetrievalError(error, request.correlationId, request.retrievalMode);
      this.options.logger?.error?.({
        message: "Outlook calendar retrieval failed safely.",
        component: "outlook-calendar-retrieval",
        operation: "retrieve-calendar-view",
        correlationId: request.correlationId,
        status: "failed",
        metadata: { retrievalMode: request.retrievalMode },
        errors: [safeError]
      });
      throw safeError;
    }
  }

  private retrieveMockEvents(validation: Extract<OutlookCalendarQueryValidation, { ok: true }>) {
    const startMs = new Date(validation.start).getTime();
    const endMs = new Date(validation.end).getTime();
    return (this.options.mockEvents ?? mockEvents)
      .filter((event) => {
        const normalized = normalizeDateTime(event.start, "unknown-start");
        if (!normalized.instant) return false;
        const eventStartMs = new Date(normalized.instant).getTime();
        return eventStartMs >= startMs && eventStartMs < endMs;
      })
      .slice(0, validation.limit);
  }

  private async retrieveLiveEvents(
    request: OutlookCalendarRetrievalRequest,
    validation: Extract<OutlookCalendarQueryValidation, { ok: true }>
  ) {
    if (!this.options.graphClient) {
      throw new OutlookCalendarRetrievalError({
        code: "outlook_calendar_graph_client_missing",
        message: "Microsoft Graph client is unavailable for live Outlook calendar retrieval.",
        statusCode: 503,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode
      });
    }
    if (!request.providerAccountId) {
      throw new OutlookCalendarRetrievalError({
        code: "outlook_calendar_provider_account_missing",
        message: "Microsoft provider account is required for live Outlook calendar retrieval.",
        statusCode: 400,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode
      });
    }

    try {
      const path =
        validation.calendarId === OUTLOOK_CALENDAR_DEFAULT_CALENDAR_ID
          ? "me/calendarView"
          : `me/calendars/${encodeURIComponent(validation.calendarId)}/calendarView`;
      const result = await this.options.graphClient.paginate<MicrosoftGraphCalendarEvent>({
        userId: request.userId,
        providerAccountId: request.providerAccountId,
        path,
        query: buildOutlookCalendarViewQuery(validation),
        correlationId: request.correlationId,
        pageLimit: Math.ceil(validation.limit / validation.pageSize),
        itemLimit: validation.limit
      });
      return result.items;
    } catch (error) {
      throw toOutlookCalendarRetrievalError(error, request.correlationId, request.retrievalMode);
    }
  }
}

export function createOutlookCalendarRetrievalServiceFromEnv(
  env: Record<string, string | undefined> = process.env,
  logger?: CalendarSafeLogger,
  correlationId = "calendar-service-configuration"
) {
  if (getOutlookCalendarRetrievalMode(env) !== "live") {
    return new OutlookCalendarRetrievalService({ logger });
  }
  if (!validateOutlookCalendarReadOnlyScopes(env).ok) {
    throw new OutlookCalendarRetrievalError({
      code: "outlook_calendar_scope_invalid",
      message: "Live Outlook calendar retrieval requires Calendars.Read and forbids all calendar write scopes.",
      statusCode: 503,
      correlationId,
      retrievalMode: "live"
    });
  }
  const encryptionService = createEncryptionServiceFromEnv(env);
  const credentialRepository = createCredentialRepository(encryptionService);
  return new OutlookCalendarRetrievalService({
    graphClient: new MicrosoftGraphClient({ credentialRepository }),
    logger
  });
}
