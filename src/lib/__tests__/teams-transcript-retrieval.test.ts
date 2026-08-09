import { describe, expect, it, vi } from "vitest";
import {
  MicrosoftGraphRateLimitError,
  MicrosoftGraphRequestError,
  type MicrosoftGraphPaginationResult
} from "@/lib/integrations/microsoft-graph-client";
import {
  TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT,
  TEAMS_TRANSCRIPT_UNATTRIBUTED_FORMAT,
  TeamsTranscriptRetrievalService,
  buildTeamsTranscriptContentPath,
  buildTeamsTranscriptMetadataPath,
  getTeamsTranscriptRetrievalHealth,
  isTeamsTranscriptDelegatedPath,
  validateTeamsTranscriptReadOnlyScopes
} from "@/lib/integrations/teams-transcript-retrieval";
import type { TeamsTranscriptGraphClient } from "@/lib/integrations/teams-transcript-retrieval";
import {
  TEAMS_MAX_TRANSCRIPT_BYTES,
  TEAMS_MAX_TRANSCRIPT_SEGMENTS,
  buildTeamsTranscriptSourceRecordIdentity
} from "@/lib/integrations/teams-contracts";
import { teamsMockFixtureSet } from "@/lib/integrations/teams-mock-fixtures";

const meetingId = teamsMockFixtureSet.meetings.withTranscript.meetingId;
const attributedTranscriptId = teamsMockFixtureSet.transcriptMetadata.withSpeakerAttribution.transcriptId;
const unattributedMeetingId = teamsMockFixtureSet.meetings.recurringOccurrence.meetingId;
const unattributedTranscriptId = teamsMockFixtureSet.transcriptMetadata.withoutSpeakerAttribution.transcriptId;

function baseMetadataRequest(overrides: Record<string, unknown> = {}) {
  return {
    userId: "synthetic-user-001",
    providerAccountId: "synthetic-provider-account-001",
    meetingId,
    retrievalMode: "mock" as const,
    correlationId: "corr-transcript",
    ...overrides
  };
}

function fakeGraphClient(overrides: Record<string, unknown> = {}) {
  return {
    paginate: vi.fn(async () => ({ items: [], pagesFetched: 1, itemCount: 0, correlationId: "corr-transcript" })) as unknown as (
      request: Record<string, unknown>
    ) => Promise<MicrosoftGraphPaginationResult<unknown>>,
    request: vi.fn(async () => ({ data: { body: "" }, statusCode: 200, correlationId: "corr-transcript" })),
    ...overrides
  } as unknown as TeamsTranscriptGraphClient & {
    paginate: ReturnType<typeof vi.fn>;
    request: ReturnType<typeof vi.fn>;
  };
}

