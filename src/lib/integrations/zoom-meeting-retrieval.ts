import { z } from "zod";
import type { AuditService } from "@/domains/audit";
import type { InMemoryMetricsRecorder } from "@/domains/observability";
import { createCredentialRepository } from "@/lib/credentials/credential-repository";
import { createEncryptionServiceFromEnv } from "@/lib/credentials/encryption-service";
import {
  ZOOM_DEFAULT_PAGE_SIZE,
  ZOOM_MAX_IDENTIFIER_LENGTH,
  ZOOM_MAX_MEETINGS,
  ZOOM_MAX_PAGE_SIZE,
  ZOOM_MAX_PAGES,
  ZOOM_MAX_WINDOW_DAYS,
  ZOOM_MEETING_SOURCE_TYPE,
  buildZoomMeetingSourceRecordIdentity,
  normalizeZoomMeeting,
  type ZoomMeetingContract,
  type ZoomProviderMeetingInput
} from "@/lib/integrations/zoom-contracts";
import { zoomMockMeetingInputs } from "@/lib/integrations/zoom-mock-fixtures";
import { incrementZoomMetric, recordZoomAudit } from "@/lib/integrations/zoom-observability";

export const ZOOM_MEETING_LIST_PATH = "/users/me/meetings" as const;
export const ZOOM_MEETING_DETAIL_PATH_PREFIX = "/meetings" as const;
export const ZOOM_MEETING_DISCOVERY_TYPES = ["scheduled", "upcoming", "upcoming_meetings", "previous_meetings"] as const;
export const ZOOM_MEETING_LIST_PERMISSION = "meeting:read:list_meetings" as const;
export const ZOOM_MEETING_DETAIL_PERMISSION = "meeting:read:meeting" as const;
export const ZOOM_MEETING_MAX_RETRIES = 2;
export const ZOOM_MEETING_BASE_RETRY_DELAY_MS = 250;
export const ZOOM_MEETING_MAX_RETRY_DELAY_MS = 2_000;
export const ZOOM_MEETING_MAX_RESPONSE_BYTES = 1_000_000;
export const ZOOM_MEETING_NEXT_PAGE_TOKEN_MAX_LENGTH = 512;
export const ZOOM_MEETING_PROVIDER_MAX_HISTORY_MONTHS = 6;
export const ZOOM_API_BASE_URL = "https://api.zoom.us/v2" as const;

export type ZoomMeetingDiscoveryType = (typeof ZOOM_MEETING_DISCOVERY_TYPES)[number];
export type ZoomMeetingRetrievalMode = "mock" | "live";

export interface ZoomMeetingListPage {
  meetings: readonly ZoomProviderMeetingInput[];
  nextPageToken?: string;
  providerPageSize?: number;
  totalRecords?: number;
}

export interface ZoomMeetingTransportResponse<T> {
  data: T;
  statusCode: number;
  attempts: number;
  throttled: boolean;
  retryAfterHeaderHonored: boolean;
}

export interface ZoomMeetingTransport {
  listMeetings(input: {
    userId: string;
    providerAccountId?: string;
    type?: ZoomMeetingDiscoveryType;
    pageSize: number;
    nextPageToken?: string;
    correlationId: string;
  }): Promise<ZoomMeetingTransportResponse<ZoomMeetingListPage>>;
  getMeeting(input: {
    userId: string;
    providerAccountId?: string;
    meetingId: string;
    correlationId: string;
  }): Promise<ZoomMeetingTransportResponse<ZoomProviderMeetingInput>>;
}

export interface ZoomMeetingSafeLogger {
  info?(event: ZoomMeetingSafeLogEvent): void;
  warn?(event: ZoomMeetingSafeLogEvent): void;
  error?(event: ZoomMeetingSafeLogEvent): void;
}

export interface ZoomMeetingSafeLogEvent {
  provider: "ZOOM";
  correlationId: string;
  method?: "GET";
  path?: string;
  statusCode?: number;
  retryable?: boolean;
  attempt?: number;
  message: string;
}

export interface ZoomMeetingDiscoveryRequest {
  userId: string;
  providerAccountId?: string;
  retrievalMode: ZoomMeetingRetrievalMode;
  type?: ZoomMeetingDiscoveryType;
  start?: string;
  end?: string;
  pageSize?: number;
  limit?: number;
  includeDetails?: boolean;
  correlationId: string;
}

