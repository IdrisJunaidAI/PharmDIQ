import { z } from "zod";

/** Stable provider and Source Record labels reserved for later Teams ingestion. */
export const TEAMS_PROVIDER = "MICROSOFT_GRAPH" as const;
export const TEAMS_MEETING_SOURCE_TYPE = "teams_meeting" as const;
export const TEAMS_TRANSCRIPT_SOURCE_TYPE = "teams_transcript" as const;

/** Bounded retrieval and payload limits for the future Teams adapter. */
export const TEAMS_MAX_WINDOW_DAYS = 31;
export const TEAMS_DEFAULT_PAGE_SIZE = 25;
export const TEAMS_MAX_PAGE_SIZE = 50;
export const TEAMS_MAX_PAGES = 4;
export const TEAMS_MAX_MEETINGS = 100;
export const TEAMS_MAX_TRANSCRIPTS_PER_MEETING = 10;
export const TEAMS_MAX_TRANSCRIPT_BYTES = 128_000;
export const TEAMS_MAX_TRANSCRIPT_SEGMENTS = 500;
export const TEAMS_MAX_SEGMENT_TEXT_LENGTH = 1_000;
export const TEAMS_MAX_TEXT_PREVIEW_LENGTH = 8_000;
export const TEAMS_MAX_IDENTIFIER_LENGTH = 512;
export const TEAMS_MAX_TITLE_LENGTH = 300;
export const TEAMS_MAX_DISPLAY_NAME_LENGTH = 120;
export const TEAMS_MAX_TIME_ZONE_LENGTH = 64;

const identifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(TEAMS_MAX_IDENTIFIER_LENGTH)
  .refine((value) => !/[\r\n]/.test(value), "Identifiers cannot contain line breaks.");

const titleSchema = z.string().trim().min(1).max(TEAMS_MAX_TITLE_LENGTH);
const displayNameSchema = z.string().trim().min(1).max(TEAMS_MAX_DISPLAY_NAME_LENGTH);
const timeZoneSchema = z.string().trim().min(1).max(TEAMS_MAX_TIME_ZONE_LENGTH);
const isoTimestampSchema = z.string().datetime({ offset: true });
const localDateTimeSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/, "Date-time must be an ISO local date-time.");
const dateTimeValueSchema = z.union([isoTimestampSchema, localDateTimeSchema]);

export type TeamsMeetingType = "scheduled" | "recurring" | "occurrence" | "unknown";
export type TeamsTranscriptAvailability = "available" | "unavailable" | "unknown";
export type TeamsSpeakerAttribution = "available" | "unavailable" | "unknown";
export type TeamsTranscriptContentFormat =
  | "text/vtt"
  | "application/vnd.microsoft.graph.transcript+text"
  | "text/plain"
  | "unknown";

export interface TeamsDateTime {
  dateTime: string;
  timeZone: string;
  instant: string;
}

export interface TeamsMeetingOccurrence {
  calendarEventId?: string;
  seriesMasterId?: string;
  occurrenceStart?: TeamsDateTime;
}

/** Provider-neutral meeting evidence needed by later meeting intelligence. */
export interface TeamsMeetingContract {
  meetingId: string;
  title: string;
  start: TeamsDateTime;
  end: TeamsDateTime;
  organizerDisplayName?: string;
  joinReference?: string;
  createdAt?: string;
  lastModifiedAt?: string;
  meetingType: TeamsMeetingType;
  occurrence?: TeamsMeetingOccurrence;
  transcriptAvailability: TeamsTranscriptAvailability;
}

/** Provider-neutral transcript metadata; speaker attribution is intentionally optional. */
export interface TeamsTranscriptMetadataContract {
  meetingId: string;
  transcriptId: string;
  createdAt?: string;
  lastModifiedAt?: string;
  expiresAt?: string;
  contentFormat: TeamsTranscriptContentFormat;
  speakerAttribution: TeamsSpeakerAttribution;
  availability: TeamsTranscriptAvailability;
}

export interface TeamsTranscriptSegment {
  startOffsetMs?: number;
  endOffsetMs?: number;
  speaker?: string;
  text: string;
}

/** Bounded normalized transcript evidence. Raw Graph payloads are not part of this contract. */
export interface TeamsTranscriptEvidenceContract {
  metadata: TeamsTranscriptMetadataContract;
  segments: readonly TeamsTranscriptSegment[];
  textPreview: string;
  contentBytes: number;
  normalizedAt: string;
  redactionApplied: true;
}

