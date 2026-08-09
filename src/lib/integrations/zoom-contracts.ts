import { z } from "zod";

/** Stable provider and Source Record labels reserved for later Zoom ingestion. */
export const ZOOM_PROVIDER = "ZOOM" as const;
export const ZOOM_MEETING_SOURCE_TYPE = "zoom_meeting" as const;
export const ZOOM_TRANSCRIPT_SOURCE_TYPE = "zoom_transcript" as const;

/** Bounded limits for the future mock-first Zoom retrieval adapters. */
export const ZOOM_MAX_WINDOW_DAYS = 31;
export const ZOOM_DEFAULT_PAGE_SIZE = 25;
export const ZOOM_MAX_PAGE_SIZE = 50;
export const ZOOM_MAX_PAGES = 4;
export const ZOOM_MAX_MEETINGS = 100;
export const ZOOM_MAX_RECORDINGS_PER_MEETING = 10;
export const ZOOM_MAX_TRANSCRIPTS_PER_MEETING = 10;
export const ZOOM_MAX_TRANSCRIPT_BYTES = 128_000;
export const ZOOM_MAX_TRANSCRIPT_SEGMENTS = 500;
export const ZOOM_MAX_SEGMENT_TEXT_LENGTH = 1_000;
export const ZOOM_MAX_TEXT_PREVIEW_LENGTH = 8_000;
export const ZOOM_MAX_IDENTIFIER_LENGTH = 512;
export const ZOOM_MAX_TITLE_LENGTH = 300;
export const ZOOM_MAX_DISPLAY_NAME_LENGTH = 120;
export const ZOOM_MAX_TIME_ZONE_LENGTH = 64;
export const ZOOM_MAX_DOWNLOAD_URL_LENGTH = 2_048;
export const ZOOM_MAX_REDIRECTS = 3;
export const ZOOM_MAX_RECORDING_FILE_SIZE_BYTES = 1_000_000_000_000;

const identifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(ZOOM_MAX_IDENTIFIER_LENGTH)
  .refine((value) => !/[\r\n]/.test(value), "Identifiers cannot contain line breaks.");

const titleSchema = z.string().trim().min(1).max(ZOOM_MAX_TITLE_LENGTH);
const displayNameSchema = z.string().trim().min(1).max(ZOOM_MAX_DISPLAY_NAME_LENGTH);
const timeZoneSchema = z.string().trim().min(1).max(ZOOM_MAX_TIME_ZONE_LENGTH);
const isoTimestampSchema = z.string().datetime({ offset: true });
const downloadUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(ZOOM_MAX_DOWNLOAD_URL_LENGTH)
  .refine((value) => !/[\r\n]/.test(value), "Download references cannot contain line breaks.");

export type ZoomMeetingType = "instant" | "scheduled" | "recurring" | "personal" | "occurrence" | "unknown";
export type ZoomRecordingAvailability = "available" | "unavailable" | "not_ready" | "expired" | "restricted" | "unknown";
export type ZoomTranscriptAvailability = ZoomRecordingAvailability;
export type ZoomTranscriptEligibility = "eligible" | "ineligible" | "unknown";
export type ZoomSpeakerAttribution = "available" | "unavailable" | "unknown";
export type ZoomTranscriptContentFormat = "text/vtt" | "text/plain" | "application/json" | "unknown";
export type ZoomTranscriptRestrictionReason = "DELETED_OR_TRASHED" | "UNSUPPORTED" | "NO_TRANSCRIPT_DATA" | "NOT_READY" | "unknown";
export type ZoomRecordingType = "audio" | "video" | "shared_screen" | "transcript" | "unknown";
export type ZoomTranscriptContentStatus = "available" | "empty" | "unavailable";

export interface ZoomDateTime {
  dateTime: string;
  timeZone: string;
  instant: string;
}

