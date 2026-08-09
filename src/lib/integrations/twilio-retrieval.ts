import { z } from "zod";
import {
  TWILIO_DEFAULT_PAGE_SIZE,
  TWILIO_MAX_CALL_RECORDS,
  TWILIO_MAX_IDENTIFIER_LENGTH,
  TWILIO_MAX_MESSAGE_BODY_LENGTH,
  TWILIO_MAX_MESSAGE_PREVIEW_LENGTH,
  TWILIO_MAX_PAGE_SIZE,
  TWILIO_MAX_PAGES,
  TWILIO_MAX_SMS_RECORDS,
  normalizeTwilioCall,
  normalizeTwilioSms,
  type TwilioCallEvidenceContract,
  type TwilioCallProviderInput,
  type TwilioCallStatus,
  type TwilioMessageProviderInput,
  type TwilioSmsEvidenceContract
} from "@/lib/integrations/twilio-contracts";
import {
  twilioBusyCall,
  twilioCompletedInboundCall,
  twilioCompletedOutboundCall,
  twilioFailedCall,
  twilioFailedSms,
  twilioInboundSms,
  twilioMissedCall,
  twilioMultiSegmentSms,
  twilioOutboundSms,
  twilioSmsWithMediaMetadata
} from "@/lib/integrations/twilio-mock-fixtures";

export const TWILIO_API_BASE_URL = "https://api.twilio.com" as const;
export const TWILIO_MESSAGES_LIST_PATH = "/2010-04-01/Accounts/{AccountSid}/Messages.json" as const;
export const TWILIO_CALLS_LIST_PATH = "/2010-04-01/Accounts/{AccountSid}/Calls.json" as const;
export const TWILIO_RETRIEVAL_MAX_RETRIES = 2;
export const TWILIO_RETRIEVAL_BASE_RETRY_DELAY_MS = 250;
export const TWILIO_RETRIEVAL_MAX_RETRY_DELAY_MS = 2_000;
export const TWILIO_PAGE_TOKEN_MAX_LENGTH = 512;
/** Twilio documents a provider page-size maximum of 1000; PharmDIQ caps requests at 50. */
export const TWILIO_PROVIDER_MAX_PAGE_SIZE = 1_000;
export const TWILIO_MAX_RESPONSE_BYTES = 1_000_000;

type TwilioResource = "Messages" | "Calls";

export interface TwilioRetrievalContext {
  /** Authenticated PharmDIQ owner; never inferred from a provider identifier. */
  userId: string;
  /** PharmDIQ integration identifier; it is distinct from the Twilio Account SID. */
  providerAccountId: string;
  /** Internal credential lookup value; never returned in a retrieval result. */
  providerAccountSid: string;
}

export interface TwilioSmsRetrievalRequest {
  context: TwilioRetrievalContext;
  correlationId: string;
  retrievalMode?: "mock" | "live";
  from?: string;
  to?: string;
  dateSentAfter?: string;
  dateSentBefore?: string;
  pageSize?: number;
  maxPages?: number;
  maxRecords?: number;
}

export interface TwilioCallRetrievalRequest {
  context: TwilioRetrievalContext;
  correlationId: string;
  retrievalMode?: "mock" | "live";
  from?: string;
  to?: string;
  parentCallSid?: string;
  status?: Exclude<TwilioCallStatus, "unknown">;
  startTimeAfter?: string;
  startTimeBefore?: string;
  endTimeAfter?: string;
  endTimeBefore?: string;
  pageSize?: number;
  maxPages?: number;
  maxRecords?: number;
}

export interface TwilioProviderListPage<T> {
  items: readonly T[];
  nextPageUri?: string;
  nextPageToken?: string;
}

export interface TwilioTransportResponse<T> {
  data: T;
  statusCode: number;
}

export interface TwilioReadTransport {
  getMessages(input: {
    accountSid: string;
    query: Readonly<Record<string, string>>;
    pageToken?: string;
    pageUri?: string;
    correlationId: string;
  }): Promise<TwilioTransportResponse<unknown>>;
  getCalls(input: {
    accountSid: string;
    query: Readonly<Record<string, string>>;
    pageToken?: string;
    pageUri?: string;
    correlationId: string;
  }): Promise<TwilioTransportResponse<unknown>>;
}

export interface TwilioRetrievalSafeLogEvent {
  provider: "TWILIO";
  operation: "messages_list" | "calls_list";
  correlationId: string;
  status: "started" | "succeeded" | "failed" | "retrying";
  statusCode?: number;
  attempt?: number;
  pagesFetched?: number;
  itemCount?: number;
  retryable?: boolean;
  errorCode?: string;
  message: string;
}

