import { describe, expect, it } from "vitest";
import {
  buildZoomMeetingSourceRecordIdentity,
  buildZoomRecordingEvidenceIdentity,
  buildZoomTranscriptSourceRecordIdentity,
  normalizeZoomMeeting,
  normalizeZoomRecordingMetadata,
  normalizeZoomTranscriptEvidence,
  normalizeZoomTranscriptMetadata,
  parseZoomMeetingContract,
  parseZoomRecordingMetadata,
  parseZoomTranscriptEvidence,
  parseZoomTranscriptMetadata,
  ZOOM_MAX_PAGE_SIZE,
  ZOOM_MAX_PAGES,
  ZOOM_MAX_TRANSCRIPT_BYTES,
  ZOOM_MAX_TRANSCRIPT_SEGMENTS,
  ZOOM_MAX_WINDOW_DAYS,
  ZoomContractValidationError,
  ZOOM_MEETING_SOURCE_TYPE,
  ZOOM_PROVIDER,
  ZOOM_TRANSCRIPT_SOURCE_TYPE
} from "@/domains/integrations";
import {
  zoomAttributedTranscriptEvidence,
  zoomEmptyTranscriptEvidence,
  zoomExpiredTranscript,
  zoomLongTranscriptEvidence,
  zoomMeetingOccurrence,
  zoomMeetingWithTranscript,
  zoomMinimalMeeting,
  zoomMockFixtureSet,
  zoomRecordingFiles,
  zoomRecordingWithTranscript,
  zoomRecurringMeeting,
  zoomStandardMeeting,
  zoomTranscriptWithoutRecording,
  zoomTranscriptWithSpeakerAttribution,
  zoomTranscriptWithoutSpeakerAttribution,
  zoomUnattributedTranscriptEvidence
} from "@/lib/integrations/zoom-mock-fixtures";

