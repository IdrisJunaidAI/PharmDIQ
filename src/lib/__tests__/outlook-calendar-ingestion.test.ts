import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/integrations/microsoft/outlook/calendar/events/route";
import type { MicrosoftGraphPaginationResult } from "@/lib/integrations/microsoft-graph-client";
import { MicrosoftGraphRateLimitError } from "@/lib/integrations/microsoft-graph-client";
import {
  buildCalendarOccurrenceKey,
  buildOutlookCalendarViewQuery,
  createOutlookCalendarRetrievalServiceFromEnv,
  getOutlookCalendarRetrievalHealth,
  normalizeOutlookCalendarEvent,
  OUTLOOK_CALENDAR_MAX_WINDOW_DAYS,
  OUTLOOK_CALENDAR_SELECT_FIELDS,
  OUTLOOK_CALENDAR_SOURCE_TYPE,
  OutlookCalendarRetrievalService,
  validateOutlookCalendarReadOnlyScopes,
  validateOutlookCalendarRetrievalQuery
} from "@/lib/integrations/outlook-calendar-retrieval";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";
import { CalendarSourceRecordPersistenceService } from "@/lib/source-records/calendar-source-record-service";
import { integrations } from "@/lib/sample-data";

const range = {
  start: "2026-07-01T00:00:00.000Z",
  end: "2026-07-31T00:00:00.000Z"
};

const graphEvent = {
  id: "event-1",
  subject: "Executive portfolio review",
  start: { dateTime: "2026-07-15T09:00:00-05:00", timeZone: "America/Chicago" },
  end: { dateTime: "2026-07-15T10:00:00-05:00", timeZone: "America/Chicago" },
  isAllDay: false,
  organizer: { emailAddress: { name: "Operations Lead", address: "private@example.test" } },
  location: { displayName: "Conference room A" },
  webLink: "https://outlook.office.com/calendar/item/event-1",
  type: "occurrence",
  seriesMasterId: "series-1",
  lastModifiedDateTime: "2026-07-10T12:00:00.000Z",
  calendarId: "primary"
};

describe("Outlook calendar normalization and validation", () => {
  it("normalizes only safe calendar preview fields and preserves timezone context", () => {
    const normalized = normalizeOutlookCalendarEvent(graphEvent, "primary", new Date("2026-07-10T13:00:00Z"));
    const serialized = JSON.stringify(normalized);

    expect(normalized).toEqual(
      expect.objectContaining({
        eventId: "event-1",
        occurrenceId: "event-1",
        calendarId: "primary",
        subject: "Executive portfolio review",
        eventType: "occurrence",
        seriesMasterId: "series-1",
        sourceType: OUTLOOK_CALENDAR_SOURCE_TYPE,
        isAllDay: false
      })
    );
    expect(normalized.start).toEqual({
      dateTime: "2026-07-15T09:00:00-05:00",
      timeZone: "America/Chicago",
      instant: "2026-07-15T14:00:00.000Z"
    });
    expect(normalized.organizerName).toBe("Operations Lead");
    expect(serialized).not.toContain("private@example.test");
    expect(serialized).not.toContain("attendees");
    expect(serialized).not.toContain("body");
    expect(serialized).not.toContain("attachments");
  });

  it("handles all-day events and missing optional fields", () => {
    const normalized = normalizeOutlookCalendarEvent({
      id: "all-day-1",
      start: { dateTime: "2026-07-20T00:00:00", timeZone: "UTC" },
      end: { dateTime: "2026-07-21T00:00:00", timeZone: "UTC" },
      isAllDay: true
    });

    expect(normalized.subject).toBe("(No subject)");
    expect(normalized.isAllDay).toBe(true);
    expect(normalized.start.instant).toBe("2026-07-20T00:00:00.000Z");
    expect(normalized.organizerName).toBeUndefined();
    expect(normalized.location).toBeUndefined();
  });

  it("uses calendar, event occurrence, and start identity for recurring events", () => {
    expect(buildCalendarOccurrenceKey({ calendarId: "primary", eventId: "occurrence-1", startDateTime: "2026-07-15T09:00:00-05:00" }))
      .toBe("primary::occurrence-1::2026-07-15T09:00:00-05:00");
    expect(normalizeOutlookCalendarEvent(graphEvent).occurrenceKey).toContain("primary::event-1::");
  });

  it("requires explicit valid ranges and enforces the maximum window", () => {
    expect(validateOutlookCalendarRetrievalQuery(new URLSearchParams())).toEqual(
      expect.objectContaining({ ok: false, code: "invalid_outlook_calendar_query" })
    );
    expect(validateOutlookCalendarRetrievalQuery(new URLSearchParams("start=2026-07-01&end=2026-07-02"))).toEqual(
      expect.objectContaining({ ok: false })
    );
    expect(
      validateOutlookCalendarRetrievalQuery(
        new URLSearchParams("start=2026-07-02T00%3A00%3A00Z&end=2026-07-01T00%3A00%3A00Z")
      )
    ).toEqual(expect.objectContaining({ ok: false }));
    expect(
      validateOutlookCalendarRetrievalQuery(
        new URLSearchParams("start=2026-07-01T00%3A00%3A00Z&end=2026-09-01T00%3A00%3A00Z")
      )
    ).toEqual(expect.objectContaining({ ok: false, message: expect.stringContaining(String(OUTLOOK_CALENDAR_MAX_WINDOW_DAYS)) }));
  });

  it("builds a bounded calendarView query with metadata-only fields", () => {
    const query = buildOutlookCalendarViewQuery({ ...range, limit: 1000, pageSize: 10 });
    expect(query.startDateTime).toBe(range.start);
    expect(query.endDateTime).toBe(range.end);
    expect(query["$top"]).toBe(10);
    expect(String(query["$select"]).split(",")).toEqual([...OUTLOOK_CALENDAR_SELECT_FIELDS]);
    expect(String(query["$select"])).not.toContain("attendees");
    expect(String(query["$select"])).not.toContain("body");
  });
});

