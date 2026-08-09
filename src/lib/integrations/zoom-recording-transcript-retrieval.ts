import { isIP } from "node:net";
import type { AuditService } from "@/domains/audit";
import type { InMemoryMetricsRecorder } from "@/domains/observability";
import {
  ZOOM_MAX_REDIRECTS,
  ZOOM_MAX_SEGMENT_TEXT_LENGTH,
  ZOOM_MAX_TEXT_PREVIEW_LENGTH,
  ZOOM_MAX_RECORDINGS_PER_MEETING,
  ZOOM_MAX_TRANSCRIPT_BYTES,
  ZOOM_MAX_TRANSCRIPT_SEGMENTS,
  ZOOM_TRANSCRIPT_SOURCE_TYPE,
  normalizeZoomRecordingMetadata,
  normalizeZoomTranscriptEvidence,
  normalizeZoomTranscriptMetadata,
  type ZoomProviderRecordingInput,
  type ZoomProviderTranscriptInput,
  type ZoomRecordingMetadataContract,
  type ZoomTranscriptEvidenceContract,
  type ZoomTranscriptMetadataContract,
  type ZoomTranscriptSegment
} from "@/lib/integrations/zoom-contracts";
import {
  ZOOM_MEETING_BASE_RETRY_DELAY_MS,
  ZOOM_MEETING_DETAIL_PERMISSION,
  ZOOM_MEETING_MAX_RETRIES,
  ZOOM_MEETING_MAX_RETRY_DELAY_MS,
  ZOOM_MEETING_LIST_PERMISSION,
  type ZoomMeetingRetrievalMode
} from "@/lib/integrations/zoom-meeting-retrieval";
import { zoomMockRecordingInputs, zoomMockTranscriptInputs } from "@/lib/integrations/zoom-mock-fixtures";
import { incrementZoomMetric, recordZoomAudit } from "@/lib/integrations/zoom-observability";

export const ZOOM_RECORDING_FILES_PATH_SUFFIX = "/recordings" as const;
export const ZOOM_TRANSCRIPT_PATH_SUFFIX = "/transcript" as const;
export const ZOOM_RECORDING_FILES_PERMISSION = "cloud_recording:read:list_recording_files" as const;
export const ZOOM_TRANSCRIPT_PERMISSION = "cloud_recording:read:meeting_transcript" as const;
export const ZOOM_DOWNLOAD_TIMEOUT_MS = 10_000;
export const ZOOM_DOWNLOAD_MAX_RESPONSE_BYTES = ZOOM_MAX_TRANSCRIPT_BYTES;
export const ZOOM_DOWNLOAD_MAX_REDIRECTS = ZOOM_MAX_REDIRECTS;
export const ZOOM_APPROVED_DOWNLOAD_HOSTS = ["api.zoom.us", "zoom.us"] as const;
export const ZOOM_MOCK_DOWNLOAD_HOSTS = ["zoom.example.test"] as const;
export const ZOOM_APPROVED_DOWNLOAD_PATH_PREFIX = "/rec/" as const;
export const ZOOM_SUPPORTED_TRANSCRIPT_CONTENT_TYPES = ["text/vtt", "text/plain"] as const;

export type ZoomDownloadValidationMode = "mock" | "future";
export type ZoomTranscriptDownloadScenario =
  | "direct"
  | "allowed_redirect"
  | "disallowed_redirect"
  | "multiple_redirects"
  | "oversized"
  | "unexpected_content_type"
  | "timeout"
  | "rate_limited"
  | "retry_exhausted"
  | "server_error"
  | "forbidden"
  | "not_found"
  | "malformed";

export interface ZoomDownloadValidation {
  ok: true;
  url: string;
  hostname: string;
  mode: ZoomDownloadValidationMode;
  authorizationPolicy: "same-approved-host-only";
  authorizationForwarding: "disabled-in-mock" | "future-same-host-only";
  dnsResolution: "not-performed-in-mock" | "required-before-live";
}