export interface ZoomMeetingRecurrence {
  seriesMeetingId?: string;
  occurrenceId?: string;
  occurrenceStart?: ZoomDateTime;
  occurrenceKey?: string;
}

/** Provider-neutral meeting evidence. Raw Zoom meeting payloads are not part of this contract. */
export interface ZoomMeetingContract {
  meetingId: string;
  meetingUuid?: string;
  title: string;
  start: ZoomDateTime;
  scheduledDurationMinutes: number;
  timeZone: string;
  meetingType: ZoomMeetingType;
  hostDisplayName?: string;
  createdAt?: string;
  recurrence?: ZoomMeetingRecurrence;
  recordingAvailability: ZoomRecordingAvailability;
  transcriptAvailability: ZoomTranscriptAvailability;
}

/** A provider reference is deliberately untrusted and is never fetched by Phase 4.1. */
export interface ZoomUntrustedDownloadReference {
  url: string;
  trust: "untrusted_provider_reference";
  requiresAuthorization: boolean;
}

/** Minimum recording metadata needed to locate transcript artifacts. */
export interface ZoomRecordingMetadataContract {
  meetingId: string;
  meetingUuid?: string;
  recordingId?: string;
  recordingType: ZoomRecordingType;
  start?: ZoomDateTime;
  end?: ZoomDateTime;
  fileType?: string;
  fileExtension?: string;
  fileSizeBytes?: number;
  availability: ZoomRecordingAvailability;
  transcriptRelationship: "available" | "possible" | "none" | "unknown";
  downloadReference?: ZoomUntrustedDownloadReference;
}

/** Provider-neutral transcript metadata; speaker attribution remains optional. */
export interface ZoomTranscriptMetadataContract {
  meetingId: string;
  meetingUuid?: string;
  transcriptId?: string;
  recordingId?: string;
  createdAt?: string;
  expiresAt?: string;
  downloadRestrictionReason?: ZoomTranscriptRestrictionReason;
  contentFormat: ZoomTranscriptContentFormat;
  availability: ZoomTranscriptAvailability;
  eligibility: ZoomTranscriptEligibility;
  speakerAttribution: ZoomSpeakerAttribution;
  downloadReference?: ZoomUntrustedDownloadReference;
}

export interface ZoomTranscriptSegment {
  startOffsetMs?: number;
  endOffsetMs?: number;
  speaker?: string;
  text: string;
}

/** Bounded normalized transcript evidence; raw Zoom payloads and raw retention are excluded. */
export interface ZoomTranscriptEvidenceContract {
  metadata: ZoomTranscriptMetadataContract;
  segments: readonly ZoomTranscriptSegment[];
  textPreview: string;
  contentBytes: number;
  contentStatus: ZoomTranscriptContentStatus;
  normalizedAt: string;
  redactionApplied: true;
}

/** Selected provider fields at the normalization boundary only. */
export interface ZoomProviderMeetingInput {
  id?: string | number | null;
  uuid?: string | null;
  topic?: string | null;
  startTime?: string | null;
  duration?: number | null;
  timezone?: string | null;
  type?: number | string | null;
  hostName?: string | null;
  createdAt?: string | null;
  recordingAvailable?: boolean | null;
  transcriptAvailable?: boolean | null;
  recurrence?: {
    seriesMeetingId?: string | null;
    occurrenceId?: string | null;
    occurrenceStart?: string | null;
    occurrenceTimeZone?: string | null;
  } | null;
}

/** Selected recording fields at the normalization boundary only. */
export interface ZoomProviderRecordingInput {
  meetingId?: string | number | null;
  meetingUuid?: string | null;
  id?: string | null;
  recordingType?: string | null;
  recordingStart?: string | null;
  recordingEnd?: string | null;
  fileType?: string | null;
  fileExtension?: string | null;
  fileSize?: number | null;
  status?: string | null;
  downloadUrl?: string | null;
  transcriptAvailable?: boolean | null;
}