export interface TwilioRetrievalResult<T> {
  retrievalMode: "mock";
  count: number;
  records: readonly T[];
  ownerContext: {
    userId: string;
    providerAccountId: string;
  };
  metadata: {
    correlationId: string;
    pageSize: number;
    maxPages: number;
    maxRecords: number;
    pagesFetched: number;
    truncated: boolean;
    endpoint: typeof TWILIO_MESSAGES_LIST_PATH | typeof TWILIO_CALLS_LIST_PATH;
    readOnly: true;
    sourceRecordPersistence: "disabled";
    aiInvocation: "disabled";
    externalMutation: "disabled";
    nextPageToken?: string;
  };
}

export type TwilioSmsRetrievalResult = TwilioRetrievalResult<TwilioSmsEvidenceContract>;
export type TwilioCallRetrievalResult = TwilioRetrievalResult<TwilioCallEvidenceContract>;

export class TwilioTransportError extends Error {
  readonly statusCode: number;
  readonly retryAfterMs?: number;
  readonly providerCode?: string;

  constructor(input: { statusCode: number; retryAfterMs?: number; providerCode?: string; message?: string }) {
    super(input.message ?? "Twilio transport request failed.");
    this.name = "TwilioTransportError";
    this.statusCode = input.statusCode;
    this.retryAfterMs = input.retryAfterMs;
    this.providerCode = input.providerCode;
  }
}

export class TwilioTransportTimeoutError extends Error {
  readonly statusCode = 504 as const;

  constructor() {
    super("Twilio transport request timed out.");
    this.name = "TwilioTransportTimeoutError";
  }
}

export class TwilioRetrievalError extends Error {
  readonly provider = "TWILIO" as const;
  readonly code: string;
  readonly statusCode: number;
  readonly correlationId: string;
  readonly retryable: boolean;
  readonly attempt: number;

  constructor(input: { code: string; message: string; statusCode: number; correlationId: string; retryable?: boolean; attempt?: number }) {
    super(input.message);
    this.name = "TwilioRetrievalError";
    this.code = input.code;
    this.statusCode = input.statusCode;
    this.correlationId = input.correlationId;
    this.retryable = input.retryable ?? false;
    this.attempt = input.attempt ?? 0;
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
      attempt: this.attempt
    };
  }
}

const accountSidSchema = z.string().regex(/^AC[0-9a-fA-F]{32}$/);
const dateFilterSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Twilio list date filters must be UTC YYYY-MM-DD values.");
const safePageTokenSchema = z.string().trim().min(1).max(TWILIO_PAGE_TOKEN_MAX_LENGTH).refine((value) => !/[\r\n]/.test(value));

function assertOwnerContext(context: TwilioRetrievalContext, correlationId: string) {
  if (!context.userId.trim() || !context.providerAccountId.trim() || !correlationId.trim() || context.userId.length > TWILIO_MAX_IDENTIFIER_LENGTH || context.providerAccountId.length > TWILIO_MAX_IDENTIFIER_LENGTH || correlationId.length > TWILIO_MAX_IDENTIFIER_LENGTH || /[\r\n]/.test(context.userId) || /[\r\n]/.test(context.providerAccountId) || /[\r\n]/.test(correlationId)) {
    throw new TwilioRetrievalError({ code: "invalid_retrieval_context", message: "Twilio retrieval context is invalid.", statusCode: 400, correlationId });
  }
  try {
    accountSidSchema.parse(context.providerAccountSid);
  } catch {
    throw new TwilioRetrievalError({ code: "invalid_provider_account", message: "Twilio provider account is invalid.", statusCode: 400, correlationId });
  }
}

function validateBound(value: number | undefined, fallback: number, maximum: number, label: string, correlationId: string) {
  const resolved = value ?? fallback;
  if (!Number.isInteger(resolved) || resolved < 1 || resolved > maximum) {
    throw new TwilioRetrievalError({ code: "invalid_retrieval_bound", message: `Twilio ${label} must be between 1 and ${maximum}.`, statusCode: 400, correlationId });
  }
  return resolved;
}

function validateOptionalDate(value: string | undefined, label: string, correlationId: string) {
  if (value === undefined) return undefined;
  try {
    return dateFilterSchema.parse(value);
  } catch {
    throw new TwilioRetrievalError({ code: "invalid_date_filter", message: `Twilio ${label} must be a UTC YYYY-MM-DD value.`, statusCode: 400, correlationId });
  }
}

