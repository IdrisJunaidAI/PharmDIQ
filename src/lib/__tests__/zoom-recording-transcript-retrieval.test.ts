import { describe, expect, it, vi } from "vitest";
import {
  ZOOM_APPROVED_DOWNLOAD_HOSTS,
  ZOOM_DOWNLOAD_MAX_REDIRECTS,
  ZOOM_RECORDING_FILES_PERMISSION,
  ZOOM_SUPPORTED_TRANSCRIPT_CONTENT_TYPES,
  ZOOM_TRANSCRIPT_PERMISSION,
  ZoomMockRecordingTranscriptTransport,
  ZoomRecordingTranscriptError,
  ZoomRecordingTranscriptRetrievalService,
  normalizeZoomTranscriptContent,
  validateZoomDownloadUrl,
  validateZoomRedirectChain,
  zoomRecordingTranscriptLimits
} from "@/lib/integrations/zoom-recording-transcript-retrieval";
import {
  zoomEmptyTranscriptEvidence,
  zoomTranscriptWithSpeakerAttribution,
  zoomTranscriptWithoutRecording,
  zoomExpiredTranscript,
  zoomRecordingFiles,
  zoomRecordingWithTranscript
} from "@/lib/integrations/zoom-mock-fixtures";

const requestBase = {
  userId: "synthetic-user-001",
  providerAccountId: "synthetic-zoom-account-001",
  meetingId: "synthetic-zoom-meeting-transcript-001",
  meetingUuid: "synthetic-zoom-uuid-transcript-001",
  retrievalMode: "mock" as const,
  correlationId: "synthetic-zoom-recording-correlation-001"
};

