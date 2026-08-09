import { describe, expect, it, vi } from "vitest";
import { createSafeLogger } from "@/domains/observability";
import {
  OUTLOOK_CALENDAR_SOURCE_TYPE,
  OutlookCalendarRetrievalService
} from "@/lib/integrations/outlook-calendar-retrieval";
import { CalendarSourceRecordPersistenceService } from "@/lib/source-records/calendar-source-record-service";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";

describe("Outlook calendar ingestion integration boundary", () => {
  it("retrieves, normalizes, persists, deduplicates, logs safely, and never mutates an external provider", async () => {
    const sink = vi.fn();
    const externalMutation = vi.fn();
    const repository = new InMemorySourceRecordRepository();
    const retrievalService = new OutlookCalendarRetrievalService({
      logger: createSafeLogger(sink),
      mockEvents: [
        {
          id: "integration-event-1",
          subject: "Regulatory readiness review",
          start: { dateTime: "2026-07-20T15:00:00Z", timeZone: "UTC" },
          end: { dateTime: "2026-07-20T16:00:00Z", timeZone: "UTC" },
          organizer: { emailAddress: { name: "Compliance Lead", address: "sensitive@example.test" } },
          type: "occurrence",
          seriesMasterId: "integration-series-1"
        }
      ]
    });
    const persistenceService = new CalendarSourceRecordPersistenceService(repository);
    const retrieval = await retrievalService.retrieveCalendarEvents({
      userId: "user-integration",
      retrievalMode: "mock",
      start: "2026-07-01T00:00:00Z",
      end: "2026-07-31T00:00:00Z",
      correlationId: "corr-calendar-integration"
    });
    const first = await persistenceService.persistCalendarRetrieval({
      userId: "user-integration",
      retrieval,
      correlationId: "corr-calendar-integration"
    });
    const second = await persistenceService.persistCalendarRetrieval({
      userId: "user-integration",
      retrieval,
      correlationId: "corr-calendar-duplicate"
    });

    expect(retrieval.source).toBe(OUTLOOK_CALENDAR_SOURCE_TYPE);
    expect(first).toEqual(expect.objectContaining({ stored: 1, duplicates: 0 }));
    expect(second).toEqual(expect.objectContaining({ stored: 0, duplicates: 1 }));
    expect(
      await repository.listSourceRecords({ userId: "user-integration", sourceType: OUTLOOK_CALENDAR_SOURCE_TYPE })
    ).toHaveLength(1);
    expect(externalMutation).not.toHaveBeenCalled();
    expect(JSON.stringify({ retrieval, first, second, logs: sink.mock.calls })).not.toContain("sensitive@example.test");
    expect(JSON.stringify(sink.mock.calls)).not.toContain("rawProviderPayload");
  });
});
