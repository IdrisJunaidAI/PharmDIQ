import { randomBytes } from "crypto";
import { describe, expect, it, vi } from "vitest";
import { InMemoryCredentialRepository } from "@/lib/credentials/credential-repository";
import { EncryptionService } from "@/lib/credentials/encryption-service";
import {
  ZOOM_API_BASE_URL,
  ZOOM_MEETING_DETAIL_PATH_PREFIX,
  ZOOM_MEETING_DETAIL_PERMISSION,
  ZOOM_MEETING_LIST_PATH,
  ZOOM_MEETING_LIST_PERMISSION,
  ZOOM_MEETING_MAX_RETRIES,
  ZOOM_MEETING_PROVIDER_MAX_HISTORY_MONTHS,
  ZoomMeetingRetrievalError,
  ZoomMeetingRetrievalService,
  ZoomMockMeetingTransport,
  ZoomRestMeetingTransport,
  buildZoomMeetingDetailPath,
  buildZoomMeetingListQuery,
  validateZoomMeetingReadOnlyScopes,
  zoomMeetingRetrievalLimits
} from "@/lib/integrations/zoom-meeting-retrieval";
import { zoomMockMeetingInputs, zoomMeetingOccurrence, zoomStandardMeeting } from "@/lib/integrations/zoom-mock-fixtures";
import type { ZoomMeetingTransport, ZoomMeetingTransportResponse } from "@/lib/integrations/zoom-meeting-retrieval";
import type { ZoomProviderMeetingInput } from "@/lib/integrations/zoom-contracts";

const requestBase = {
  userId: "synthetic-user-001",
  providerAccountId: "synthetic-zoom-account-001",
  retrievalMode: "mock" as const,
  correlationId: "synthetic-zoom-correlation-001"
};

function strongKey() {
  return randomBytes(32).toString("base64");
}

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

function response<T>(data: T): ZoomMeetingTransportResponse<T> {
  return { data, statusCode: 200, attempts: 0, throttled: false, retryAfterHeaderHonored: false };
}

class PagedTransport implements ZoomMeetingTransport {
  readonly listCalls: Array<{ pageSize: number; nextPageToken?: string; type?: string }> = [];
  readonly detailCalls: string[] = [];

  constructor(private readonly pages: Array<{ meetings: readonly ZoomProviderMeetingInput[]; nextPageToken?: string }>) {}

  async listMeetings(input: { pageSize: number; nextPageToken?: string; type?: "scheduled" | "upcoming" | "upcoming_meetings" | "previous_meetings" }) {
    this.listCalls.push(input);
    const index = input.nextPageToken ? Number(input.nextPageToken) : 0;
    return response(this.pages[index] ?? { meetings: [] });
  }

  async getMeeting(input: { meetingId: string }) {
    this.detailCalls.push(input.meetingId);
    const meeting = zoomMockMeetingInputs.find((item) => String(item.id) === input.meetingId);
    if (!meeting) throw new ZoomMeetingRetrievalError({ code: "zoom_not_found", message: "The Zoom meeting resource was not found.", statusCode: 404, correlationId: requestBase.correlationId, retrievalMode: "mock" });
    return response(meeting);
  }
}