export interface ZoomDownloadValidationFailure {
  ok: false;
  code: string;
  message: string;
}

export interface ZoomTranscriptDownloadResponse {
  statusCode: number;
  contentType: string;
  content: string;
  redirectChain: readonly string[];
}

export interface ZoomRecordingTranscriptTransport {
  listRecordingFiles(input: {
    userId: string;
    providerAccountId?: string;
    meetingId: string;
    meetingUuid?: string;
    correlationId: string;
  }): Promise<readonly ZoomProviderRecordingInput[]>;
  getTranscriptMetadata(input: {
    userId: string;
    providerAccountId?: string;
    meetingId: string;
    meetingUuid?: string;
    correlationId: string;
  }): Promise<ZoomProviderTranscriptInput>;
  downloadTranscriptContent(input: {
    userId: string;
    providerAccountId?: string;
    url: string;
    correlationId: string;
  }): Promise<ZoomTranscriptDownloadResponse>;
}

export interface ZoomRecordingTranscriptSafeLogger {
  info?(event: { provider: "ZOOM"; correlationId: string; operation: string; status: "started" | "succeeded"; message: string }): void;
  warn?(event: { provider: "ZOOM"; correlationId: string; operation: string; statusCode?: number; message: string }): void;
  error?(event: { provider: "ZOOM"; correlationId: string; operation: string; statusCode?: number; message: string }): void;
}

export interface ZoomRecordingMetadataResult {
  source: "zoom_recording_metadata";
  retrievalMode: ZoomMeetingRetrievalMode;
  meetingId: string;
  meetingUuid?: string;
  recordings: ZoomRecordingMetadataContract[];
  metadata: {
    correlationId: string;
    endpoint: `${string}${typeof ZOOM_RECORDING_FILES_PATH_SUFFIX}`;
    readOnly: true;
    skippedNonTranscriptFiles: number;
    sourceRecordPersistence: "disabled";
    recordingMediaDownload: "disabled";
    transcriptContentDownload: "disabled";
  };
}

export interface ZoomTranscriptRetrievalResult {
  source: typeof ZOOM_TRANSCRIPT_SOURCE_TYPE;
  retrievalMode: ZoomMeetingRetrievalMode;
  metadata: ZoomTranscriptMetadataContract;
  evidence?: ZoomTranscriptEvidenceContract;
  downloadStatus: "not_attempted" | "succeeded" | "blocked" | "failed";
  metadataInfo: {
    correlationId: string;
    endpoint: `${string}${typeof ZOOM_TRANSCRIPT_PATH_SUFFIX}`;
    readOnly: true;
    sourceRecordPersistence: "disabled";
    aiInvocation: "disabled";
    taskCreation: "disabled";
  };
}

export class ZoomRecordingTranscriptError extends Error {
  readonly provider = "ZOOM" as const;
  readonly code: string;
  readonly statusCode: number;
  readonly correlationId: string;
  readonly retryable: boolean;
  readonly providerCode?: string;

  constructor(input: { code: string; message: string; statusCode: number; correlationId: string; retryable?: boolean; providerCode?: string }) {
    super(input.message);
    this.name = "ZoomRecordingTranscriptError";
    this.code = input.code;
    this.statusCode = input.statusCode;
    this.correlationId = input.correlationId;
    this.retryable = input.retryable ?? false;
    this.providerCode = input.providerCode;
  }

  toJSON() {
    return {
      name: this.name,
      provider: this.provider,
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
      correlationId: this.correlationId,
      retryable: this.retryable,
      providerCode: this.providerCode
    };
  }
}

const restrictedHostnames = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.google.com",
  "instance-data.ec2.internal",
  "169.254.169.254"
]);

function isBlockedHostname(hostname: string) {
  const normalized = hostname.toLowerCase().replace(/\.$/, "");
  return restrictedHostnames.has(normalized) || normalized.endsWith(".localhost") || normalized.endsWith(".local");
}

