import { describe, expect, it, vi } from "vitest";
import {
  MicrosoftGraphRateLimitError,
  type MicrosoftGraphPaginationResult
} from "@/lib/integrations/microsoft-graph-client";
import {
  buildTeamsCalendarViewQuery,
  getTeamsMeetingRetrievalHealth,
  TeamsMeetingRetrievalError,
  TeamsMeetingRetrievalService,
  TEAMS_CALENDAR_SELECT_FIELDS,
  validateTeamsMeetingDiscoveryQuery,
  validateTeamsMeetingReadOnlyScopes
} from "@/domains/integrations";
import {
  teamsMeetingWithTranscript,
  teamsRecurringOccurrenceMeeting,
  teamsStandardMeeting
} from "@/lib/integrations/teams-mock-fixtures";
import type {
  TeamsGraphCalendarEventInput,
  TeamsGraphOnlineMeetingInput,
  TeamsGraphClient
} from "@/lib/integrations/teams-meeting-retrieval";

const range = {
  start: "2026-08-01T00:00:00.000Z",
  end: "2026-08-31T00:00:00.000Z"
};

const graphTeamsCalendarEvent: TeamsGraphCalendarEventInput = {
  id: "synthetic-calendar-event-live-001",
  subject: "Synthetic live discovery meeting",
  start: { dateTime: "2026-08-12T09:00:00-05:00", timeZone: "America/Chicago" },
  end: { dateTime: "2026-08-12T10:00:00-05:00", timeZone: "America/Chicago" },
  organizer: { emailAddress: { name: "Synthetic Organizer" } },
  isOnlineMeeting: true,
  onlineMeetingProvider: "teamsForBusiness",
  onlineMeeting: { id: "synthetic-online-meeting-live-001", joinUrl: "synthetic-join-reference-live-001" },
  type: "occurrence",
  seriesMasterId: "synthetic-series-live-001",
  lastModifiedDateTime: "2026-08-10T12:00:00.000Z",
  calendarId: "primary"
};

const graphOnlineMeetingDetail: TeamsGraphOnlineMeetingInput = {
  id: "synthetic-online-meeting-live-001",
  subject: "Synthetic live discovery meeting",
  startDateTime: "2026-08-12T14:00:00.000Z",
  endDateTime: "2026-08-12T15:00:00.000Z",
  creationDateTime: "2026-08-01T12:00:00.000Z",
  lastModifiedDateTime: "2026-08-10T12:00:00.000Z",
  meetingType: "occurrence",
  joinWebUrl: "synthetic-join-reference-live-001",
  transcriptAvailability: "unknown"
};

function createMockGraphClient(options: {
  items?: TeamsGraphCalendarEventInput[];
  detail?: TeamsGraphOnlineMeetingInput;
  requestData?: unknown;
  paginateError?: unknown;
  requestError?: unknown;
} = {}) {
  const requests: Array<Record<string, unknown>> = [];
  const paginate = vi.fn(async <TItem>(request: Record<string, unknown>) => {
    requests.push({ type: "paginate", ...request });
    if (options.paginateError) throw options.paginateError;
    return {
      items: (options.items ?? [graphTeamsCalendarEvent]) as TItem[],
      pagesFetched: 1,
      itemCount: options.items?.length ?? 1,
      nextLink: undefined,
      correlationId: "corr-live"
    } satisfies MicrosoftGraphPaginationResult<TItem>;
  });
  const request = vi.fn(async (input: Record<string, unknown>) => {
    requests.push({ type: "request", ...input });
    if (options.requestError) throw options.requestError;
    return { data: options.requestData ?? options.detail ?? graphOnlineMeetingDetail, statusCode: 200, correlationId: "corr-live" };
  });
  return { graphClient: { paginate, request } as unknown as TeamsGraphClient, requests };
}