/** Selected transcript fields at the normalization boundary only. */
export interface ZoomProviderTranscriptInput {
  meetingId?: string | number | null;
  meetingUuid?: string | null;
  transcriptId?: string | null;
  recordingId?: string | null;
  transcriptCreatedTime?: string | null;
  autoDeleteDate?: string | null;
  canDownload?: boolean | null;
  downloadRestrictionReason?: ZoomTranscriptRestrictionReason | string | null;
  downloadUrl?: string | null;
  contentFormat?: string | null;
  speakerAttribution?: boolean | null;
}

const zoomDateTimeSchema = z.object({
  dateTime: isoTimestampSchema,
  timeZone: timeZoneSchema,
  instant: isoTimestampSchema
});

const zoomMeetingRecurrenceSchema = z
  .object({
    seriesMeetingId: identifierSchema.optional(),
    occurrenceId: identifierSchema.optional(),
    occurrenceStart: zoomDateTimeSchema.optional(),
    occurrenceKey: identifierSchema.optional()
  })
  .strict()
  .refine((value) => Boolean(value.seriesMeetingId || value.occurrenceStart || value.occurrenceKey), "Recurrence requires an occurrence identity field.");

const zoomDownloadReferenceSchema = z
  .object({
    url: downloadUrlSchema,
    trust: z.literal("untrusted_provider_reference"),
    requiresAuthorization: z.boolean()
  })
  .strict();

export const zoomMeetingContractSchema = z
  .object({
    meetingId: identifierSchema,
    meetingUuid: identifierSchema.optional(),
    title: titleSchema,
    start: zoomDateTimeSchema,
    scheduledDurationMinutes: z.number().int().positive().max(1_440),
    timeZone: timeZoneSchema,
    meetingType: z.enum(["instant", "scheduled", "recurring", "personal", "occurrence", "unknown"]),
    hostDisplayName: displayNameSchema.optional(),
    createdAt: isoTimestampSchema.optional(),
    recurrence: zoomMeetingRecurrenceSchema.optional(),
    recordingAvailability: z.enum(["available", "unavailable", "not_ready", "expired", "restricted", "unknown"]),
    transcriptAvailability: z.enum(["available", "unavailable", "not_ready", "expired", "restricted", "unknown"])
  })
  .strict();

export const zoomRecordingMetadataSchema = z
  .object({
    meetingId: identifierSchema,
    meetingUuid: identifierSchema.optional(),
    recordingId: identifierSchema.optional(),
    recordingType: z.enum(["audio", "video", "shared_screen", "transcript", "unknown"]),
    start: zoomDateTimeSchema.optional(),
    end: zoomDateTimeSchema.optional(),
    fileType: identifierSchema.optional(),
    fileExtension: identifierSchema.optional(),
    fileSizeBytes: z.number().int().nonnegative().max(ZOOM_MAX_RECORDING_FILE_SIZE_BYTES).optional(),
    availability: z.enum(["available", "unavailable", "not_ready", "expired", "restricted", "unknown"]),
    transcriptRelationship: z.enum(["available", "possible", "none", "unknown"]),
    downloadReference: zoomDownloadReferenceSchema.optional()
  })
  .strict()
  .superRefine((value, context) => {
    if (value.start && value.end && new Date(value.end.instant).getTime() < new Date(value.start.instant).getTime()) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["end"], message: "Recording end must not precede recording start." });
    }
  });