function isApprovedDownloadHost(hostname: string, mode: ZoomDownloadValidationMode) {
  const approved = mode === "mock" ? [...ZOOM_APPROVED_DOWNLOAD_HOSTS, ...ZOOM_MOCK_DOWNLOAD_HOSTS] : [...ZOOM_APPROVED_DOWNLOAD_HOSTS];
  return approved.includes(hostname as (typeof approved)[number]);
}

export function validateZoomDownloadUrl(value: string, mode: ZoomDownloadValidationMode = "mock"): ZoomDownloadValidation | ZoomDownloadValidationFailure {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, code: "zoom_download_url_malformed", message: "Zoom download URL is malformed." };
  }
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (parsed.protocol !== "https:") return { ok: false, code: "zoom_download_url_scheme", message: "Zoom download URL must use HTTPS." };
  if (parsed.username || parsed.password) return { ok: false, code: "zoom_download_url_userinfo", message: "Zoom download URL cannot contain credentials." };
  if (parsed.port && parsed.port !== "443") return { ok: false, code: "zoom_download_url_port", message: "Zoom download URL uses an unapproved port." };
  const ipCandidate = hostname.replace(/^\[|\]$/g, "");
  if (isIP(ipCandidate)) return { ok: false, code: "zoom_download_url_ip_literal", message: "Zoom download URL cannot use an IP literal." };
  if (isBlockedHostname(hostname)) return { ok: false, code: "zoom_download_url_private_host", message: "Zoom download URL targets a blocked host." };
  if (!isApprovedDownloadHost(hostname, mode)) return { ok: false, code: "zoom_download_url_host", message: "Zoom download URL host is not approved." };
  if (!parsed.pathname.startsWith(ZOOM_APPROVED_DOWNLOAD_PATH_PREFIX)) return { ok: false, code: "zoom_download_url_path", message: "Zoom download URL path is not approved." };
  if (["access_token", "refresh_token", "download_access_token", "token"].some((key) => parsed.searchParams.has(key))) {
    return { ok: false, code: "zoom_download_url_token_query", message: "Zoom download URL cannot transmit credentials in the query string." };
  }
  return {
    ok: true,
    url: parsed.toString(),
    hostname,
    mode,
    authorizationPolicy: "same-approved-host-only",
    authorizationForwarding: mode === "mock" ? "disabled-in-mock" : "future-same-host-only",
    dnsResolution: mode === "mock" ? "not-performed-in-mock" : "required-before-live"
  };
}

export function validateZoomRedirectChain(initialUrl: string, redirectUrls: readonly string[], mode: ZoomDownloadValidationMode = "mock") {
  if (redirectUrls.length > ZOOM_DOWNLOAD_MAX_REDIRECTS) {
    return { ok: false as const, code: "zoom_download_redirect_limit", message: "Zoom download redirect limit exceeded." };
  }
  const chain = [initialUrl, ...redirectUrls];
  const validated = chain.map((url) => validateZoomDownloadUrl(url, mode));
  const failure = validated.find((item): item is ZoomDownloadValidationFailure => !item.ok);
  if (failure) return failure;
  const destinations = validated as ZoomDownloadValidation[];
  const authorizationForwarding = destinations.every((item, index) => index === 0 || item.hostname === destinations[index - 1].hostname);
  return {
    ok: true as const,
    initial: destinations[0],
    final: destinations[destinations.length - 1],
    redirectCount: redirectUrls.length,
    authorizationForwarding: authorizationForwarding ? (mode === "mock" ? "disabled-in-mock" : "future-same-host-only") : "blocked-across-hosts"
  };
}

function redactTranscriptText(value: string) {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "[redacted-token]")
    .replace(/\b(?:access_token|refresh_token|client_secret|authorization)\s*[:=]\s*[^\s,;]+/gi, "[redacted-secret]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]");
}

function timestampToMs(value: string) {
  const parts = value.split(":").map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return undefined;
  if (parts.length === 2) return Math.round((parts[0] * 60 + parts[1]) * 1_000);
  if (parts.length === 3) return Math.round((parts[0] * 3_600 + parts[1] * 60 + parts[2]) * 1_000);
  return undefined;
}

