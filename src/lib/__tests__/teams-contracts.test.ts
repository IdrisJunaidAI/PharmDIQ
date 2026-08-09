import { describe, expect, it } from "vitest";
import {
  buildTeamsMeetingSourceRecordIdentity,
  buildTeamsTranscriptSourceRecordIdentity,
  normalizeTeamsMeeting,
  normalizeTeamsTranscriptMetadata,
  normalizeTeamsTranscriptEvidence,
  parseTeamsMeetingContract,
  parseTeamsTranscriptEvidence,
  parseTeamsTranscriptMetadata,
  TEAMS_MAX_PAGE_SIZE,
  TEAMS_MAX_PAGES,
  TEAMS_MAX_TRANSCRIPT_BYTES,
  TEAMS_MAX_TRANSCRIPT_SEGMENTS,
  TEAMS_MAX_WINDOW_DAYS,
  TeamsContractValidationError,
  TEAMS_MEETING_SOURCE_TYPE,
  TEAMS_PROVIDER,
  TEAMS_TRANSCRIPT_SOURCE_TYPE
} from "@/domains/integrations";
import {
  teamsAttributedTranscriptEvidence,
  teamsEmptyUnavailableTranscriptEvidence,
  teamsLongTranscriptEvidence,
  teamsMeetingWithAllOptionalFields,
  teamsMeetingWithTranscript,
  teamsMinimalMeeting,
  teamsMockFixtureSet,
  teamsRecurringOccurrenceMeeting,
  teamsStandardMeeting,
  teamsTranscriptWithSpeakerAttribution,
  teamsTranscriptWithoutSpeakerAttribution,
  teamsUnavailableTranscript,
  teamsUnattributedTranscriptEvidence
} from "@/lib/integrations/teams-mock-fixtures";