describe("Outlook calendar retrieval service", () => {
  it("retrieves a bounded mock calendar without credentials or external calls", async () => {
    const graphClient = { paginate: vi.fn() };
    const service = new OutlookCalendarRetrievalService({ graphClient, mockEvents: [graphEvent] });
    const result = await service.retrieveCalendarEvents({
      userId: "user-1",
      retrievalMode: "mock",
      ...range,
      correlationId: "corr-mock"
    });

    expect(result.count).toBe(1);
    expect(result.metadata.liveCalendarAccess).toBe("disabled");
    expect(result.metadata.readOnly).toBe(true);
    expect(graphClient.paginate).not.toHaveBeenCalled();
  });

  it("returns an empty result when the bounded mock window has no events", async () => {
    const service = new OutlookCalendarRetrievalService({ mockEvents: [graphEvent] });
    const result = await service.retrieveCalendarEvents({
      userId: "user-1",
      retrievalMode: "mock",
      start: "2026-08-01T00:00:00Z",
      end: "2026-08-02T00:00:00Z",
      correlationId: "corr-empty"
    });
    expect(result.events).toEqual([]);
  });

  it("uses GET-only Graph pagination with calendarView and safe page bounds", async () => {
    const requests: Array<Record<string, unknown>> = [];
    const graphClient = {
      async paginate<TItem>(request: Record<string, unknown>): Promise<MicrosoftGraphPaginationResult<TItem>> {
        requests.push(request);
        return { items: [graphEvent as TItem], pagesFetched: 1, itemCount: 1, correlationId: "corr-live" };
      }
    };
    const service = new OutlookCalendarRetrievalService({ graphClient });
    const result = await service.retrieveCalendarEvents({
      userId: "user-1",
      providerAccountId: "provider-account-1",
      retrievalMode: "live",
      ...range,
      limit: 20,
      pageSize: 5,
      correlationId: "corr-live"
    });

    expect(requests[0]).toEqual(
      expect.objectContaining({ path: "me/calendarView", pageLimit: 4, itemLimit: 20, correlationId: "corr-live" })
    );
    expect(JSON.stringify(requests[0])).not.toContain("POST");
    expect(result.metadata.liveCalendarAccess).toBe("attempted");
  });

  it("returns safe provider-account and throttling errors", async () => {
    const missingAccountService = new OutlookCalendarRetrievalService({ graphClient: { paginate: vi.fn() } });
    await expect(
      missingAccountService.retrieveCalendarEvents({
        userId: "user-1",
        retrievalMode: "live",
        ...range,
        correlationId: "corr-account"
      })
    ).rejects.toMatchObject({ code: "outlook_calendar_provider_account_missing", statusCode: 400 });

    const throttledService = new OutlookCalendarRetrievalService({
      graphClient: {
        paginate: vi.fn(async () => {
          throw new MicrosoftGraphRateLimitError({
            message: "Microsoft Graph rate limit was reached.",
            correlationId: "corr-rate",
            statusCode: 429
          });
        })
      }
    });
    await expect(
      throttledService.retrieveCalendarEvents({
        userId: "user-1",
        providerAccountId: "provider-account-1",
        retrievalMode: "live",
        ...range,
        correlationId: "corr-rate"
      })
    ).rejects.toMatchObject({ code: "microsoft_graph_rate_limit_error", statusCode: 429, retryable: true });
  });
});