function enforceContentBounds(content: string) {
  const bytes = new TextEncoder().encode(content).byteLength;
  if (bytes > ZOOM_MAX_TRANSCRIPT_BYTES) throw new ZoomRecordingTranscriptError({ code: "zoom_transcript_too_large", message: "Zoom transcript content exceeded the safety limit.", statusCode: 413, correlationId: "zoom-transcript-normalization", retryable: false });
  return bytes;
}

function parseVtt(content: string): ZoomTranscriptSegment[] {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const segments: ZoomTranscriptSegment[] = [];
  let startOffsetMs: number | undefined;
  let endOffsetMs: number | undefined;
  let cueText: string[] = [];
  const flush = () => {
    const text = redactTranscriptText(cueText.join(" ").replace(/\s+/g, " ").trim());
    if (!text) {
      cueText = [];
      return;
    }
    if (startOffsetMs === undefined || endOffsetMs === undefined) throw new Error("Zoom VTT cue is missing timing offsets.");
    if (text.length > ZOOM_MAX_SEGMENT_TEXT_LENGTH) throw new Error("Zoom transcript segment exceeded the safety limit.");
    const speakerMatch = text.match(/^<v\s+([^>]+)>(.*)$/i);
    segments.push({ startOffsetMs, endOffsetMs, speaker: speakerMatch?.[1]?.trim() || undefined, text: speakerMatch?.[2]?.trim() || text });
    cueText = [];
    startOffsetMs = undefined;
    endOffsetMs = undefined;
  };
  for (const line of lines) {
    if (!line.trim()) {
      flush();
      continue;
    }
    if (/^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/i.test(line)) continue;
    const timing = line.match(/^(\d{2}:)?\d{2}:\d{2}\.\d{3}\s+-->\s+(\d{2}:)?\d{2}:\d{2}\.\d{3}/);
    if (timing) {
      flush();
      const parts = line.split(/\s+-->\s+/);
      startOffsetMs = timestampToMs(parts[0]);
      endOffsetMs = timestampToMs(parts[1].split(/\s+/)[0]);
      continue;
    }
    if (line.includes("-->")) throw new Error("Zoom transcript timing line is malformed.");
    if (!startOffsetMs && segments.length === 0 && /^\d+$/.test(line.trim())) continue;
    cueText.push(line.trim());
  }
  flush();
  if (content.trim() && !content.toUpperCase().includes("WEBVTT") && segments.length === 0) throw new Error("Zoom VTT transcript content is malformed.");
  if (segments.length > ZOOM_MAX_TRANSCRIPT_SEGMENTS) throw new Error("Zoom transcript segment limit exceeded.");
  return segments;
}

function parsePlainText(content: string) {
  const segments = content
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => redactTranscriptText(line.replace(/\s+/g, " ").trim()))
    .filter(Boolean)
    .map((text) => {
      if (text.length > ZOOM_MAX_SEGMENT_TEXT_LENGTH) throw new Error("Zoom transcript segment exceeded the safety limit.");
      return { text };
    });
  if (segments.length > ZOOM_MAX_TRANSCRIPT_SEGMENTS) throw new Error("Zoom transcript segment limit exceeded.");
  return segments;
}