describe("Teams bounded meeting discovery", () => {
  it("discovers mock meetings without invoking the Graph client", async () => {
    const graphClient = { paginate: vi.fn(), request: vi.fn() };
    const service = new TeamsMeetingRetrievalService({
      graphClient,
      mockMeetings: [teamsStandardMeeting, teamsRecurringOccurrenceMeeting, teamsMeetingWithTranscript]
    });

    const result = await service.retrieveMeetings({
      userId: "synthetic-user-001",
      retrievalMode: "mock",
      ...range,
      correlationId: "corr-mock"
    });

    expect(result.count).toBe(3);
    expect(result.metadata.liveMeetingAccess).toBe("disabled");
    expect(result.metadata.readOnly).toBe(true);
    expect(result.meetings[1].occurrence?.seriesMasterId).toBe("synthetic-series-002");
    expect(graphClient.paginate).not.toHaveBeenCalled();
    expect(graphClient.request).not.toHaveBeenCalled();
  });

  it("returns an empty bounded mock result when no meetings fall in the range", async () => {
    const service = new TeamsMeetingRetrievalService({ mockMeetings: [teamsStandardMeeting] });
    const result = await service.retrieveMeetings({
      userId: "synthetic-user-001",
      retrievalMode: "mock",
      start: "2026-09-01T00:00:00Z",
      end: "2026-09-02T00:00:00Z",
      correlationId: "corr-empty"
    });

    expect(result.meetings).toEqual([]);
    expect(result.count).toBe(0);
  });

  it("enforces explicit timezone ranges, the 31-day window, and bounded limits", () => {
    expect(validateTeamsMeetingDiscoveryQuery(new URLSearchParams("start=2026-08-01&end=2026-08-02"))).toEqual(
      expect.objectContaining({ ok: false, code: "invalid_teams_meeting_query" })
    );
    expect(
      validateTeamsMeetingDiscoveryQuery(
        new URLSearchParams("start=2026-08-01T00%3A00%3A00Z&end=2026-09-02T00%3A00%3A00Z")
      )
    ).toEqual(expect.objectContaining({ ok: false }));
    const bounded = validateTeamsMeetingDiscoveryQuery(
      new URLSearchParams("start=2026-08-01T00%3A00%3A00Z&end=2026-08-02T00%3A00%3A00Z&limit=999&pageSize=999")
    );
    expect(bounded).toEqual(expect.objectContaining({ ok: true, limit: 100, pageSize: 50 }));
  });

  it("builds a calendarView query with only selected metadata fields", () => {
    const query = buildTeamsCalendarViewQuery({ ...range, limit: 999, pageSize: 10 });
    expect(query.startDateTime).toBe(range.start);
    expect(query.endDateTime).toBe(range.end);
    expect(query["$top"]).toBe(10);
    expect(String(query["$select"]).split(",")).toEqual([...TEAMS_CALENDAR_SELECT_FIELDS]);
    expect(String(query["$select"])).not.toContain("body");
    expect(String(query["$select"])).not.toContain("attendees");
  });

  it("uses calendar-backed discovery and delegated /me onlineMeeting detail retrieval", async () => {
    const { graphClient, requests } = createMockGraphClient({ items: [graphTeamsCalendarEvent] });
    const service = new TeamsMeetingRetrievalService({ graphClient });

    const result = await service.retrieveMeetings({
      userId: "synthetic-user-001",
      providerAccountId: "synthetic-provider-account-001",
      retrievalMode: "live",
      ...range,
      limit: 20,
      pageSize: 5,
      correlationId: "corr-live"
    });

    expect(result.count).toBe(1);
    expect(result.meetings[0]).toEqual(
      expect.objectContaining({
        meetingId: "synthetic-online-meeting-live-001",
        meetingType: "occurrence",
        transcriptAvailability: "unknown"
      })
    );
    expect(result.meetings[0].start).toEqual({
      dateTime: "2026-08-12T09:00:00-05:00",
      timeZone: "America/Chicago",
      instant: "2026-08-12T14:00:00.000Z"
    });
    expect(requests[0]).toEqual(expect.objectContaining({ type: "paginate", path: "me/calendarView", pageLimit: 4, itemLimit: 20 }));
    expect(requests[1]).toEqual(
      expect.objectContaining({ type: "request", method: "GET", path: "me/onlineMeetings/synthetic-online-meeting-live-001" })
    );
    expect(requests.every((request) => request.method === undefined || request.method === "GET")).toBe(true);
    expect(JSON.stringify(result)).not.toContain("@odata");
    expect(JSON.stringify(result)).not.toContain("rawProviderPayload");
  });

  it("preserves a Graph local calendar wall-clock value when detail supplies the explicit instant", async () => {
    const localCalendarEvent: TeamsGraphCalendarEventInput = {
      ...graphTeamsCalendarEvent,
      start: { dateTime: "2026-08-12T09:00:00.0000000", timeZone: "America/Chicago" },
      end: { dateTime: "2026-08-12T10:00:00.0000000", timeZone: "America/Chicago" }
    };
    const { graphClient } = createMockGraphClient({ items: [localCalendarEvent] });
    const service = new TeamsMeetingRetrievalService({ graphClient });
    const result = await service.retrieveMeetings({
      userId: "synthetic-user-001",
      providerAccountId: "synthetic-provider-account-001",
      retrievalMode: "live",
      ...range,
      correlationId: "corr-local-time"
    });

    expect(result.meetings[0].start).toEqual({
      dateTime: "2026-08-12T09:00:00.0000000",
      timeZone: "America/Chicago",
      instant: "2026-08-12T14:00:00.000Z"
    });
  });

  it("resolves a meeting by the documented filtered /me onlineMeetings path when no ID is present", async () => {
    const joinOnlyEvent: TeamsGraphCalendarEventInput = {
      ...graphTeamsCalendarEvent,
      onlineMeeting: { joinUrl: "synthetic-join-reference-filtered-001" },
      onlineMeetingId: undefined
    };
    const { graphClient, requests } = createMockGraphClient({
      items: [joinOnlyEvent],
      requestData: { value: [graphOnlineMeetingDetail] }
    });
    const service = new TeamsMeetingRetrievalService({ graphClient });

    const result = await service.retrieveMeetings({
      userId: "synthetic-user-001",
      providerAccountId: "synthetic-provider-account-001",
      retrievalMode: "live",
      ...range,
      correlationId: "corr-filtered"
    });

    expect(result.count).toBe(1);
    expect(requests[1]).toEqual(
      expect.objectContaining({
        type: "request",
        method: "GET",
        path: "me/onlineMeetings",
        query: expect.objectContaining({ "$filter": "JoinWebUrl eq 'synthetic-join-reference-filtered-001'", "$select": expect.any(String) })
      })
    );
  });

  it("skips non-Teams calendar events and preserves bounded pagination metadata", async () => {
    const nonTeamsEvent: TeamsGraphCalendarEventInput = {
      ...graphTeamsCalendarEvent,
      id: "synthetic-calendar-event-non-teams-001",
      isOnlineMeeting: true,
      onlineMeetingProvider: "syntheticOtherProvider",
      onlineMeeting: { id: "synthetic-other-meeting-001" }
    };
    const { graphClient } = createMockGraphClient({ items: [nonTeamsEvent, graphTeamsCalendarEvent] });
    const service = new TeamsMeetingRetrievalService({ graphClient });
    const result = await service.retrieveMeetings({
      userId: "synthetic-user-001",
      providerAccountId: "synthetic-provider-account-001",
      retrievalMode: "live",
      ...range,
      limit: 1,
      pageSize: 1,
      correlationId: "corr-bound"
    });

    expect(result.count).toBe(1);
    expect(result.metadata.skippedNonTeamsEvents).toBe(1);
    expect(result.metadata.limit).toBe(1);
    expect(result.metadata.pageLimit).toBe(1);
  });

  it("rejects unsafe meeting IDs before constructing a Graph path", async () => {
    const unsafeEvent: TeamsGraphCalendarEventInput = {
      ...graphTeamsCalendarEvent,
      onlineMeeting: { id: "../unsafe-meeting-id" }
    };
    const { graphClient } = createMockGraphClient({ items: [unsafeEvent] });
    const service = new TeamsMeetingRetrievalService({ graphClient });

    await expect(
      service.retrieveMeetings({
        userId: "synthetic-user-001",
        providerAccountId: "synthetic-provider-account-001",
        retrievalMode: "live",
        ...range,
        correlationId: "corr-unsafe"
      })
    ).rejects.toMatchObject({ code: "teams_meeting_identifier_unsafe", statusCode: 502 });
  });

  it("maps inherited throttling and Retry-After metadata to a safe Teams error", async () => {
    const graphError = new MicrosoftGraphRateLimitError({
      message: "Microsoft Graph rate limit was reached.",
      correlationId: "corr-throttle",
      statusCode: 429,
      retry: { attempt: 2, maxRetries: 2, retryAfterMs: 1_500, nextDelayMs: 1_500 }
    });
    const { graphClient } = createMockGraphClient({ paginateError: graphError });
    const service = new TeamsMeetingRetrievalService({ graphClient });

    await expect(
      service.retrieveMeetings({
        userId: "synthetic-user-001",
        providerAccountId: "synthetic-provider-account-001",
        retrievalMode: "live",
        ...range,
        correlationId: "corr-throttle"
      })
    ).rejects.toMatchObject({
      name: "TeamsMeetingRetrievalError",
      code: "microsoft_graph_rate_limit_error",
      retryable: true,
      retry: expect.objectContaining({ retryAfterMs: 1_500 })
    } satisfies Partial<TeamsMeetingRetrievalError>);
  });

  it("enforces delegated read-only scope configuration and safe health states", () => {
    expect(validateTeamsMeetingReadOnlyScopes({ MICROSOFT_SCOPES: "User.Read OnlineMeetings.Read" })).toEqual({
      ok: true,
      meetingScopes: ["OnlineMeetings.Read"]
    });
    expect(validateTeamsMeetingReadOnlyScopes({ MICROSOFT_SCOPES: "User.Read OnlineMeetings.ReadWrite" }).ok).toBe(false);
    expect(validateTeamsMeetingReadOnlyScopes({ MICROSOFT_SCOPES: "User.Read" }).ok).toBe(false);
    expect(getTeamsMeetingRetrievalHealth({ MICROSOFT_SCOPES: "User.Read OnlineMeetings.Read" }).readOnly).toBe(true);
  });

  it("returns safe errors for missing live dependencies and invalid timestamps", async () => {
    const missingClient = new TeamsMeetingRetrievalService();
    await expect(
      missingClient.retrieveMeetings({
        userId: "synthetic-user-001",
        retrievalMode: "live",
        ...range,
        correlationId: "corr-missing-client"
      })
    ).rejects.toMatchObject({ code: "teams_meeting_graph_client_missing", statusCode: 503 });

    const { graphClient } = createMockGraphClient({
      items: [{ ...graphTeamsCalendarEvent, start: undefined, end: undefined }],
      detail: { ...graphOnlineMeetingDetail, startDateTime: "not-a-timestamp" }
    });
    const service = new TeamsMeetingRetrievalService({ graphClient });
    await expect(
      service.retrieveMeetings({
        userId: "synthetic-user-001",
        providerAccountId: "synthetic-provider-account-001",
        retrievalMode: "live",
        ...range,
        correlationId: "corr-invalid-time"
      })
    ).rejects.toMatchObject({ code: "teams_meeting_normalization_failed", statusCode: 502 });
  });
});