function validateOptionalReference(value: string | undefined, label: string, correlationId: string) {
  if (value === undefined) return undefined;
  if (!value.trim() || value.length > TWILIO_MAX_IDENTIFIER_LENGTH || /[\r\n]/.test(value)) {
    throw new TwilioRetrievalError({ code: "invalid_filter", message: `Twilio ${label} filter is invalid.`, statusCode: 400, correlationId });
  }
  return value.trim();
}

function validateDateOrder(after: string | undefined, before: string | undefined, correlationId: string) {
  if (after && before && after > before) {
    throw new TwilioRetrievalError({ code: "invalid_date_filter", message: "Twilio retrieval date range is invalid.", statusCode: 400, correlationId });
  }
}

export function buildTwilioMessagesListPath(accountSid: string) {
  accountSidSchema.parse(accountSid);
  return `/2010-04-01/Accounts/${accountSid}/Messages.json` as const;
}

export function buildTwilioCallsListPath(accountSid: string) {
  accountSidSchema.parse(accountSid);
  return `/2010-04-01/Accounts/${accountSid}/Calls.json` as const;
}

export function buildTwilioMessagesListQuery(input: Pick<TwilioSmsRetrievalRequest, "from" | "to" | "dateSentAfter" | "dateSentBefore"> & { pageSize: number; pageToken?: string }) {
  const pageSize = input.pageSize;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > TWILIO_MAX_PAGE_SIZE) throw new Error("Twilio message page size is unsafe.");
  const query: Record<string, string> = { PageSize: String(pageSize) };
  if (input.to) query.To = input.to;
  if (input.from) query.From = input.from;
  if (input.dateSentAfter) query.DateSentAfter = input.dateSentAfter;
  if (input.dateSentBefore) query.DateSentBefore = input.dateSentBefore;
  if (input.pageToken) query.PageToken = safePageTokenSchema.parse(input.pageToken);
  return query;
}

export function buildTwilioCallsListQuery(input: Pick<TwilioCallRetrievalRequest, "from" | "to" | "parentCallSid" | "status" | "startTimeAfter" | "startTimeBefore" | "endTimeAfter" | "endTimeBefore"> & { pageSize: number; pageToken?: string }) {
  const pageSize = input.pageSize;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > TWILIO_MAX_PAGE_SIZE) throw new Error("Twilio call page size is unsafe.");
  const query: Record<string, string> = { PageSize: String(pageSize) };
  if (input.to) query.To = input.to;
  if (input.from) query.From = input.from;
  if (input.parentCallSid) query.ParentCallSid = input.parentCallSid;
  if (input.status) query.Status = input.status;
  if (input.startTimeAfter) query.StartTimeAfter = input.startTimeAfter;
  if (input.startTimeBefore) query.StartTimeBefore = input.startTimeBefore;
  if (input.endTimeAfter) query.EndTimeAfter = input.endTimeAfter;
  if (input.endTimeBefore) query.EndTimeBefore = input.endTimeBefore;
  if (input.pageToken) query.PageToken = safePageTokenSchema.parse(input.pageToken);
  return query;
}

/** Validates a Twilio-provided next-page URI before any future live transport follows it. */
export function validateTwilioNextPageUri(input: { uri: string; accountSid: string; resource: TwilioResource }) {
  const expectedPath = input.resource === "Messages" ? buildTwilioMessagesListPath(input.accountSid) : buildTwilioCallsListPath(input.accountSid);
  let parsed: URL;
  try {
    parsed = new URL(input.uri, TWILIO_API_BASE_URL);
  } catch {
    throw new Error("Twilio pagination URI is invalid.");
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "api.twilio.com" || parsed.port || parsed.username || parsed.password || parsed.hash) {
    throw new Error("Twilio pagination URI origin is not approved.");
  }
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    throw new Error("Twilio pagination URI path encoding is invalid.");
  }
  if (parsed.pathname !== expectedPath || decodedPath !== expectedPath || decodedPath.includes("..") || decodedPath.includes("\\") || decodedPath.includes("/Admin") || decodedPath.endsWith(".csv")) {
    throw new Error("Twilio pagination URI resource is not approved.");
  }
  const token = parsed.searchParams.get("PageToken") ?? parsed.searchParams.get("PageToken".toLowerCase());
  if (token) safePageTokenSchema.parse(token);
  return parsed.toString();
}

function providerRecord(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Twilio provider item is malformed.");
  return value as Record<string, unknown>;
}

