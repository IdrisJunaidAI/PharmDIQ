import { createCredentialRepository } from "@/lib/credentials/credential-repository";
import { createEncryptionServiceFromEnv } from "@/lib/credentials/encryption-service";
import {
  MicrosoftGraphClient,
  MicrosoftGraphRequestError,
  type MicrosoftGraphPaginationResult,
  type MicrosoftGraphRetryMetadata
} from "@/lib/integrations/microsoft-graph-client";
import {
  TEAMS_DEFAULT_PAGE_SIZE,
  TEAMS_MAX_PAGE_SIZE,
  TEAMS_MAX_PAGES,
  TEAMS_MAX_SEGMENT_TEXT_LENGTH,
  TEAMS_MAX_TEXT_PREVIEW_LENGTH,
  TEAMS_MAX_TRANSCRIPT_BYTES,
  TEAMS_MAX_TRANSCRIPT_SEGMENTS,
  TEAMS_MAX_TRANSCRIPTS_PER_MEETING,
  TEAMS_TRANSCRIPT_SOURCE_TYPE,
  buildTeamsTranscriptSourceRecordIdentity,
  normalizeTeamsTranscriptEvidence,
  normalizeTeamsTranscriptMetadata,
  type TeamsGraphTranscriptMetadataInput,
  type TeamsSpeakerAttribution,
  type TeamsTranscriptContentFormat,
  type TeamsTranscriptEvidenceContract,
  type TeamsTranscriptMetadataContract,
  type TeamsTranscriptSegment
} from "@/lib/integrations/teams-contracts";
import { teamsMockFixtureSet } from "@/lib/integrations/teams-mock-fixtures";
import { recordTeamsAudit, incrementTeamsMetric } from "@/lib/integrations/teams-observability";
import type { AuditService } from "@/domains/audit";
import type { InMemoryMetricsRecorder } from "@/domains/observability";

export const TEAMS_TRANSCRIPT_METADATA_SELECT_FIELDS = [
  "id",
  "meetingId",
  "createdDateTime",
  "lastModifiedDateTime",
  "expirationDateTime"
] as const;

export const TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT = "text/vtt" as const;
export const TEAMS_TRANSCRIPT_UNATTRIBUTED_FORMAT = "application/vnd.microsoft.graph.transcript+text" as const;
export const TEAMS_TRANSCRIPT_PLAIN_FORMAT = "text/plain" as const;

export type TeamsTranscriptRetrievalMode = "mock" | "live";
export type TeamsTranscriptRequestedFormat =
  | typeof TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT
  | typeof TEAMS_TRANSCRIPT_UNATTRIBUTED_FORMAT
  | typeof TEAMS_TRANSCRIPT_PLAIN_FORMAT;

export interface TeamsGraphTranscriptListResponse {
  value?: TeamsGraphTranscriptMetadataInput[];
}

export interface TeamsGraphTranscriptContentResponse {
  body?: string | null;
  contentType?: string | null;
  contentBytes?: number;
}

export interface TeamsTranscriptMetadataRetrievalRequest {
  userId: string;
  providerAccountId?: string;
  meetingId: string;
  retrievalMode: TeamsTranscriptRetrievalMode;
  limit?: number;
  pageSize?: number;
  correlationId: string;
}

export interface TeamsTranscriptContentRetrievalRequest extends TeamsTranscriptMetadataRetrievalRequest {
  transcriptId: string;
  format?: TeamsTranscriptRequestedFormat;
  maxBytes?: number;
  maxSegments?: number;
  metadata?: TeamsTranscriptMetadataContract;
}

export interface TeamsTranscriptMetadataRetrievalResult {
  source: typeof TEAMS_TRANSCRIPT_SOURCE_TYPE;
  retrievalMode: TeamsTranscriptRetrievalMode;
  count: number;
  transcripts: Array<{
    metadata: TeamsTranscriptMetadataContract;
    identity: ReturnType<typeof buildTeamsTranscriptSourceRecordIdentity>;
  }>;
  metadata: {
    retrievalMode: TeamsTranscriptRetrievalMode;
    correlationId: string;
    meetingId: string;
    limit: number;
    pageSize: number;
    pageLimit: number;
    pagesFetched: number;
    maxTranscripts: number;
    ownerScoped: true;
    readOnly: true;
    liveTranscriptAccess: "disabled" | "attempted";
    tenantPolicy: "unvalidated";
    nextLink?: string;
  };
}

export interface TeamsTranscriptContentRetrievalResult {
  source: typeof TEAMS_TRANSCRIPT_SOURCE_TYPE;
  retrievalMode: TeamsTranscriptRetrievalMode;
  identity: ReturnType<typeof buildTeamsTranscriptSourceRecordIdentity>;
  evidence: TeamsTranscriptEvidenceContract;
  metadata: {
    correlationId: string;
    meetingId: string;
    transcriptId: string;
    requestedFormat: TeamsTranscriptRequestedFormat;
    resolvedFormat: TeamsTranscriptContentFormat;
    speakerAttribution: TeamsSpeakerAttribution;
    contentBytes: number;
    segmentCount: number;
    maxBytes: number;
    maxSegments: number;
    ownerScoped: true;
    readOnly: true;
    liveTranscriptAccess: "disabled" | "attempted";
    tenantPolicy: "unvalidated";
    attributionFallback: boolean;
  };
}