describe("Phase 4.1 Zoom contracts and synthetic mock fixtures", () => {
  it("validates standard, recurring, occurrence, minimal, and transcript meetings", () => {
    for (const meeting of [zoomStandardMeeting, zoomRecurringMeeting, zoomMeetingOccurrence, zoomMinimalMeeting, zoomMeetingWithTranscript]) {
      expect(parseZoomMeetingContract(meeting)).toEqual(meeting);
    }

    expect(zoomMeetingOccurrence.meetingId).toBe(zoomRecurringMeeting.meetingId);
    expect(zoomMeetingOccurrence.meetingUuid).not.toBe(zoomRecurringMeeting.meetingUuid);
    expect(zoomMeetingOccurrence.recurrence).toEqual(
      expect.objectContaining({ seriesMeetingId: "synthetic-zoom-recurring-001", occurrenceKey: expect.stringContaining("synthetic-zoom-recurring-001") })
    );
    expect(zoomMeetingOccurrence.timeZone).toBe("Europe/Dublin");
  });

  it("normalizes selected provider input without retaining raw Zoom fields", () => {
    const normalized = normalizeZoomMeeting({
      id: "synthetic-zoom-normalized-001",
      uuid: "synthetic-zoom-normalized-uuid-001",
      topic: "Synthetic normalized meeting",
      startTime: "2026-08-14T09:00:00-05:00",
      duration: 45,
      timezone: "America/Chicago",
      type: 2,
      hostName: "Synthetic Host",
      recordingAvailable: true,
      transcriptAvailable: false
    });

    expect(normalized).toEqual(
      expect.objectContaining({
        meetingId: "synthetic-zoom-normalized-001",
        meetingUuid: "synthetic-zoom-normalized-uuid-001",
        scheduledDurationMinutes: 45,
        meetingType: "scheduled"
      })
    );
    expect(JSON.stringify(normalized)).not.toContain('"meeting_id"');
    expect(JSON.stringify(normalized)).not.toContain('"join_url"');
  });

  it("rejects missing meeting identifiers, durations, and invalid timestamps", () => {
    expect(() => normalizeZoomMeeting({ topic: "Missing ID", startTime: "2026-08-14T09:00:00Z", duration: 30 })).toThrow(ZoomContractValidationError);
    expect(() => normalizeZoomMeeting({ id: "synthetic-no-duration", startTime: "2026-08-14T09:00:00Z", duration: 0 })).toThrow(ZoomContractValidationError);
    expect(() => normalizeZoomMeeting({ id: "synthetic-invalid-time", startTime: "not-a-time", duration: 30 })).toThrow(ZoomContractValidationError);
    expect(() => parseZoomMeetingContract({ ...zoomMinimalMeeting, scheduledDurationMinutes: 0 })).toThrow(ZoomContractValidationError);
  });

  it("validates recording metadata, optional fields, availability, and recording ranges", () => {
    for (const recording of zoomRecordingFiles) expect(parseZoomRecordingMetadata(recording)).toEqual(recording);
    expect(zoomRecordingFiles).toHaveLength(3);
    expect(zoomRecordingWithTranscript.transcriptRelationship).toBe("available");
    expect(zoomRecordingWithTranscript.downloadReference).toEqual(
      expect.objectContaining({ trust: "untrusted_provider_reference", requiresAuthorization: true })
    );
    expect(() =>
      normalizeZoomRecordingMetadata({
        meetingId: "synthetic-reversed-recording",
        recordingStart: "2026-08-14T10:00:00Z",
        recordingEnd: "2026-08-14T09:00:00Z",
        status: "completed"
      })
    ).toThrow(ZoomContractValidationError);
    expect(() =>
      parseZoomRecordingMetadata({ ...zoomRecordingWithTranscript, downloadReference: { url: "https://example.test/\nunsafe", trust: "untrusted_provider_reference", requiresAuthorization: true } })
    ).toThrow(ZoomContractValidationError);
  });

  it("validates available, unattributed, unavailable, and expired transcript metadata", () => {
    expect(parseZoomTranscriptMetadata(zoomTranscriptWithSpeakerAttribution)).toEqual(zoomTranscriptWithSpeakerAttribution);
    expect(parseZoomTranscriptMetadata(zoomTranscriptWithoutSpeakerAttribution)).toEqual(zoomTranscriptWithoutSpeakerAttribution);
    expect(parseZoomTranscriptMetadata(zoomTranscriptWithoutRecording)).toEqual(zoomTranscriptWithoutRecording);
    expect(parseZoomTranscriptMetadata(zoomExpiredTranscript)).toEqual(zoomExpiredTranscript);
    expect(zoomTranscriptWithoutSpeakerAttribution.speakerAttribution).toBe("unavailable");
    expect(zoomTranscriptWithoutRecording.availability).toBe("restricted");
    expect(() =>
      normalizeZoomTranscriptMetadata({
        meetingId: "synthetic-invalid-transcript",
        transcriptId: "synthetic-invalid-transcript-id",
        transcriptCreatedTime: "2026-08-15T10:00:00Z",
        autoDeleteDate: "2026-08-15T09:00:00Z",
        canDownload: true
      })
    ).toThrow(ZoomContractValidationError);
  });

  it("normalizes transcript evidence with optional attribution and exact byte accounting", () => {
    expect(parseZoomTranscriptEvidence(zoomAttributedTranscriptEvidence)).toEqual(zoomAttributedTranscriptEvidence);
    expect(parseZoomTranscriptEvidence(zoomUnattributedTranscriptEvidence)).toEqual(zoomUnattributedTranscriptEvidence);
    expect(zoomAttributedTranscriptEvidence.segments[0]).toEqual(expect.objectContaining({ speaker: "Synthetic Speaker A" }));
    expect(zoomUnattributedTranscriptEvidence.segments[0].speaker).toBeUndefined();
    expect(zoomAttributedTranscriptEvidence.redactionApplied).toBe(true);
    expect(zoomAttributedTranscriptEvidence.contentStatus).toBe("available");
    expect(zoomEmptyTranscriptEvidence.contentStatus).toBe("empty");
    expect(zoomEmptyTranscriptEvidence.segments).toEqual([]);
  });

  it("enforces byte, segment, preview, and individual segment limits", () => {
    expect(zoomLongTranscriptEvidence.segments).toHaveLength(150);
    expect(zoomLongTranscriptEvidence.contentBytes).toBeLessThanOrEqual(ZOOM_MAX_TRANSCRIPT_BYTES);
    expect(zoomLongTranscriptEvidence.textPreview.length).toBeLessThanOrEqual(8_000);
    expect(parseZoomTranscriptEvidence(zoomLongTranscriptEvidence)).toEqual(zoomLongTranscriptEvidence);
    expect(() =>
      normalizeZoomTranscriptEvidence({ metadata: zoomTranscriptWithSpeakerAttribution, segments: [{ text: "x".repeat(1_001) }] })
    ).toThrow(ZoomContractValidationError);
    expect(() =>
      normalizeZoomTranscriptEvidence({
        metadata: zoomTranscriptWithSpeakerAttribution,
        segments: Array.from({ length: ZOOM_MAX_TRANSCRIPT_SEGMENTS + 1 }, () => ({ text: "Synthetic segment" }))
      })
    ).toThrow(ZoomContractValidationError);
    expect(() =>
      parseZoomTranscriptEvidence({ ...zoomAttributedTranscriptEvidence, contentBytes: ZOOM_MAX_TRANSCRIPT_BYTES + 1 })
    ).toThrow(ZoomContractValidationError);
  });

  it("keeps unavailable content from being represented as successful evidence", () => {
    const unavailableEvidence = normalizeZoomTranscriptEvidence({ metadata: zoomTranscriptWithoutRecording, segments: [] });
    expect(unavailableEvidence.contentStatus).toBe("unavailable");
    expect(unavailableEvidence.segments).toEqual([]);
    expect(() =>
      parseZoomTranscriptEvidence({
        ...unavailableEvidence,
        contentStatus: "available",
        segments: [{ text: "Synthetic content" }],
        contentBytes: new TextEncoder().encode("Synthetic content").byteLength
      })
    ).toThrow(ZoomContractValidationError);
  });

  it("preserves Zoom meeting ID and occurrence UUID semantics", () => {
    const seriesIdentity = buildZoomMeetingSourceRecordIdentity({ meetingId: zoomRecurringMeeting.meetingId });
    const occurrenceIdentity = buildZoomMeetingSourceRecordIdentity({
      meetingId: zoomMeetingOccurrence.meetingId,
      meetingUuid: zoomMeetingOccurrence.meetingUuid
    });
    expect(seriesIdentity).toEqual({ provider: ZOOM_PROVIDER, sourceType: ZOOM_MEETING_SOURCE_TYPE, externalId: "meeting:synthetic-zoom-recurring-001" });
    expect(occurrenceIdentity.externalId).toContain(":uuid:synthetic-zoom-uuid-occurrence-001");
    expect(occurrenceIdentity.externalId).not.toBe(seriesIdentity.externalId);
    expect(buildZoomMeetingSourceRecordIdentity({ meetingId: zoomMeetingOccurrence.meetingId, meetingUuid: zoomMeetingOccurrence.meetingUuid })).toEqual(occurrenceIdentity);
  });

  it("constructs transcript identities from stable artifact data and never download URLs", () => {
    const byTranscript = buildZoomTranscriptSourceRecordIdentity({
      meetingId: zoomMeetingWithTranscript.meetingId,
      meetingUuid: zoomMeetingWithTranscript.meetingUuid,
      transcriptId: zoomTranscriptWithSpeakerAttribution.transcriptId
    });
    const byRecording = buildZoomTranscriptSourceRecordIdentity({
      meetingId: zoomMeetingWithTranscript.meetingId,
      meetingUuid: zoomMeetingWithTranscript.meetingUuid,
      recordingId: zoomRecordingWithTranscript.recordingId
    });
    expect(byTranscript.provider).toBe(ZOOM_PROVIDER);
    expect(byTranscript.sourceType).toBe(ZOOM_TRANSCRIPT_SOURCE_TYPE);
    expect(byTranscript.externalId).toContain("transcript:synthetic-zoom-transcript-attributed-001");
    expect(byTranscript.externalId).not.toContain("zoom.example.test");
    expect(byRecording.externalId).not.toBe(byTranscript.externalId);
    expect(() => buildZoomTranscriptSourceRecordIdentity({ meetingId: "synthetic-no-artifact" })).toThrow(ZoomContractValidationError);
    expect(buildZoomRecordingEvidenceIdentity({ meetingId: "synthetic-recording", recordingId: "synthetic-recording-id" })).toContain("recording:synthetic-recording-id");
  });

  it("keeps fixtures synthetic, provider-neutral, and safe for the future URL boundary", () => {
    const serialized = JSON.stringify(zoomMockFixtureSet);
    expect(serialized).not.toMatch(/access[_-]?token|refresh[_-]?token|client[_-]?secret|tenant[_-]?id/i);
    expect(serialized).not.toMatch(/@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    expect(serialized).not.toContain("zoom.us");
    expect(serialized).not.toContain("api.zoom.com");
    expect(serialized).toContain("zoom.example.test");
    expect(zoomRecordingWithTranscript.downloadReference?.trust).toBe("untrusted_provider_reference");
    expect(zoomRecordingWithTranscript.downloadReference?.requiresAuthorization).toBe(true);
    expect(ZOOM_MAX_WINDOW_DAYS).toBe(31);
    expect(ZOOM_MAX_PAGE_SIZE).toBeGreaterThan(0);
    expect(ZOOM_MAX_PAGES).toBeGreaterThan(0);
  });
});