export const zoomTranscriptMetadataSchema = z
  .object({
    meetingId: identifierSchema,
    meetingUuid: identifierSchema.optional(),
    transcriptId: identifierSchema.optional(),
    recordingId: identifierSchema.optional(),
    createdAt: isoTimestampSchema.optional(),
    expiresAt: isoTimestampSchema.optional(),
    downloadRestrictionReason: z.enum(["DELETED_OR_TRASHED", "UNSUPPORTED", "NO_TRANSCRIPT_DATA", "NOT_READY", "unknown"]).optional(),
    contentFormat: z.enum(["text/vtt", "text/plain", "application/json", "unknown"]),
    availability: z.enum(["available", "unavailable", "not_ready", "expired", "restricted", "unknown"]),
    eligibility: z.enum(["eligible", "ineligible", "unknown"]),
    speakerAttribution: z.enum(["available", "unavailable", "unknown"]),
    downloadReference: zoomDownloadReferenceSchema.optional()
  })
  .strict()
  .superRefine((value, context) => {
    if (value.createdAt && value.expiresAt && new Date(value.expiresAt).getTime() <= new Date(value.createdAt).getTime()) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["expiresAt"], message: "Transcript expiry must be after creation." });
    }
    if (value.availability === "available" && !value.transcriptId && !value.recordingId && !value.createdAt) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["transcriptId"], message: "Available transcript metadata requires a stable artifact discriminator." });
    }
  });

const zoomTranscriptSegmentSchema = z
  .object({
    startOffsetMs: z.number().int().nonnegative().optional(),
    endOffsetMs: z.number().int().nonnegative().optional(),
    speaker: displayNameSchema.optional(),
    text: z.string().trim().min(1).max(ZOOM_MAX_SEGMENT_TEXT_LENGTH)
  })
  .strict()
  .superRefine((value, context) => {
    if (value.startOffsetMs !== undefined && value.endOffsetMs !== undefined && value.endOffsetMs < value.startOffsetMs) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["endOffsetMs"], message: "Segment end must not precede segment start." });
    }
  });

export const zoomTranscriptEvidenceSchema = z
  .object({
    metadata: zoomTranscriptMetadataSchema,
    segments: z.array(zoomTranscriptSegmentSchema).max(ZOOM_MAX_TRANSCRIPT_SEGMENTS),
    textPreview: z.string().max(ZOOM_MAX_TEXT_PREVIEW_LENGTH),
    contentBytes: z.number().int().nonnegative().max(ZOOM_MAX_TRANSCRIPT_BYTES),
    contentStatus: z.enum(["available", "empty", "unavailable"]),
    normalizedAt: isoTimestampSchema,
    redactionApplied: z.literal(true)
  })
  .strict();

export class ZoomContractValidationError extends Error {
  readonly issues: z.ZodIssue[];

  constructor(message: string, issues: z.ZodIssue[]) {
    super(message);
    this.name = "ZoomContractValidationError";
    this.issues = issues;
  }
}

function parseContract<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ZoomContractValidationError(`${label} contract is invalid.`, result.error.issues);
  return result.data;
}

function safeOptionalString(value: string | null | undefined) {
  const normalized = value?.trim();
  return normalized || undefined;
}

function safeIdentifier(value: string | number | null | undefined, label: string) {
  const normalized = value === null || value === undefined ? undefined : String(value).trim();
  if (!normalized) throw new ZoomContractValidationError(`${label} is required.`, []);
  return parseContract(identifierSchema, normalized, label);
}

function toIsoTimestamp(value: string, label: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new ZoomContractValidationError(`${label} timestamp is invalid.`, []);
  return parsed.toISOString();
}

function normalizeDateTime(dateTime: string, timeZone = "UTC"): ZoomDateTime {
  const instant = toIsoTimestamp(dateTime, "Zoom date-time");
  return { dateTime, timeZone: timeZone.trim() || "UTC", instant };
}

function normalizeMeetingType(type: number | string | null | undefined): ZoomMeetingType {
  if (type === 1 || type === "instant") return "instant";
  if (type === 2 || type === "scheduled") return "scheduled";
  if (type === 3 || type === 8 || type === "recurring") return "recurring";
  if (type === 4 || type === "personal") return "personal";
  return "unknown";
}