describe("Calendar Source Record persistence", () => {
  it("persists immutable calendar evidence and detects duplicate occurrences idempotently", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new CalendarSourceRecordPersistenceService(repository);
    const event = normalizeOutlookCalendarEvent(graphEvent, "primary", new Date("2026-07-10T13:00:00Z"));

    const stored = await service.persistCalendarEvent({ userId: "user-1", event, correlationId: "corr-store" });
    const duplicate = await service.persistCalendarEvent({ userId: "user-1", event, correlationId: "corr-duplicate" });
    const records = await repository.listSourceRecords({ userId: "user-1", sourceType: OUTLOOK_CALENDAR_SOURCE_TYPE });

    expect(stored.status).toBe("Stored");
    expect(stored.sourceRecord).toEqual(
      expect.objectContaining({
        provider: "MICROSOFT_GRAPH",
        sourceType: OUTLOOK_CALENDAR_SOURCE_TYPE,
        externalId: event.occurrenceKey,
        conversationId: "series-1",
        bodyPreview: undefined,
        participants: []
      })
    );
    expect(duplicate.status).toBe("Duplicate");
    expect(records).toHaveLength(1);
    expect(JSON.stringify(records)).not.toContain("private@example.test");
    expect(JSON.stringify(records)).not.toContain("accessToken");
  });

  it("persists one canonical occurrence under concurrent same-user ingestion", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new CalendarSourceRecordPersistenceService(repository);
    const event = normalizeOutlookCalendarEvent(graphEvent, "primary", new Date("2026-07-10T13:00:00Z"));

    const results = await Promise.all([
      service.persistCalendarEvent({ userId: "user-1", event, correlationId: "corr-a" }),
      service.persistCalendarEvent({ userId: "user-1", event, correlationId: "corr-b" })
    ]);
    const records = await repository.listSourceRecords({
      userId: "user-1",
      sourceType: OUTLOOK_CALENDAR_SOURCE_TYPE
    });

    expect(results.map((result) => result.status).sort()).toEqual(["Duplicate", "Stored"]);
    expect(records).toHaveLength(1);
    expect(results.find((result) => result.status === "Duplicate")?.duplicateOf?.userId).toBe("user-1");
  });

  it("isolates identical calendar occurrence identities for different users", async () => {
    const repository = new InMemorySourceRecordRepository();
    const service = new CalendarSourceRecordPersistenceService(repository);
    const event = normalizeOutlookCalendarEvent(graphEvent, "primary", new Date("2026-07-10T13:00:00Z"));

    const [userA, userB] = await Promise.all([
      service.persistCalendarEvent({ userId: "user-a", event, correlationId: "corr-a" }),
      service.persistCalendarEvent({ userId: "user-b", event, correlationId: "corr-b" })
    ]);

    expect(userA.status).toBe("Stored");
    expect(userB.status).toBe("Stored");
    expect(userA.sourceRecord?.externalId).toBe(userB.sourceRecord?.externalId);
    expect(userA.sourceRecord?.id).not.toBe(userB.sourceRecord?.id);
    await expect(repository.listSourceRecords({ userId: "user-a" })).resolves.toHaveLength(1);
    await expect(repository.listSourceRecords({ userId: "user-b" })).resolves.toHaveLength(1);
  });
});