export interface ZoomMeetingRetrievalResult {
  source: typeof ZOOM_MEETING_SOURCE_TYPE;
  retrievalMode: ZoomMeetingRetrievalMode;
  count: number;
  meetings: ZoomMeetingContract[];
  metadata: {
    retrievalMode: ZoomMeetingRetrievalMode;
    correlationId: string;
    type?: ZoomMeetingDiscoveryType;
    pageSize: number;
    limit: number;
    maxWindowDays: number;
    maxPages: number;
    pagesFetched: number;
    detailRequests: number;
    selectedFields: readonly string[];
    endpoint: typeof ZOOM_MEETING_LIST_PATH;
    detailEndpoint: typeof ZOOM_MEETING_DETAIL_PATH_PREFIX;
    providerConstraints: {
      scheduledMeetingsOnly: true;
      unexpiredMeetingsOnly: true;
      maximumHistoryMonths: number;
      nextPageTokenTtlMinutes: 15;
    };
    readOnly: true;
    liveMeetingAccess: "disabled" | "attempted";
    recordingRetrieval: "disabled";
    transcriptRetrieval: "disabled";
    sourceRecordPersistence: "disabled";
    nextPageToken?: string;
  };
}

export interface ZoomMeetingDetailResult {
  source: typeof ZOOM_MEETING_SOURCE_TYPE;
  retrievalMode: ZoomMeetingRetrievalMode;
  meeting: ZoomMeetingContract;
  metadata: {
    correlationId: string;
    endpoint: typeof ZOOM_MEETING_DETAIL_PATH_PREFIX;
    readOnly: true;
    recordingRetrieval: "disabled";
    transcriptRetrieval: "disabled";
    sourceRecordPersistence: "disabled";
  };
}

export interface ZoomMeetingRetryMetadata {
  attempt: number;
  maxRetries: number;
  retryAfterMs?: number;
  nextDelayMs?: number;
}

export class ZoomMeetingRetrievalError extends Error {
  readonly provider = "ZOOM" as const;
  readonly code: string;
  readonly statusCode: number;
  readonly correlationId: string;
  readonly retrievalMode: ZoomMeetingRetrievalMode;
  readonly retryable: boolean;
  readonly providerCode?: string;
  readonly retry?: ZoomMeetingRetryMetadata;

  constructor(input: {
    code: string;
    message: string;
    statusCode: number;
    correlationId: string;
    retrievalMode: ZoomMeetingRetrievalMode;
    retryable?: boolean;
    providerCode?: string;
    retry?: ZoomMeetingRetryMetadata;
  }) {
    super(input.message);
    this.name = "ZoomMeetingRetrievalError";
    this.code = input.code;
    this.statusCode = input.statusCode;
    this.correlationId = input.correlationId;
    this.retrievalMode = input.retrievalMode;
    this.retryable = input.retryable ?? false;
    this.providerCode = input.providerCode;
    this.retry = input.retry;
  }

  toJSON() {
    return {
      name: this.name,
      provider: this.provider,
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
      correlationId: this.correlationId,
      retrievalMode: this.retrievalMode,
      retryable: this.retryable,
      providerCode: this.providerCode,
      retry: this.retry
    };
  }
}

type ZoomMeetingRequestValidation =
  | {
      ok: true;
      pageSize: number;
      limit: number;
      start?: string;
      end?: string;
    }
  | {
      ok: false;
      message: string;
    };

const providerMeetingSchema = z
  .object({
    id: z.union([z.string(), z.number()]).optional().nullable(),
    uuid: z.string().optional().nullable(),
    topic: z.string().optional().nullable(),
    start_time: z.string().optional().nullable(),
    duration: z.number().optional().nullable(),
    timezone: z.string().optional().nullable(),
    type: z.union([z.number(), z.string()]).optional().nullable(),
    created_at: z.string().optional().nullable(),
    recording_available: z.boolean().optional().nullable(),
    transcript_available: z.boolean().optional().nullable(),
    occurrences: z
      .array(
        z.object({
          occurrence_id: z.string().optional().nullable(),
          start_time: z.string().optional().nullable()
        })
      )
      .optional()
      .nullable()
  })
  .passthrough();