function normalizeRecordingAvailability(value: boolean | null | undefined, status?: string | null): ZoomRecordingAvailability {
  if (value === true) return "available";
  if (value === false) return "unavailable";
  const normalized = status?.trim().toLowerCase();
  if (normalized === "completed" || normalized === "available") return "available";
  if (normalized === "processing" || normalized === "in_progress") return "not_ready";
  if (normalized === "deleted" || normalized === "expired") return "expired";
  return "unknown";
}

function normalizeDownloadReference(url: string | null | undefined): ZoomUntrustedDownloadReference | undefined {
  const normalized = safeOptionalString(url);
  return normalized
    ? { url: parseContract(downloadUrlSchema, normalized, "Zoom download reference"), trust: "untrusted_provider_reference", requiresAuthorization: true }
    : undefined;
}

function normalizeTranscriptRestrictionReason(value: string | null | undefined): ZoomTranscriptRestrictionReason | undefined {
  const normalized = value?.trim().toUpperCase();
  if (normalized === "DELETED_OR_TRASHED" || normalized === "UNSUPPORTED" || normalized === "NO_TRANSCRIPT_DATA" || normalized === "NOT_READY") return normalized;
  return value ? "unknown" : undefined;
}

function encodeIdentityPart(value: string) {
  return encodeURIComponent(parseContract(identifierSchema, value, "Zoom identity component"));
}

/** Stable Zoom meeting identity: meeting ID identifies the scheduled object; UUID disambiguates an occurrence. */
export function buildZoomMeetingSourceRecordIdentity(input: { meetingId: string; meetingUuid?: string }) {
  const meetingId = encodeIdentityPart(input.meetingId);
  const meetingUuid = input.meetingUuid ? `:uuid:${encodeIdentityPart(input.meetingUuid)}` : "";
  return { provider: ZOOM_PROVIDER, sourceType: ZOOM_MEETING_SOURCE_TYPE, externalId: `meeting:${meetingId}${meetingUuid}` } as const;
}

/** Stable transcript identity uses provider transcript/recording ID, then creation time, never a download URL. */
export function buildZoomTranscriptSourceRecordIdentity(input: {
  meetingId: string;
  meetingUuid?: string;
  transcriptId?: string;
  recordingId?: string;
  createdAt?: string;
}) {
  const meetingIdentity = buildZoomMeetingSourceRecordIdentity({ meetingId: input.meetingId, meetingUuid: input.meetingUuid }).externalId;
  const artifact = input.transcriptId ?? input.recordingId ?? input.createdAt;
  if (!artifact) throw new ZoomContractValidationError("Zoom transcript identity requires transcriptId, recordingId, or createdAt.", []);
  return {
    provider: ZOOM_PROVIDER,
    sourceType: ZOOM_TRANSCRIPT_SOURCE_TYPE,
    externalId: `${meetingIdentity}:transcript:${encodeIdentityPart(artifact)}`
  } as const;
}

/** Supporting recording identity; recording metadata is not a Source Record in Phase 4.1. */
export function buildZoomRecordingEvidenceIdentity(input: { meetingId: string; meetingUuid?: string; recordingId?: string; start?: string; fileType?: string }) {
  const meetingIdentity = buildZoomMeetingSourceRecordIdentity({ meetingId: input.meetingId, meetingUuid: input.meetingUuid }).externalId;
  const artifact = input.recordingId ?? (input.start ? `${input.start}:${input.fileType ?? "unknown"}` : undefined);
  if (!artifact) throw new ZoomContractValidationError("Zoom recording identity requires recordingId or recording start.", []);
  return `${meetingIdentity}:recording:${encodeIdentityPart(artifact)}`;
}

export function parseZoomMeetingContract(value: unknown): ZoomMeetingContract {
  return parseContract(zoomMeetingContractSchema, value, "Zoom meeting");
}

export function parseZoomRecordingMetadata(value: unknown): ZoomRecordingMetadataContract {
  return parseContract(zoomRecordingMetadataSchema, value, "Zoom recording metadata");
}