/** Minimum selected fields expected from a future Microsoft Graph onlineMeeting adapter. */
export interface TeamsGraphMeetingNormalizationInput {
  id?: string | null;
  subject?: string | null;
  startDateTime?: string | null;
  endDateTime?: string | null;
  startInstant?: string | null;
  endInstant?: string | null;
  startTimeZone?: string | null;
  endTimeZone?: string | null;
  organizerDisplayName?: string | null;
  joinWebUrl?: string | null;
  creationDateTime?: string | null;
  lastModifiedDateTime?: string | null;
  meetingType?: TeamsMeetingType | null;
  calendarOccurrence?: {
    calendarEventId?: string | null;
    seriesMasterId?: string | null;
    occurrenceStartDateTime?: string | null;
    occurrenceStartInstant?: string | null;
    occurrenceStartTimeZone?: string | null;
  } | null;
  transcriptAvailability?: TeamsTranscriptAvailability | null;
}

/** Minimum selected fields expected from a future Graph transcript adapter. */
export interface TeamsGraphTranscriptMetadataInput {
  id?: string | null;
  meetingId?: string | null;
  transcriptId?: string | null;
  createdDateTime?: string | null;
  lastModifiedDateTime?: string | null;
  expirationDateTime?: string | null;
  contentFormat?: TeamsTranscriptContentFormat | null;
  speakerAttribution?: TeamsSpeakerAttribution | null;
  availability?: TeamsTranscriptAvailability | null;
}

export interface TeamsGraphTranscriptContentInput {
  metadata: TeamsTranscriptMetadataContract;
  segments: readonly TeamsTranscriptSegment[];
  normalizedAt?: string;
}

const teamsDateTimeSchema = z.object({
  dateTime: dateTimeValueSchema,
  timeZone: timeZoneSchema,
  instant: isoTimestampSchema
});

const teamsMeetingOccurrenceSchema = z
  .object({
    calendarEventId: identifierSchema.optional(),
    seriesMasterId: identifierSchema.optional(),
    occurrenceStart: teamsDateTimeSchema.optional()
  })
  .strict()
  .refine(
    (value) => Boolean(value.calendarEventId || value.seriesMasterId || value.occurrenceStart),
    "An occurrence must contain at least one calendar identity field."
  );

export const teamsMeetingContractSchema = z
  .object({
    meetingId: identifierSchema,
    title: titleSchema,
    start: teamsDateTimeSchema,
    end: teamsDateTimeSchema,
    organizerDisplayName: displayNameSchema.optional(),
    joinReference: identifierSchema.optional(),
    createdAt: isoTimestampSchema.optional(),
    lastModifiedAt: isoTimestampSchema.optional(),
    meetingType: z.enum(["scheduled", "recurring", "occurrence", "unknown"]),
    occurrence: teamsMeetingOccurrenceSchema.optional(),
    transcriptAvailability: z.enum(["available", "unavailable", "unknown"])
  })
  .strict()
  .superRefine((value, context) => {
    if (new Date(value.end.instant).getTime() <= new Date(value.start.instant).getTime()) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["end"], message: "Meeting end must be after meeting start." });
    }
  });

export const teamsTranscriptMetadataSchema = z
  .object({
    meetingId: identifierSchema,
    transcriptId: identifierSchema,
    createdAt: isoTimestampSchema.optional(),
    lastModifiedAt: isoTimestampSchema.optional(),
    expiresAt: isoTimestampSchema.optional(),
    contentFormat: z.enum(["text/vtt", "application/vnd.microsoft.graph.transcript+text", "text/plain", "unknown"]),
    speakerAttribution: z.enum(["available", "unavailable", "unknown"]),
    availability: z.enum(["available", "unavailable", "unknown"])
  })
  .strict()
  .superRefine((value, context) => {
    if (value.createdAt && value.expiresAt && new Date(value.expiresAt).getTime() <= new Date(value.createdAt).getTime()) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["expiresAt"], message: "Transcript expiry must be after creation." });
    }
  });

const teamsTranscriptSegmentSchema = z
  .object({
    startOffsetMs: z.number().int().nonnegative().optional(),
    endOffsetMs: z.number().int().nonnegative().optional(),
    speaker: displayNameSchema.optional(),
    text: z.string().trim().min(1).max(TEAMS_MAX_SEGMENT_TEXT_LENGTH)
  })
  .strict()
  .superRefine((value, context) => {
    if (value.startOffsetMs !== undefined && value.endOffsetMs !== undefined && value.endOffsetMs < value.startOffsetMs) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["endOffsetMs"], message: "Segment end must not precede segment start." });
    }
  });

