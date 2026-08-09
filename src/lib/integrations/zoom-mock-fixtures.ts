import {
  normalizeZoomMeeting,
  normalizeZoomRecordingMetadata,
  normalizeZoomTranscriptEvidence,
  normalizeZoomTranscriptMetadata,
  type ZoomMeetingContract,
  type ZoomProviderMeetingInput,
  type ZoomProviderRecordingInput,
  type ZoomProviderTranscriptInput,
  type ZoomRecordingMetadataContract,
  type ZoomTranscriptEvidenceContract,
  type ZoomTranscriptMetadataContract
} from "@/lib/integrations/zoom-contracts";

const chicagoStart = {
  dateTime: "2026-08-10T09:00:00-05:00",
  timeZone: "America/Chicago",
  instant: "2026-08-10T14:00:00.000Z"
} as const;

const utcStart = {
  dateTime: "2026-08-11T14:00:00Z",
  timeZone: "UTC",
  instant: "2026-08-11T14:00:00.000Z"
} as const;

/** Synthetic scheduled Zoom meeting with representative optional fields. */
export const zoomStandardMeeting: ZoomMeetingContract = normalizeZoomMeeting({
  id: "synthetic-zoom-meeting-001",
  uuid: "synthetic-zoom-uuid-001",
  topic: "Synthetic executive operating review",
  startTime: chicagoStart.dateTime,
  duration: 60,
  timezone: chicagoStart.timeZone,
  type: 2,
  hostName: "Synthetic Host",
  createdAt: "2026-08-01T15:00:00Z",
  recordingAvailable: true,
  transcriptAvailable: true
});

/** Synthetic recurring series definition. */
export const zoomRecurringMeeting: ZoomMeetingContract = normalizeZoomMeeting({
  id: "synthetic-zoom-recurring-001",
  topic: "Synthetic recurring operating sync",
  startTime: "2026-08-12T11:30:00+01:00",
  duration: 30,
  timezone: "Europe/Dublin",
  type: 3,
  recordingAvailable: false,
  transcriptAvailable: false
});

/** Synthetic occurrence retaining the provider UUID distinction. */
export const zoomMeetingOccurrence: ZoomMeetingContract = normalizeZoomMeeting({
  id: "synthetic-zoom-recurring-001",
  uuid: "synthetic-zoom-uuid-occurrence-001",
  topic: "Synthetic recurring operating sync",
  startTime: "2026-08-19T11:30:00+01:00",
  duration: 30,
  timezone: "Europe/Dublin",
  type: 3,
  recurrence: {
    seriesMeetingId: "synthetic-zoom-recurring-001",
    occurrenceStart: "2026-08-19T11:30:00+01:00",
    occurrenceTimeZone: "Europe/Dublin"
  },
  recordingAvailable: true,
  transcriptAvailable: false
});

/** Minimal valid meeting with only required provider-neutral fields. */
export const zoomMinimalMeeting: ZoomMeetingContract = normalizeZoomMeeting({
  id: "synthetic-zoom-meeting-minimal-001",
  startTime: utcStart.dateTime,
  duration: 15,
  timezone: utcStart.timeZone,
  type: "scheduled"
});

/** Synthetic meeting that has no recording artifact. */
export const zoomMeetingWithoutRecording: ZoomMeetingContract = normalizeZoomMeeting({
  id: "synthetic-zoom-meeting-no-recording-001",
  topic: "Synthetic meeting without recording",
  startTime: "2026-08-13T10:00:00Z",
  duration: 45,
  timezone: "UTC",
  type: 2,
  recordingAvailable: false,
  transcriptAvailable: false
});

/** Synthetic meeting with a recording and transcript relationship. */
export const zoomMeetingWithTranscript: ZoomMeetingContract = {
  ...zoomStandardMeeting,
  meetingId: "synthetic-zoom-meeting-transcript-001",
  meetingUuid: "synthetic-zoom-uuid-transcript-001"
};

export const zoomRecordingWithTranscript: ZoomRecordingMetadataContract = normalizeZoomRecordingMetadata({
  meetingId: zoomMeetingWithTranscript.meetingId,
  meetingUuid: zoomMeetingWithTranscript.meetingUuid,
  id: "synthetic-zoom-recording-transcript-001",
  recordingType: "transcript",
  recordingStart: "2026-08-10T14:00:00Z",
  recordingEnd: "2026-08-10T15:00:00Z",
  fileType: "TRANSCRIPT",
  fileExtension: "VTT",
  fileSize: 4_096,
  status: "completed",
  downloadUrl: "https://zoom.example.test/rec/synthetic-transcript-001",
  transcriptAvailable: true
});