export function parseZoomTranscriptMetadata(value: unknown): ZoomTranscriptMetadataContract {
  return parseContract(zoomTranscriptMetadataSchema, value, "Zoom transcript metadata");
}

export function parseZoomTranscriptEvidence(value: unknown): ZoomTranscriptEvidenceContract {
  const parsed = parseContract(zoomTranscriptEvidenceSchema, value, "Zoom transcript evidence");
  const computedBytes = new TextEncoder().encode(parsed.segments.map((segment) => segment.text).join("\n")).byteLength;
  if (parsed.contentBytes !== computedBytes) throw new ZoomContractValidationError("Zoom transcript contentBytes does not match normalized segments.", []);
  if (parsed.metadata.availability !== "available" && parsed.contentStatus !== "unavailable") {
    throw new ZoomContractValidationError("Unavailable Zoom transcript content cannot be marked as successful evidence.", []);
  }
  if (parsed.contentStatus === "available" && parsed.segments.length === 0) {
    throw new ZoomContractValidationError("Available Zoom transcript evidence requires content segments.", []);
  }
  return parsed;
}

export function normalizeZoomMeeting(input: ZoomProviderMeetingInput): ZoomMeetingContract {
  const meetingId = safeIdentifier(input.id, "Zoom meeting identifier");
  const startTime = safeOptionalString(input.startTime);
  if (!startTime) throw new ZoomContractValidationError("Zoom meeting normalization requires startTime.", []);
  const duration = input.duration ?? 0;
  if (!Number.isInteger(duration) || duration <= 0) throw new ZoomContractValidationError("Zoom meeting duration must be a positive integer.", []);
  const timeZone = safeOptionalString(input.timezone) ?? "UTC";
  const occurrenceStart = safeOptionalString(input.recurrence?.occurrenceStart);
  const recurrence = input.recurrence
    ? {
        seriesMeetingId: safeOptionalString(input.recurrence.seriesMeetingId),
        occurrenceId: safeOptionalString(input.recurrence.occurrenceId),
        occurrenceStart: occurrenceStart ? normalizeDateTime(occurrenceStart, input.recurrence.occurrenceTimeZone ?? timeZone) : undefined,
        occurrenceKey: input.recurrence.occurrenceId
          ? `${meetingId}:${safeOptionalString(input.recurrence.occurrenceId)}`
          : occurrenceStart
            ? `${meetingId}:${new Date(occurrenceStart).toISOString()}`
            : undefined
      }
    : undefined;
  const isOccurrence = Boolean(recurrence?.occurrenceId || recurrence?.occurrenceStart);
  return parseZoomMeetingContract({
    meetingId,
    meetingUuid: safeOptionalString(input.uuid),
    title: safeOptionalString(input.topic) ?? "(No subject)",
    start: normalizeDateTime(startTime, timeZone),
    scheduledDurationMinutes: duration,
    timeZone,
    meetingType: isOccurrence ? "occurrence" : normalizeMeetingType(input.type),
    hostDisplayName: safeOptionalString(input.hostName),
    createdAt: input.createdAt ? toIsoTimestamp(input.createdAt, "Zoom meeting creation") : undefined,
    recurrence,
    recordingAvailability: normalizeRecordingAvailability(input.recordingAvailable),
    transcriptAvailability: input.transcriptAvailable === true ? "available" : input.transcriptAvailable === false ? "unavailable" : "unknown"
  });
}