describe("Calendar health and API", () => {
  afterEach(() => {
    delete process.env.OUTLOOK_CALENDAR_RETRIEVAL_MODE;
  });

  it("reports mock-only readiness and rejects calendar write scope", () => {
    const healthy = getOutlookCalendarRetrievalHealth({
      OUTLOOK_CALENDAR_RETRIEVAL_MODE: "mock",
      MICROSOFT_SCOPES: "openid User.Read Calendars.Read"
    });
    const unsafe = getOutlookCalendarRetrievalHealth({
      OUTLOOK_CALENDAR_RETRIEVAL_MODE: "live",
      MICROSOFT_SCOPES: "Calendars.Read Calendars.ReadWrite",
      MICROSOFT_GRAPH_PROVIDER_ACCOUNT_ID: "account-1"
    });

    expect(healthy.calendarRetrievalMode.status).toBe("mocked");
    expect(healthy.liveCalendarAccess.status).toBe("placeholder");
    expect(healthy.calendarLiveValidation.status).toBe("placeholder");
    expect(unsafe.calendarReadScope.status).toBe("missing");
    expect(unsafe.liveCalendarAccess.status).toBe("unavailable");
    expect(validateOutlookCalendarReadOnlyScopes({ MICROSOFT_SCOPES: "Calendars.Read" })).toEqual({
      ok: true,
      calendarScopes: ["Calendars.Read"]
    });
    expect(
      validateOutlookCalendarReadOnlyScopes({ MICROSOFT_SCOPES: "Calendars.Read Calendars.ReadWrite" }).ok
    ).toBe(false);
    expect(() =>
      createOutlookCalendarRetrievalServiceFromEnv(
        {
          OUTLOOK_CALENDAR_RETRIEVAL_MODE: "live",
          MICROSOFT_SCOPES: "Calendars.Read Calendars.ReadWrite"
        },
        undefined,
        "corr-scope"
      )
    ).toThrow(expect.objectContaining({ code: "outlook_calendar_scope_invalid", correlationId: "corr-scope" }));
  });

  it("represents Outlook calendar capability accurately in the integration UI data", () => {
    const outlook = integrations.find((integration) => integration.id === "outlook");
    expect(outlook?.leastPrivilegeScopes).toContain("Calendars.Read");
    expect(outlook?.leastPrivilegeScopes).not.toContain("Calendars.ReadWrite");
    expect(outlook?.purpose).toContain("Read-only");
    expect(outlook?.purpose).toContain("mock validated");
    expect(outlook?.purpose).toContain("no event writes");
    expect(outlook?.purpose).toContain("no automatic task creation");
    expect(outlook?.nextStep).toContain("Live tenant validation");
  });

  it("returns safe normalized mock previews and does not persist by default", async () => {
    process.env.OUTLOOK_CALENDAR_RETRIEVAL_MODE = "mock";
    const response = await GET(
      new NextRequest(
        "http://localhost/api/integrations/microsoft/outlook/calendar/events?start=2026-07-01T00%3A00%3A00Z&end=2026-07-31T00%3A00%3A00Z",
        { headers: { "x-correlation-id": "corr-api" } }
      )
    );
    const body = await response.json();
    const serialized = JSON.stringify(body);

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        success: true,
        source: OUTLOOK_CALENDAR_SOURCE_TYPE,
        events: expect.any(Array),
        persistence: expect.objectContaining({ status: "not_requested" }),
        metadata: expect.objectContaining({ readOnly: true, liveCalendarAccess: "disabled" })
      })
    );
    expect(serialized).not.toContain("accessToken");
    expect(serialized).not.toContain("refreshToken");
    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("attendees");
  });

  it("returns safe API validation errors for missing and oversized windows", async () => {
    process.env.OUTLOOK_CALENDAR_RETRIEVAL_MODE = "mock";
    const missing = await GET(new NextRequest("http://localhost/api/integrations/microsoft/outlook/calendar/events"));
    const oversized = await GET(
      new NextRequest(
        "http://localhost/api/integrations/microsoft/outlook/calendar/events?start=2026-07-01T00%3A00%3A00Z&end=2026-09-01T00%3A00%3A00Z"
      )
    );
    expect(missing.status).toBe(400);
    expect(oversized.status).toBe(400);
    expect(await missing.json()).toEqual(
      expect.objectContaining({ success: false, error: expect.objectContaining({ code: "invalid_outlook_calendar_query" }) })
    );
  });
});
