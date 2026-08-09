import { createCredentialRepository } from "@/lib/credentials/credential-repository";
import { createEncryptionServiceFromEnv } from "@/lib/credentials/encryption-service";
import {
  MicrosoftGraphClient,
  MicrosoftGraphRequestError,
  type MicrosoftGraphPaginationResult,
  type MicrosoftGraphRetryMetadata
} from "@/lib/integrations/microsoft-graph-client";
import {
  TEAMS_DEFAULT_PAGE_SIZE,
  TEAMS_MAX_MEETINGS,
  TEAMS_MAX_PAGE_SIZE,
  TEAMS_MAX_PAGES,
  TEAMS_MAX_WINDOW_DAYS,
  TEAMS_MEETING_SOURCE_TYPE,
  buildTeamsMeetingSourceRecordIdentity,
  normalizeTeamsMeeting,
  type TeamsGraphMeetingNormalizationInput,
  type TeamsMeetingContract
} from "@/lib/integrations/teams-contracts";
import { teamsMockFixtureSet } from "@/lib/integrations/teams-mock-fixtures";
import { recordTeamsAudit, incrementTeamsMetric } from "@/lib/integrations/teams-observability";
import type { AuditService } from "@/domains/audit";
import type { InMemoryMetricsRecorder } from "@/domains/observability";
import {
  OUTLOOK_CALENDAR_DEFAULT_CALENDAR_ID,
  OUTLOOK_CALENDAR_DEFAULT_LIMIT,
  OUTLOOK_CALENDAR_DEFAULT_PAGE_SIZE,
  OUTLOOK_CALENDAR_MAX_LIMIT,
  OUTLOOK_CALENDAR_MAX_PAGE_SIZE,
  OUTLOOK_CALENDAR_MAX_WINDOW_DAYS,
  validateOutlookCalendarRetrievalQuery
} from "@/lib/integrations/outlook-calendar-retrieval";

export const TEAMS_CALENDAR_SELECT_FIELDS = [
  "id",
  "subject",
  "start",
  "end",
  "organizer",
  "isOnlineMeeting",
  "onlineMeetingProvider",
  "onlineMeeting",
  "type",
  "seriesMasterId",
  "lastModifiedDateTime"
] as const;

export const TEAMS_ONLINE_MEETING_SELECT_FIELDS = [
  "id",
  "subject",
  "startDateTime",
  "endDateTime",
  "creationDateTime",
  "lastModifiedDateTime",
  "joinWebUrl",
  "meetingType"
] as const;

export type TeamsMeetingRetrievalMode = "mock" | "live";

export interface TeamsGraphDateTimeTimeZone {
  dateTime?: string | null;
  timeZone?: string | null;
}

export interface TeamsGraphCalendarEventInput {
  id?: string | null;
  subject?: string | null;
  start?: TeamsGraphDateTimeTimeZone | null;
  end?: TeamsGraphDateTimeTimeZone | null;
  organizer?: { emailAddress?: { name?: string | null } | null } | null;
  isOnlineMeeting?: boolean | null;
  onlineMeetingProvider?: string | null;
  onlineMeeting?: {
    id?: string | null;
    joinUrl?: string | null;
    provider?: string | null;
    transcriptAvailability?: "available" | "unavailable" | "unknown" | null;
  } | null;
  onlineMeetingId?: string | null;
  type?: string | null;
  seriesMasterId?: string | null;
  lastModifiedDateTime?: string | null;
  calendarId?: string | null;
}

export interface TeamsGraphOnlineMeetingInput extends TeamsGraphMeetingNormalizationInput {
  organizerDisplayName?: string | null;
}

export interface TeamsGraphOnlineMeetingListResponse {
  value?: TeamsGraphOnlineMeetingInput[];
}

export interface TeamsMeetingDiscoveryRequest {
  userId: string;
  providerAccountId?: string;
  retrievalMode: TeamsMeetingRetrievalMode;
  start: string;
  end: string;
  calendarId?: string;
  limit?: number;
  pageSize?: number;
  correlationId: string;
}