export function normalizeZoomTranscriptContent(input: {
  metadata: ZoomTranscriptMetadataContract;
  content: string;
  contentType: string;
  normalizedAt?: string;
}): ZoomTranscriptEvidenceContract {
  enforceContentBounds(input.content);
  const mediaType = input.contentType.split(";", 1)[0].trim().toLowerCase();
  if (!ZOOM_SUPPORTED_TRANSCRIPT_CONTENT_TYPES.includes(mediaType as (typeof ZOOM_SUPPORTED_TRANSCRIPT_CONTENT_TYPES)[number])) {
    throw new ZoomRecordingTranscriptError({ code: "zoom_transcript_content_type_unsupported", message: "Zoom transcript content type is not supported.", statusCode: 415, correlationId: "zoom-transcript-normalization", retryable: false });
  }
  const segments = mediaType === "text/vtt" ? parseVtt(input.content) : parsePlainText(input.content);
  if (segments.length > ZOOM_MAX_TRANSCRIPT_SEGMENTS) throw new ZoomRecordingTranscriptError({ code: "zoom_transcript_segment_limit", message: "Zoom transcript segment limit exceeded.", statusCode: 413, correlationId: "zoom-transcript-normalization", retryable: false });
  try {
    return normalizeZoomTranscriptEvidence({ metadata: input.metadata, segments, normalizedAt: input.normalizedAt });
  } catch {
    throw new ZoomRecordingTranscriptError({ code: "zoom_transcript_normalization_failed", message: "Zoom transcript content could not be normalized safely.", statusCode: 422, correlationId: "zoom-transcript-normalization", retryable: false });
  }
}

function isTranscriptRecording(input: ZoomProviderRecordingInput) {
  const fileType = input.fileType?.trim().toUpperCase();
  const recordingType = input.recordingType?.trim().toLowerCase() ?? "";
  return fileType === "TRANSCRIPT" || recordingType === "audio_transcript" || recordingType === "transcript";
}

function mapDownloadError(statusCode: number, correlationId: string) {
  const mapping: Record<number, { code: string; message: string; retryable: boolean }> = {
    403: { code: "zoom_download_forbidden", message: "Zoom transcript download was forbidden.", retryable: false },
    404: { code: "zoom_download_not_found", message: "Zoom transcript download was not found.", retryable: false },
    429: { code: "zoom_download_rate_limited", message: "Zoom transcript download was rate limited.", retryable: true },
    500: { code: "zoom_download_provider_error", message: "Zoom transcript download failed at the provider.", retryable: true },
    502: { code: "zoom_download_provider_error", message: "Zoom transcript download failed at the provider.", retryable: true },
    503: { code: "zoom_download_provider_error", message: "Zoom transcript download failed at the provider.", retryable: true }
  };
  const item = mapping[statusCode] ?? { code: "zoom_download_failed", message: "Zoom transcript download failed safely.", retryable: false };
  return new ZoomRecordingTranscriptError({ ...item, statusCode, correlationId });
}

export class ZoomMockRecordingTranscriptTransport implements ZoomRecordingTranscriptTransport {
  private downloadCalls = 0;

  constructor(
    private readonly options: {
      recordings?: readonly ZoomProviderRecordingInput[];
      transcripts?: readonly ZoomProviderTranscriptInput[];
      scenario?: ZoomTranscriptDownloadScenario;
      content?: string;
      contentType?: string;
    } = {}
  ) {}

  async listRecordingFiles() {
    return this.options.recordings ?? zoomMockRecordingInputs;
  }

  async getTranscriptMetadata(input: { meetingId: string; meetingUuid?: string }) {
    const match = (this.options.transcripts ?? zoomMockTranscriptInputs).find((item) => item.meetingId === input.meetingId && (!input.meetingUuid || item.meetingUuid === input.meetingUuid));
    if (!match) throw mapDownloadError(404, "zoom-mock-transcript-metadata");
    return match;
  }