const providerMeetingListSchema = z
  .object({
    meetings: z.array(z.unknown()).default([]),
    next_page_token: z.string().optional().nullable(),
    page_size: z.number().optional().nullable(),
    total_records: z.number().optional().nullable()
  })
  .passthrough();

function safeProviderMeetingInput(value: unknown): ZoomProviderMeetingInput {
  const parsed = providerMeetingSchema.parse(value);
  const occurrence = parsed.occurrences?.find((item) => item.start_time || item.occurrence_id);
  return {
    id: parsed.id,
    uuid: parsed.uuid,
    topic: parsed.topic,
    startTime: parsed.start_time,
    duration: parsed.duration,
    timezone: parsed.timezone,
    type: parsed.type,
    createdAt: parsed.created_at,
    recordingAvailable: parsed.recording_available,
    transcriptAvailable: parsed.transcript_available,
    recurrence: occurrence
      ? {
          occurrenceId: occurrence.occurrence_id,
          occurrenceStart: occurrence.start_time
        }
      : undefined
  };
}

function parseProviderMeetingList(value: unknown): ZoomMeetingListPage {
  const parsed = providerMeetingListSchema.parse(value);
  const nextPageToken = parsed.next_page_token?.trim() || undefined;
  if (nextPageToken && nextPageToken.length > ZOOM_MEETING_NEXT_PAGE_TOKEN_MAX_LENGTH) {
    throw new Error("Zoom pagination token exceeded the safety limit.");
  }
  return {
    meetings: parsed.meetings.map(safeProviderMeetingInput),
    nextPageToken,
    providerPageSize: parsed.page_size ?? undefined,
    totalRecords: parsed.total_records ?? undefined
  };
}

function safeMeetingIdentifier(value: string) {
  const normalized = value.trim();
  if (!normalized || normalized.length > ZOOM_MAX_IDENTIFIER_LENGTH || /[\s/?#%\\]/.test(normalized) || normalized.includes("..")) {
    throw new Error("Zoom meeting identifier is unsafe.");
  }
  return normalized;
}

export function buildZoomMeetingDetailPath(meetingId: string) {
  return `${ZOOM_MEETING_DETAIL_PATH_PREFIX}/${encodeURIComponent(safeMeetingIdentifier(meetingId))}`;
}

export function buildZoomMeetingListQuery(input: {
  pageSize: number;
  type?: ZoomMeetingDiscoveryType;
  nextPageToken?: string;
}) {
  const params = new URLSearchParams({ page_size: String(input.pageSize) });
  if (input.type) params.set("type", input.type);
  if (input.nextPageToken) {
    if (input.nextPageToken.length > ZOOM_MEETING_NEXT_PAGE_TOKEN_MAX_LENGTH || /[\r\n]/.test(input.nextPageToken)) {
      throw new Error("Zoom pagination token is unsafe.");
    }
    params.set("next_page_token", input.nextPageToken);
  }
  return params;
}

export function validateZoomMeetingReadOnlyScopes(scopes: readonly string[]) {
  const normalized = new Set(scopes.map((scope) => scope.trim()).filter(Boolean));
  const forbidden = [...normalized].filter((scope) => /:(?:write|update|delete):|:(?:admin|master)$/.test(scope) || scope.endsWith(":write") || scope.endsWith(":admin") || scope.endsWith(":master"));
  const meetingScopes = [...normalized].filter((scope) => scope.startsWith("meeting:") || scope.startsWith("cloud_recording:"));
  return {
    ok: forbidden.length === 0 && meetingScopes.every((scope) => scope === ZOOM_MEETING_LIST_PERMISSION || scope === ZOOM_MEETING_DETAIL_PERMISSION),
    meetingScopes,
    forbiddenScopes: forbidden
  };
}

function validateWindow(start?: string, end?: string) {
  if (start === undefined && end === undefined) return { ok: true as const };
  if (!start || !end) return { ok: false as const, message: "Zoom meeting discovery requires both start and end." };
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { ok: false as const, message: "Zoom meeting discovery window is invalid." };
  }
  if (endMs - startMs > ZOOM_MAX_WINDOW_DAYS * 24 * 60 * 60 * 1_000) {
    return { ok: false as const, message: `Zoom meeting discovery window cannot exceed ${ZOOM_MAX_WINDOW_DAYS} days.` };
  }
  return { ok: true as const, start: new Date(startMs).toISOString(), end: new Date(endMs).toISOString() };
}