export interface TeamsMeetingRetrievalResult {
  source: typeof TEAMS_MEETING_SOURCE_TYPE;
  retrievalMode: TeamsMeetingRetrievalMode;
  count: number;
  meetings: TeamsMeetingContract[];
  metadata: {
    retrievalMode: TeamsMeetingRetrievalMode;
    correlationId: string;
    start: string;
    end: string;
    calendarId: string;
    pageSize: number;
    limit: number;
    maxWindowDays: number;
    pageLimit: number;
    pagesFetched: number;
    detailRequests: number;
    skippedNonTeamsEvents: number;
    selectedFields: readonly string[];
    liveMeetingAccess: "disabled" | "attempted";
    readOnly: true;
    nextLink?: string;
  };
}

export class TeamsMeetingRetrievalError extends Error {
  readonly source = TEAMS_MEETING_SOURCE_TYPE;
  readonly code: string;
  readonly statusCode: number;
  readonly correlationId: string;
  readonly retrievalMode: TeamsMeetingRetrievalMode;
  readonly retryable: boolean;
  readonly retry?: MicrosoftGraphRetryMetadata;

  constructor(params: {
    code: string;
    message: string;
    statusCode: number;
    correlationId: string;
    retrievalMode: TeamsMeetingRetrievalMode;
    retryable?: boolean;
    retry?: MicrosoftGraphRetryMetadata;
  }) {
    super(params.message);
    this.name = "TeamsMeetingRetrievalError";
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.correlationId = params.correlationId;
    this.retrievalMode = params.retrievalMode;
    this.retryable = params.retryable ?? false;
    this.retry = params.retry;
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
      retryable: this.retryable,
      retry: this.retry
    };
  }
}

export interface TeamsGraphClient {
  paginate<TItem>(request: {
    userId: string;
    providerAccountId: string;
    path: string;
    query?: Record<string, string | number | boolean | undefined>;
    correlationId: string;
    pageLimit?: number;
    itemLimit?: number;
  }): Promise<MicrosoftGraphPaginationResult<TItem>>;
  request<TResponse>(request: {
    userId: string;
    providerAccountId: string;
    method: "GET";
    path: string;
    query?: Record<string, string | number | boolean | undefined>;
    correlationId: string;
  }): Promise<{ data: TResponse; statusCode: number; correlationId: string }>;
}