describe("Teams transcript retrieval", () => {
  it("retrieves mock transcript metadata without calling Graph", async () => {
    const graph = fakeGraphClient();
    const service = new TeamsTranscriptRetrievalService({ graphClient: graph });
    const result = await service.retrieveTranscriptMetadata(baseMetadataRequest());

    expect(result.count).toBe(1);
    expect(result.transcripts[0].metadata.transcriptId).toBe(attributedTranscriptId);
    expect(graph.paginate).not.toHaveBeenCalled();
    expect(graph.request).not.toHaveBeenCalled();
  });

  it("retrieves mock attributed transcript content and exact normalized bytes", async () => {
    const service = new TeamsTranscriptRetrievalService();
    const result = await service.retrieveTranscriptContent({
      ...baseMetadataRequest(),
      transcriptId: attributedTranscriptId,
      format: TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT
    });

    expect(result.evidence.segments[0]).toMatchObject({ speaker: "Speaker A" });
    expect(result.evidence.metadata.speakerAttribution).toBe("available");
    expect(result.evidence.redactionApplied).toBe(true);
    expect(result.evidence.contentBytes).toBe(
      new TextEncoder().encode(result.evidence.segments.map((segment) => segment.text).join("\n")).byteLength
    );
    expect(result.identity).toEqual(buildTeamsTranscriptSourceRecordIdentity(meetingId, attributedTranscriptId));
  });

  it("retrieves mock unattributed content without assuming a speaker", async () => {
    const service = new TeamsTranscriptRetrievalService();
    const result = await service.retrieveTranscriptContent({
      ...baseMetadataRequest({ meetingId: unattributedMeetingId }),
      transcriptId: unattributedTranscriptId,
      format: TEAMS_TRANSCRIPT_UNATTRIBUTED_FORMAT
    });

    expect(result.evidence.segments[0].speaker).toBeUndefined();
    expect(result.evidence.metadata.speakerAttribution).toBe("unavailable");
    expect(result.metadata.attributionFallback).toBe(false);
  });

  it("supports empty unavailable metadata without content retrieval", async () => {
    const service = new TeamsTranscriptRetrievalService();
    const result = await service.retrieveTranscriptMetadata(
      baseMetadataRequest({ meetingId: teamsMockFixtureSet.meetings.withoutTranscript.meetingId })
    );

    expect(result.count).toBe(1);
    expect(result.transcripts[0].metadata.availability).toBe("unavailable");
    await expect(
      service.retrieveTranscriptContent({
        ...baseMetadataRequest({ meetingId: teamsMockFixtureSet.meetings.withoutTranscript.meetingId }),
        transcriptId: teamsMockFixtureSet.transcriptMetadata.unavailable.transcriptId
      })
    ).rejects.toMatchObject({ code: "teams_transcript_unavailable" });
  });

  it("enforces transcript count and page-size bounds", async () => {
    const service = new TeamsTranscriptRetrievalService();
    await expect(service.retrieveTranscriptMetadata(baseMetadataRequest({ limit: 11 }))).rejects.toMatchObject({
      code: "teams_transcript_limit_invalid"
    });
    await expect(service.retrieveTranscriptMetadata(baseMetadataRequest({ pageSize: 51 }))).rejects.toMatchObject({
      code: "teams_transcript_page_size_invalid"
    });
  });

  it("bounds live metadata pagination and selects only metadata fields", async () => {
    const graph = fakeGraphClient({
      paginate: vi.fn(async (request: Record<string, unknown>) => {
        expect(request.path).toBe(`me/onlineMeetings/${meetingId}/transcripts`);
        expect(request.pageLimit).toBe(2);
        expect(request.itemLimit).toBe(4);
        expect((request.query as Record<string, string>)["$select"]).not.toContain("transcriptContentUrl");
        return {
          items: [
            {
              id: attributedTranscriptId,
              meetingId,
              createdDateTime: "2026-08-03T10:05:00Z",
              expirationDateTime: "2026-10-02T10:05:00Z"
            }
          ],
          pagesFetched: 1,
          itemCount: 1,
          correlationId: "corr-live"
        };
      })
    });
    const service = new TeamsTranscriptRetrievalService({ graphClient: graph });
    const result = await service.retrieveTranscriptMetadata(
      baseMetadataRequest({ retrievalMode: "live", limit: 4, pageSize: 2, correlationId: "corr-live" })
    );

    expect(result.count).toBe(1);
    expect(result.metadata.ownerScoped).toBe(true);
  });

  it("uses only delegated /me transcript paths and rejects unsafe identifiers", () => {
    expect(buildTeamsTranscriptMetadataPath(meetingId)).toBe(`me/onlineMeetings/${meetingId}/transcripts`);
    expect(buildTeamsTranscriptContentPath(meetingId, attributedTranscriptId)).toBe(
      `me/onlineMeetings/${meetingId}/transcripts/${attributedTranscriptId}/content`
    );
    expect(buildTeamsTranscriptMetadataPath("../users/user-1")).toBeUndefined();
    expect(buildTeamsTranscriptContentPath("meeting/../../users/user-1", "transcript-1")).toBeUndefined();
    expect(buildTeamsTranscriptMetadataPath("users/user-1/onlineMeetings/meeting-1")).toBeUndefined();
    expect(isTeamsTranscriptDelegatedPath(`me/onlineMeetings/${meetingId}/transcripts`)).toBe(true);
    expect(isTeamsTranscriptDelegatedPath(`users/user-1/onlineMeetings/${meetingId}/transcripts`)).toBe(false);
  });

  it("retrieves content with format negotiation and a byte boundary", async () => {
    const graph = fakeGraphClient({
      request: vi.fn(async (request: Record<string, unknown>) => {
        expect(request.method).toBe("GET");
        expect(request.path).toContain("/content");
        expect(request.accept).toBe(TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT);
        expect(request.responseType).toBe("text");
        expect(request.maxResponseBytes).toBe(TEAMS_MAX_TRANSCRIPT_BYTES);
        return {
          data: "00:00:00.000 --> 00:00:01.000\n<v Synthetic Speaker>Synthetic text.</v>\n",
          statusCode: 200,
          contentType: TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT,
          contentBytes: 76,
          correlationId: "corr-live-content"
        };
      })
    });
    const service = new TeamsTranscriptRetrievalService({ graphClient: graph });
    const result = await service.retrieveTranscriptContent(
      { ...baseMetadataRequest({ retrievalMode: "live", correlationId: "corr-live-content", metadata: undefined }), transcriptId: attributedTranscriptId }
    );
    expect(result.evidence.segments[0].speaker).toBe("Synthetic Speaker");
    expect(result.metadata.resolvedFormat).toBe(TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT);
  });

  it("rejects content above the explicit byte limit", async () => {
    const service = new TeamsTranscriptRetrievalService({
      mockContent: {
        [`${meetingId}:${attributedTranscriptId}`]: { body: "x".repeat(100), contentType: TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT }
      }
    });
    await expect(
      service.retrieveTranscriptContent({ ...baseMetadataRequest(), transcriptId: attributedTranscriptId, maxBytes: 10 })
    ).rejects.toMatchObject({ code: "teams_transcript_byte_limit_exceeded", statusCode: 413 });
  });

  it("rejects content above the explicit segment limit", async () => {
    const body = Array.from({ length: 4 }, (_, index) => `00:00:0${index}.000 --> 00:00:0${index + 1}.000\nSegment ${index}\n`).join("\n");
    const service = new TeamsTranscriptRetrievalService({
      mockContent: { [`${meetingId}:${attributedTranscriptId}`]: { body, contentType: TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT } }
    });
    await expect(
      service.retrieveTranscriptContent({ ...baseMetadataRequest(), transcriptId: attributedTranscriptId, maxSegments: 2 })
    ).rejects.toMatchObject({ code: "teams_transcript_segment_limit_exceeded" });
    expect(TEAMS_MAX_TRANSCRIPT_SEGMENTS).toBeGreaterThan(2);
  });

  it("falls back to unattributed content when tenant attribution policy forbids VTT", async () => {
    const requests: string[] = [];
    const graph = fakeGraphClient({
      request: vi.fn(async (request: Record<string, unknown>) => {
        requests.push(String(request.accept));
        if (request.accept === TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT) {
          throw new MicrosoftGraphRequestError({
            name: "SpeakerAttributionNotAllowed",
            message: "Speaker attribution is disabled by tenant policy.",
            correlationId: "corr-policy",
            statusCode: 403
          });
        }
        return {
          data: "00:00:00.000 --> 00:00:01.000\n\nUnattributed content.\n",
          statusCode: 200,
          contentType: TEAMS_TRANSCRIPT_UNATTRIBUTED_FORMAT,
          correlationId: "corr-policy"
        };
      })
    });
    const service = new TeamsTranscriptRetrievalService({ graphClient: graph });
    const result = await service.retrieveTranscriptContent(
      { ...baseMetadataRequest({ retrievalMode: "live", correlationId: "corr-policy" }), transcriptId: attributedTranscriptId }
    );
    expect(requests).toEqual([TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT, TEAMS_TRANSCRIPT_UNATTRIBUTED_FORMAT]);
    expect(result.metadata.attributionFallback).toBe(true);
    expect(result.evidence.metadata.speakerAttribution).toBe("unavailable");
  });

  it("normalizes tenant policy disabled errors without raw provider payloads", async () => {
    const graph = fakeGraphClient({
      paginate: vi.fn(async () => {
        throw new MicrosoftGraphRequestError({
          name: "GraphAccessToTranscriptsDisabled",
          message: "Graph transcript API access is disabled by tenant policy.",
          correlationId: "corr-tenant-policy",
          statusCode: 403
        });
      })
    });
    const service = new TeamsTranscriptRetrievalService({ graphClient: graph });
    await expect(
      service.retrieveTranscriptMetadata(baseMetadataRequest({ retrievalMode: "live", correlationId: "corr-tenant-policy" }))
    ).rejects.toMatchObject({ code: "teams_transcript_tenant_policy_disabled", statusCode: 403 });
    try {
      await service.retrieveTranscriptMetadata(baseMetadataRequest({ retrievalMode: "live", correlationId: "corr-tenant-policy-2" }));
    } catch (error) {
      expect(JSON.stringify(error)).not.toContain("Graph transcript API access is disabled");
    }
  });

  it("normalizes expired, unavailable, forbidden, throttled, and not-found states", async () => {
    const cases = [
      { error: new MicrosoftGraphRequestError({ message: "not found", correlationId: "c", statusCode: 404 }), code: "teams_transcript_expired_or_ineligible" },
      { error: new MicrosoftGraphRequestError({ message: "forbidden", correlationId: "c", statusCode: 403 }), code: "teams_transcript_forbidden" },
      { error: new MicrosoftGraphRateLimitError({ message: "throttled", correlationId: "c", statusCode: 429 }), code: "teams_transcript_rate_limited" }
    ];
    for (const entry of cases) {
      const graph = fakeGraphClient({ paginate: vi.fn(async () => { throw entry.error; }) });
      const service = new TeamsTranscriptRetrievalService({ graphClient: graph });
      await expect(service.retrieveTranscriptMetadata(baseMetadataRequest({ retrievalMode: "live" }))).rejects.toMatchObject({ code: entry.code });
    }
  });

  it("rejects malformed identifiers and does not create persistence or task side effects", async () => {
    const graph = fakeGraphClient();
    const service = new TeamsTranscriptRetrievalService({ graphClient: graph });
    await expect(
      service.retrieveTranscriptContent({ ...baseMetadataRequest({ meetingId: "../meeting" }), transcriptId: "transcript-1" })
    ).rejects.toMatchObject({ code: "teams_transcript_identifier_invalid" });
    expect(graph.paginate).not.toHaveBeenCalled();
    expect(graph.request).not.toHaveBeenCalled();
  });

  it("enforces the delegated transcript permission boundary and health states", () => {
    expect(validateTeamsTranscriptReadOnlyScopes({ MICROSOFT_SCOPES: "User.Read OnlineMeetingTranscript.Read.All" })).toEqual({
      ok: true,
      transcriptScopes: ["OnlineMeetingTranscript.Read.All"]
    });
    expect(validateTeamsTranscriptReadOnlyScopes({ MICROSOFT_SCOPES: "OnlineMeetingTranscript.Read.Chat" }).ok).toBe(false);
    expect(validateTeamsTranscriptReadOnlyScopes({ MICROSOFT_SCOPES: "OnlineMeetingTranscript.Read.All OnlineMeetingTranscript.ReadWrite.All" }).ok).toBe(false);
    const health = getTeamsTranscriptRetrievalHealth({ MICROSOFT_SCOPES: "User.Read OnlineMeetingTranscript.Read.All" });
    expect(health.tenantTranscriptPolicy.status).toBe("unvalidated");
    expect(health.readOnly).toBe(true);
    expect(health.onlineMeetingTranscriptReadScope.status).toBe("configured");
  });

  it("preserves deterministic transcript identity and no raw payload in normalized evidence", () => {
    const identity = buildTeamsTranscriptSourceRecordIdentity(meetingId, attributedTranscriptId);
    expect(identity.externalId).toBe(`${meetingId}:${attributedTranscriptId}`);
    expect(JSON.stringify(teamsMockFixtureSet.transcriptEvidence.withSpeakerAttribution)).not.toContain("@odata");
    expect(JSON.stringify(teamsMockFixtureSet.transcriptEvidence.withSpeakerAttribution)).not.toContain("Bearer");
  });
});