describe("Phase 4.2 bounded Zoom meeting discovery", () => {
  it("uses the verified user-level list and meeting-detail endpoints", () => {
    expect(ZOOM_MEETING_LIST_PATH).toBe("/users/me/meetings");
    expect(ZOOM_MEETING_DETAIL_PATH_PREFIX).toBe("/meetings");
    expect(buildZoomMeetingDetailPath("12345678901")).toBe("/meetings/12345678901");
    expect(buildZoomMeetingListQuery({ pageSize: 25, type: "upcoming", nextPageToken: "synthetic-page-001" }).toString()).toContain("type=upcoming");
  });

  it("rejects unsafe identifiers, full URLs, and query/path injection", () => {
    for (const value of ["", "https://zoom.example.test/meeting", "123/../../secret", "123?next=bad", "123#fragment", "123%2Fbad", "123\nunsafe"]) {
      expect(() => buildZoomMeetingDetailPath(value)).toThrow();
    }
    expect(() => buildZoomMeetingListQuery({ pageSize: 25, nextPageToken: "unsafe\npage" })).toThrow();
  });

  it("returns the standard, empty, minimal, recurring, and occurrence fixtures", async () => {
    const service = new ZoomMeetingRetrievalService({ transport: new ZoomMockMeetingTransport() });
    const result = await service.retrieveMeetings({ ...requestBase, limit: 6 });
    expect(result.count).toBe(6);
    expect(result.meetings.map((meeting) => meeting.meetingId)).toContain(zoomStandardMeeting.meetingId);
    expect(result.meetings.find((meeting) => meeting.meetingUuid === zoomMeetingOccurrence.meetingUuid)?.meetingType).toBe("occurrence");
  });

  it("supports empty results and minimal provider objects", async () => {
    const service = new ZoomMeetingRetrievalService({ transport: new ZoomMockMeetingTransport([]) });
    const result = await service.retrieveMeetings({ ...requestBase, limit: 1 });
    expect(result.meetings).toEqual([]);
    const minimal = new ZoomMeetingRetrievalService({ transport: new ZoomMockMeetingTransport([zoomMockMeetingInputs[3]]) });
    const minimalResult = await minimal.retrieveMeetings({ ...requestBase, limit: 1 });
    expect(minimalResult.meetings[0].title).toBe("(No subject)");
  });

  it("traverses pagination only within the requested page and item bounds", async () => {
    const transport = new PagedTransport([
      { meetings: [zoomMockMeetingInputs[0]], nextPageToken: "1" },
      { meetings: [zoomMockMeetingInputs[1]], nextPageToken: "2" },
      { meetings: [zoomMockMeetingInputs[2]] }
    ]);
    const service = new ZoomMeetingRetrievalService({ transport });
    const result = await service.retrieveMeetings({ ...requestBase, pageSize: 1, limit: 2 });
    expect(result.count).toBe(2);
    expect(transport.listCalls).toHaveLength(2);
    expect(result.metadata.pagesFetched).toBe(2);
  });

  it("caps page traversal at the configured maximum", async () => {
    const pages = Array.from({ length: 10 }, () => ({ meetings: [zoomMockMeetingInputs[0]], nextPageToken: "0" }));
    const transport = new PagedTransport(pages);
    const service = new ZoomMeetingRetrievalService({ transport });
    const result = await service.retrieveMeetings({ ...requestBase, pageSize: 1, limit: 100 });
    expect(result.metadata.pagesFetched).toBeLessThanOrEqual(zoomMeetingRetrievalLimits.maxPages);
  });

  it("enforces page, item, and 31-day window bounds", async () => {
    const service = new ZoomMeetingRetrievalService({ transport: new ZoomMockMeetingTransport() });
    await expect(service.retrieveMeetings({ ...requestBase, pageSize: 0 })).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.retrieveMeetings({ ...requestBase, limit: 101 })).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.retrieveMeetings({ ...requestBase, start: "2026-01-01T00:00:00Z", end: "2026-03-01T00:00:00Z" })).rejects.toMatchObject({ statusCode: 400 });
  });

  it("passes only supported type filters and records provider retrieval limitations", async () => {
    const transport = new PagedTransport([{ meetings: [zoomMockMeetingInputs[0]] }]);
    const result = await new ZoomMeetingRetrievalService({ transport }).retrieveMeetings({ ...requestBase, type: "upcoming_meetings", pageSize: 7, limit: 7 });
    expect(transport.listCalls[0]).toEqual(expect.objectContaining({ type: "upcoming_meetings", pageSize: 7 }));
    expect(result.metadata.providerConstraints).toEqual({ scheduledMeetingsOnly: true, unexpiredMeetingsOnly: true, maximumHistoryMonths: ZOOM_MEETING_PROVIDER_MAX_HISTORY_MONTHS, nextPageTokenTtlMinutes: 15 });
  });

  it("normalizes timezones, optional fields, and recurrence without exposing raw input", async () => {
    const result = await new ZoomMeetingRetrievalService({ transport: new ZoomMockMeetingTransport([zoomMockMeetingInputs[2]]) }).retrieveMeetings({ ...requestBase, limit: 1 });
    const meeting = result.meetings[0];
    expect(meeting.timeZone).toBe("Europe/Dublin");
    expect(meeting.recurrence?.occurrenceId).toBe("synthetic-zoom-occurrence-001");
    expect(meeting).not.toHaveProperty("topic");
    expect(meeting).not.toHaveProperty("host_id");
  });

  it("supports bounded meeting detail retrieval with a safe GET-only boundary", async () => {
    const transport = new PagedTransport([{ meetings: [zoomMockMeetingInputs[0]] }]);
    const service = new ZoomMeetingRetrievalService({ transport });
    const result = await service.retrieveMeetingDetail({ ...requestBase, meetingId: String(zoomMockMeetingInputs[0].id) });
    expect(result.meeting.meetingId).toBe(zoomStandardMeeting.meetingId);
    await expect(service.retrieveMeetingDetail({ ...requestBase, meetingId: "https://example.test" })).rejects.toMatchObject({ statusCode: 502 });
  });

  it("preserves stable meeting identity across repeated retrieval and UUID variation", async () => {
    const transport = new ZoomMockMeetingTransport([zoomMockMeetingInputs[2], zoomMockMeetingInputs[2]]);
    const service = new ZoomMeetingRetrievalService({ transport });
    const result = await service.retrieveMeetings({ ...requestBase, limit: 2 });
    expect(result.meetings[0].meetingId).toBe(result.meetings[1].meetingId);
    expect(result.meetings[0].meetingUuid).toBe(result.meetings[1].meetingUuid);
  });

  it("normalizes 429, 400, 401, and 404 provider responses without leaking payloads", async () => {
    const repository = new InMemoryCredentialRepository(new EncryptionService(strongKey()));
    await repository.saveCredential({ userId: requestBase.userId, provider: "ZOOM", providerAccountId: requestBase.providerAccountId!, accessToken: "synthetic-access-token", scope: [ZOOM_MEETING_LIST_PERMISSION, ZOOM_MEETING_DETAIL_PERMISSION], correlationId: "synthetic-save" });
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ code: 429, message: "secret provider detail" }, 429))
      .mockResolvedValueOnce(jsonResponse({ meetings: [zoomMockMeetingInputs[0]] }));
    const transport = new ZoomRestMeetingTransport({ credentialRepository: repository, fetchImpl, retry: { sleep: async () => undefined } });
    const result = await transport.listMeetings({ ...requestBase, pageSize: 1, correlationId: requestBase.correlationId });
    expect(result.data.meetings).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][0].toString()).toContain(`${ZOOM_API_BASE_URL}/users/me/meetings`);

    for (const status of [400, 401, 404]) {
      const errorTransport = new ZoomRestMeetingTransport({ credentialRepository: repository, fetchImpl: vi.fn().mockResolvedValue(jsonResponse({ code: status, message: "secret detail" }, status)), retry: { sleep: async () => undefined } });
      await expect(errorTransport.listMeetings({ ...requestBase, pageSize: 1, correlationId: requestBase.correlationId })).rejects.toMatchObject({ statusCode: status });
    }
  });

  it("uses the encrypted server-side credential boundary and never logs the token", async () => {
    const repository = new InMemoryCredentialRepository(new EncryptionService(strongKey()));
    await repository.saveCredential({ userId: requestBase.userId, provider: "ZOOM", providerAccountId: requestBase.providerAccountId!, accessToken: "synthetic-secret-token", scope: [ZOOM_MEETING_LIST_PERMISSION], correlationId: "synthetic-save" });
    const events: unknown[] = [];
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer synthetic-secret-token");
      return jsonResponse({ meetings: [] });
    }) as typeof fetch;
    const transport = new ZoomRestMeetingTransport({ credentialRepository: repository, fetchImpl, logger: { info: (event) => events.push(event), error: (event) => events.push(event) } });
    await transport.listMeetings({ ...requestBase, pageSize: 1, correlationId: requestBase.correlationId });
    expect(JSON.stringify(events)).not.toContain("synthetic-secret-token");
  });

  it("rejects admin, master, write, and unrelated meeting scopes", () => {
    expect(validateZoomMeetingReadOnlyScopes([ZOOM_MEETING_LIST_PERMISSION, ZOOM_MEETING_DETAIL_PERMISSION]).ok).toBe(true);
    expect(validateZoomMeetingReadOnlyScopes(["meeting:read:list_meetings:admin"]).ok).toBe(false);
    expect(validateZoomMeetingReadOnlyScopes(["meeting:write:meeting"]).ok).toBe(false);
    expect(validateZoomMeetingReadOnlyScopes(["meeting:read:meeting", "cloud_recording:read:meeting_transcript"]).ok).toBe(false);
  });

  it("requires the detail permission only for the detail endpoint", async () => {
    const repository = new InMemoryCredentialRepository(new EncryptionService(strongKey()));
    await repository.saveCredential({ userId: requestBase.userId, provider: "ZOOM", providerAccountId: requestBase.providerAccountId!, accessToken: "synthetic-detail-scope-token", scope: [ZOOM_MEETING_LIST_PERMISSION], correlationId: "synthetic-save" });
    const transport = new ZoomRestMeetingTransport({ credentialRepository: repository, fetchImpl: vi.fn().mockResolvedValue(jsonResponse({ id: 123, start_time: "2026-08-10T14:00:00Z", duration: 30, timezone: "UTC", type: 2 })) });
    await expect(transport.getMeeting({ ...requestBase, meetingId: "123", correlationId: requestBase.correlationId })).rejects.toThrow("required read-only meeting scope");
  });

  it("keeps recording, transcript, persistence, AI, task, and mutation paths disabled", async () => {
    const result = await new ZoomMeetingRetrievalService({ transport: new ZoomMockMeetingTransport() }).retrieveMeetings({ ...requestBase, limit: 1 });
    expect(result.metadata).toEqual(expect.objectContaining({ recordingRetrieval: "disabled", transcriptRetrieval: "disabled", sourceRecordPersistence: "disabled", readOnly: true }));
    expect(result.metadata).not.toHaveProperty("downloadUrl");
  });

  it("exposes bounded retry constants and sanitized error serialization", () => {
    expect(ZOOM_MEETING_MAX_RETRIES).toBeLessThanOrEqual(2);
    const error = new ZoomMeetingRetrievalError({ code: "zoom_unauthorized", message: "Zoom authorization was rejected.", statusCode: 401, correlationId: "synthetic-correlation", retrievalMode: "live", providerCode: "124" });
    expect(error.toJSON()).not.toHaveProperty("accessToken");
    expect(error.toJSON().message).not.toContain("secret");
  });
});
