import {
  normalizeTeamsTranscriptEvidence,
  type TeamsMeetingContract,
  type TeamsTranscriptEvidenceContract,
  type TeamsTranscriptMetadataContract
} from "@/lib/integrations/teams-contracts";

const standardMeetingTimes = {
  start: { dateTime: "2026-08-03T09:00:00-05:00", timeZone: "America/Chicago", instant: "2026-08-03T14:00:00.000Z" },
  end: { dateTime: "2026-08-03T10:00:00-05:00", timeZone: "America/Chicago", instant: "2026-08-03T15:00:00.000Z" }
} as const;

const utcMeetingTimes = {
  start: { dateTime: "2026-08-04T14:00:00Z", timeZone: "UTC", instant: "2026-08-04T14:00:00.000Z" },
  end: { dateTime: "2026-08-04T15:00:00Z", timeZone: "UTC", instant: "2026-08-04T15:00:00.000Z" }
} as const;

/** Synthetic meeting with every optional contract field populated. */
export const teamsMeetingWithAllOptionalFields: TeamsMeetingContract = {
  meetingId: "synthetic-online-meeting-001",
  title: "Synthetic executive operating review",
  start: standardMeetingTimes.start,
  end: standardMeetingTimes.end,
  organizerDisplayName: "Synthetic Organizer",
  joinReference: "synthetic-teams-meeting-reference-001",
  createdAt: "2026-07-28T15:00:00.000Z",
  lastModifiedAt: "2026-08-01T16:00:00.000Z",
  meetingType: "scheduled",
  occurrence: {
    calendarEventId: "synthetic-calendar-event-001",
    seriesMasterId: "synthetic-series-001",
    occurrenceStart: standardMeetingTimes.start
  },
  transcriptAvailability: "available"
};

/** Synthetic standard meeting fixture used as the default happy path. */
export const teamsStandardMeeting: TeamsMeetingContract = {
  ...teamsMeetingWithAllOptionalFields,
  occurrence: undefined
};

/** Synthetic recurring occurrence linked to a series master and calendar event. */
export const teamsRecurringOccurrenceMeeting: TeamsMeetingContract = {
  meetingId: "synthetic-online-meeting-occurrence-001",
  title: "Synthetic recurring operating sync",
  start: { dateTime: "2026-08-05T11:30:00+01:00", timeZone: "Europe/Dublin", instant: "2026-08-05T10:30:00.000Z" },
  end: { dateTime: "2026-08-05T12:00:00+01:00", timeZone: "Europe/Dublin", instant: "2026-08-05T11:00:00.000Z" },
  meetingType: "occurrence",
  occurrence: {
    calendarEventId: "synthetic-calendar-event-occurrence-001",
    seriesMasterId: "synthetic-series-002",
    occurrenceStart: {
      dateTime: "2026-08-05T11:30:00+01:00",
      timeZone: "Europe/Dublin",
      instant: "2026-08-05T10:30:00.000Z"
    }
  },
  transcriptAvailability: "unknown"
};

/** Minimal meeting fixture with only required provider-neutral fields. */
export const teamsMinimalMeeting: TeamsMeetingContract = {
  meetingId: "synthetic-online-meeting-minimal-001",
  title: "(No subject)",
  start: utcMeetingTimes.start,
  end: utcMeetingTimes.end,
  meetingType: "unknown",
  transcriptAvailability: "unknown"
};

/** Meeting explicitly known not to have transcript evidence. */
export const teamsMeetingWithoutTranscript: TeamsMeetingContract = {
  ...teamsMinimalMeeting,
  meetingId: "synthetic-online-meeting-no-transcript-001",
  title: "Synthetic meeting without transcript",
  transcriptAvailability: "unavailable"
};

/** Meeting with transcript evidence available for later extraction work. */
export const teamsMeetingWithTranscript: TeamsMeetingContract = {
  ...teamsStandardMeeting,
  meetingId: "synthetic-online-meeting-with-transcript-001",
  title: "Synthetic meeting with transcript",
  transcriptAvailability: "available"
};

export const teamsTranscriptWithSpeakerAttribution: TeamsTranscriptMetadataContract = {
  meetingId: teamsMeetingWithTranscript.meetingId,
  transcriptId: "synthetic-transcript-attributed-001",
  createdAt: "2026-08-03T10:05:00.000Z",
  lastModifiedAt: "2026-08-03T10:06:00.000Z",
  expiresAt: "2026-10-02T10:05:00.000Z",
  contentFormat: "text/vtt",
  speakerAttribution: "available",
  availability: "available"
};