function toSmsProviderInput(value: unknown): TwilioMessageProviderInput {
  const item = providerRecord(value);
  return {
    sid: item.sid,
    direction: item.direction,
    status: item.status,
    from: item.from,
    to: item.to,
    body: item.body,
    dateCreated: item.date_created ?? item.dateCreated,
    dateSent: item.date_sent ?? item.dateSent,
    errorCode: item.error_code ?? item.errorCode,
    numSegments: item.num_segments ?? item.numSegments,
    numMedia: item.num_media ?? item.numMedia,
    conversationId: item.conversation_id ?? item.conversationId,
    replyToMessageSid: item.reply_to_message_sid ?? item.replyToMessageSid,
    callbackIndicator: item.callbackIndicator,
    urgentApprovalIndicator: item.urgentApprovalIndicator
  };
}

function toCallProviderInput(value: unknown): TwilioCallProviderInput {
  const item = providerRecord(value);
  return {
    sid: item.sid,
    direction: item.direction,
    status: item.status,
    from: item.from,
    to: item.to,
    startTime: item.start_time ?? item.startTime,
    endTime: item.end_time ?? item.endTime,
    duration: item.duration,
    parentCallSid: item.parent_call_sid ?? item.parentCallSid,
    callbackIndicator: item.callbackIndicator,
    urgentApprovalIndicator: item.urgentApprovalIndicator,
    voicemailReferenceId: item.voicemail_reference_id ?? item.voicemailReferenceId,
    voicemailAvailable: item.voicemail_available ?? item.voicemailAvailable,
    transcriptReferenceId: item.transcript_reference_id ?? item.transcriptReferenceId,
    transcriptAvailable: item.transcript_available ?? item.transcriptAvailable
  };
}

const messagePageSchema = z.object({ messages: z.array(z.unknown()).default([]), next_page_uri: z.string().optional().nullable(), next_page_token: z.string().optional().nullable() }).passthrough();
const callPageSchema = z.object({ calls: z.array(z.unknown()).default([]), next_page_uri: z.string().optional().nullable(), next_page_token: z.string().optional().nullable() }).passthrough();

function parsePage(value: unknown, resource: TwilioResource): TwilioProviderListPage<unknown> {
  const parsed = resource === "Messages" ? messagePageSchema.safeParse(value) : callPageSchema.safeParse(value);
  if (!parsed.success) throw new Error("Twilio provider list response is malformed.");
  const data = parsed.data as { messages?: unknown[]; calls?: unknown[]; next_page_uri?: string | null; next_page_token?: string | null };
  const items = resource === "Messages" ? data.messages ?? [] : data.calls ?? [];
  const nextPageUri = data.next_page_uri?.trim() || undefined;
  const nextPageToken = data.next_page_token?.trim() || undefined;
  if (nextPageToken) safePageTokenSchema.parse(nextPageToken);
  return { items, ...(nextPageUri ? { nextPageUri } : {}), ...(nextPageToken ? { nextPageToken } : {}) };
}

function isRetryableStatus(statusCode: number) {
  return statusCode === 429 || [500, 502, 503, 504].includes(statusCode);
}

function mapStatus(statusCode: number) {
  const known: Record<number, { code: string; message: string; retryable: boolean }> = {
    400: { code: "twilio_bad_request", message: "Twilio rejected the read request.", retryable: false },
    401: { code: "twilio_unauthorized", message: "Twilio authorization was rejected.", retryable: false },
    403: { code: "twilio_forbidden", message: "Twilio denied access to the read resource.", retryable: false },
    404: { code: "twilio_not_found", message: "The Twilio read resource was not found.", retryable: false },
    429: { code: "twilio_rate_limited", message: "Twilio rate limited the read request.", retryable: true }
  };
  return known[statusCode] ?? { code: "twilio_provider_unavailable", message: "Twilio is temporarily unavailable.", retryable: statusCode >= 500 };
}

function toSafeError(error: unknown, correlationId: string, attempt: number) {
  if (error instanceof TwilioRetrievalError) return error;
  if (error instanceof TwilioTransportTimeoutError) return new TwilioRetrievalError({ code: "twilio_timeout", message: "Twilio read request timed out.", statusCode: 504, correlationId, retryable: true, attempt });
  if (error instanceof TwilioTransportError) {
    const mapped = mapStatus(error.statusCode);
    return new TwilioRetrievalError({ ...mapped, statusCode: error.statusCode, correlationId, attempt });
  }
  return new TwilioRetrievalError({ code: "twilio_malformed_response", message: "Twilio returned an unusable read response.", statusCode: 502, correlationId, attempt });
}