export const teamsTranscriptEvidenceSchema = z
  .object({
    metadata: teamsTranscriptMetadataSchema,
    segments: z.array(teamsTranscriptSegmentSchema).max(TEAMS_MAX_TRANSCRIPT_SEGMENTS),
    textPreview: z.string().max(TEAMS_MAX_TEXT_PREVIEW_LENGTH),
    contentBytes: z.number().int().nonnegative().max(TEAMS_MAX_TRANSCRIPT_BYTES),
    normalizedAt: isoTimestampSchema,
    redactionApplied: z.literal(true)
  })
  .strict();

export class TeamsContractValidationError extends Error {
  readonly issues: z.ZodIssue[];

  constructor(message: string, issues: z.ZodIssue[]) {
    super(message);
    this.name = "TeamsContractValidationError";
    this.issues = issues;
  }
}

function parseContract<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new TeamsContractValidationError(`${label} contract is invalid.`, result.error.issues);
  }
  return result.data;
}

function toIsoTimestamp(value: string, label: string) {
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    throw new TeamsContractValidationError(`${label} timestamp must include an explicit timezone offset.`, []);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new TeamsContractValidationError(`${label} timestamp is invalid.`, []);
  return parsed.toISOString();
}

function normalizeDateTime(
  dateTime: string,
  timeZone = dateTime.endsWith("Z") ? "UTC" : "offset",
  instantOverride?: string
): TeamsDateTime {
  const hasExplicitOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(dateTime);
  const iso = instantOverride
    ? toIsoTimestamp(instantOverride, "Teams date-time instant")
    : hasExplicitOffset
      ? toIsoTimestamp(dateTime, "Teams date-time")
      : timeZone.toUpperCase() === "UTC"
        ? toIsoTimestamp(`${dateTime}Z`, "Teams UTC date-time")
        : undefined;
  if (!iso) {
    throw new TeamsContractValidationError(
      "Teams local date-time requires an explicit timezone or provider instant.",
      []
    );
  }
  return { dateTime, timeZone, instant: iso };
}

function safeOptionalString(value: string | null | undefined) {
  const normalized = value?.trim();
  return normalized || undefined;
}

/** Builds the exact Phase 3.0 Source Record identity for a Teams meeting. */
export function buildTeamsMeetingSourceRecordIdentity(meetingId: string) {
  const parsedMeetingId = parseContract(identifierSchema, meetingId, "Teams meeting identifier");
  return { provider: TEAMS_PROVIDER, sourceType: TEAMS_MEETING_SOURCE_TYPE, externalId: parsedMeetingId } as const;
}

/** Builds the exact Phase 3.0 Source Record identity for a Teams transcript. */
export function buildTeamsTranscriptSourceRecordIdentity(meetingId: string, transcriptId: string) {
  const parsedMeetingId = parseContract(identifierSchema, meetingId, "Teams meeting identifier");
  const parsedTranscriptId = parseContract(identifierSchema, transcriptId, "Teams transcript identifier");
  return {
    provider: TEAMS_PROVIDER,
    sourceType: TEAMS_TRANSCRIPT_SOURCE_TYPE,
    externalId: `${parsedMeetingId}:${parsedTranscriptId}`
  } as const;
}

/** Validates a provider-neutral meeting contract without contacting Microsoft Graph. */
export function parseTeamsMeetingContract(value: unknown): TeamsMeetingContract {
  return parseContract(teamsMeetingContractSchema, value, "Teams meeting");
}

/** Validates transcript metadata without requiring speaker attribution. */
export function parseTeamsTranscriptMetadata(value: unknown): TeamsTranscriptMetadataContract {
  return parseContract(teamsTranscriptMetadataSchema, value, "Teams transcript metadata");
}

/** Validates bounded transcript evidence without exposing a raw provider payload. */
export function parseTeamsTranscriptEvidence(value: unknown): TeamsTranscriptEvidenceContract {
  const parsed = parseContract(teamsTranscriptEvidenceSchema, value, "Teams transcript evidence");
  const computedBytes = new TextEncoder().encode(parsed.segments.map((segment) => segment.text).join("\n")).byteLength;
  if (parsed.contentBytes !== computedBytes) {
    throw new TeamsContractValidationError("Teams transcript evidence contentBytes does not match normalized segments.", []);
  }
  if (computedBytes > TEAMS_MAX_TRANSCRIPT_BYTES || parsed.contentBytes > TEAMS_MAX_TRANSCRIPT_BYTES) {
    throw new TeamsContractValidationError("Teams transcript evidence exceeds the content boundary.", []);
  }
  return parsed;
}