export const teamsTranscriptWithoutSpeakerAttribution: TeamsTranscriptMetadataContract = {
  meetingId: teamsRecurringOccurrenceMeeting.meetingId,
  transcriptId: "synthetic-transcript-unattributed-001",
  createdAt: "2026-08-05T12:05:00.000Z",
  expiresAt: "2026-10-04T12:05:00.000Z",
  contentFormat: "application/vnd.microsoft.graph.transcript+text",
  speakerAttribution: "unavailable",
  availability: "available"
};

export const teamsUnavailableTranscript: TeamsTranscriptMetadataContract = {
  meetingId: teamsMeetingWithoutTranscript.meetingId,
  transcriptId: "synthetic-transcript-unavailable-001",
  contentFormat: "unknown",
  speakerAttribution: "unknown",
  availability: "unavailable"
};

export const teamsAttributedTranscriptEvidence: TeamsTranscriptEvidenceContract = normalizeTeamsTranscriptEvidence({
  metadata: teamsTranscriptWithSpeakerAttribution,
  segments: [
    { startOffsetMs: 0, endOffsetMs: 3_000, speaker: "Speaker A", text: "Synthetic decision item one was acknowledged." },
    { startOffsetMs: 3_000, endOffsetMs: 7_000, speaker: "Speaker B", text: "Synthetic owner confirmation is required before review." }
  ],
  normalizedAt: "2026-08-03T10:07:00.000Z"
});

export const teamsUnattributedTranscriptEvidence: TeamsTranscriptEvidenceContract = normalizeTeamsTranscriptEvidence({
  metadata: teamsTranscriptWithoutSpeakerAttribution,
  segments: [
    { startOffsetMs: 0, endOffsetMs: 4_000, text: "Synthetic transcript text is available without speaker attribution." },
    { startOffsetMs: 4_000, endOffsetMs: 9_000, text: "Synthetic follow-up timing is retained as a source timestamp." }
  ],
  normalizedAt: "2026-08-05T12:06:00.000Z"
});

export const teamsEmptyUnavailableTranscriptEvidence: TeamsTranscriptEvidenceContract = normalizeTeamsTranscriptEvidence({
  metadata: teamsUnavailableTranscript,
  segments: [],
  normalizedAt: "2026-08-05T12:07:00.000Z"
});

function createBoundedTranscriptLine(index: number) {
  return `Synthetic bounded transcript segment ${index}. `.repeat(18).trim();
}

/** Long synthetic content that remains below the future 128 KiB retrieval boundary. */
export const teamsLongTranscriptEvidence: TeamsTranscriptEvidenceContract = normalizeTeamsTranscriptEvidence({
  metadata: {
    ...teamsTranscriptWithSpeakerAttribution,
    transcriptId: "synthetic-transcript-long-001"
  },
  segments: Array.from({ length: 150 }, (_, index) => ({
    startOffsetMs: index * 10_000,
    endOffsetMs: (index + 1) * 10_000,
    text: createBoundedTranscriptLine(index + 1)
  })),
  normalizedAt: "2026-08-03T10:08:00.000Z"
});

/** Complete deterministic fixture set for Phase 3.1 contract and boundary tests. */
export const teamsMockFixtureSet = {
  meetings: {
    standard: teamsStandardMeeting,
    recurringOccurrence: teamsRecurringOccurrenceMeeting,
    allOptionalFields: teamsMeetingWithAllOptionalFields,
    minimal: teamsMinimalMeeting,
    withoutTranscript: teamsMeetingWithoutTranscript,
    withTranscript: teamsMeetingWithTranscript
  },
  transcriptMetadata: {
    withSpeakerAttribution: teamsTranscriptWithSpeakerAttribution,
    withoutSpeakerAttribution: teamsTranscriptWithoutSpeakerAttribution,
    unavailable: teamsUnavailableTranscript
  },
  transcriptEvidence: {
    withSpeakerAttribution: teamsAttributedTranscriptEvidence,
    withoutSpeakerAttribution: teamsUnattributedTranscriptEvidence,
    emptyUnavailable: teamsEmptyUnavailableTranscriptEvidence,
    long: teamsLongTranscriptEvidence
  }
} as const;