export const zoomRecordingVideoWithoutTranscript: ZoomRecordingMetadataContract = normalizeZoomRecordingMetadata({
  meetingId: zoomMeetingWithTranscript.meetingId,
  meetingUuid: zoomMeetingWithTranscript.meetingUuid,
  id: "synthetic-zoom-recording-video-001",
  recordingType: "shared_screen_with_speaker_view",
  recordingStart: "2026-08-10T14:00:00Z",
  recordingEnd: "2026-08-10T15:00:00Z",
  fileType: "MP4",
  fileExtension: "MP4",
  fileSize: 12_000_000,
  status: "completed",
  transcriptAvailable: false
});

export const zoomRecordingAudio: ZoomRecordingMetadataContract = normalizeZoomRecordingMetadata({
  meetingId: zoomMeetingWithTranscript.meetingId,
  meetingUuid: zoomMeetingWithTranscript.meetingUuid,
  id: "synthetic-zoom-recording-audio-001",
  recordingType: "audio_only",
  recordingStart: "2026-08-10T14:00:00Z",
  recordingEnd: "2026-08-10T15:00:00Z",
  fileType: "M4A",
  fileExtension: "M4A",
  fileSize: 2_000_000,
  status: "completed",
  transcriptAvailable: false
});

/** Multiple files prove that the transcript artifact is selected rather than assuming the first recording. */
export const zoomRecordingFiles = [zoomRecordingVideoWithoutTranscript, zoomRecordingAudio, zoomRecordingWithTranscript] as const;

export const zoomTranscriptWithSpeakerAttribution: ZoomTranscriptMetadataContract = normalizeZoomTranscriptMetadata({
  meetingId: zoomMeetingWithTranscript.meetingId,
  meetingUuid: zoomMeetingWithTranscript.meetingUuid,
  transcriptId: "synthetic-zoom-transcript-attributed-001",
  recordingId: zoomRecordingWithTranscript.recordingId,
  transcriptCreatedTime: "2026-08-10T15:05:00Z",
  autoDeleteDate: "2026-10-10T15:05:00Z",
  canDownload: true,
  downloadUrl: "https://zoom.example.test/rec/synthetic-attributed-001",
  contentFormat: "text/vtt",
  speakerAttribution: true
});

export const zoomTranscriptWithoutSpeakerAttribution: ZoomTranscriptMetadataContract = normalizeZoomTranscriptMetadata({
  meetingId: zoomMeetingOccurrence.meetingId,
  meetingUuid: zoomMeetingOccurrence.meetingUuid,
  recordingId: "synthetic-zoom-recording-unattributed-001",
  transcriptCreatedTime: "2026-08-19T12:05:00+01:00",
  autoDeleteDate: "2026-10-19T12:05:00+01:00",
  canDownload: true,
  contentFormat: "text/plain",
  speakerAttribution: false
});

export const zoomTranscriptWithoutRecording: ZoomTranscriptMetadataContract = normalizeZoomTranscriptMetadata({
  meetingId: zoomMeetingWithoutRecording.meetingId,
  transcriptId: "synthetic-zoom-transcript-unavailable-001",
  canDownload: false,
  downloadRestrictionReason: "NOT_READY",
  contentFormat: "unknown"
});

export const zoomExpiredTranscript: ZoomTranscriptMetadataContract = normalizeZoomTranscriptMetadata({
  meetingId: "synthetic-zoom-meeting-expired-001",
  meetingUuid: "synthetic-zoom-uuid-expired-001",
  transcriptId: "synthetic-zoom-transcript-expired-001",
  transcriptCreatedTime: "2026-07-01T15:05:00Z",
  autoDeleteDate: "2026-08-01T15:05:00Z",
  canDownload: false,
  contentFormat: "text/plain"
});

export const zoomAttributedTranscriptEvidence: ZoomTranscriptEvidenceContract = normalizeZoomTranscriptEvidence({
  metadata: zoomTranscriptWithSpeakerAttribution,
  segments: [
    { startOffsetMs: 0, endOffsetMs: 3_000, speaker: "Synthetic Speaker A", text: "Synthetic owner will send the board packet." },
    { startOffsetMs: 3_000, endOffsetMs: 7_000, speaker: "Synthetic Speaker B", text: "Synthetic review is required before approval." }
  ],
  normalizedAt: "2026-08-10T15:06:00Z"
});