function defaultSmsProviderInput(contract: TwilioSmsEvidenceContract): TwilioMessageProviderInput {
  return { sid: contract.messageSid, direction: contract.direction, status: contract.status, from: contract.sender?.value, to: contract.recipient?.value, body: contract.body, dateCreated: contract.createdAt, dateSent: contract.sentAt, errorCode: contract.errorCode, numSegments: contract.segmentCount, numMedia: contract.mediaCount, conversationId: contract.conversationId, replyToMessageSid: contract.replyToMessageSid, callbackIndicator: contract.callbackIndicator?.status === "present", urgentApprovalIndicator: contract.urgentApprovalIndicator?.status === "present" };
}

function defaultCallProviderInput(contract: TwilioCallEvidenceContract): TwilioCallProviderInput {
  return { sid: contract.callSid, direction: contract.direction, status: contract.status, from: contract.caller?.value, to: contract.called?.value, startTime: contract.startedAt, endTime: contract.endedAt, duration: contract.durationSeconds, parentCallSid: contract.parentCallSid, callbackIndicator: contract.callbackIndicator?.status === "present", urgentApprovalIndicator: contract.urgentApprovalIndicator?.status === "present", voicemailAvailable: contract.voicemailReference?.available, voicemailReferenceId: contract.voicemailReference?.referenceId, transcriptAvailable: contract.transcriptReference?.available, transcriptReferenceId: contract.transcriptReference?.referenceId };
}

export interface TwilioMockPage<T> {
  items: readonly T[];
  nextPageToken?: string;
  nextPageUri?: string;
  error?: TwilioTransportError;
}

const defaultSmsPages: readonly TwilioMockPage<TwilioMessageProviderInput>[] = [{ items: [defaultSmsProviderInput(twilioInboundSms), defaultSmsProviderInput(twilioOutboundSms), defaultSmsProviderInput(twilioFailedSms), defaultSmsProviderInput(twilioMultiSegmentSms), defaultSmsProviderInput(twilioSmsWithMediaMetadata)] }];
const defaultCallPages: readonly TwilioMockPage<TwilioCallProviderInput>[] = [{ items: [defaultCallProviderInput(twilioCompletedInboundCall), defaultCallProviderInput(twilioCompletedOutboundCall), defaultCallProviderInput(twilioMissedCall), defaultCallProviderInput(twilioBusyCall), defaultCallProviderInput(twilioFailedCall)] }];

/** Deterministic, synthetic transport. It never invokes fetch or reads credentials. */
export class TwilioMockReadTransport implements TwilioReadTransport {
  constructor(private readonly options: { smsPages?: readonly TwilioMockPage<TwilioMessageProviderInput>[]; callPages?: readonly TwilioMockPage<TwilioCallProviderInput>[] } = {}) {}

  async getMessages(input: { pageToken?: string; pageUri?: string }): Promise<TwilioTransportResponse<unknown>> {
    return this.pageResponse("Messages", this.options.smsPages ?? defaultSmsPages, input.pageToken, input.pageUri);
  }

  async getCalls(input: { pageToken?: string; pageUri?: string }): Promise<TwilioTransportResponse<unknown>> {
    return this.pageResponse("Calls", this.options.callPages ?? defaultCallPages, input.pageToken, input.pageUri);
  }

  private pageResponse<T extends TwilioMessageProviderInput | TwilioCallProviderInput>(resource: TwilioResource, pages: readonly TwilioMockPage<T>[], pageToken?: string, pageUri?: string): TwilioTransportResponse<unknown> {
    let index = 0;
    const reference = pageToken ?? pageUri;
    if (reference) {
      const token = pageToken ?? (() => { try { return new URL(reference, TWILIO_API_BASE_URL).searchParams.get("PageToken") ?? undefined; } catch { return undefined; } })();
      const match = token ? new RegExp(`^mock:${resource.toLowerCase()}:(\\d+)$`).exec(token) : undefined;
      if (match) index = Number(match[1]);
      else if (pageUri) {
        const page = Number(new URL(pageUri, TWILIO_API_BASE_URL).searchParams.get("Page"));
        if (Number.isInteger(page) && page >= 0) index = page;
        else throw new TwilioTransportError({ statusCode: 400, message: "Mock pagination reference is invalid." });
      } else throw new TwilioTransportError({ statusCode: 400, message: "Mock pagination token is invalid." });
    }
    const page = pages[index];
    if (!page) throw new TwilioTransportError({ statusCode: 400, message: "Mock pagination page is unavailable." });
    if (page.error) throw page.error;
    return { statusCode: 200, data: { [resource.toLowerCase()]: page.items, ...(page.nextPageUri ? { next_page_uri: page.nextPageUri } : {}), ...(page.nextPageToken ? { next_page_token: page.nextPageToken } : {}) } };
  }
}