describe("Phase 3.1 Teams contracts and mock fixtures", () => {
  it("validates standard, recurring, optional, and minimal meeting fixtures", () => {
    for (const meeting of [
      teamsStandardMeeting,
      teamsRecurringOccurrenceMeeting,
      teamsMeetingWithAllOptionalFields,
      teamsMinimalMeeting,
      teamsMockFixtureSet.meetings.withoutTranscript,
      teamsMeetingWithTranscript
    ]) {
      expect(parseTeamsMeetingContract(meeting)).toEqual(meeting);
    }

    expect(teamsRecurringOccurrenceMeeting.occurrence).toEqual(
      expect.objectContaining({ seriesMasterId: "synthetic-series-002", calendarEventId: "synthetic-calendar-event-occurrence-001" })
    );
    expect(teamsRecurringOccurrenceMeeting.start.timeZone).toBe("Europe/Dublin");
  });

  it("normalizes the minimum Graph meeting boundary without retaining a raw payload", () => {
    const normalized = normalizeTeamsMeeting({
      id: "synthetic-online-meeting-normalized-001",
      subject: "Synthetic normalized meeting",
      startDateTime: "2026-08-06T09:00:00-05:00",
      endDateTime: "2026-08-06T10:00:00-05:00",
      organizerDisplayName: "Synthetic Organizer",
      joinWebUrl: "synthetic-teams-meeting-reference-normalized-001",
      meetingType: "scheduled",
      transcriptAvailability: "available"
    });

    expect(normalized).toEqual(
      expect.objectContaining({
        meetingId: "synthetic-online-meeting-normalized-001",
        title: "Synthetic normalized meeting",
        meetingType: "scheduled",
        transcriptAvailability: "available"
      })
    );
    expect(normalized.start).toEqual({
      dateTime: "2026-08-06T09:00:00-05:00",
      timeZone: "offset",
      instant: "2026-08-06T14:00:00.000Z"
    });
    expect(JSON.stringify(normalized)).not.toContain("@odata");
    expect(JSON.stringify(normalized)).not.toContain('"organizer":');
    expect(JSON.stringify(normalized)).not.toContain("tenant");
  });

  it("rejects missing identifiers, missing required meeting fields, invalid timestamps, and reversed ranges", () => {
    expect(() => buildTeamsMeetingSourceRecordIdentity(" ")).toThrow(TeamsContractValidationError);
    expect(() =>
      normalizeTeamsMeeting({ id: "synthetic-missing-time-001", subject: "Missing time" })
    ).toThrow(TeamsContractValidationError);
    expect(() =>
      normalizeTeamsMeeting({
        id: "synthetic-reversed-001",
        subject: "Reversed meeting",
        startDateTime: "2026-08-06T10:00:00Z",
        endDateTime: "2026-08-06T09:00:00Z"
      })
    ).toThrow(TeamsContractValidationError);
    expect(() => parseTeamsMeetingContract({ ...teamsMinimalMeeting, start: { ...teamsMinimalMeeting.start, instant: "not-a-time" } }))
      .toThrow(TeamsContractValidationError);
  });

  it("validates transcript metadata with and without speaker attribution", () => {
    expect(parseTeamsTranscriptMetadata(teamsTranscriptWithSpeakerAttribution)).toEqual(teamsTranscriptWithSpeakerAttribution);
    expect(parseTeamsTranscriptMetadata(teamsTranscriptWithoutSpeakerAttribution)).toEqual(teamsTranscriptWithoutSpeakerAttribution);
    expect(parseTeamsTranscriptMetadata(teamsUnavailableTranscript)).toEqual(teamsUnavailableTranscript);
    expect(
      normalizeTeamsTranscriptMetadata({
        meetingId: teamsTranscriptWithSpeakerAttribution.meetingId,
        transcriptId: teamsTranscriptWithSpeakerAttribution.transcriptId,
        createdDateTime: teamsTranscriptWithSpeakerAttribution.createdAt,
        lastModifiedDateTime: teamsTranscriptWithSpeakerAttribution.lastModifiedAt,
        expirationDateTime: teamsTranscriptWithSpeakerAttribution.expiresAt,
        contentFormat: teamsTranscriptWithSpeakerAttribution.contentFormat,
        speakerAttribution: teamsTranscriptWithSpeakerAttribution.speakerAttribution,
        availability: teamsTranscriptWithSpeakerAttribution.availability
      })
    ).toEqual(teamsTranscriptWithSpeakerAttribution);
    expect(teamsTranscriptWithoutSpeakerAttribution.speakerAttribution).toBe("unavailable");
    expect(() =>
      parseTeamsTranscriptMetadata({
        ...teamsTranscriptWithSpeakerAttribution,
        expiresAt: "2026-08-01T00:00:00Z"
      })
    ).toThrow(TeamsContractValidationError);
  });

  it("normalizes transcript evidence with optional speaker attribution and source timestamps", () => {
    expect(parseTeamsTranscriptEvidence(teamsAttributedTranscriptEvidence)).toEqual(teamsAttributedTranscriptEvidence);
    expect(parseTeamsTranscriptEvidence(teamsUnattributedTranscriptEvidence)).toEqual(teamsUnattributedTranscriptEvidence);
    expect(teamsAttributedTranscriptEvidence.segments[0]).toEqual(
      expect.objectContaining({ startOffsetMs: 0, endOffsetMs: 3_000, speaker: "Speaker A" })
    );
    expect(teamsUnattributedTranscriptEvidence.segments[0].speaker).toBeUndefined();
    expect(teamsAttributedTranscriptEvidence.redactionApplied).toBe(true);
  });

  it("supports an empty unavailable transcript and enforces bounded long content", () => {
    expect(teamsEmptyUnavailableTranscriptEvidence.segments).toEqual([]);
    expect(teamsEmptyUnavailableTranscriptEvidence.metadata.availability).toBe("unavailable");
    expect(teamsLongTranscriptEvidence.segments).toHaveLength(150);
    expect(teamsLongTranscriptEvidence.contentBytes).toBeLessThanOrEqual(TEAMS_MAX_TRANSCRIPT_BYTES);
    expect(teamsLongTranscriptEvidence.textPreview.length).toBeLessThanOrEqual(8_000);
    expect(parseTeamsTranscriptEvidence(teamsLongTranscriptEvidence)).toEqual(teamsLongTranscriptEvidence);
  });

  it("rejects content beyond segment, item, and byte boundaries", () => {
    expect(() =>
      normalizeTeamsTranscriptEvidence({
        metadata: teamsTranscriptWithSpeakerAttribution,
        segments: [{ text: "x".repeat(1_001) }]
      })
    ).toThrow(TeamsContractValidationError);

    const tooManySegments = Array.from({ length: TEAMS_MAX_TRANSCRIPT_SEGMENTS + 1 }, () => ({ text: "Synthetic segment" }));
    expect(() =>
      normalizeTeamsTranscriptEvidence({ metadata: teamsTranscriptWithSpeakerAttribution, segments: tooManySegments })
    ).toThrow(TeamsContractValidationError);

    expect(() =>
      parseTeamsTranscriptEvidence({
        ...teamsAttributedTranscriptEvidence,
        contentBytes: TEAMS_MAX_TRANSCRIPT_BYTES + 1
      })
    ).toThrow(TeamsContractValidationError);
  });

  it("constructs the approved Source Record identities exactly", () => {
    expect(buildTeamsMeetingSourceRecordIdentity(teamsMeetingWithTranscript.meetingId)).toEqual({
      provider: TEAMS_PROVIDER,
      sourceType: TEAMS_MEETING_SOURCE_TYPE,
      externalId: "synthetic-online-meeting-with-transcript-001"
    });
    expect(buildTeamsTranscriptSourceRecordIdentity(teamsTranscriptWithSpeakerAttribution.meetingId, teamsTranscriptWithSpeakerAttribution.transcriptId))
      .toEqual({
        provider: TEAMS_PROVIDER,
        sourceType: TEAMS_TRANSCRIPT_SOURCE_TYPE,
        externalId: "synthetic-online-meeting-with-transcript-001:synthetic-transcript-attributed-001"
      });
    expect(() => buildTeamsTranscriptSourceRecordIdentity("meeting-001", " ")).toThrow(TeamsContractValidationError);
  });

  it("keeps all fixtures synthetic, provider-neutral, and free of sensitive markers", () => {
    const serialized = JSON.stringify(teamsMockFixtureSet);
    expect(serialized).not.toMatch(/@odata|access[_-]?token|refresh[_-]?token|authorization|client[_-]?secret|tenant[_-]?id/i);
    expect(serialized).not.toMatch(/@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    expect(serialized).not.toContain("https://");
    expect(serialized).not.toContain("graph.microsoft.com");
    expect(TEAMS_MAX_WINDOW_DAYS).toBe(31);
    expect(TEAMS_MAX_PAGE_SIZE).toBeGreaterThan(0);
    expect(TEAMS_MAX_PAGES).toBeGreaterThan(0);
  });
});