function validateRequest(request: ZoomMeetingDiscoveryRequest): ZoomMeetingRequestValidation {
  const pageSize = request.pageSize ?? ZOOM_DEFAULT_PAGE_SIZE;
  const limit = request.limit ?? ZOOM_MAX_MEETINGS;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > ZOOM_MAX_PAGE_SIZE) {
    return { ok: false, message: `Zoom meeting page size must be between 1 and ${ZOOM_MAX_PAGE_SIZE}.` };
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > ZOOM_MAX_MEETINGS) {
    return { ok: false, message: `Zoom meeting limit must be between 1 and ${ZOOM_MAX_MEETINGS}.` };
  }
  const window = validateWindow(request.start, request.end);
  if (!window.ok) return window;
  return { ok: true, pageSize, limit, start: window.start, end: window.end };
}

function mapProviderError(statusCode: number, correlationId: string, mode: ZoomMeetingRetrievalMode, retry?: ZoomMeetingRetryMetadata, providerCode?: string) {
  const mapping: Record<number, { code: string; message: string; retryable: boolean }> = {
    400: { code: "zoom_bad_request", message: "Zoom rejected the meeting request.", retryable: false },
    401: { code: "zoom_unauthorized", message: "Zoom authorization was rejected.", retryable: false },
    403: { code: "zoom_forbidden", message: "Zoom denied access to the meeting resource.", retryable: false },
    404: { code: "zoom_not_found", message: "The Zoom meeting resource was not found.", retryable: false },
    429: { code: "zoom_rate_limited", message: "Zoom rate limited the meeting request.", retryable: true }
  };
  const mapped = mapping[statusCode] ?? { code: "zoom_provider_unavailable", message: "Zoom meeting service is temporarily unavailable.", retryable: statusCode >= 500 };
  return new ZoomMeetingRetrievalError({ ...mapped, statusCode, correlationId, retrievalMode: mode, retry, providerCode });
}

function normalizeError(error: unknown, request: ZoomMeetingDiscoveryRequest) {
  if (error instanceof ZoomMeetingRetrievalError) return error;
  return new ZoomMeetingRetrievalError({
    code: "zoom_meeting_retrieval_failed",
    message: "Zoom meeting retrieval failed safely.",
    statusCode: 502,
    correlationId: request.correlationId,
    retrievalMode: request.retrievalMode
  });
}

function isWithinWindow(meeting: ZoomMeetingContract, start?: string, end?: string) {
  if (!start || !end) return true;
  const instant = Date.parse(meeting.start.instant);
  return instant >= Date.parse(start) && instant < Date.parse(end);
}

export class ZoomMockMeetingTransport implements ZoomMeetingTransport {
  constructor(private readonly meetings: readonly ZoomProviderMeetingInput[] = zoomMockMeetingInputs) {}

  async listMeetings(input: { pageSize: number; nextPageToken?: string }): Promise<ZoomMeetingTransportResponse<ZoomMeetingListPage>> {
    const offset = input.nextPageToken ? Number(input.nextPageToken.replace(/^offset:/, "")) : 0;
    if (!Number.isInteger(offset) || offset < 0 || offset > this.meetings.length) throw new Error("Mock Zoom pagination token is invalid.");
    const page = this.meetings.slice(offset, offset + input.pageSize);
    const nextPageToken = offset + page.length < this.meetings.length ? `offset:${offset + page.length}` : undefined;
    return { data: { meetings: page, nextPageToken, providerPageSize: input.pageSize, totalRecords: this.meetings.length }, statusCode: 200, attempts: 0, throttled: false, retryAfterHeaderHonored: false };
  }