interface TwilioRetrievalServiceOptions {
  retrievalMode?: "mock" | "live";
  transport?: TwilioReadTransport;
  logger?: { info?(event: TwilioRetrievalSafeLogEvent): void; warn?(event: TwilioRetrievalSafeLogEvent): void; error?(event: TwilioRetrievalSafeLogEvent): void };
  retry?: { maxRetries?: number; baseDelayMs?: number; maxDelayMs?: number; sleep?: (ms: number) => Promise<void> };
}

export class TwilioRetrievalService {
  private readonly retrievalMode: "mock" | "live";
  private readonly transport: TwilioReadTransport;
  private readonly logger?: TwilioRetrievalServiceOptions["logger"];
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: TwilioRetrievalServiceOptions = {}) {
    this.retrievalMode = options.retrievalMode ?? "mock";
    this.transport = options.transport ?? new TwilioMockReadTransport();
    this.logger = options.logger;
    this.maxRetries = Math.min(Math.max(options.retry?.maxRetries ?? TWILIO_RETRIEVAL_MAX_RETRIES, 0), TWILIO_RETRIEVAL_MAX_RETRIES);
    this.baseDelayMs = Math.min(Math.max(options.retry?.baseDelayMs ?? TWILIO_RETRIEVAL_BASE_RETRY_DELAY_MS, 0), TWILIO_RETRIEVAL_MAX_RETRY_DELAY_MS);
    this.maxDelayMs = Math.min(Math.max(options.retry?.maxDelayMs ?? TWILIO_RETRIEVAL_MAX_RETRY_DELAY_MS, 0), TWILIO_RETRIEVAL_MAX_RETRY_DELAY_MS);
    this.sleep = options.retry?.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async retrieveSms(request: TwilioSmsRetrievalRequest): Promise<TwilioSmsRetrievalResult> {
    const pageSize = validateBound(request.pageSize, TWILIO_DEFAULT_PAGE_SIZE, TWILIO_MAX_PAGE_SIZE, "message page size", request.correlationId);
    const maxPages = validateBound(request.maxPages, TWILIO_MAX_PAGES, TWILIO_MAX_PAGES, "message page limit", request.correlationId);
    const maxRecords = validateBound(request.maxRecords, TWILIO_MAX_SMS_RECORDS, TWILIO_MAX_SMS_RECORDS, "message item limit", request.correlationId);
    assertOwnerContext(request.context, request.correlationId);
    this.ensureMock(request.retrievalMode, request.correlationId);
    const from = validateOptionalReference(request.from, "sender", request.correlationId);
    const to = validateOptionalReference(request.to, "recipient", request.correlationId);
    const dateSentAfter = validateOptionalDate(request.dateSentAfter, "message dateSentAfter", request.correlationId);
    const dateSentBefore = validateOptionalDate(request.dateSentBefore, "message dateSentBefore", request.correlationId);
    validateDateOrder(dateSentAfter, dateSentBefore, request.correlationId);
    const records: TwilioSmsEvidenceContract[] = [];
    const result = await this.retrievePages({ resource: "Messages", request, pageSize, maxPages, maxRecords, query: buildTwilioMessagesListQuery({ from, to, dateSentAfter, dateSentBefore, pageSize }), normalize: (item) => normalizeTwilioSms(toSmsProviderInput(item)) });
    records.push(...result.records as TwilioSmsEvidenceContract[]);
    return { retrievalMode: "mock", count: records.length, records, ownerContext: { userId: request.context.userId, providerAccountId: request.context.providerAccountId }, metadata: { correlationId: request.correlationId, pageSize, maxPages, maxRecords, pagesFetched: result.pagesFetched, truncated: result.truncated, endpoint: TWILIO_MESSAGES_LIST_PATH, readOnly: true, sourceRecordPersistence: "disabled", aiInvocation: "disabled", externalMutation: "disabled", ...(result.nextPageToken ? { nextPageToken: result.nextPageToken } : {}) } };
  }

  async retrieveCalls(request: TwilioCallRetrievalRequest): Promise<TwilioCallRetrievalResult> {
    const pageSize = validateBound(request.pageSize, TWILIO_DEFAULT_PAGE_SIZE, TWILIO_MAX_PAGE_SIZE, "call page size", request.correlationId);
    const maxPages = validateBound(request.maxPages, TWILIO_MAX_PAGES, TWILIO_MAX_PAGES, "call page limit", request.correlationId);
    const maxRecords = validateBound(request.maxRecords, TWILIO_MAX_CALL_RECORDS, TWILIO_MAX_CALL_RECORDS, "call item limit", request.correlationId);
    assertOwnerContext(request.context, request.correlationId);
    this.ensureMock(request.retrievalMode, request.correlationId);
    const from = validateOptionalReference(request.from, "caller", request.correlationId);
    const to = validateOptionalReference(request.to, "called party", request.correlationId);
    const parentCallSid = validateOptionalReference(request.parentCallSid, "parent call", request.correlationId);
    const startTimeAfter = validateOptionalDate(request.startTimeAfter, "call startTimeAfter", request.correlationId);
    const startTimeBefore = validateOptionalDate(request.startTimeBefore, "call startTimeBefore", request.correlationId);
    const endTimeAfter = validateOptionalDate(request.endTimeAfter, "call endTimeAfter", request.correlationId);
    const endTimeBefore = validateOptionalDate(request.endTimeBefore, "call endTimeBefore", request.correlationId);
    validateDateOrder(startTimeAfter, startTimeBefore, request.correlationId);
    validateDateOrder(endTimeAfter, endTimeBefore, request.correlationId);
    const query = buildTwilioCallsListQuery({ from, to, parentCallSid, status: request.status, startTimeAfter, startTimeBefore, endTimeAfter, endTimeBefore, pageSize });
    const result = await this.retrievePages({ resource: "Calls", request, pageSize, maxPages, maxRecords, query, normalize: (item) => normalizeTwilioCall(toCallProviderInput(item)) });
    const records = result.records as TwilioCallEvidenceContract[];
    return { retrievalMode: "mock", count: records.length, records, ownerContext: { userId: request.context.userId, providerAccountId: request.context.providerAccountId }, metadata: { correlationId: request.correlationId, pageSize, maxPages, maxRecords, pagesFetched: result.pagesFetched, truncated: result.truncated, endpoint: TWILIO_CALLS_LIST_PATH, readOnly: true, sourceRecordPersistence: "disabled", aiInvocation: "disabled", externalMutation: "disabled", ...(result.nextPageToken ? { nextPageToken: result.nextPageToken } : {}) } };
  }

  private ensureMock(mode: "mock" | "live" | undefined, correlationId: string) {
    if (this.retrievalMode === "live" || mode === "live") throw new TwilioRetrievalError({ code: "twilio_live_retrieval_disabled", message: "Live Twilio retrieval is disabled for this mock-first phase.", statusCode: 501, correlationId });
  }

  private async retrievePages<T>(input: { resource: TwilioResource; request: TwilioSmsRetrievalRequest | TwilioCallRetrievalRequest; pageSize: number; maxPages: number; maxRecords: number; query: Record<string, string>; normalize: (item: unknown) => T }) {
    const operation = input.resource === "Messages" ? "messages_list" as const : "calls_list" as const;
    const records: T[] = [];
    const seenReferences = new Set<string>();
    let pageToken: string | undefined;
    let pageUri: string | undefined;
    let pagesFetched = 0;
    let truncated = false;
    let nextPageToken: string | undefined;
    this.logger?.info?.({ provider: "TWILIO", operation, correlationId: input.request.correlationId, status: "started", message: "Twilio read retrieval started." });
    try {
      while (pagesFetched < input.maxPages) {
        const response = await this.requestPage(input, operation, pageToken, pageUri);
        const page = parsePage(response.data, input.resource);
        pagesFetched += 1;
        for (const item of page.items) {
          if (records.length >= input.maxRecords) { truncated = true; break; }
          records.push(input.normalize(item));
        }
        const nextReference = page.nextPageUri ?? page.nextPageToken;
        if (!nextReference) break;
        if (records.length >= input.maxRecords) { truncated = true; nextPageToken = page.nextPageToken; break; }
        let safeReference: string;
        try {
          safeReference = page.nextPageUri ? validateTwilioNextPageUri({ uri: page.nextPageUri, accountSid: input.request.context.providerAccountSid, resource: input.resource }) : safePageTokenSchema.parse(page.nextPageToken);
        } catch {
          throw new TwilioRetrievalError({ code: "twilio_pagination_invalid", message: "Twilio pagination reference is invalid.", statusCode: 502, correlationId: input.request.correlationId });
        }
        if (seenReferences.has(safeReference)) throw new TwilioRetrievalError({ code: "twilio_pagination_loop", message: "Twilio pagination repeated a page reference.", statusCode: 502, correlationId: input.request.correlationId });
        seenReferences.add(safeReference);
        if (page.nextPageUri) pageUri = safeReference;
        else pageToken = safeReference;
        nextPageToken = page.nextPageToken;
        if (pagesFetched >= input.maxPages) truncated = true;
      }
      const result = { records, pagesFetched, truncated, nextPageToken };
      this.logger?.info?.({ provider: "TWILIO", operation, correlationId: input.request.correlationId, status: "succeeded", pagesFetched, itemCount: records.length, message: "Twilio read retrieval succeeded." });
      return result;
    } catch (error) {
      const safe = toSafeError(error, input.request.correlationId, 0);
      this.logger?.error?.({ provider: "TWILIO", operation, correlationId: input.request.correlationId, status: "failed", statusCode: safe.statusCode, retryable: safe.retryable, errorCode: safe.code, message: safe.message });
      throw safe;
    }
  }

  private async requestPage(input: { resource: TwilioResource; request: TwilioSmsRetrievalRequest | TwilioCallRetrievalRequest; query: Record<string, string>; correlationId?: string }, operation: "messages_list" | "calls_list", pageToken?: string, pageUri?: string) {
    const correlationId = input.correlationId ?? input.request.correlationId;
    let attempt = 0;
    while (true) {
      try {
        const response = input.resource === "Messages"
          ? await this.transport.getMessages({ accountSid: input.request.context.providerAccountSid, query: input.query, pageToken, pageUri, correlationId })
          : await this.transport.getCalls({ accountSid: input.request.context.providerAccountSid, query: input.query, pageToken, pageUri, correlationId });
        if (response.statusCode < 200 || response.statusCode >= 300) throw new TwilioTransportError({ statusCode: response.statusCode });
        let responseBytes = 0;
        try {
          responseBytes = new TextEncoder().encode(JSON.stringify(response.data)).byteLength;
        } catch {
          throw new TwilioRetrievalError({ code: "twilio_malformed_response", message: "Twilio returned an unusable read response.", statusCode: 502, correlationId, attempt });
        }
        if (responseBytes > TWILIO_MAX_RESPONSE_BYTES) throw new TwilioRetrievalError({ code: "twilio_response_too_large", message: "Twilio read response exceeded the safety limit.", statusCode: 502, correlationId, attempt });
        return response;
      } catch (error) {
        const statusCode = error instanceof TwilioTransportError ? error.statusCode : error instanceof TwilioTransportTimeoutError ? 504 : 502;
        if (isRetryableStatus(statusCode) && attempt < this.maxRetries) {
          const retryAfterMs = error instanceof TwilioTransportError ? error.retryAfterMs : undefined;
          const delay = Math.min(retryAfterMs ?? this.baseDelayMs * 2 ** attempt, this.maxDelayMs);
          this.logger?.warn?.({ provider: "TWILIO", operation, correlationId, status: "retrying", statusCode, attempt, retryable: true, message: "Twilio read request will retry." });
          await this.sleep(delay);
          attempt += 1;
          continue;
        }
        throw toSafeError(error, correlationId, attempt);
      }
    }
  }
}

export function createTwilioRetrievalService() {
  return new TwilioRetrievalService({ retrievalMode: "mock" });
}

export const twilioRetrievalLimits = {
  defaultPageSize: TWILIO_DEFAULT_PAGE_SIZE,
  maxPageSize: TWILIO_MAX_PAGE_SIZE,
  providerMaxPageSize: TWILIO_PROVIDER_MAX_PAGE_SIZE,
  maxPages: TWILIO_MAX_PAGES,
  maxSmsRecords: TWILIO_MAX_SMS_RECORDS,
  maxCallRecords: TWILIO_MAX_CALL_RECORDS,
  maxRetries: TWILIO_RETRIEVAL_MAX_RETRIES,
  maxRetryDelayMs: TWILIO_RETRIEVAL_MAX_RETRY_DELAY_MS,
  maxResponseBytes: TWILIO_MAX_RESPONSE_BYTES,
  maxMessageBodyLength: TWILIO_MAX_MESSAGE_BODY_LENGTH,
  maxMessagePreviewLength: TWILIO_MAX_MESSAGE_PREVIEW_LENGTH
} as const;

export type TwilioCallListStatus = Exclude<TwilioCallStatus, "unknown">;