interface TeamsMeetingSafeLogger {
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

type TeamsMeetingQueryValidation =
  | {
      ok: true;
      start: string;
      end: string;
      calendarId: string;
      limit: number;
      pageSize: number;
    }
  | {
      ok: false;
      statusCode: 400;
      code: "invalid_teams_meeting_query";
      message: string;
    };

function queryError(message: string): TeamsMeetingQueryValidation {
  return { ok: false, statusCode: 400, code: "invalid_teams_meeting_query", message };
}

/** Validates bounded, timezone-qualified Teams discovery ranges using the Phase 2 calendar policy. */
export function validateTeamsMeetingDiscoveryQuery(searchParams: URLSearchParams): TeamsMeetingQueryValidation {
  const validation = validateOutlookCalendarRetrievalQuery(searchParams);
  if (!validation.ok) {
    return { ...validation, code: "invalid_teams_meeting_query" };
  }

  if (validation.persist) return queryError("Teams meeting discovery does not support persistence.");
  if (validation.limit > TEAMS_MAX_MEETINGS) return queryError(`Teams meeting limit cannot exceed ${TEAMS_MAX_MEETINGS}.`);
  if (validation.pageSize > TEAMS_MAX_PAGE_SIZE) return queryError(`Teams page size cannot exceed ${TEAMS_MAX_PAGE_SIZE}.`);

  return {
    ok: true,
    start: validation.start,
    end: validation.end,
    calendarId: validation.calendarId,
    limit: validation.limit,
    pageSize: validation.pageSize
  };
}

export function buildTeamsCalendarViewQuery(input: {
  start: string;
  end: string;
  limit?: number;
  pageSize?: number;
}) {
  const limit = Math.min(Math.max(input.limit ?? OUTLOOK_CALENDAR_DEFAULT_LIMIT, 1), TEAMS_MAX_MEETINGS);
  const pageSize = Math.min(Math.max(input.pageSize ?? TEAMS_DEFAULT_PAGE_SIZE, 1), TEAMS_MAX_PAGE_SIZE);
  return {
    startDateTime: input.start,
    endDateTime: input.end,
    "$select": TEAMS_CALENDAR_SELECT_FIELDS.join(","),
    "$orderby": "start/dateTime",
    "$top": Math.min(limit, pageSize)
  };
}

function safeText(value: string | null | undefined, maxLength: number) {
  const normalized = value?.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}...` : normalized;
}

function safeMeetingPathId(value: string) {
  if (!value || /\.\.|[\\/?#%]/.test(value)) return undefined;
  return value;
}

function isTeamsProvider(value: string | null | undefined) {
  const normalized = value?.replace(/[\s_-]/g, "").toLowerCase();
  return normalized === "teamsforbusiness" || normalized === "microsoftteams" || normalized === "teams";
}

function isTeamsCalendarEvent(event: TeamsGraphCalendarEventInput) {
  if (event.isOnlineMeeting === false) return false;
  const provider = event.onlineMeetingProvider ?? event.onlineMeeting?.provider;
  return provider ? isTeamsProvider(provider) : Boolean(event.onlineMeeting);
}

function mapMeetingType(value: string | null | undefined): TeamsGraphMeetingNormalizationInput["meetingType"] {
  if (value === "occurrence") return "occurrence";
  if (value === "seriesMaster") return "recurring";
  if (value === "singleInstance") return "scheduled";
  return "unknown";
}

function toMeetingNormalizationInput(
  event: TeamsGraphCalendarEventInput,
  detail?: TeamsGraphOnlineMeetingInput
): TeamsGraphMeetingNormalizationInput {
  const eventStart = event.start?.dateTime ?? undefined;
  const eventEnd = event.end?.dateTime ?? undefined;
  const meetingId = detail?.id ?? event.onlineMeeting?.id ?? event.onlineMeetingId;
  return {
    id: meetingId,
    subject: detail?.subject ?? event.subject,
    startDateTime: eventStart ?? detail?.startDateTime,
    endDateTime: eventEnd ?? detail?.endDateTime,
    startInstant: detail?.startDateTime,
    endInstant: detail?.endDateTime,
    startTimeZone: event.start?.timeZone ?? detail?.startTimeZone,
    endTimeZone: event.end?.timeZone ?? detail?.endTimeZone,
    organizerDisplayName: detail?.organizerDisplayName ?? event.organizer?.emailAddress?.name,
    joinWebUrl: detail?.joinWebUrl ?? event.onlineMeeting?.joinUrl,
    creationDateTime: detail?.creationDateTime,
    lastModifiedDateTime: detail?.lastModifiedDateTime ?? event.lastModifiedDateTime,
    meetingType: detail?.meetingType ?? mapMeetingType(event.type),
    calendarOccurrence: event.id
      ? {
          calendarEventId: event.id,
          seriesMasterId: event.seriesMasterId,
          occurrenceStartDateTime: eventStart,
          occurrenceStartInstant: detail?.startDateTime,
          occurrenceStartTimeZone: event.start?.timeZone
        }
      : undefined,
    transcriptAvailability:
      detail?.transcriptAvailability ?? event.onlineMeeting?.transcriptAvailability ?? "unknown"
  };
}

function asOnlineMeetingDetail(
  data: TeamsGraphOnlineMeetingInput | TeamsGraphOnlineMeetingListResponse | null | undefined
): TeamsGraphOnlineMeetingInput | undefined {
  if (!data) return undefined;
  if ("value" in data) return data.value?.[0];
  return data as TeamsGraphOnlineMeetingInput;
}

export function toTeamsMeetingRetrievalError(
  error: unknown,
  correlationId: string,
  retrievalMode: TeamsMeetingRetrievalMode
) {
  if (error instanceof TeamsMeetingRetrievalError) return error;
  if (error instanceof MicrosoftGraphRequestError) {
    return new TeamsMeetingRetrievalError({
      code: error.name.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase(),
      message: error.message,
      statusCode: error.statusCode ?? 502,
      correlationId: error.correlationId,
      retrievalMode,
      retryable: error.retryable,
      retry: error.retry
    });
  }
  return new TeamsMeetingRetrievalError({
    code: "teams_meeting_retrieval_failed",
    message: "Teams meeting retrieval failed safely.",
    statusCode: 500,
    correlationId,
    retrievalMode
  });
}

export function validateTeamsMeetingReadOnlyScopes(env: Record<string, string | undefined>) {
  const scopes = new Set((env.MICROSOFT_SCOPES ?? "").split(/[\s,]+/).filter(Boolean));
  const meetingScopes = [...scopes].filter((scope) => scope.toLowerCase().startsWith("onlinemeetings."));
  return {
    ok: scopes.has("OnlineMeetings.Read") && meetingScopes.every((scope) => scope === "OnlineMeetings.Read"),
    meetingScopes
  };
}

export function getTeamsMeetingRetrievalMode(
  env: Record<string, string | undefined> = process.env
): TeamsMeetingRetrievalMode {
  return env.TEAMS_MEETING_RETRIEVAL_MODE?.toLowerCase() === "live" ? "live" : "mock";
}

export function getTeamsMeetingRetrievalHealth(env: Record<string, string | undefined> = process.env) {
  const retrievalMode = getTeamsMeetingRetrievalMode(env);
  const scopeValidation = validateTeamsMeetingReadOnlyScopes(env);
  return {
    teamsMeetingRetrieval: {
      status: "configured" as const,
      message: "Bounded read-only Teams meeting discovery is available."
    },
    meetingRetrievalMode: {
      status: retrievalMode === "mock" ? ("mocked" as const) : ("configured" as const),
      message:
        retrievalMode === "mock"
          ? "Teams meeting discovery is mock-first and does not call Microsoft Graph."
          : "Teams meeting discovery is configured for a future approved live validation."
    },
    onlineMeetingsReadScope: {
      status: scopeValidation.ok ? ("configured" as const) : ("missing" as const),
      message:
        scopeValidation.ok
          ? "OnlineMeetings.Read is configured and online meeting write scopes remain blocked."
          : "Live Teams meeting discovery requires delegated OnlineMeetings.Read and forbids online meeting write scopes."
    },
    liveMeetingAccess: {
      status: retrievalMode === "mock" ? ("placeholder" as const) : ("unavailable" as const),
      message:
        retrievalMode === "mock"
          ? "Live Teams meeting access is disabled."
          : "Live Teams meeting access requires separately approved credential, consent, tenant, and provider validation."
    },
    readOnly: true as const,
    maxWindowDays: TEAMS_MAX_WINDOW_DAYS,
    maxPages: TEAMS_MAX_PAGES,
    maxMeetings: TEAMS_MAX_MEETINGS
  };
}

export class TeamsMeetingRetrievalService {
  constructor(
    private readonly options: {
      graphClient?: TeamsGraphClient;
      mockMeetings?: TeamsMeetingContract[];
      logger?: TeamsMeetingSafeLogger;
      auditService?: AuditService;
      metrics?: InMemoryMetricsRecorder;
    } = {}
  ) {}

  async retrieveMeetings(request: TeamsMeetingDiscoveryRequest): Promise<TeamsMeetingRetrievalResult> {
    const validation = validateTeamsMeetingDiscoveryQuery(
      new URLSearchParams({
        start: request.start,
        end: request.end,
        calendarId: request.calendarId ?? OUTLOOK_CALENDAR_DEFAULT_CALENDAR_ID,
        limit: String(request.limit ?? TEAMS_MAX_MEETINGS),
        pageSize: String(request.pageSize ?? TEAMS_DEFAULT_PAGE_SIZE)
      })
    );
    if (!validation.ok) {
      throw new TeamsMeetingRetrievalError({
        code: validation.code,
        message: validation.message,
        statusCode: validation.statusCode,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode
      });
    }

    this.options.logger?.info?.({
      message: "Teams meeting retrieval started.",
      component: "teams-meeting-retrieval",
      operation: "discover-meetings",
      correlationId: request.correlationId,
      status: "started",
      metadata: { retrievalMode: request.retrievalMode, calendarId: validation.calendarId }
    });
    if (this.options.metrics) {
      incrementTeamsMetric(this.options.metrics, "teams_meeting_retrieval_count", { mode: request.retrievalMode, status: "started" });
    }
    if (this.options.auditService) {
      recordTeamsAudit({
        auditService: this.options.auditService,
        action: "teams_meeting_retrieval_started",
        status: "started",
        correlationId: request.correlationId,
        metadata: { retrievalMode: request.retrievalMode }
      });
    }

    try {
      const result =
        request.retrievalMode === "mock"
          ? this.retrieveMockMeetings(validation)
          : await this.retrieveLiveMeetings(request, validation);
      const meetings = result.meetings;

      this.options.logger?.info?.({
        message: "Teams meeting retrieval succeeded.",
        component: "teams-meeting-retrieval",
        operation: "discover-meetings",
        correlationId: request.correlationId,
        status: "succeeded",
        metadata: { retrievalMode: request.retrievalMode, meetingCount: meetings.length }
      });
      if (this.options.metrics) {
        incrementTeamsMetric(this.options.metrics, "teams_meeting_retrieval_count", {
          mode: request.retrievalMode,
          status: "succeeded",
          count: meetings.length
        });
      }
      if (this.options.auditService) {
        recordTeamsAudit({
          auditService: this.options.auditService,
          action: "teams_meeting_retrieval_succeeded",
          status: "succeeded",
          correlationId: request.correlationId,
          metadata: { retrievalMode: request.retrievalMode, meetingCount: meetings.length }
        });
      }

      return {
        source: TEAMS_MEETING_SOURCE_TYPE,
        retrievalMode: request.retrievalMode,
        count: meetings.length,
        meetings,
        metadata: {
          retrievalMode: request.retrievalMode,
          correlationId: request.correlationId,
          start: validation.start,
          end: validation.end,
          calendarId: validation.calendarId,
          pageSize: validation.pageSize,
          limit: validation.limit,
          maxWindowDays: TEAMS_MAX_WINDOW_DAYS,
          pageLimit: result.pageLimit,
          pagesFetched: result.pagesFetched,
          detailRequests: result.detailRequests,
          skippedNonTeamsEvents: result.skippedNonTeamsEvents,
          selectedFields: TEAMS_CALENDAR_SELECT_FIELDS,
          liveMeetingAccess: request.retrievalMode === "live" ? "attempted" : "disabled",
          readOnly: true,
          ...(result.nextLink ? { nextLink: result.nextLink } : {})
        }
      };
    } catch (error) {
      const safeError = toTeamsMeetingRetrievalError(error, request.correlationId, request.retrievalMode);
      this.options.logger?.error?.({
        message: "Teams meeting retrieval failed safely.",
        component: "teams-meeting-retrieval",
        operation: "discover-meetings",
        correlationId: request.correlationId,
        status: "failed",
        metadata: { retrievalMode: request.retrievalMode },
        errors: [safeError]
      });
      if (this.options.metrics) {
        incrementTeamsMetric(this.options.metrics, "teams_meeting_retrieval_count", {
          mode: request.retrievalMode,
          status: "failed"
        });
      }
      if (this.options.auditService) {
        recordTeamsAudit({
          auditService: this.options.auditService,
          action: "teams_meeting_retrieval_failed",
          status: "failed",
          correlationId: request.correlationId,
          metadata: { retrievalMode: request.retrievalMode },
          warningCode: "teams_meeting_retrieval_failed"
        });
      }
      throw safeError;
    }
  }

  private retrieveMockMeetings(validation: Extract<TeamsMeetingQueryValidation, { ok: true }>) {
    const startMs = new Date(validation.start).getTime();
    const endMs = new Date(validation.end).getTime();
    const mockMeetings = this.options.mockMeetings ?? [
      teamsMockFixtureSet.meetings.standard,
      teamsMockFixtureSet.meetings.recurringOccurrence,
      teamsMockFixtureSet.meetings.minimal,
      teamsMockFixtureSet.meetings.withoutTranscript,
      teamsMockFixtureSet.meetings.withTranscript
    ];
    const meetings = mockMeetings
      .filter((meeting) => {
        const startMsForMeeting = new Date(meeting.start.instant).getTime();
        return startMsForMeeting >= startMs && startMsForMeeting < endMs;
      })
      .slice(0, validation.limit);
    return {
      meetings,
      pageLimit: 0,
      pagesFetched: 0,
      detailRequests: 0,
      skippedNonTeamsEvents: 0,
      nextLink: undefined
    };
  }

  private async retrieveLiveMeetings(
    request: TeamsMeetingDiscoveryRequest,
    validation: Extract<TeamsMeetingQueryValidation, { ok: true }>
  ) {
    if (!this.options.graphClient) {
      throw new TeamsMeetingRetrievalError({
        code: "teams_meeting_graph_client_missing",
        message: "Microsoft Graph client is unavailable for live Teams meeting retrieval.",
        statusCode: 503,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode
      });
    }
    if (!request.providerAccountId) {
      throw new TeamsMeetingRetrievalError({
        code: "teams_meeting_provider_account_missing",
        message: "Microsoft provider account is required for live Teams meeting retrieval.",
        statusCode: 400,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode
      });
    }

    const path =
      validation.calendarId === OUTLOOK_CALENDAR_DEFAULT_CALENDAR_ID
        ? "me/calendarView"
        : `me/calendars/${encodeURIComponent(validation.calendarId)}/calendarView`;
    const pageLimit = Math.min(TEAMS_MAX_PAGES, Math.max(1, Math.ceil(validation.limit / validation.pageSize)));
    const result = await this.options.graphClient.paginate<TeamsGraphCalendarEventInput>({
      userId: request.userId,
      providerAccountId: request.providerAccountId,
      path,
      query: buildTeamsCalendarViewQuery(validation),
      correlationId: request.correlationId,
      pageLimit,
      itemLimit: validation.limit
    });

    const meetings: TeamsMeetingContract[] = [];
    let detailRequests = 0;
    let skippedNonTeamsEvents = 0;
    for (const event of result.items) {
      if (!isTeamsCalendarEvent(event)) {
        skippedNonTeamsEvents += 1;
        continue;
      }
      if (meetings.length >= validation.limit) break;
      const detail = await this.resolveOnlineMeeting(request, event);
      if (!detail) continue;
      detailRequests += 1;
      try {
        const meeting = normalizeTeamsMeeting(toMeetingNormalizationInput(event, detail));
        buildTeamsMeetingSourceRecordIdentity(meeting.meetingId);
        meetings.push(meeting);
      } catch {
        throw new TeamsMeetingRetrievalError({
          code: "teams_meeting_normalization_failed",
          message: "Teams meeting metadata could not be normalized safely.",
          statusCode: 502,
          correlationId: request.correlationId,
          retrievalMode: request.retrievalMode,
          retryable: false
        });
      }
    }

    return {
      meetings,
      pageLimit,
      pagesFetched: result.pagesFetched,
      detailRequests,
      skippedNonTeamsEvents,
      nextLink: result.nextLink
    };
  }

  private async resolveOnlineMeeting(request: TeamsMeetingDiscoveryRequest, event: TeamsGraphCalendarEventInput) {
    if (!this.options.graphClient || !request.providerAccountId) return undefined;
    const meetingId = safeText(event.onlineMeeting?.id ?? event.onlineMeetingId, 512);
    if (meetingId) {
      const safeId = safeMeetingPathId(meetingId);
      if (!safeId) {
        throw new TeamsMeetingRetrievalError({
          code: "teams_meeting_identifier_unsafe",
          message: "Teams meeting identifier is unsafe.",
          statusCode: 502,
          correlationId: request.correlationId,
          retrievalMode: request.retrievalMode
        });
      }
      const response = await this.options.graphClient.request<TeamsGraphOnlineMeetingInput>({
        userId: request.userId,
        providerAccountId: request.providerAccountId,
        method: "GET",
        path: `me/onlineMeetings/${encodeURIComponent(safeId)}`,
        query: { "$select": TEAMS_ONLINE_MEETING_SELECT_FIELDS.join(",") },
        correlationId: request.correlationId
      });
      return response.data;
    }

    const joinWebUrl = safeText(event.onlineMeeting?.joinUrl, 1024);
    if (!joinWebUrl) return undefined;
    const response = await this.options.graphClient.request< TeamsGraphOnlineMeetingInput | TeamsGraphOnlineMeetingListResponse>({
      userId: request.userId,
      providerAccountId: request.providerAccountId,
      method: "GET",
      path: "me/onlineMeetings",
      query: {
        "$filter": `JoinWebUrl eq '${joinWebUrl.replace(/'/g, "''")}'`,
        "$select": TEAMS_ONLINE_MEETING_SELECT_FIELDS.join(",")
      },
      correlationId: request.correlationId
    });
    return asOnlineMeetingDetail(response.data);
  }
}