  async getMeeting(input: { meetingId: string }): Promise<ZoomMeetingTransportResponse<ZoomProviderMeetingInput>> {
    const meeting = this.meetings.find((item) => String(item.id) === input.meetingId);
    if (!meeting) throw mapProviderError(404, "zoom-mock-detail", "mock", undefined, "3001");
    return { data: meeting, statusCode: 200, attempts: 0, throttled: false, retryAfterHeaderHonored: false };
  }
}

interface ZoomRestMeetingTransportOptions {
  credentialRepository: import("@/lib/credentials/credential-repository").CredentialRepository;
  fetchImpl?: typeof fetch;
  logger?: ZoomMeetingSafeLogger;
  retry?: { maxRetries?: number; baseDelayMs?: number; maxDelayMs?: number; sleep?: (ms: number) => Promise<void> };
}

function parseRetryAfterMs(value: string | null) {
  if (!value) return undefined;
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) return undefined;
  return Math.min(Math.round(seconds * 1_000), ZOOM_MEETING_MAX_RETRY_DELAY_MS);
}

function safeProviderCode(value: unknown) {
  if (!value || typeof value !== "object") return undefined;
  const code = (value as { code?: unknown }).code;
  return typeof code === "string" || typeof code === "number" ? String(code).slice(0, 64) : undefined;
}

export class ZoomRestMeetingTransport implements ZoomMeetingTransport {
  private readonly fetchImpl: typeof fetch;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: ZoomRestMeetingTransportOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.maxRetries = Math.min(Math.max(options.retry?.maxRetries ?? ZOOM_MEETING_MAX_RETRIES, 0), ZOOM_MEETING_MAX_RETRIES);
    this.baseDelayMs = Math.min(Math.max(options.retry?.baseDelayMs ?? ZOOM_MEETING_BASE_RETRY_DELAY_MS, 0), ZOOM_MEETING_MAX_RETRY_DELAY_MS);
    this.maxDelayMs = Math.min(Math.max(options.retry?.maxDelayMs ?? ZOOM_MEETING_MAX_RETRY_DELAY_MS, 0), ZOOM_MEETING_MAX_RETRY_DELAY_MS);
    this.sleep = options.retry?.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async listMeetings(input: { userId: string; providerAccountId?: string; type?: ZoomMeetingDiscoveryType; pageSize: number; nextPageToken?: string; correlationId: string }) {
    const query = buildZoomMeetingListQuery(input);
    const response = await this.requestJson({ ...input, path: ZOOM_MEETING_LIST_PATH, query, requiredScope: ZOOM_MEETING_LIST_PERMISSION });
    return { ...response, data: parseProviderMeetingList(response.data) };
  }

  async getMeeting(input: { userId: string; providerAccountId?: string; meetingId: string; correlationId: string }) {
    const path = buildZoomMeetingDetailPath(input.meetingId);
    const response = await this.requestJson({ ...input, path, query: undefined, requiredScope: ZOOM_MEETING_DETAIL_PERMISSION });
    return { ...response, data: safeProviderMeetingInput(response.data) };
  }