  async downloadTranscriptContent(): Promise<ZoomTranscriptDownloadResponse> {
    this.downloadCalls += 1;
    const scenario = this.options.scenario ?? "direct";
    if (scenario === "timeout") throw new ZoomRecordingTranscriptError({ code: "zoom_download_timeout", message: "Zoom transcript download timed out.", statusCode: 504, correlationId: "zoom-mock-download", retryable: true });
    if ((scenario === "rate_limited" || scenario === "retry_exhausted") && (scenario === "retry_exhausted" || this.downloadCalls <= 2)) throw mapDownloadError(429, "zoom-mock-download");
    if (scenario === "server_error" && this.downloadCalls <= 2) throw mapDownloadError(503, "zoom-mock-download");
    if (scenario === "forbidden") throw mapDownloadError(403, "zoom-mock-download");
    if (scenario === "not_found") throw mapDownloadError(404, "zoom-mock-download");
    const content = this.options.content ?? "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n<v Synthetic Speaker> Synthetic decision recorded.\n";
    if (scenario === "oversized") return { statusCode: 200, contentType: "text/vtt", content: "x".repeat(ZOOM_MAX_TRANSCRIPT_BYTES + 1), redirectChain: [] };
    if (scenario === "unexpected_content_type") return { statusCode: 200, contentType: "application/octet-stream", content, redirectChain: [] };
    if (scenario === "malformed") return { statusCode: 200, contentType: "text/vtt", content: "WEBVTT\n\nnot a timing cue", redirectChain: [] };
    if (scenario === "allowed_redirect") return { statusCode: 200, contentType: this.options.contentType ?? "text/vtt", content, redirectChain: ["https://zoom.example.test/rec/redirected-transcript"] };
    if (scenario === "disallowed_redirect") return { statusCode: 200, contentType: this.options.contentType ?? "text/vtt", content, redirectChain: ["https://evil.example.test/rec/redirected-transcript"] };
    if (scenario === "multiple_redirects") return { statusCode: 200, contentType: this.options.contentType ?? "text/vtt", content, redirectChain: ["https://zoom.example.test/rec/1", "https://zoom.example.test/rec/2", "https://zoom.example.test/rec/3", "https://zoom.example.test/rec/4"] };
    return { statusCode: 200, contentType: this.options.contentType ?? "text/vtt", content, redirectChain: [] };
  }
}

export class ZoomRecordingTranscriptRetrievalService {
  constructor(private readonly options: { transport?: ZoomRecordingTranscriptTransport; logger?: ZoomRecordingTranscriptSafeLogger; downloadMode?: ZoomDownloadValidationMode; sleep?: (ms: number) => Promise<void>; auditService?: AuditService; metrics?: InMemoryMetricsRecorder } = {}) {}

  async retrieveRecordingMetadata(input: { userId: string; providerAccountId?: string; meetingId: string; meetingUuid?: string; retrievalMode: ZoomMeetingRetrievalMode; correlationId: string }): Promise<ZoomRecordingMetadataResult> {
    if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_recording_metadata_retrieval_started", status: "started", correlationId: input.correlationId, metadata: { mode: input.retrievalMode, readOnly: true } });
    if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_recording_metadata_outcome_count", { status: "started", mode: input.retrievalMode });
    const transport = this.options.transport ?? new ZoomMockRecordingTranscriptTransport();
    this.options.logger?.info?.({ provider: "ZOOM", correlationId: input.correlationId, operation: "recording-metadata", status: "started", message: "Zoom recording metadata retrieval started." });
    const files = (await transport.listRecordingFiles(input)).slice(0, ZOOM_MAX_RECORDINGS_PER_MEETING);
    const candidates = files.filter(isTranscriptRecording).map((file) => normalizeZoomRecordingMetadata({ ...file, meetingId: file.meetingId ?? input.meetingId, meetingUuid: file.meetingUuid ?? input.meetingUuid }));
    const result = {
      source: "zoom_recording_metadata" as const,
      retrievalMode: input.retrievalMode,
      meetingId: input.meetingId,
      meetingUuid: input.meetingUuid,
      recordings: candidates,
      metadata: {
        correlationId: input.correlationId,
        endpoint: `/meetings/${encodeURIComponent(input.meetingId)}${ZOOM_RECORDING_FILES_PATH_SUFFIX}` as `${string}${typeof ZOOM_RECORDING_FILES_PATH_SUFFIX}`,
        readOnly: true as const,
        skippedNonTranscriptFiles: files.length - candidates.length,
        sourceRecordPersistence: "disabled" as const,
        recordingMediaDownload: "disabled" as const,
        transcriptContentDownload: "disabled" as const
      }
    };
    this.options.logger?.info?.({ provider: "ZOOM", correlationId: input.correlationId, operation: "recording-metadata", status: "succeeded", message: "Zoom recording metadata retrieval succeeded." });
    if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_recording_metadata_retrieval_succeeded", status: "succeeded", correlationId: input.correlationId, metadata: { mode: input.retrievalMode, recordingCount: candidates.length, readOnly: true } });
    if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_recording_metadata_outcome_count", { status: "succeeded", mode: input.retrievalMode });
    return result;
  }