export function createTeamsMeetingRetrievalServiceFromEnv(
  env: Record<string, string | undefined> = process.env,
  logger?: TeamsMeetingSafeLogger,
  correlationId = "teams-meeting-service-configuration"
) {
  if (getTeamsMeetingRetrievalMode(env) !== "live") {
    return new TeamsMeetingRetrievalService({ logger });
  }
  if (!validateTeamsMeetingReadOnlyScopes(env).ok) {
    throw new TeamsMeetingRetrievalError({
      code: "teams_meeting_scope_invalid",
      message: "Live Teams meeting retrieval requires delegated OnlineMeetings.Read and forbids online meeting write scopes.",
      statusCode: 503,
      correlationId,
      retrievalMode: "live"
    });
  }
  const encryptionService = createEncryptionServiceFromEnv(env);
  const credentialRepository = createCredentialRepository(encryptionService);
  return new TeamsMeetingRetrievalService({
    graphClient: new MicrosoftGraphClient({ credentialRepository }),
    logger
  });
}

export const teamsMeetingRetrievalLimits = {
  maxWindowDays: TEAMS_MAX_WINDOW_DAYS,
  maxPages: TEAMS_MAX_PAGES,
  maxMeetings: TEAMS_MAX_MEETINGS,
  defaultPageSize: TEAMS_DEFAULT_PAGE_SIZE,
  maxPageSize: TEAMS_MAX_PAGE_SIZE,
  inheritedCalendarMaxWindowDays: OUTLOOK_CALENDAR_MAX_WINDOW_DAYS,
  inheritedCalendarMaxLimit: OUTLOOK_CALENDAR_MAX_LIMIT,
  inheritedCalendarMaxPageSize: OUTLOOK_CALENDAR_MAX_PAGE_SIZE,
  inheritedCalendarDefaultPageSize: OUTLOOK_CALENDAR_DEFAULT_PAGE_SIZE
} as const;