  private async requestJson(input: { userId: string; providerAccountId?: string; path: string; query: URLSearchParams | undefined; requiredScope: typeof ZOOM_MEETING_LIST_PERMISSION | typeof ZOOM_MEETING_DETAIL_PERMISSION; correlationId: string }) {
    if (!input.providerAccountId) throw new Error("Zoom provider account is required for live meeting retrieval.");
    const credentials = await this.options.credentialRepository.listCredentials(input.userId);
    const record = credentials.find((item) => item.provider === "ZOOM" && item.providerAccountId === input.providerAccountId);
    if (!record) throw new Error("Zoom credential was not found.");
    const scopeValidation = validateZoomMeetingReadOnlyScopes(record.scope);
    if (!scopeValidation.ok) throw new Error("Zoom credential scope is outside the approved read-only meeting boundary.");
    if (!record.scope.includes(input.requiredScope)) throw new Error("Zoom credential is missing the required read-only meeting scope.");
    const secret = await this.options.credentialRepository.retrieveCredentialSecret(record.id);
    if (!secret) throw new Error("Zoom credential is unavailable.");

    const url = new URL(`${ZOOM_API_BASE_URL}${input.path}`);
    if (input.query) url.search = input.query.toString();
    let attempt = 0;
    let throttled = false;
    let retryAfterHeaderHonored = false;
    while (true) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      try {
        this.options.logger?.info?.({ provider: "ZOOM", correlationId: input.correlationId, method: "GET", path: input.path, attempt, message: "Zoom meeting request started." });
        const response = await this.fetchImpl(url, { method: "GET", headers: { Authorization: `Bearer ${secret.accessToken}`, Accept: "application/json" }, signal: controller.signal });
        clearTimeout(timeout);
        if (response.ok) {
          const text = await response.text();
          if (new TextEncoder().encode(text).byteLength > ZOOM_MEETING_MAX_RESPONSE_BYTES) throw new Error("Zoom response exceeded the safety limit.");
          return { data: JSON.parse(text) as unknown, statusCode: response.status, attempts: attempt, throttled, retryAfterHeaderHonored };
        }
        const retryAfterMs = parseRetryAfterMs(response.headers.get("Retry-After"));
        const retry: ZoomMeetingRetryMetadata = { attempt, maxRetries: this.maxRetries, retryAfterMs };
        if ([429, 500, 502, 503, 504].includes(response.status) && attempt < this.maxRetries) {
          throttled = throttled || response.status === 429;
          const delay = retryAfterMs ?? Math.min(this.baseDelayMs * 2 ** attempt, this.maxDelayMs);
          retry.nextDelayMs = delay;
          retryAfterHeaderHonored = retryAfterMs !== undefined;
          this.options.logger?.warn?.({ provider: "ZOOM", correlationId: input.correlationId, method: "GET", path: input.path, statusCode: response.status, retryable: true, attempt, message: "Zoom meeting request will retry." });
          await this.sleep(delay);
          attempt += 1;
          continue;
        }
        let providerCode: string | undefined;
        try { providerCode = safeProviderCode(JSON.parse(await response.text())); } catch { providerCode = undefined; }
        throw mapProviderError(response.status, input.correlationId, "live", retry, providerCode);
      } catch (error) {
        clearTimeout(timeout);
        if (error instanceof ZoomMeetingRetrievalError) throw error;
        if (error instanceof DOMException && error.name === "AbortError") {
          if (attempt < this.maxRetries) {
            await this.sleep(Math.min(this.baseDelayMs * 2 ** attempt, this.maxDelayMs));
            attempt += 1;
            continue;
          }
          throw new ZoomMeetingRetrievalError({ code: "zoom_timeout", message: "Zoom meeting request timed out.", statusCode: 504, correlationId: input.correlationId, retrievalMode: "live", retryable: true, retry: { attempt, maxRetries: this.maxRetries } });
        }
        throw new ZoomMeetingRetrievalError({
          code: "zoom_request_failed",
          message: "Zoom meeting request failed before receiving a response.",
          statusCode: 502,
          correlationId: input.correlationId,
          retrievalMode: "live",
          retryable: false
        });
      }
    }
  }
}

export class ZoomMeetingRetrievalService {
  constructor(private readonly options: { transport?: ZoomMeetingTransport; logger?: ZoomMeetingSafeLogger; retrievalMode?: ZoomMeetingRetrievalMode; auditService?: AuditService; metrics?: InMemoryMetricsRecorder } = {}) {}