  async retrieveTranscript(input: { userId: string; providerAccountId?: string; meetingId: string; meetingUuid?: string; retrievalMode: ZoomMeetingRetrievalMode; correlationId: string; normalizedAt?: string }): Promise<ZoomTranscriptRetrievalResult> {
    if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_transcript_retrieval_started", status: "started", correlationId: input.correlationId, metadata: { mode: input.retrievalMode, readOnly: true } });
    if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_transcript_availability_count", { status: "started", mode: input.retrievalMode });
    const transport = this.options.transport ?? new ZoomMockRecordingTranscriptTransport();
    const metadataInput = await transport.getTranscriptMetadata(input);
    const metadata = normalizeZoomTranscriptMetadata({ ...metadataInput, meetingId: metadataInput.meetingId ?? input.meetingId, meetingUuid: metadataInput.meetingUuid ?? input.meetingUuid });
    const metadataInfo = {
      correlationId: input.correlationId,
      endpoint: `/meetings/${encodeURIComponent(input.meetingId)}${ZOOM_TRANSCRIPT_PATH_SUFFIX}` as `${string}${typeof ZOOM_TRANSCRIPT_PATH_SUFFIX}`,
      readOnly: true as const,
      sourceRecordPersistence: "disabled" as const,
      aiInvocation: "disabled" as const,
      taskCreation: "disabled" as const
    };
    if (metadata.availability !== "available" || !metadata.downloadReference) {
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_transcript_availability_result", status: "skipped", correlationId: input.correlationId, metadata: { mode: input.retrievalMode, availability: metadata.availability, downloadAttempted: false } });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_transcript_availability_count", { status: metadata.availability, mode: input.retrievalMode });
      return { source: ZOOM_TRANSCRIPT_SOURCE_TYPE, retrievalMode: input.retrievalMode, metadata, downloadStatus: "not_attempted", metadataInfo };
    }
    const validation = validateZoomDownloadUrl(metadata.downloadReference.url, this.options.downloadMode ?? "mock");
    if (!validation.ok) {
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_download_validation_failed", status: "blocked", correlationId: input.correlationId, metadata: { mode: this.options.downloadMode ?? "mock" }, warningCode: validation.code });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_download_validation_count", { status: "failed", mode: this.options.downloadMode ?? "mock" });
      throw new ZoomRecordingTranscriptError({ code: validation.code, message: validation.message, statusCode: 400, correlationId: input.correlationId, retryable: false });
    }
    if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_download_validation_succeeded", status: "succeeded", correlationId: input.correlationId, metadata: { mode: validation.mode, authForwardingPolicy: validation.authorizationForwarding } });
    if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_download_validation_count", { status: "succeeded", mode: validation.mode });
    const download = await this.downloadWithRetry({ ...input, url: validation.url }, transport);
    const redirectValidation = validateZoomRedirectChain(validation.url, download.redirectChain, this.options.downloadMode ?? "mock");
    if (!redirectValidation.ok) {
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_download_redirect_validation_failed", status: "blocked", correlationId: input.correlationId, metadata: { mode: this.options.downloadMode ?? "mock" }, warningCode: redirectValidation.code });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_download_redirect_rejection_count", { status: "blocked", mode: this.options.downloadMode ?? "mock" });
      throw new ZoomRecordingTranscriptError({ code: redirectValidation.code, message: redirectValidation.message, statusCode: 400, correlationId: input.correlationId, retryable: false });
    }
    if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_download_redirect_rejection_count", { status: "passed", mode: this.options.downloadMode ?? "mock" });
    if (download.statusCode < 200 || download.statusCode >= 300) throw mapDownloadError(download.statusCode, input.correlationId);
    try {
      const evidence = normalizeZoomTranscriptContent({ metadata, content: download.content, contentType: download.contentType, normalizedAt: input.normalizedAt });
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_transcript_retrieval_succeeded", status: "succeeded", correlationId: input.correlationId, metadata: { mode: input.retrievalMode, downloadStatus: "succeeded", segmentCount: evidence.segments.length, contentBytes: evidence.contentBytes } });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_transcript_availability_count", { status: "succeeded", mode: input.retrievalMode });
      return { source: ZOOM_TRANSCRIPT_SOURCE_TYPE, retrievalMode: input.retrievalMode, metadata, evidence, downloadStatus: "succeeded", metadataInfo };
    } catch (error) {
      if (error instanceof ZoomRecordingTranscriptError) {
        if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_transcript_validation_failed", status: "failed", correlationId: input.correlationId, metadata: { mode: input.retrievalMode, statusCode: error.statusCode }, warningCode: error.code });
        if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_transcript_availability_count", { status: "failed", mode: input.retrievalMode });
        throw new ZoomRecordingTranscriptError({ code: error.code, message: error.message, statusCode: error.statusCode, correlationId: input.correlationId, retryable: error.retryable, providerCode: error.providerCode });
      }
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_transcript_validation_failed", status: "failed", correlationId: input.correlationId, metadata: { mode: input.retrievalMode, statusCode: 422 }, warningCode: "zoom_transcript_normalization_failed" });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_transcript_availability_count", { status: "failed", mode: input.retrievalMode });
      throw new ZoomRecordingTranscriptError({ code: "zoom_transcript_normalization_failed", message: "Zoom transcript content could not be normalized safely.", statusCode: 422, correlationId: input.correlationId, retryable: false });
    }
  }

  private async downloadWithRetry(input: { userId: string; providerAccountId?: string; url: string; correlationId: string }, transport: ZoomRecordingTranscriptTransport) {
    let attempt = 0;
    while (true) {
      try {
        return await transport.downloadTranscriptContent(input);
      } catch (error) {
        if (!(error instanceof ZoomRecordingTranscriptError) || !error.retryable || attempt >= ZOOM_MEETING_MAX_RETRIES) throw error;
        const delay = Math.min(ZOOM_MEETING_BASE_RETRY_DELAY_MS * 2 ** attempt, ZOOM_MEETING_MAX_RETRY_DELAY_MS);
        this.options.logger?.warn?.({ provider: "ZOOM", correlationId: input.correlationId, operation: "transcript-download", statusCode: error.statusCode, message: "Zoom transcript download will retry." });
        await (this.options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms))))(delay);
        attempt += 1;
      }
    }
  }
}

export const zoomRecordingTranscriptLimits = {
  maxResponseBytes: ZOOM_DOWNLOAD_MAX_RESPONSE_BYTES,
  maxSegments: ZOOM_MAX_TRANSCRIPT_SEGMENTS,
  maxSegmentTextLength: ZOOM_MAX_SEGMENT_TEXT_LENGTH,
  maxPreviewLength: ZOOM_MAX_TEXT_PREVIEW_LENGTH,
  maxRedirects: ZOOM_DOWNLOAD_MAX_REDIRECTS,
  timeoutMs: ZOOM_DOWNLOAD_TIMEOUT_MS,
  maxRetries: ZOOM_MEETING_MAX_RETRIES,
  recordingListPermission: ZOOM_RECORDING_FILES_PERMISSION,
  transcriptPermission: ZOOM_TRANSCRIPT_PERMISSION,
  meetingListPermission: ZOOM_MEETING_LIST_PERMISSION,
  meetingDetailPermission: ZOOM_MEETING_DETAIL_PERMISSION
} as const;