describe("Phase 4.3 Zoom recording and transcript retrieval", () => {
  it("uses the approved read-only recording and transcript scopes", () => {
    expect(ZOOM_RECORDING_FILES_PERMISSION).toBe("cloud_recording:read:list_recording_files");
    expect(ZOOM_TRANSCRIPT_PERMISSION).toBe("cloud_recording:read:meeting_transcript");
    expect(ZOOM_APPROVED_DOWNLOAD_HOSTS).toContain("zoom.us");
  });

  it("normalizes transcript recording metadata and ignores non-transcript media", async () => {
    const service = new ZoomRecordingTranscriptRetrievalService();
    const result = await service.retrieveRecordingMetadata(requestBase);
    expect(result.recordings).toHaveLength(1);
    expect(result.recordings[0].recordingId).toBe(zoomRecordingWithTranscript.recordingId);
    expect(result.recordings[0].fileType).toBe("TRANSCRIPT");
    expect(result.metadata.skippedNonTranscriptFiles).toBe(2);
    expect(result.metadata.recordingMediaDownload).toBe("disabled");
  });

  it("supports missing recordings and multiple recording files", async () => {
    const service = new ZoomRecordingTranscriptRetrievalService({ transport: new ZoomMockRecordingTranscriptTransport({ recordings: [] }) });
    const result = await service.retrieveRecordingMetadata({ ...requestBase, meetingId: "synthetic-no-recording" });
    expect(result.recordings).toEqual([]);
    expect(zoomRecordingFiles).toHaveLength(3);
  });

  it("preserves meeting UUIDs and recording timestamps", async () => {
    const result = await new ZoomRecordingTranscriptRetrievalService().retrieveRecordingMetadata(requestBase);
    expect(result.meetingUuid).toBe(requestBase.meetingUuid);
    expect(result.recordings[0].meetingUuid).toBe(requestBase.meetingUuid);
    expect(result.recordings[0].start?.instant).toBe("2026-08-10T14:00:00.000Z");
  });

  it("represents available, restricted, auto-delete, and expired transcript metadata distinctly", async () => {
    const service = new ZoomRecordingTranscriptRetrievalService();
    const available = await service.retrieveTranscript(requestBase);
    expect(available.metadata.availability).toBe("available");
    expect(available.metadata.downloadRestrictionReason).toBeUndefined();
    expect(available.metadata.expiresAt).toBe("2026-10-10T15:05:00.000Z");
    const restricted = await service.retrieveTranscript({ ...requestBase, meetingId: zoomTranscriptWithoutRecording.meetingId, meetingUuid: undefined });
    expect(restricted.metadata.availability).toBe("restricted");
    expect(restricted.metadata.downloadRestrictionReason).toBe("NOT_READY");
    expect(restricted.evidence).toBeUndefined();
    expect(restricted.downloadStatus).toBe("not_attempted");
    const expired = await service.retrieveTranscript({ ...requestBase, meetingId: zoomExpiredTranscript.meetingId, meetingUuid: zoomExpiredTranscript.meetingUuid });
    expect(expired.metadata.availability).toBe("expired");
    expect(expired.metadata.downloadRestrictionReason).toBe("DELETED_OR_TRASHED");
  });

  it("normalizes a direct VTT transcript with attribution and bounded evidence", async () => {
    const result = await new ZoomRecordingTranscriptRetrievalService().retrieveTranscript(requestBase);
    expect(result.downloadStatus).toBe("succeeded");
    expect(result.evidence?.contentStatus).toBe("available");
    expect(result.evidence?.redactionApplied).toBe(true);
    expect(result.evidence?.segments[0]).toEqual(expect.objectContaining({ speaker: "Synthetic Speaker" }));
    expect(result.evidence?.contentBytes).toBeGreaterThan(0);
  });

  it("supports plain text, empty content, and unattributed content", () => {
    const plain = normalizeZoomTranscriptContent({ metadata: zoomTranscriptWithSpeakerAttribution, content: "First line\nSecond line", contentType: "text/plain" });
    expect(plain.segments).toHaveLength(2);
    expect(plain.segments[0].speaker).toBeUndefined();
    const empty = normalizeZoomTranscriptContent({ metadata: zoomTranscriptWithSpeakerAttribution, content: "", contentType: "text/vtt" });
    expect(empty.contentStatus).toBe("empty");
    expect(zoomEmptyTranscriptEvidence.segments).toEqual([]);
  });

  it("redacts bearer tokens, secret assignments, and email addresses from transcript evidence", () => {
    const evidence = normalizeZoomTranscriptContent({
      metadata: zoomTranscriptWithSpeakerAttribution,
      content: "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nBearer abc.def token access_token=secret alice@example.test",
      contentType: "text/vtt"
    });
    expect(JSON.stringify(evidence)).not.toContain("abc.def");
    expect(JSON.stringify(evidence)).not.toContain("alice@example.test");
    expect(JSON.stringify(evidence)).not.toContain("access_token=secret");
  });

  it("rejects unsupported content types, oversized content, malformed VTT, and oversized segments", () => {
    expect(() => normalizeZoomTranscriptContent({ metadata: zoomTranscriptWithSpeakerAttribution, content: "data", contentType: "application/octet-stream" })).toThrow(ZoomRecordingTranscriptError);
    expect(() => normalizeZoomTranscriptContent({ metadata: zoomTranscriptWithSpeakerAttribution, content: "x".repeat(zoomRecordingTranscriptLimits.maxResponseBytes + 1), contentType: "text/plain" })).toThrow("exceeded the safety limit");
    expect(() => normalizeZoomTranscriptContent({ metadata: zoomTranscriptWithSpeakerAttribution, content: "WEBVTT\n\nnot a timing cue", contentType: "text/vtt" })).toThrow();
    expect(() => normalizeZoomTranscriptContent({ metadata: zoomTranscriptWithSpeakerAttribution, content: `WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n${"x".repeat(1_001)}`, contentType: "text/vtt" })).toThrow();
  });

  it("enforces segment and preview limits", () => {
    const content = Array.from({ length: zoomRecordingTranscriptLimits.maxSegments + 1 }, (_, index) => `${index + 1}\n00:00:00.000 --> 00:00:00.100\nline`).join("\n\n");
    expect(() => normalizeZoomTranscriptContent({ metadata: zoomTranscriptWithSpeakerAttribution, content: `WEBVTT\n\n${content}`, contentType: "text/vtt" })).toThrow();
    const preview = normalizeZoomTranscriptContent({ metadata: zoomTranscriptWithSpeakerAttribution, content: "a\n".repeat(100), contentType: "text/plain" });
    expect(preview.textPreview.length).toBeLessThanOrEqual(zoomRecordingTranscriptLimits.maxPreviewLength);
  });

  it("validates HTTPS, approved hosts, private destinations, credentials, ports, and token queries", () => {
    expect(validateZoomDownloadUrl("https://zoom.us/rec/archive/download/synthetic", "future").ok).toBe(true);
    expect(validateZoomDownloadUrl("http://zoom.us/rec/archive/download/synthetic").ok).toBe(false);
    expect(validateZoomDownloadUrl("https://user:pass@zoom.us/rec/archive/download/synthetic").ok).toBe(false);
    for (const host of ["localhost", "127.0.0.1", "10.0.0.1", "169.254.169.254", "[::1]", "metadata.google.internal", "evil.example.test"]) {
      expect(validateZoomDownloadUrl(`https://${host}/rec/download`, "future").ok).toBe(false);
    }
    expect(validateZoomDownloadUrl("https://zoom.us:8443/rec/download", "future").ok).toBe(false);
    expect(validateZoomDownloadUrl("https://zoom.us/rec/download?access_token=secret", "future").ok).toBe(false);
    expect(validateZoomDownloadUrl("https://zoom.example.test/rec/synthetic", "mock").ok).toBe(true);
  });

  it("revalidates every redirect and bounds the chain", () => {
    const allowed = validateZoomRedirectChain("https://zoom.example.test/rec/start", ["https://zoom.example.test/rec/next"], "mock");
    expect(allowed.ok).toBe(true);
    if (allowed.ok) expect(allowed.authorizationForwarding).toBe("disabled-in-mock");
    const disallowed = validateZoomRedirectChain("https://zoom.example.test/rec/start", ["https://evil.example.test/rec/next"], "mock");
    expect(disallowed.ok).toBe(false);
    const tooMany = validateZoomRedirectChain("https://zoom.example.test/rec/start", ["https://zoom.example.test/rec/1", "https://zoom.example.test/rec/2", "https://zoom.example.test/rec/3", "https://zoom.example.test/rec/4"], "mock");
    expect(tooMany).toEqual(expect.objectContaining({ ok: false, code: "zoom_download_redirect_limit" }));
    expect(ZOOM_DOWNLOAD_MAX_REDIRECTS).toBe(3);
  });

  it("never forwards authorization across hosts and does not use query tokens", () => {
    const result = validateZoomRedirectChain("https://zoom.us/rec/start", ["https://api.zoom.us/rec/final"], "future");
    expect(result).toEqual(expect.objectContaining({ ok: true, authorizationForwarding: "blocked-across-hosts" }));
    expect(JSON.stringify(result)).not.toContain("access_token");
  });

  it("handles allowed redirects without performing external HTTP", async () => {
    const service = new ZoomRecordingTranscriptRetrievalService({ transport: new ZoomMockRecordingTranscriptTransport({ scenario: "allowed_redirect" }) });
    const result = await service.retrieveTranscript(requestBase);
    expect(result.downloadStatus).toBe("succeeded");
  });

  it("blocks disallowed redirects and redirect chains beyond the bound", async () => {
    await expect(new ZoomRecordingTranscriptRetrievalService({ transport: new ZoomMockRecordingTranscriptTransport({ scenario: "disallowed_redirect" }) }).retrieveTranscript(requestBase)).rejects.toMatchObject({ code: "zoom_download_url_host" });
    await expect(new ZoomRecordingTranscriptRetrievalService({ transport: new ZoomMockRecordingTranscriptTransport({ scenario: "multiple_redirects" }) }).retrieveTranscript(requestBase)).rejects.toMatchObject({ code: "zoom_download_redirect_limit" });
  });

  it("retries bounded 429 and 5xx responses without production-duration waits", async () => {
    const sleep = vi.fn(async () => undefined);
    const rateLimited = await new ZoomRecordingTranscriptRetrievalService({ transport: new ZoomMockRecordingTranscriptTransport({ scenario: "rate_limited" }), sleep }).retrieveTranscript(requestBase);
    expect(rateLimited.downloadStatus).toBe("succeeded");
    expect(sleep).toHaveBeenCalled();
    const serverError = await new ZoomRecordingTranscriptRetrievalService({ transport: new ZoomMockRecordingTranscriptTransport({ scenario: "server_error" }), sleep }).retrieveTranscript(requestBase);
    expect(serverError.downloadStatus).toBe("succeeded");
  });

  it("normalizes timeout, forbidden, not-found, and exhausted retry errors safely", async () => {
    for (const scenario of ["timeout", "forbidden", "not_found"] as const) {
      await expect(new ZoomRecordingTranscriptRetrievalService({ transport: new ZoomMockRecordingTranscriptTransport({ scenario }), sleep: async () => undefined }).retrieveTranscript(requestBase)).rejects.toBeInstanceOf(ZoomRecordingTranscriptError);
    }
    const exhausted = new ZoomMockRecordingTranscriptTransport({ scenario: "retry_exhausted" });
    await expect(new ZoomRecordingTranscriptRetrievalService({ transport: exhausted, sleep: async () => undefined }).retrieveTranscript({ ...requestBase, correlationId: "synthetic-exhaustion" })).rejects.toMatchObject({ code: "zoom_download_rate_limited", retryable: true });
  });

  it("keeps persistence, AI, Tasks, media, and mutation boundaries disabled", async () => {
    const service = new ZoomRecordingTranscriptRetrievalService();
    const result = await service.retrieveTranscript(requestBase);
    expect(result.metadataInfo).toEqual(expect.objectContaining({ sourceRecordPersistence: "disabled", aiInvocation: "disabled", taskCreation: "disabled", readOnly: true }));
    expect(result.evidence).not.toHaveProperty("rawPayload");
    expect(result.evidence).not.toHaveProperty("mediaBytes");
  });

  it("does not expose raw transcript payloads or credential material through safe errors", () => {
    const error = new ZoomRecordingTranscriptError({ code: "zoom_download_forbidden", message: "Zoom transcript download was forbidden.", statusCode: 403, correlationId: "synthetic-error", providerCode: "3322" });
    expect(JSON.stringify(error.toJSON())).not.toMatch(/access[_-]?token|refresh[_-]?token|Bearer|transcript payload/i);
  });

  it("keeps the provider contract formats and bounds explicit", () => {
    expect(ZOOM_SUPPORTED_TRANSCRIPT_CONTENT_TYPES).toEqual(["text/vtt", "text/plain"]);
    expect(zoomRecordingTranscriptLimits.maxResponseBytes).toBe(128_000);
    expect(zoomRecordingTranscriptLimits.maxSegments).toBe(500);
    expect(zoomRecordingTranscriptLimits.maxSegmentTextLength).toBe(1_000);
  });
});