  async retrieveMeetings(request: ZoomMeetingDiscoveryRequest): Promise<ZoomMeetingRetrievalResult> {
    if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_meeting_retrieval_started", status: "started", correlationId: request.correlationId, metadata: { mode: request.retrievalMode } });
    if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_meeting_retrieval_count", { status: "started", mode: request.retrievalMode });
    const validation = validateRequest(request);
    if (!validation.ok) {
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_meeting_retrieval_validation_failed", status: "failed", correlationId: request.correlationId, metadata: { mode: request.retrievalMode }, warningCode: "invalid_zoom_meeting_query" });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_meeting_retrieval_count", { status: "failed", mode: request.retrievalMode });
      throw new ZoomMeetingRetrievalError({ code: "invalid_zoom_meeting_query", message: validation.message, statusCode: 400, correlationId: request.correlationId, retrievalMode: request.retrievalMode });
    }
    const transport = this.options.transport ?? new ZoomMockMeetingTransport();
    const meetings: ZoomMeetingContract[] = [];
    let nextPageToken: string | undefined;
    let pagesFetched = 0;
    let detailRequests = 0;
    this.options.logger?.info?.({ provider: "ZOOM", correlationId: request.correlationId, method: "GET", path: ZOOM_MEETING_LIST_PATH, message: "Zoom meeting retrieval started." });
    try {
      while (pagesFetched < ZOOM_MAX_PAGES && meetings.length < validation.limit) {
        const page = await transport.listMeetings({ userId: request.userId, providerAccountId: request.providerAccountId, type: request.type, pageSize: validation.pageSize, nextPageToken, correlationId: request.correlationId });
        pagesFetched += 1;
        for (const input of page.data.meetings) {
          if (meetings.length >= validation.limit) break;
          const detail = request.includeDetails
            ? await transport.getMeeting({
                userId: request.userId,
                providerAccountId: request.providerAccountId,
                meetingId: safeMeetingIdentifier(String(input.id ?? "")),
                correlationId: request.correlationId
              })
            : undefined;
          if (detail) detailRequests += 1;
          const normalized = normalizeZoomMeeting(detail?.data ?? input);
          if (!isWithinWindow(normalized, validation.start, validation.end)) continue;
          buildZoomMeetingSourceRecordIdentity({ meetingId: normalized.meetingId, meetingUuid: normalized.meetingUuid });
          meetings.push(normalized);
        }
        nextPageToken = page.data.nextPageToken;
        if (!nextPageToken) break;
      }
      const result: ZoomMeetingRetrievalResult = {
        source: ZOOM_MEETING_SOURCE_TYPE,
        retrievalMode: request.retrievalMode,
        count: meetings.length,
        meetings,
        metadata: {
          retrievalMode: request.retrievalMode,
          correlationId: request.correlationId,
          type: request.type,
          pageSize: validation.pageSize,
          limit: validation.limit,
          maxWindowDays: ZOOM_MAX_WINDOW_DAYS,
          maxPages: ZOOM_MAX_PAGES,
          pagesFetched,
          detailRequests,
          selectedFields: ["id", "uuid", "topic", "start_time", "duration", "timezone", "type", "created_at"],
          endpoint: ZOOM_MEETING_LIST_PATH,
          detailEndpoint: ZOOM_MEETING_DETAIL_PATH_PREFIX,
          providerConstraints: { scheduledMeetingsOnly: true, unexpiredMeetingsOnly: true, maximumHistoryMonths: ZOOM_MEETING_PROVIDER_MAX_HISTORY_MONTHS, nextPageTokenTtlMinutes: 15 },
          readOnly: true,
          liveMeetingAccess: request.retrievalMode === "live" ? "attempted" : "disabled",
          recordingRetrieval: "disabled",
          transcriptRetrieval: "disabled",
          sourceRecordPersistence: "disabled",
          ...(nextPageToken ? { nextPageToken } : {})
        }
      };
      this.options.logger?.info?.({ provider: "ZOOM", correlationId: request.correlationId, method: "GET", path: ZOOM_MEETING_LIST_PATH, message: "Zoom meeting retrieval succeeded." });
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_meeting_retrieval_succeeded", status: "succeeded", correlationId: request.correlationId, metadata: { mode: request.retrievalMode, count: result.count, pagesFetched: result.metadata.pagesFetched, readOnly: true } });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_meeting_retrieval_count", { status: "succeeded", mode: request.retrievalMode });
      return result;
    } catch (error) {
      const safe = normalizeError(error, request);
      this.options.logger?.error?.({ provider: "ZOOM", correlationId: request.correlationId, method: "GET", path: ZOOM_MEETING_LIST_PATH, statusCode: safe.statusCode, retryable: safe.retryable, message: safe.message });
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_meeting_retrieval_failed", status: "failed", correlationId: request.correlationId, metadata: { mode: request.retrievalMode, statusCode: safe.statusCode, retryable: safe.retryable }, warningCode: safe.code });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_meeting_retrieval_count", { status: "failed", mode: request.retrievalMode });
      throw safe;
    }
  }

  async retrieveMeetingDetail(request: { userId: string; providerAccountId?: string; retrievalMode: ZoomMeetingRetrievalMode; meetingId: string; correlationId: string }): Promise<ZoomMeetingDetailResult> {
    if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_meeting_detail_retrieval_started", status: "started", correlationId: request.correlationId, metadata: { mode: request.retrievalMode, readOnly: true } });
    if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_meeting_detail_retrieval_count", { status: "started", mode: request.retrievalMode });
    try {
      const safeId = safeMeetingIdentifier(request.meetingId);
      const transport = this.options.transport ?? new ZoomMockMeetingTransport();
      const response = await transport.getMeeting({ userId: request.userId, providerAccountId: request.providerAccountId, meetingId: safeId, correlationId: request.correlationId });
      const meeting = normalizeZoomMeeting(response.data);
      buildZoomMeetingSourceRecordIdentity({ meetingId: meeting.meetingId, meetingUuid: meeting.meetingUuid });
      const result: ZoomMeetingDetailResult = {
        source: ZOOM_MEETING_SOURCE_TYPE,
        retrievalMode: request.retrievalMode,
        meeting,
        metadata: { correlationId: request.correlationId, endpoint: ZOOM_MEETING_DETAIL_PATH_PREFIX, readOnly: true, recordingRetrieval: "disabled", transcriptRetrieval: "disabled", sourceRecordPersistence: "disabled" }
      };
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_meeting_detail_retrieval_succeeded", status: "succeeded", correlationId: request.correlationId, metadata: { mode: request.retrievalMode, readOnly: true } });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_meeting_detail_retrieval_count", { status: "succeeded", mode: request.retrievalMode });
      return result;
    } catch (error) {
      const safe = error instanceof ZoomMeetingRetrievalError ? error : new ZoomMeetingRetrievalError({ code: "zoom_meeting_detail_failed", message: "Zoom meeting detail retrieval failed safely.", statusCode: 502, correlationId: request.correlationId, retrievalMode: request.retrievalMode });
      this.options.logger?.error?.({ provider: "ZOOM", correlationId: request.correlationId, method: "GET", path: ZOOM_MEETING_DETAIL_PATH_PREFIX, statusCode: safe.statusCode, retryable: safe.retryable, message: safe.message });
      if (this.options.auditService) recordZoomAudit({ auditService: this.options.auditService, action: "zoom_meeting_detail_retrieval_failed", status: "failed", correlationId: request.correlationId, metadata: { mode: request.retrievalMode, statusCode: safe.statusCode, retryable: safe.retryable }, warningCode: safe.code });
      if (this.options.metrics) incrementZoomMetric(this.options.metrics, "zoom_meeting_detail_retrieval_count", { status: "failed", mode: request.retrievalMode });
      throw safe;
    }
  }
}