export class TeamsTranscriptRetrievalError extends Error {
  readonly source = TEAMS_TRANSCRIPT_SOURCE_TYPE;
  readonly code: string;
  readonly statusCode: number;
  readonly correlationId: string;
  readonly retrievalMode: TeamsTranscriptRetrievalMode;
  readonly retryable: boolean;
  readonly retry?: MicrosoftGraphRetryMetadata;
  readonly meetingId?: string;
  readonly transcriptId?: string;

  constructor(params: {
    code: string;
    message: string;
    statusCode: number;
    correlationId: string;
    retrievalMode: TeamsTranscriptRetrievalMode;
    retryable?: boolean;
    retry?: MicrosoftGraphRetryMetadata;
    meetingId?: string;
    transcriptId?: string;
  }) {
    super(params.message);
    this.name = "TeamsTranscriptRetrievalError";
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.correlationId = params.correlationId;
    this.retrievalMode = params.retrievalMode;
    this.retryable = params.retryable ?? false;
    this.retry = params.retry;
    this.meetingId = params.meetingId;
    this.transcriptId = params.transcriptId;
  }

  toJSON() {
    return {
      name: this.name,
      source: this.source,
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
      correlationId: this.correlationId,
      retrievalMode: this.retrievalMode,
      retryable: this.retryable,
      retry: this.retry,
      meetingId: this.meetingId,
      transcriptId: this.transcriptId
    };
  }
}

export interface TeamsTranscriptGraphClient {
  paginate<TItem>(request: {
    userId: string;
    providerAccountId: string;
    path: string;
    query?: Record<string, string | number | boolean | undefined>;
    correlationId: string;
    pageLimit?: number;
    itemLimit?: number;
  }): Promise<MicrosoftGraphPaginationResult<TItem>>;
  request<TResponse>(request: {
    userId: string;
    providerAccountId: string;
    method: "GET";
    path: string;
    query?: Record<string, string | number | boolean | undefined>;
    correlationId: string;
    accept?: string;
    responseType?: "json" | "text";
    maxResponseBytes?: number;
  }): Promise<{
    data: TResponse;
    statusCode: number;
    correlationId: string;
    contentType?: string;
    contentBytes?: number;
  }>;
}

interface TeamsTranscriptSafeLogger {
  info?(input: {
    message: string;
    component: string;
    operation: string;
    correlationId: string;
    status: "started" | "succeeded" | "failed";
    metadata?: Record<string, unknown>;
    errors?: unknown[];
  }): unknown;
  error?(input: {
    message: string;
    component: string;
    operation: string;
    correlationId: string;
    status: "failed";
    metadata?: Record<string, unknown>;
    errors?: unknown[];
  }): unknown;
}

interface TeamsTranscriptRetrievalOptions {
  graphClient?: TeamsTranscriptGraphClient;
  mockMetadata?: TeamsGraphTranscriptMetadataInput[];
  mockContent?: Record<string, { body: string; contentType?: string }>;
  now?: () => Date;
  logger?: TeamsTranscriptSafeLogger;
  auditService?: AuditService;
  metrics?: InMemoryMetricsRecorder;
}

type TranscriptQueryValidation =
  | { ok: true; meetingId: string; limit: number; pageSize: number }
  | { ok: false; code: string; message: string };