export const zoomUnattributedTranscriptEvidence: ZoomTranscriptEvidenceContract = normalizeZoomTranscriptEvidence({
  metadata: zoomTranscriptWithoutSpeakerAttribution,
  segments: [
    { startOffsetMs: 0, endOffsetMs: 4_000, text: "Synthetic transcript text without speaker attribution." },
    { startOffsetMs: 4_000, endOffsetMs: 9_000, text: "Synthetic follow-up timing is retained as evidence." }
  ],
  normalizedAt: "2026-08-19T12:06:00+01:00"
});

export const zoomEmptyTranscriptEvidence: ZoomTranscriptEvidenceContract = normalizeZoomTranscriptEvidence({
  metadata: zoomTranscriptWithSpeakerAttribution,
  segments: [],
  normalizedAt: "2026-08-10T15:07:00Z"
});

function createBoundedTranscriptLine(index: number) {
  return `Synthetic bounded Zoom transcript segment ${index}. `.repeat(18).trim();
}

export const zoomLongTranscriptEvidence: ZoomTranscriptEvidenceContract = normalizeZoomTranscriptEvidence({
  metadata: { ...zoomTranscriptWithSpeakerAttribution, transcriptId: "synthetic-zoom-transcript-long-001" },
  segments: Array.from({ length: 150 }, (_, index) => ({
    startOffsetMs: index * 10_000,
    endOffsetMs: (index + 1) * 10_000,
    text: createBoundedTranscriptLine(index + 1)
  })),
  normalizedAt: "2026-08-10T15:08:00Z"
});

/** Selected provider-shaped inputs used by the Phase 4.2 mock discovery transport. */
export const zoomMockMeetingInputs: readonly ZoomProviderMeetingInput[] = [
  {
    id: zoomStandardMeeting.meetingId,
    uuid: zoomStandardMeeting.meetingUuid,
    topic: zoomStandardMeeting.title,
    startTime: zoomStandardMeeting.start.dateTime,
    duration: zoomStandardMeeting.scheduledDurationMinutes,
    timezone: zoomStandardMeeting.timeZone,
    type: 2,
    hostName: zoomStandardMeeting.hostDisplayName,
    createdAt: zoomStandardMeeting.createdAt,
    recordingAvailable: true,
    transcriptAvailable: true
  },
  {
    id: zoomRecurringMeeting.meetingId,
    topic: zoomRecurringMeeting.title,
    startTime: zoomRecurringMeeting.start.dateTime,
    duration: zoomRecurringMeeting.scheduledDurationMinutes,
    timezone: zoomRecurringMeeting.timeZone,
    type: 3,
    recordingAvailable: false,
    transcriptAvailable: false
  },
  {
    id: zoomMeetingOccurrence.meetingId,
    uuid: zoomMeetingOccurrence.meetingUuid,
    topic: zoomMeetingOccurrence.title,
    startTime: zoomMeetingOccurrence.start.dateTime,
    duration: zoomMeetingOccurrence.scheduledDurationMinutes,
    timezone: zoomMeetingOccurrence.timeZone,
    type: 8,
    recurrence: {
      seriesMeetingId: zoomMeetingOccurrence.recurrence?.seriesMeetingId,
      occurrenceId: "synthetic-zoom-occurrence-001",
      occurrenceStart: zoomMeetingOccurrence.start.dateTime,
      occurrenceTimeZone: zoomMeetingOccurrence.start.timeZone
    },
    recordingAvailable: true,
    transcriptAvailable: false
  },
  {
    id: zoomMinimalMeeting.meetingId,
    startTime: zoomMinimalMeeting.start.dateTime,
    duration: zoomMinimalMeeting.scheduledDurationMinutes,
    timezone: zoomMinimalMeeting.timeZone,
    type: 2
  },
  {
    id: zoomMeetingWithoutRecording.meetingId,
    topic: zoomMeetingWithoutRecording.title,
    startTime: zoomMeetingWithoutRecording.start.dateTime,
    duration: zoomMeetingWithoutRecording.scheduledDurationMinutes,
    timezone: zoomMeetingWithoutRecording.timeZone,
    type: 2,
    recordingAvailable: false,
    transcriptAvailable: false
  },
  {
    id: zoomMeetingWithTranscript.meetingId,
    uuid: zoomMeetingWithTranscript.meetingUuid,
    topic: zoomMeetingWithTranscript.title,
    startTime: zoomMeetingWithTranscript.start.dateTime,
    duration: zoomMeetingWithTranscript.scheduledDurationMinutes,
    timezone: zoomMeetingWithTranscript.timeZone,
    type: 2,
    hostName: zoomMeetingWithTranscript.hostDisplayName,
    createdAt: zoomMeetingWithTranscript.createdAt,
    recordingAvailable: true,
    transcriptAvailable: true
  }
] as const;