/** Normalizes the minimum selected Graph meeting fields into the provider-neutral contract. */
export function normalizeTeamsMeeting(input: TeamsGraphMeetingNormalizationInput): TeamsMeetingContract {
  const meetingId = safeOptionalString(input.id);
  const startDateTime = safeOptionalString(input.startDateTime);
  const endDateTime = safeOptionalString(input.endDateTime);
  if (!meetingId || !startDateTime || !endDateTime) {
    throw new TeamsContractValidationError("Teams meeting normalization requires id, startDateTime, and endDateTime.", []);
  }

  const occurrenceInput = input.calendarOccurrence;
  const occurrence = occurrenceInput
    ? {
        calendarEventId: safeOptionalString(occurrenceInput.calendarEventId),
        seriesMasterId: safeOptionalString(occurrenceInput.seriesMasterId),
        occurrenceStart:
          occurrenceInput.occurrenceStartDateTime
            ? normalizeDateTime(
                occurrenceInput.occurrenceStartDateTime,
                occurrenceInput.occurrenceStartTimeZone ?? "offset",
                occurrenceInput.occurrenceStartInstant ?? undefined
              )
            : undefined
      }
    : undefined;

  return parseTeamsMeetingContract({
    meetingId,
    title: safeOptionalString(input.subject) ?? "(No subject)",
    start: normalizeDateTime(
      startDateTime,
      input.startTimeZone ?? (startDateTime.endsWith("Z") ? "UTC" : "offset"),
      input.startInstant ?? undefined
    ),
    end: normalizeDateTime(
      endDateTime,
      input.endTimeZone ?? (endDateTime.endsWith("Z") ? "UTC" : "offset"),
      input.endInstant ?? undefined
    ),
    organizerDisplayName: safeOptionalString(input.organizerDisplayName),
    joinReference: safeOptionalString(input.joinWebUrl),
    createdAt: input.creationDateTime ? toIsoTimestamp(input.creationDateTime, "Teams meeting creation") : undefined,
    lastModifiedAt: input.lastModifiedDateTime ? toIsoTimestamp(input.lastModifiedDateTime, "Teams meeting modification") : undefined,
    meetingType: input.meetingType ?? "unknown",
    occurrence,
    transcriptAvailability: input.transcriptAvailability ?? "unknown"
  });
}

/** Normalizes the minimum selected Graph transcript metadata fields. */
export function normalizeTeamsTranscriptMetadata(input: TeamsGraphTranscriptMetadataInput): TeamsTranscriptMetadataContract {
  const meetingId = safeOptionalString(input.meetingId);
  const transcriptId = safeOptionalString(input.transcriptId);
  if (!meetingId || !transcriptId) {
    throw new TeamsContractValidationError("Teams transcript normalization requires meetingId and transcriptId.", []);
  }

  return parseTeamsTranscriptMetadata({
    meetingId,
    transcriptId,
    createdAt: input.createdDateTime ? toIsoTimestamp(input.createdDateTime, "Teams transcript creation") : undefined,
    lastModifiedAt: input.lastModifiedDateTime ? toIsoTimestamp(input.lastModifiedDateTime, "Teams transcript modification") : undefined,
    expiresAt: input.expirationDateTime ? toIsoTimestamp(input.expirationDateTime, "Teams transcript expiration") : undefined,
    contentFormat: input.contentFormat ?? "unknown",
    speakerAttribution: input.speakerAttribution ?? "unknown",
    availability: input.availability ?? "unknown"
  });
}

/** Normalizes bounded transcript segments; this foundation never calls a provider. */
export function normalizeTeamsTranscriptEvidence(input: TeamsGraphTranscriptContentInput): TeamsTranscriptEvidenceContract {
  const segments = input.segments.map((segment) => ({
    ...segment,
    text: segment.text.trim(),
    speaker: segment.speaker?.trim() || undefined
  }));
  const textPreview = segments
    .map((segment) => (segment.speaker ? `${segment.speaker}: ${segment.text}` : segment.text))
    .join(" ")
    .slice(0, TEAMS_MAX_TEXT_PREVIEW_LENGTH);
  const contentBytes = new TextEncoder().encode(segments.map((segment) => segment.text).join("\n")).byteLength;
  return parseTeamsTranscriptEvidence({
    metadata: parseTeamsTranscriptMetadata(input.metadata),
    segments,
    textPreview,
    contentBytes,
    normalizedAt: input.normalizedAt ? toIsoTimestamp(input.normalizedAt, "Teams transcript normalization") : new Date().toISOString(),
    redactionApplied: true
  });
}