function safeText(value: string | null | undefined, maxLength: number) {
  const normalized = value?.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}...` : normalized;
}

function safeTranscriptPathId(value: string) {
  const normalized = safeText(value, 512);
  if (!normalized || /\.\.|[\\/?#%\r\n]/.test(normalized)) return undefined;
  return normalized;
}

export function buildTeamsTranscriptMetadataPath(meetingId: string) {
  const safeId = safeTranscriptPathId(meetingId);
  if (!safeId) return undefined;
  return `me/onlineMeetings/${encodeURIComponent(safeId)}/transcripts`;
}

export function buildTeamsTranscriptContentPath(meetingId: string, transcriptId: string) {
  const safeMeetingId = safeTranscriptPathId(meetingId);
  const safeTranscriptId = safeTranscriptPathId(transcriptId);
  if (!safeMeetingId || !safeTranscriptId) return undefined;
  return `me/onlineMeetings/${encodeURIComponent(safeMeetingId)}/transcripts/${encodeURIComponent(safeTranscriptId)}/content`;
}

/** Allows only the delegated transcript paths approved for the Phase 3 MVP. */
export function isTeamsTranscriptDelegatedPath(path: string) {
  return /^me\/onlineMeetings\/[^/]+\/transcripts(?:\/[^/]+\/content)?$/.test(path) && !path.startsWith("users/");
}

function validateQuery(request: TeamsTranscriptMetadataRetrievalRequest): TranscriptQueryValidation {
  const meetingId = safeTranscriptPathId(request.meetingId);
  if (!meetingId) return { ok: false, code: "teams_transcript_identifier_invalid", message: "Teams meeting identifier is unsafe." };

  const limit = request.limit ?? TEAMS_MAX_TRANSCRIPTS_PER_MEETING;
  if (!Number.isInteger(limit) || limit < 1 || limit > TEAMS_MAX_TRANSCRIPTS_PER_MEETING) {
    return { ok: false, code: "teams_transcript_limit_invalid", message: `Transcript limit must be between 1 and ${TEAMS_MAX_TRANSCRIPTS_PER_MEETING}.` };
  }
  const pageSize = request.pageSize ?? TEAMS_DEFAULT_PAGE_SIZE;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > TEAMS_MAX_PAGE_SIZE) {
    return { ok: false, code: "teams_transcript_page_size_invalid", message: `Transcript page size must be between 1 and ${TEAMS_MAX_PAGE_SIZE}.` };
  }
  return { ok: true, meetingId, limit, pageSize };
}

function validateContentLimits(request: TeamsTranscriptContentRetrievalRequest) {
  const maxBytes = request.maxBytes ?? TEAMS_MAX_TRANSCRIPT_BYTES;
  const maxSegments = request.maxSegments ?? TEAMS_MAX_TRANSCRIPT_SEGMENTS;
  if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > TEAMS_MAX_TRANSCRIPT_BYTES) {
    throw new TeamsTranscriptRetrievalError({
      code: "teams_transcript_byte_limit_invalid",
      message: `Transcript content byte limit cannot exceed ${TEAMS_MAX_TRANSCRIPT_BYTES}.`,
      statusCode: 400,
      correlationId: request.correlationId,
      retrievalMode: request.retrievalMode,
      meetingId: request.meetingId,
      transcriptId: request.transcriptId
    });
  }
  if (!Number.isInteger(maxSegments) || maxSegments < 1 || maxSegments > TEAMS_MAX_TRANSCRIPT_SEGMENTS) {
    throw new TeamsTranscriptRetrievalError({
      code: "teams_transcript_segment_limit_invalid",
      message: `Transcript segment limit cannot exceed ${TEAMS_MAX_TRANSCRIPT_SEGMENTS}.`,
      statusCode: 400,
      correlationId: request.correlationId,
      retrievalMode: request.retrievalMode,
      meetingId: request.meetingId,
      transcriptId: request.transcriptId
    });
  }
  return { maxBytes, maxSegments };
}

function normalizeFormat(value: string | null | undefined): TeamsTranscriptContentFormat {
  const normalized = value?.split(";")[0]?.trim().toLowerCase();
  if (normalized === TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT) return TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT;
  if (normalized === TEAMS_TRANSCRIPT_UNATTRIBUTED_FORMAT) return TEAMS_TRANSCRIPT_UNATTRIBUTED_FORMAT;
  if (normalized === TEAMS_TRANSCRIPT_PLAIN_FORMAT) return TEAMS_TRANSCRIPT_PLAIN_FORMAT;
  return "unknown";
}

function isAttributionForbidden(error: unknown) {
  const candidate = error as { providerCode?: string; name?: string; message?: string };
  const value = [candidate.providerCode, candidate.name, candidate.message].filter(Boolean).join(" ").toLowerCase();
  return value.includes("speakerattributionnotallowed") || value.includes("speaker attribution");
}

function isTenantPolicyDisabled(error: unknown) {
  const candidate = error as { providerCode?: string; name?: string; message?: string };
  const value = [candidate.providerCode, candidate.name, candidate.message].filter(Boolean).join(" ").toLowerCase();
  return value.includes("graphaccesstotranscriptsdisabled") || value.includes("transcript api access");
}

export function toTeamsTranscriptRetrievalError(
  error: unknown,
  request: Pick<TeamsTranscriptMetadataRetrievalRequest, "correlationId" | "retrievalMode" | "meetingId"> &
    Partial<Pick<TeamsTranscriptContentRetrievalRequest, "transcriptId">>
) {
  if (error instanceof TeamsTranscriptRetrievalError) return error;
  if (isTenantPolicyDisabled(error)) {
    return new TeamsTranscriptRetrievalError({
      code: "teams_transcript_tenant_policy_disabled",
      message: "Teams transcript access is disabled by tenant policy.",
      statusCode: 403,
      correlationId: request.correlationId,
      retrievalMode: request.retrievalMode,
      meetingId: request.meetingId,
      transcriptId: request.transcriptId
    });
  }
  if (error instanceof MicrosoftGraphRequestError) {
    const code = error.statusCode === 413
      ? "teams_transcript_byte_limit_exceeded"
      : error.statusCode === 404
      ? "teams_transcript_expired_or_ineligible"
      : error.statusCode === 403
        ? "teams_transcript_forbidden"
        : error.statusCode === 429
          ? "teams_transcript_rate_limited"
          : "teams_transcript_retrieval_failed";
    return new TeamsTranscriptRetrievalError({
      code,
      message:
        code === "teams_transcript_byte_limit_exceeded"
          ? "Teams transcript exceeded the configured byte limit."
          : code === "teams_transcript_expired_or_ineligible"
          ? "The Teams transcript is unavailable, expired, or ineligible."
          : code === "teams_transcript_forbidden"
            ? "Teams transcript access was not authorized for this meeting."
            : "Teams transcript retrieval failed safely.",
      statusCode: error.statusCode ?? 502,
      correlationId: error.correlationId,
      retrievalMode: request.retrievalMode,
      retryable: error.retryable,
      retry: error.retry,
      meetingId: request.meetingId,
      transcriptId: request.transcriptId
    });
  }
  return new TeamsTranscriptRetrievalError({
    code: "teams_transcript_retrieval_failed",
    message: "Teams transcript retrieval failed safely.",
    statusCode: 500,
    correlationId: request.correlationId,
    retrievalMode: request.retrievalMode,
    meetingId: request.meetingId,
    transcriptId: request.transcriptId
  });
}

export function validateTeamsTranscriptReadOnlyScopes(env: Record<string, string | undefined>) {
  const scopes = new Set((env.MICROSOFT_SCOPES ?? "").split(/[\s,]+/).filter(Boolean));
  const transcriptScopes = [...scopes].filter((scope) => scope.toLowerCase().startsWith("onlinemeetingtranscript."));
  return {
    ok:
      scopes.has("OnlineMeetingTranscript.Read.All") &&
      transcriptScopes.every((scope) => scope === "OnlineMeetingTranscript.Read.All"),
    transcriptScopes
  };
}

export function getTeamsTranscriptRetrievalMode(
  env: Record<string, string | undefined> = process.env
): TeamsTranscriptRetrievalMode {
  return env.TEAMS_TRANSCRIPT_RETRIEVAL_MODE?.toLowerCase() === "live" ? "live" : "mock";
}

export function getTeamsTranscriptRetrievalHealth(env: Record<string, string | undefined> = process.env) {
  const retrievalMode = getTeamsTranscriptRetrievalMode(env);
  const scopeValidation = validateTeamsTranscriptReadOnlyScopes(env);
  return {
    teamsTranscriptRetrieval: {
      status: "configured" as const,
      message: "Bounded read-only Teams transcript metadata and content retrieval is available."
    },
    transcriptRetrievalMode: {
      status: retrievalMode === "mock" ? ("mocked" as const) : ("configured" as const),
      message:
        retrievalMode === "mock"
          ? "Teams transcript retrieval is mock-first and does not call Microsoft Graph."
          : "Teams transcript retrieval is configured for a future approved live validation."
    },
    onlineMeetingTranscriptReadScope: {
      status: scopeValidation.ok ? ("configured" as const) : ("missing" as const),
      message:
        scopeValidation.ok
          ? "OnlineMeetingTranscript.Read.All is read-only; application and write scopes remain blocked."
          : "Live transcript retrieval requires delegated OnlineMeetingTranscript.Read.All and tenant policy approval."
    },
    tenantTranscriptPolicy: {
      status: "unvalidated" as const,
      message: "Tenant Graph transcript access and speaker-attribution policy require live validation."
    },
    liveTranscriptAccess: {
      status: retrievalMode === "mock" ? ("placeholder" as const) : ("unavailable" as const),
      message:
        retrievalMode === "mock"
          ? "Live Teams transcript access is disabled."
          : "Live transcript access requires separately approved credential, consent, tenant, and eligibility validation."
    },
    readOnly: true as const,
    maxTranscripts: TEAMS_MAX_TRANSCRIPTS_PER_MEETING,
    maxPages: TEAMS_MAX_PAGES,
    maxBytes: TEAMS_MAX_TRANSCRIPT_BYTES,
    maxSegments: TEAMS_MAX_TRANSCRIPT_SEGMENTS
  };
}

function isExpired(metadata: TeamsTranscriptMetadataContract, now: Date) {
  return Boolean(metadata.expiresAt && new Date(metadata.expiresAt).getTime() <= now.getTime());
}

function normalizeMetadata(
  input: TeamsGraphTranscriptMetadataInput,
  meetingId: string,
  now: Date
): TeamsTranscriptMetadataContract {
  const transcriptId = input.transcriptId ?? input.id;
  const metadata = normalizeTeamsTranscriptMetadata({
    ...input,
    meetingId,
    transcriptId,
    availability: input.availability ?? "available"
  });
  if (isExpired(metadata, now)) return { ...metadata, availability: "unavailable" };
  return metadata;
}

function parseTimestamp(value: string) {
  const match = value.trim().match(/^(-?)(?:(\d{2,}):)?(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/);
  if (!match) return undefined;
  const [, sign, hours = "0", minutes, seconds, millis = "0"] = match;
  const total = Number(hours) * 3_600_000 + Number(minutes) * 60_000 + Number(seconds) * 1_000 + Number(millis.padEnd(3, "0"));
  if (sign === "-") return undefined;
  return total;
}

function redactTranscriptText(value: string) {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._~-]+/gi, "[redacted-token]")
    .replace(/\b(?:access_token|refresh_token|client_secret|authorization)\s*[:=]\s*[^\s,;]+/gi, "[redacted-secret]")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseTranscriptText(content: string, format: TeamsTranscriptContentFormat, maxSegments: number): TeamsTranscriptSegment[] {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const segments: TeamsTranscriptSegment[] = [];
  const timingPattern = /^\s*(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/;
  let index = 0;

  while (index < lines.length) {
    const timing = lines[index].match(timingPattern);
    if (!timing) {
      index += 1;
      continue;
    }
    const startOffsetMs = parseTimestamp(timing[1]);
    const endOffsetMs = parseTimestamp(timing[2]);
    index += 1;
    while (index < lines.length && !lines[index].trim()) index += 1;
    const textLines: string[] = [];
    while (index < lines.length && lines[index].trim() && !timingPattern.test(lines[index])) {
      textLines.push(lines[index]);
      index += 1;
    }
    const rawText = textLines.join(" ");
    const speakerMatch = rawText.match(/<v\s+([^>]+)>/i);
    const speaker = speakerMatch && format === TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT ? redactTranscriptText(speakerMatch[1]) : undefined;
    const text = redactTranscriptText(rawText);
    if (!text) continue;
    if (segments.length >= maxSegments) {
      throw new TeamsTranscriptRetrievalError({
        code: "teams_transcript_segment_limit_exceeded",
        message: "Teams transcript exceeded the configured segment limit.",
        statusCode: 413,
        correlationId: "normalization",
        retrievalMode: "mock"
      });
    }
    segments.push({
      ...(startOffsetMs !== undefined ? { startOffsetMs } : {}),
      ...(endOffsetMs !== undefined ? { endOffsetMs } : {}),
      ...(speaker ? { speaker } : {}),
      text
    });
  }

  if (segments.length === 0 && format === TEAMS_TRANSCRIPT_PLAIN_FORMAT) {
    for (const line of lines.map((value) => redactTranscriptText(value)).filter(Boolean)) {
      if (segments.length >= maxSegments) {
        throw new TeamsTranscriptRetrievalError({
          code: "teams_transcript_segment_limit_exceeded",
          message: "Teams transcript exceeded the configured segment limit.",
          statusCode: 413,
          correlationId: "normalization",
          retrievalMode: "mock"
        });
      }
      segments.push({ text: line.slice(0, TEAMS_MAX_SEGMENT_TEXT_LENGTH) });
    }
  }

  return segments;
}

function normalizeContentFormat(requested: TeamsTranscriptRequestedFormat, contentType?: string) {
  const resolved = normalizeFormat(contentType) === "unknown" ? requested : normalizeFormat(contentType);
  return resolved;
}

export class TeamsTranscriptRetrievalService {
  constructor(private readonly options: TeamsTranscriptRetrievalOptions = {}) {}

  async retrieveTranscriptMetadata(request: TeamsTranscriptMetadataRetrievalRequest): Promise<TeamsTranscriptMetadataRetrievalResult> {
    const validation = validateQuery(request);
    if (!validation.ok) {
      throw new TeamsTranscriptRetrievalError({
        code: validation.code,
        message: validation.message,
        statusCode: 400,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode,
        meetingId: request.meetingId
      });
    }

    this.options.logger?.info?.({
      message: "Teams transcript metadata retrieval started.",
      component: "teams-transcript-retrieval",
      operation: "list-transcripts",
      correlationId: request.correlationId,
      status: "started",
      metadata: { retrievalMode: request.retrievalMode, meetingId: validation.meetingId }
    });
    if (this.options.metrics) incrementTeamsMetric(this.options.metrics, "teams_transcript_retrieval_count", { operation: "metadata", mode: request.retrievalMode, status: "started" });
    if (this.options.auditService) {
      recordTeamsAudit({
        auditService: this.options.auditService,
        action: "teams_transcript_metadata_retrieval_started",
        status: "started",
        correlationId: request.correlationId,
        metadata: { retrievalMode: request.retrievalMode }
      });
    }

    try {
      const result = request.retrievalMode === "mock"
        ? this.retrieveMockMetadata(validation.meetingId, validation.limit)
        : await this.retrieveLiveMetadata(request, validation);
      const now = this.options.now?.() ?? new Date();
      const transcripts = result.items.map((item) => {
        const metadata = normalizeMetadata(item, validation.meetingId, now);
        return { metadata, identity: buildTeamsTranscriptSourceRecordIdentity(metadata.meetingId, metadata.transcriptId) };
      });
      this.options.logger?.info?.({
        message: "Teams transcript metadata retrieval succeeded.",
        component: "teams-transcript-retrieval",
        operation: "list-transcripts",
        correlationId: request.correlationId,
        status: "succeeded",
        metadata: { retrievalMode: request.retrievalMode, transcriptCount: transcripts.length }
      });
      if (this.options.metrics) incrementTeamsMetric(this.options.metrics, "teams_transcript_retrieval_count", { operation: "metadata", mode: request.retrievalMode, status: "succeeded", count: transcripts.length });
      if (this.options.auditService) {
        recordTeamsAudit({
          auditService: this.options.auditService,
          action: "teams_transcript_metadata_retrieval_succeeded",
          status: "succeeded",
          correlationId: request.correlationId,
          metadata: { retrievalMode: request.retrievalMode, transcriptCount: transcripts.length }
        });
      }
      return {
        source: TEAMS_TRANSCRIPT_SOURCE_TYPE,
        retrievalMode: request.retrievalMode,
        count: transcripts.length,
        transcripts,
        metadata: {
          retrievalMode: request.retrievalMode,
          correlationId: request.correlationId,
          meetingId: validation.meetingId,
          limit: validation.limit,
          pageSize: validation.pageSize,
          pageLimit: result.pageLimit,
          pagesFetched: result.pagesFetched,
          maxTranscripts: TEAMS_MAX_TRANSCRIPTS_PER_MEETING,
          ownerScoped: true,
          readOnly: true,
          liveTranscriptAccess: request.retrievalMode === "live" ? "attempted" : "disabled",
          tenantPolicy: "unvalidated",
          ...(result.nextLink ? { nextLink: result.nextLink } : {})
        }
      };
    } catch (error) {
      const safeError = toTeamsTranscriptRetrievalError(error, request);
      this.options.logger?.error?.({
        message: "Teams transcript metadata retrieval failed safely.",
        component: "teams-transcript-retrieval",
        operation: "list-transcripts",
        correlationId: request.correlationId,
        status: "failed",
        metadata: { retrievalMode: request.retrievalMode },
        errors: [safeError]
      });
      if (this.options.metrics) incrementTeamsMetric(this.options.metrics, "teams_transcript_retrieval_count", { operation: "metadata", mode: request.retrievalMode, status: "failed" });
      if (this.options.auditService) {
        recordTeamsAudit({
          auditService: this.options.auditService,
          action: "teams_transcript_metadata_retrieval_failed",
          status: "failed",
          correlationId: request.correlationId,
          metadata: { retrievalMode: request.retrievalMode },
          warningCode: "teams_transcript_metadata_retrieval_failed"
        });
      }
      throw safeError;
    }
  }

  async retrieveTranscriptContent(request: TeamsTranscriptContentRetrievalRequest): Promise<TeamsTranscriptContentRetrievalResult> {
    const meetingId = safeTranscriptPathId(request.meetingId);
    const transcriptId = safeTranscriptPathId(request.transcriptId);
    if (!meetingId || !transcriptId) {
      throw new TeamsTranscriptRetrievalError({
        code: "teams_transcript_identifier_invalid",
        message: "Teams meeting or transcript identifier is unsafe.",
        statusCode: 400,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode,
        meetingId: request.meetingId,
        transcriptId: request.transcriptId
      });
    }
    const { maxBytes, maxSegments } = validateContentLimits(request);
    const requestedFormat = request.format ?? TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT;
    const now = this.options.now?.() ?? new Date();
    const metadata = request.metadata
      ? normalizeTeamsTranscriptMetadata({
          ...request.metadata,
          meetingId,
          transcriptId
        })
      : normalizeTeamsTranscriptMetadata({
          meetingId,
          transcriptId,
          contentFormat: requestedFormat,
          speakerAttribution: requestedFormat === TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT ? "available" : "unavailable",
          availability: "available"
        });
    if (metadata.availability === "unavailable" || isExpired(metadata, now)) {
      if (this.options.metrics) incrementTeamsMetric(this.options.metrics, "teams_transcript_retrieval_count", { operation: "content", mode: request.retrievalMode, status: "policy_blocked" });
      if (this.options.auditService) {
        recordTeamsAudit({
          auditService: this.options.auditService,
          action: "teams_transcript_availability_blocked",
          status: "blocked",
          correlationId: request.correlationId,
          metadata: { retrievalMode: request.retrievalMode, reason: "unavailable_or_expired" },
          warningCode: "transcript_policy_or_eligibility_blocked"
        });
      }
      throw new TeamsTranscriptRetrievalError({
        code: "teams_transcript_expired_or_ineligible",
        message: "The Teams transcript is unavailable, expired, or ineligible.",
        statusCode: 404,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode,
        meetingId,
        transcriptId
      });
    }
    if (this.options.metrics) incrementTeamsMetric(this.options.metrics, "teams_transcript_retrieval_count", { operation: "content", mode: request.retrievalMode, status: "started" });
    if (this.options.auditService) {
      recordTeamsAudit({
        auditService: this.options.auditService,
        action: "teams_transcript_content_retrieval_started",
        status: "started",
        correlationId: request.correlationId,
        metadata: { retrievalMode: request.retrievalMode }
      });
    }

    let body: string;
    let contentType: string | undefined;
    let attributionFallback = false;
    try {
      const content = request.retrievalMode === "mock"
          ? this.retrieveMockContent(meetingId, transcriptId)
        : await this.retrieveLiveContent(request, meetingId, transcriptId, requestedFormat, maxBytes);
      body = content.body;
      contentType = content.contentType;
      const rawBytes = content.contentBytes ?? new TextEncoder().encode(body).byteLength;
      if (rawBytes > maxBytes) {
        throw new TeamsTranscriptRetrievalError({
          code: "teams_transcript_byte_limit_exceeded",
          message: "Teams transcript exceeded the configured byte limit.",
          statusCode: 413,
          correlationId: request.correlationId,
          retrievalMode: request.retrievalMode,
          meetingId,
          transcriptId
        });
      }
    } catch (error) {
      if (requestedFormat === TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT && isAttributionForbidden(error)) {
        attributionFallback = true;
        const fallback = request.retrievalMode === "mock"
          ? this.retrieveMockContent(meetingId, transcriptId)
          : await this.retrieveLiveContent(request, meetingId, transcriptId, TEAMS_TRANSCRIPT_UNATTRIBUTED_FORMAT, maxBytes);
        body = fallback.body;
        contentType = fallback.contentType;
        const rawBytes = fallback.contentBytes ?? new TextEncoder().encode(body).byteLength;
        if (rawBytes > maxBytes) {
          throw new TeamsTranscriptRetrievalError({
            code: "teams_transcript_byte_limit_exceeded",
            message: "Teams transcript exceeded the configured byte limit.",
            statusCode: 413,
            correlationId: request.correlationId,
            retrievalMode: request.retrievalMode,
            meetingId,
            transcriptId
          });
        }
      } else {
        const safeError = toTeamsTranscriptRetrievalError(error, request);
        this.options.logger?.error?.({
          message: "Teams transcript content retrieval failed safely.",
          component: "teams-transcript-retrieval",
          operation: "get-transcript-content",
          correlationId: request.correlationId,
          status: "failed",
          metadata: { retrievalMode: request.retrievalMode, meetingId, transcriptId },
          errors: [safeError]
        });
        if (this.options.metrics) incrementTeamsMetric(this.options.metrics, "teams_transcript_retrieval_count", { operation: "content", mode: request.retrievalMode, status: "failed" });
        if (this.options.auditService) {
          recordTeamsAudit({
            auditService: this.options.auditService,
            action: "teams_transcript_content_retrieval_failed",
            status: "failed",
            correlationId: request.correlationId,
            metadata: { retrievalMode: request.retrievalMode },
            warningCode: "teams_transcript_content_retrieval_failed"
          });
        }
        throw safeError;
      }
    }

    const resolvedFormat = normalizeContentFormat(requestedFormat, contentType);
    const speakerAttribution: TeamsSpeakerAttribution =
      resolvedFormat === TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT && !attributionFallback ? "available" : "unavailable";
    const evidence = normalizeTeamsTranscriptEvidence({
      metadata: {
        ...metadata,
        contentFormat: resolvedFormat,
        speakerAttribution,
        availability: "available"
      },
      segments: parseTranscriptText(body, resolvedFormat, maxSegments),
      normalizedAt: new Date().toISOString()
    });
    if (evidence.textPreview.length > TEAMS_MAX_TEXT_PREVIEW_LENGTH) {
      throw new TeamsTranscriptRetrievalError({
        code: "teams_transcript_preview_limit_exceeded",
        message: "Teams transcript preview exceeded the configured limit.",
        statusCode: 413,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode,
        meetingId,
        transcriptId
      });
    }
    if (this.options.metrics) incrementTeamsMetric(this.options.metrics, "teams_transcript_retrieval_count", { operation: "content", mode: request.retrievalMode, status: "succeeded", count: evidence.segments.length });
    if (this.options.auditService) {
      recordTeamsAudit({
        auditService: this.options.auditService,
        action: "teams_transcript_content_retrieval_succeeded",
        status: "succeeded",
        correlationId: request.correlationId,
        metadata: { retrievalMode: request.retrievalMode, segmentCount: evidence.segments.length, attributionFallback }
      });
    }
    return {
      source: TEAMS_TRANSCRIPT_SOURCE_TYPE,
      retrievalMode: request.retrievalMode,
      identity: buildTeamsTranscriptSourceRecordIdentity(meetingId, transcriptId),
      evidence,
      metadata: {
        correlationId: request.correlationId,
        meetingId,
        transcriptId,
        requestedFormat,
        resolvedFormat,
        speakerAttribution,
        contentBytes: evidence.contentBytes,
        segmentCount: evidence.segments.length,
        maxBytes,
        maxSegments,
        ownerScoped: true,
        readOnly: true,
        liveTranscriptAccess: request.retrievalMode === "live" ? "attempted" : "disabled",
        tenantPolicy: "unvalidated",
        attributionFallback
      }
    };
  }

  private retrieveMockMetadata(meetingId: string, limit: number) {
    const fallback = this.options.mockMetadata ?? [
      { ...teamsMockFixtureSet.transcriptMetadata.withSpeakerAttribution, id: teamsMockFixtureSet.transcriptMetadata.withSpeakerAttribution.transcriptId },
      { ...teamsMockFixtureSet.transcriptMetadata.withoutSpeakerAttribution, id: teamsMockFixtureSet.transcriptMetadata.withoutSpeakerAttribution.transcriptId },
      { ...teamsMockFixtureSet.transcriptMetadata.unavailable, id: teamsMockFixtureSet.transcriptMetadata.unavailable.transcriptId }
    ];
    const items = fallback.filter((item) => {
      const itemMeetingId = item.meetingId ?? teamsMockFixtureSet.meetings.withTranscript.meetingId;
      return itemMeetingId === meetingId;
    });
    return { items: items.slice(0, limit), pageLimit: 0, pagesFetched: 0, nextLink: undefined };
  }

  private async retrieveLiveMetadata(
    request: TeamsTranscriptMetadataRetrievalRequest,
    validation: Extract<TranscriptQueryValidation, { ok: true }>
  ) {
    if (!this.options.graphClient) {
      throw new TeamsTranscriptRetrievalError({
        code: "teams_transcript_graph_client_missing",
        message: "Microsoft Graph client is unavailable for live Teams transcript retrieval.",
        statusCode: 503,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode,
        meetingId: validation.meetingId
      });
    }
    if (!request.providerAccountId) {
      throw new TeamsTranscriptRetrievalError({
        code: "teams_transcript_provider_account_missing",
        message: "Microsoft provider account is required for live Teams transcript retrieval.",
        statusCode: 400,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode,
        meetingId: validation.meetingId
      });
    }
    const path = buildTeamsTranscriptMetadataPath(validation.meetingId);
    if (!path || !isTeamsTranscriptDelegatedPath(path)) throw new Error("Unsafe Teams transcript metadata path.");
    const pageLimit = Math.min(TEAMS_MAX_PAGES, Math.max(1, Math.ceil(validation.limit / validation.pageSize)));
    const result = await this.options.graphClient.paginate<TeamsGraphTranscriptMetadataInput>({
      userId: request.userId,
      providerAccountId: request.providerAccountId,
      path,
      query: {
        "$select": TEAMS_TRANSCRIPT_METADATA_SELECT_FIELDS.join(","),
        "$top": Math.min(validation.limit, validation.pageSize)
      },
      correlationId: request.correlationId,
      pageLimit,
      itemLimit: validation.limit
    });
    return { ...result, pageLimit };
  }

  private retrieveMockContent(meetingId: string, transcriptId: string): { body: string; contentType?: string; contentBytes?: number } {
    const key = `${meetingId}:${transcriptId}`;
    const fixture = this.options.mockContent?.[key];
    if (fixture) return fixture;
    if (transcriptId === teamsMockFixtureSet.transcriptMetadata.withSpeakerAttribution.transcriptId) {
      return {
        body: "WEBVTT\n\n00:00:00.000 --> 00:00:03.000\n<v Speaker A>Synthetic attributed transcript content.</v>\n",
        contentType: TEAMS_TRANSCRIPT_ATTRIBUTED_FORMAT
      };
    }
    if (transcriptId === teamsMockFixtureSet.transcriptMetadata.withoutSpeakerAttribution.transcriptId) {
      return {
        body: "00:00:00.000 --> 00:00:03.000\n\nSynthetic unattributed transcript content.\n",
        contentType: TEAMS_TRANSCRIPT_UNATTRIBUTED_FORMAT
      };
    }
    throw new TeamsTranscriptRetrievalError({
      code: "teams_transcript_unavailable",
      message: "Teams transcript content is unavailable.",
      statusCode: 404,
      correlationId: "mock",
      retrievalMode: "mock",
      meetingId,
      transcriptId
    });
  }

  private async retrieveLiveContent(
    request: TeamsTranscriptContentRetrievalRequest,
    meetingId: string,
    transcriptId: string,
    format: TeamsTranscriptRequestedFormat,
    maxBytes: number
  ) {
    if (!this.options.graphClient) {
      throw new TeamsTranscriptRetrievalError({
        code: "teams_transcript_graph_client_missing",
        message: "Microsoft Graph client is unavailable for live Teams transcript retrieval.",
        statusCode: 503,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode,
        meetingId,
        transcriptId
      });
    }
    if (!request.providerAccountId) {
      throw new TeamsTranscriptRetrievalError({
        code: "teams_transcript_provider_account_missing",
        message: "Microsoft provider account is required for live Teams transcript retrieval.",
        statusCode: 400,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode,
        meetingId,
        transcriptId
      });
    }
    const path = buildTeamsTranscriptContentPath(meetingId, transcriptId);
    if (!path || !isTeamsTranscriptDelegatedPath(path)) throw new Error("Unsafe Teams transcript content path.");
    const response = await this.options.graphClient.request<TeamsGraphTranscriptContentResponse>({
      userId: request.userId,
      providerAccountId: request.providerAccountId,
      method: "GET",
      path,
      correlationId: request.correlationId,
      accept: format,
      responseType: "text",
      maxResponseBytes: maxBytes
    });
    return {
      body: typeof response.data === "string" ? response.data : response.data?.body ?? "",
      contentType:
        response.contentType ??
        (typeof response.data === "string" ? undefined : response.data?.contentType ?? undefined),
      contentBytes:
        response.contentBytes ??
        (typeof response.data === "string"
          ? new TextEncoder().encode(response.data).byteLength
          : response.data?.contentBytes)
    };
  }
}

export function createTeamsTranscriptRetrievalServiceFromEnv(
  env: Record<string, string | undefined> = process.env,
  logger?: TeamsTranscriptSafeLogger,
  correlationId = "teams-transcript-service-configuration"
) {
  if (getTeamsTranscriptRetrievalMode(env) !== "live") return new TeamsTranscriptRetrievalService({ logger });
  if (!validateTeamsTranscriptReadOnlyScopes(env).ok) {
    throw new TeamsTranscriptRetrievalError({
      code: "teams_transcript_scope_invalid",
      message: "Live Teams transcript retrieval requires delegated OnlineMeetingTranscript.Read.All and forbids broader transcript scopes.",
      statusCode: 503,
      correlationId,
      retrievalMode: "live"
    });
  }
  const encryptionService = createEncryptionServiceFromEnv(env);
  const credentialRepository = createCredentialRepository(encryptionService);
  return new TeamsTranscriptRetrievalService({
    graphClient: new MicrosoftGraphClient({ credentialRepository }),
    logger
  });
}

export const teamsTranscriptRetrievalLimits = {
  maxTranscriptsPerMeeting: TEAMS_MAX_TRANSCRIPTS_PER_MEETING,
  maxPages: TEAMS_MAX_PAGES,
  defaultPageSize: TEAMS_DEFAULT_PAGE_SIZE,
  maxPageSize: TEAMS_MAX_PAGE_SIZE,
  maxBytes: TEAMS_MAX_TRANSCRIPT_BYTES,
  maxSegments: TEAMS_MAX_TRANSCRIPT_SEGMENTS,
  maxPreviewLength: TEAMS_MAX_TEXT_PREVIEW_LENGTH
} as const;