/** Synthetic provider-shaped recording inputs for the Phase 4.3 mock transport. */
export const zoomMockRecordingInputs: readonly ZoomProviderRecordingInput[] = zoomRecordingFiles.map((recording) => ({
  meetingId: recording.meetingId,
  meetingUuid: recording.meetingUuid,
  id: recording.recordingId,
  recordingType: recording.recordingType === "transcript" ? "audio_transcript" : recording.recordingType,
  recordingStart: recording.start?.dateTime,
  recordingEnd: recording.end?.dateTime,
  fileType: recording.fileType,
  fileExtension: recording.fileExtension,
  fileSize: recording.fileSizeBytes,
  status: recording.availability === "available" ? "completed" : recording.availability,
  downloadUrl: recording.downloadReference?.url,
  transcriptAvailable: recording.transcriptRelationship === "available"
}));

/** Synthetic provider-shaped transcript metadata inputs covering ready, restricted, and expired states. */
export const zoomMockTranscriptInputs: readonly ZoomProviderTranscriptInput[] = [
  {
    meetingId: zoomTranscriptWithSpeakerAttribution.meetingId,
    meetingUuid: zoomTranscriptWithSpeakerAttribution.meetingUuid,
    transcriptId: zoomTranscriptWithSpeakerAttribution.transcriptId,
    recordingId: zoomTranscriptWithSpeakerAttribution.recordingId,
    transcriptCreatedTime: zoomTranscriptWithSpeakerAttribution.createdAt,
    autoDeleteDate: zoomTranscriptWithSpeakerAttribution.expiresAt,
    canDownload: true,
    downloadUrl: zoomTranscriptWithSpeakerAttribution.downloadReference?.url,
    contentFormat: zoomTranscriptWithSpeakerAttribution.contentFormat,
    speakerAttribution: true
  },
  {
    meetingId: zoomTranscriptWithoutRecording.meetingId,
    transcriptId: zoomTranscriptWithoutRecording.transcriptId,
    canDownload: false,
    downloadRestrictionReason: zoomTranscriptWithoutRecording.downloadRestrictionReason,
    contentFormat: "unknown"
  },
  {
    meetingId: zoomExpiredTranscript.meetingId,
    meetingUuid: zoomExpiredTranscript.meetingUuid,
    transcriptId: zoomExpiredTranscript.transcriptId,
    transcriptCreatedTime: zoomExpiredTranscript.createdAt,
    autoDeleteDate: zoomExpiredTranscript.expiresAt,
    canDownload: false,
    downloadRestrictionReason: "DELETED_OR_TRASHED",
    contentFormat: "text/plain"
  }
];

/** Complete deterministic fixture set for Phase 4.1 contract and boundary tests. */
export const zoomMockFixtureSet = {
  meetings: {
    standard: zoomStandardMeeting,
    recurring: zoomRecurringMeeting,
    occurrence: zoomMeetingOccurrence,
    minimal: zoomMinimalMeeting,
    withoutRecording: zoomMeetingWithoutRecording,
    withTranscript: zoomMeetingWithTranscript
  },
  recordings: {
    files: zoomRecordingFiles,
    transcript: zoomRecordingWithTranscript,
    video: zoomRecordingVideoWithoutTranscript,
    audio: zoomRecordingAudio
  },
  transcriptMetadata: {
    attributed: zoomTranscriptWithSpeakerAttribution,
    unattributed: zoomTranscriptWithoutSpeakerAttribution,
    unavailable: zoomTranscriptWithoutRecording,
    expired: zoomExpiredTranscript
  },
  transcriptEvidence: {
    attributed: zoomAttributedTranscriptEvidence,
    unattributed: zoomUnattributedTranscriptEvidence,
    empty: zoomEmptyTranscriptEvidence,
    long: zoomLongTranscriptEvidence
  }
} as const;