export function normalizeZoomRecordingMetadata(input: ZoomProviderRecordingInput): ZoomRecordingMetadataContract {
  const meetingId = safeIdentifier(input.meetingId, "Zoom recording meeting identifier");
  const recordingType = input.recordingType?.trim().toLowerCase();
  const start = input.recordingStart ? normalizeDateTime(input.recordingStart) : undefined;
  const end = input.recordingEnd ? normalizeDateTime(input.recordingEnd) : undefined;
  const availability = normalizeRecordingAvailability(undefined, input.status);
  return parseZoomRecordingMetadata({
    meetingId,
    meetingUuid: safeOptionalString(input.meetingUuid),
    recordingId: safeOptionalString(input.id),
    recordingType: recordingType?.includes("audio") ? "audio" : recordingType?.includes("video") ? "video" : recordingType?.includes("screen") ? "shared_screen" : recordingType?.includes("transcript") ? "transcript" : "unknown",
    start,
    end,
    fileType: safeOptionalString(input.fileType),
    fileExtension: safeOptionalString(input.fileExtension),
    fileSizeBytes: input.fileSize ?? undefined,
    availability,
    transcriptRelationship: input.transcriptAvailable === true || recordingType?.includes("transcript") ? "available" : input.transcriptAvailable === false ? "none" : "possible",
    downloadReference: normalizeDownloadReference(input.downloadUrl)
  });
}

export function normalizeZoomTranscriptMetadata(input: ZoomProviderTranscriptInput): ZoomTranscriptMetadataContract {
  const meetingId = safeIdentifier(input.meetingId, "Zoom transcript meeting identifier");
  const createdAt = input.transcriptCreatedTime ? toIsoTimestamp(input.transcriptCreatedTime, "Zoom transcript creation") : undefined;
  const expiresAt = input.autoDeleteDate ? toIsoTimestamp(input.autoDeleteDate, "Zoom transcript expiration") : undefined;
  const downloadRestrictionReason = normalizeTranscriptRestrictionReason(input.downloadRestrictionReason);
  const availability: ZoomTranscriptAvailability = input.canDownload === true
    ? "available"
    : downloadRestrictionReason === "DELETED_OR_TRASHED"
      ? "expired"
      : input.canDownload === false
        ? "restricted"
        : "unknown";
  return parseZoomTranscriptMetadata({
    meetingId,
    meetingUuid: safeOptionalString(input.meetingUuid),
    transcriptId: safeOptionalString(input.transcriptId),
    recordingId: safeOptionalString(input.recordingId),
    createdAt,
    expiresAt,
    downloadRestrictionReason,
    contentFormat: input.contentFormat?.trim().toLowerCase() === "text/vtt" ? "text/vtt" : input.contentFormat?.trim().toLowerCase() === "text/plain" ? "text/plain" : "unknown",
    availability,
    eligibility: input.canDownload === false ? "ineligible" : "unknown",
    speakerAttribution: input.speakerAttribution === true ? "available" : input.speakerAttribution === false ? "unavailable" : "unknown",
    downloadReference: normalizeDownloadReference(input.downloadUrl)
  });
}

export function normalizeZoomTranscriptEvidence(input: {
  metadata: ZoomTranscriptMetadataContract;
  segments: readonly ZoomTranscriptSegment[];
  normalizedAt?: string;
}): ZoomTranscriptEvidenceContract {
  const segments = input.segments.map((segment) => ({ ...segment, text: segment.text.trim(), speaker: segment.speaker?.trim() || undefined }));
  const contentStatus: ZoomTranscriptContentStatus = input.metadata.availability !== "available" ? "unavailable" : segments.length ? "available" : "empty";
  const textPreview = segments.map((segment) => (segment.speaker ? `${segment.speaker}: ${segment.text}` : segment.text)).join(" ").slice(0, ZOOM_MAX_TEXT_PREVIEW_LENGTH);
  const contentBytes = new TextEncoder().encode(segments.map((segment) => segment.text).join("\n")).byteLength;
  return parseZoomTranscriptEvidence({
    metadata: parseZoomTranscriptMetadata(input.metadata),
    segments,
    textPreview,
    contentBytes,
    contentStatus,
    normalizedAt: input.normalizedAt ? toIsoTimestamp(input.normalizedAt, "Zoom transcript normalization") : new Date().toISOString(),
    redactionApplied: true
  });
}