export function getZoomMeetingRetrievalMode(env: Record<string, string | undefined> = process.env): ZoomMeetingRetrievalMode {
  return env.ZOOM_MEETING_RETRIEVAL_MODE?.toLowerCase() === "live" ? "live" : "mock";
}

export function createZoomMeetingRetrievalServiceFromEnv(env: Record<string, string | undefined> = process.env, logger?: ZoomMeetingSafeLogger) {
  const mode = getZoomMeetingRetrievalMode(env);
  if (mode === "mock") return new ZoomMeetingRetrievalService({ retrievalMode: "mock", logger });
  const encryptionService = createEncryptionServiceFromEnv(env);
  const credentialRepository = createCredentialRepository(encryptionService);
  return new ZoomMeetingRetrievalService({ retrievalMode: "live", transport: new ZoomRestMeetingTransport({ credentialRepository, logger }), logger });
}

export const zoomMeetingRetrievalLimits = {
  maxWindowDays: ZOOM_MAX_WINDOW_DAYS,
  maxPages: ZOOM_MAX_PAGES,
  maxMeetings: ZOOM_MAX_MEETINGS,
  defaultPageSize: ZOOM_DEFAULT_PAGE_SIZE,
  maxPageSize: ZOOM_MAX_PAGE_SIZE,
  maxRetries: ZOOM_MEETING_MAX_RETRIES,
  maxRetryDelayMs: ZOOM_MEETING_MAX_RETRY_DELAY_MS,
  maxResponseBytes: ZOOM_MEETING_MAX_RESPONSE_BYTES
} as const;
