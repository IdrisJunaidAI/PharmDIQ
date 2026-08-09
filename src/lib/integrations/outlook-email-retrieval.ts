import { createEncryptionServiceFromEnv } from "@/lib/credentials/encryption-service";
import { createCredentialRepository } from "@/lib/credentials/credential-repository";
import {
  MicrosoftGraphClient,
  MicrosoftGraphRequestError,
  type MicrosoftGraphPaginationResult
} from "@/lib/integrations/microsoft-graph-client";

/** Stable source label for normalized Outlook email preview records. */
export const OUTLOOK_EMAIL_SOURCE_TYPE = "outlook_email";

/** Default number of Outlook email previews returned by the API. */
export const OUTLOOK_EMAIL_DEFAULT_LIMIT = 10;

/** Maximum number of Outlook email previews allowed per request. */
export const OUTLOOK_EMAIL_MAX_LIMIT = 25;

/** Default Microsoft Graph page size for Outlook email preview retrieval. */
export const OUTLOOK_EMAIL_DEFAULT_PAGE_SIZE = 10;

/** Maximum Microsoft Graph page size allowed for Outlook email preview retrieval. */
export const OUTLOOK_EMAIL_MAX_PAGE_SIZE = 25;

/** Microsoft Graph message fields selected by the metadata-only Outlook email retrieval service. */
export const OUTLOOK_MESSAGE_SELECT_FIELDS = [
  "id",
  "subject",
  "from",
  "toRecipients",
  "ccRecipients",
  "receivedDateTime",
  "conversationId",
  "importance",
  "bodyPreview",
  "webLink",
  "hasAttachments",
  "internetMessageId"
] as const;

/** Explicit execution mode for Outlook email retrieval; mock mode is the safe local default. */
export type OutlookEmailRetrievalMode = "mock" | "live";

/** Stable source type assigned to normalized Outlook email preview records. */
export type OutlookEmailSourceType = typeof OUTLOOK_EMAIL_SOURCE_TYPE;

/** A safe sender or recipient identity extracted from Microsoft Graph email metadata. */
export interface OutlookEmailParticipant {
  name?: string;
  email?: string;
}

/** Metadata-only normalized Outlook email preview used before source record persistence exists. */
export interface NormalizedOutlookEmail {
  messageId: string;
  subject: string;
  senderName?: string;
  senderEmail?: string;
  recipients: OutlookEmailParticipant[];
  ccRecipients: OutlookEmailParticipant[];
  receivedDateTime?: string;
  conversationId?: string;
  importance: "low" | "normal" | "high" | "unknown";
  bodyPreview?: string;
  webLink?: string;
  hasAttachments: boolean;
  internetMessageId?: string;
  sourceType: OutlookEmailSourceType;
  metadata: {
    provider: "MICROSOFT_GRAPH";
    selectedFields: readonly string[];
    normalizedAt: string;
  };
}

/** Input contract for retrieving Outlook email previews in mock or live mode. */
export interface OutlookEmailRetrievalRequest {
  userId: string;
  providerAccountId?: string;
  retrievalMode: OutlookEmailRetrievalMode;
  limit?: number;
  pageSize?: number;
  correlationId: string;
}

/** Safe retrieval result returned by the Outlook email retrieval service and API route. */
export interface OutlookEmailRetrievalResult {
  source: OutlookEmailSourceType;
  retrievalMode: OutlookEmailRetrievalMode;
  count: number;
  emails: NormalizedOutlookEmail[];
  metadata: {
    retrievalMode: OutlookEmailRetrievalMode;
    correlationId: string;
    pageSize: number;
    limit: number;
    selectedFields: readonly string[];
    liveMailboxAccess: "disabled" | "attempted";
    nextLink?: string;
  };
}

/** Safe typed error for Outlook email retrieval failures. */
export class OutlookEmailRetrievalError extends Error {
  readonly source = OUTLOOK_EMAIL_SOURCE_TYPE;
  readonly code: string;
  readonly statusCode: number;
  readonly correlationId: string;
  readonly retrievalMode: OutlookEmailRetrievalMode;
  readonly retryable: boolean;

  constructor(params: {
    code: string;
    message: string;
    statusCode: number;
    correlationId: string;
    retrievalMode: OutlookEmailRetrievalMode;
    retryable?: boolean;
  }) {
    super(params.message);
    this.name = "OutlookEmailRetrievalError";
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.correlationId = params.correlationId;
    this.retrievalMode = params.retrievalMode;
    this.retryable = params.retryable ?? false;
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
      retryable: this.retryable
    };
  }
}

interface MicrosoftGraphEmailAddress {
  name?: string | null;
  address?: string | null;
}

interface MicrosoftGraphRecipient {
  emailAddress?: MicrosoftGraphEmailAddress | null;
}

interface MicrosoftGraphOutlookMessage {
  id?: string | null;
  subject?: string | null;
  from?: MicrosoftGraphRecipient | null;
  toRecipients?: MicrosoftGraphRecipient[] | null;
  ccRecipients?: MicrosoftGraphRecipient[] | null;
  receivedDateTime?: string | null;
  conversationId?: string | null;
  importance?: string | null;
  bodyPreview?: string | null;
  webLink?: string | null;
  hasAttachments?: boolean | null;
  internetMessageId?: string | null;
}

interface OutlookGraphClient {
  paginate<TItem>(
    request: {
      userId: string;
      providerAccountId: string;
      path: string;
      query?: Record<string, string | number | boolean | undefined>;
      correlationId: string;
      pageLimit?: number;
      itemLimit?: number;
      timeoutMs?: number;
      maxRetries?: number;
    }
  ): Promise<MicrosoftGraphPaginationResult<TItem>>;
}

const mockMessages: MicrosoftGraphOutlookMessage[] = [
  {
    id: "mock-message-001",
    subject: "Board packet review",
    from: { emailAddress: { name: "Alex Morgan", address: "alex.morgan@example.test" } },
    toRecipients: [{ emailAddress: { name: "Founder", address: "founder@example.test" } }],
    ccRecipients: [{ emailAddress: { name: "Chief of Staff", address: "chief-of-staff@example.test" } }],
    receivedDateTime: "2026-06-29T13:00:00.000Z",
    conversationId: "mock-conversation-001",
    importance: "high",
    bodyPreview: "Please review the latest board packet summary before tomorrow's investor update.",
    webLink: "https://outlook.office.com/mail/mock-message-001",
    hasAttachments: true,
    internetMessageId: "<mock-message-001@example.test>"
  },
  {
    id: "mock-message-002",
    subject: "Vendor qualification follow-up",
    from: { emailAddress: { name: "Priya Shah", address: "priya.shah@example.test" } },
    toRecipients: [{ emailAddress: { name: "Founder", address: "founder@example.test" } }],
    ccRecipients: [],
    receivedDateTime: "2026-06-29T12:30:00.000Z",
    conversationId: "mock-conversation-002",
    importance: "normal",
    bodyPreview: "The quality team needs confirmation on the vendor qualification timeline.",
    webLink: "https://outlook.office.com/mail/mock-message-002",
    hasAttachments: false,
    internetMessageId: "<mock-message-002@example.test>"
  }
];

function safeText(value: string | null | undefined, maxLength: number) {
  const normalized = value?.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}...` : normalized;
}

function normalizeParticipant(recipient: MicrosoftGraphRecipient | null | undefined): OutlookEmailParticipant | null {
  const name = safeText(recipient?.emailAddress?.name, 120);
  const email = safeText(recipient?.emailAddress?.address, 254);

  if (!name && !email) return null;
  return { name, email };
}

function normalizeRecipients(recipients: MicrosoftGraphRecipient[] | null | undefined) {
  return (recipients ?? [])
    .map(normalizeParticipant)
    .filter((recipient): recipient is OutlookEmailParticipant => Boolean(recipient));
}

function normalizeImportance(value: string | null | undefined): NormalizedOutlookEmail["importance"] {
  if (value === "low" || value === "normal" || value === "high") return value;
  return "unknown";
}

function boundedNumber(value: number | undefined, fallback: number, max: number) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function isUsableProviderAccount(value: string | undefined) {
  if (!value?.trim()) return false;
  const normalized = value.toLowerCase();
  return !normalized.includes("replace_with") && !normalized.includes("example");
}

/** Normalizes a Microsoft Graph message into a metadata-only PharmDIQ Outlook email preview. */
export function normalizeOutlookMessage(
  message: MicrosoftGraphOutlookMessage,
  now: Date = new Date()
): NormalizedOutlookEmail {
  const sender = normalizeParticipant(message.from);

  return {
    messageId: safeText(message.id, 512) ?? "unknown-message",
    subject: safeText(message.subject, 300) ?? "(No subject)",
    senderName: sender?.name,
    senderEmail: sender?.email,
    recipients: normalizeRecipients(message.toRecipients),
    ccRecipients: normalizeRecipients(message.ccRecipients),
    receivedDateTime: safeText(message.receivedDateTime, 64),
    conversationId: safeText(message.conversationId, 512),
    importance: normalizeImportance(message.importance),
    bodyPreview: safeText(message.bodyPreview, 500),
    webLink: safeText(message.webLink, 1024),
    hasAttachments: Boolean(message.hasAttachments),
    internetMessageId: safeText(message.internetMessageId, 512),
    sourceType: OUTLOOK_EMAIL_SOURCE_TYPE,
    metadata: {
      provider: "MICROSOFT_GRAPH",
      selectedFields: OUTLOOK_MESSAGE_SELECT_FIELDS,
      normalizedAt: now.toISOString()
    }
  };
}

/** Builds the least-privilege Microsoft Graph query used for Outlook email preview retrieval. */
export function buildOutlookMessagesQuery(limit = OUTLOOK_EMAIL_DEFAULT_LIMIT, pageSize = OUTLOOK_EMAIL_DEFAULT_PAGE_SIZE) {
  const safeLimit = boundedNumber(limit, OUTLOOK_EMAIL_DEFAULT_LIMIT, OUTLOOK_EMAIL_MAX_LIMIT);
  const safePageSize = boundedNumber(pageSize, OUTLOOK_EMAIL_DEFAULT_PAGE_SIZE, OUTLOOK_EMAIL_MAX_PAGE_SIZE);

  return {
    "$select": OUTLOOK_MESSAGE_SELECT_FIELDS.join(","),
    "$orderby": "receivedDateTime desc",
    "$top": Math.min(safeLimit, safePageSize)
  };
}

/** Result of validating safe API query parameters for Outlook email preview retrieval. */
export type OutlookEmailQueryValidation =
  | {
      ok: true;
      limit: number;
      pageSize: number;
    }
  | {
      ok: false;
      statusCode: 400;
      code: string;
      message: string;
    };

function parseBoundedQueryInteger(
  value: string | null,
  fieldName: "limit" | "pageSize",
  fallback: number,
  max: number
): OutlookEmailQueryValidation | number {
  if (!value) return fallback;

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return {
      ok: false,
      statusCode: 400,
      code: "invalid_outlook_email_query",
      message: `${fieldName} must be a positive integer.`
    };
  }

  return Math.min(parsed, max);
}

/** Validates safe Outlook email retrieval query parameters for API routes. */
export function validateOutlookEmailRetrievalQuery(searchParams: URLSearchParams): OutlookEmailQueryValidation {
  const limit = parseBoundedQueryInteger(
    searchParams.get("limit"),
    "limit",
    OUTLOOK_EMAIL_DEFAULT_LIMIT,
    OUTLOOK_EMAIL_MAX_LIMIT
  );

  if (typeof limit !== "number") return limit;

  const pageSize = parseBoundedQueryInteger(
    searchParams.get("pageSize"),
    "pageSize",
    OUTLOOK_EMAIL_DEFAULT_PAGE_SIZE,
    OUTLOOK_EMAIL_MAX_PAGE_SIZE
  );

  if (typeof pageSize !== "number") return pageSize;

  return {
    ok: true,
    limit,
    pageSize
  };
}

/** Resolves the explicit retrieval mode; live mode is opt-in and mock mode is the safe default. */
export function getOutlookEmailRetrievalMode(env: Record<string, string | undefined> = process.env): OutlookEmailRetrievalMode {
  return env.OUTLOOK_EMAIL_RETRIEVAL_MODE?.toLowerCase() === "live" ? "live" : "mock";
}

/** Returns safe health components for Outlook email retrieval without probing mailbox contents. */
export function getOutlookEmailRetrievalHealth(env: Record<string, string | undefined> = process.env) {
  const retrievalMode = getOutlookEmailRetrievalMode(env);

  return {
    outlookEmailRetrieval: {
      status: "configured" as const,
      message: "Outlook email preview retrieval service is available."
    },
    retrievalMode: {
      status: retrievalMode === "mock" ? ("mocked" as const) : ("configured" as const),
      message:
        retrievalMode === "mock"
          ? "Outlook email retrieval is explicitly running in mock mode."
          : "Outlook email retrieval is configured for live Microsoft Graph access."
    },
    liveMailboxAccess: {
      status:
        retrievalMode === "mock"
          ? ("placeholder" as const)
          : isUsableProviderAccount(env.MICROSOFT_GRAPH_PROVIDER_ACCOUNT_ID)
            ? ("configured" as const)
            : ("missing" as const),
      message:
        retrievalMode === "mock"
          ? "Live mailbox access is disabled until credentials and review are approved."
          : "Live mailbox access requires encrypted credentials for the configured provider account."
    }
  };
}

/** Converts unknown errors into a safe Outlook retrieval error shape. */
export function toOutlookEmailRetrievalError(
  error: unknown,
  correlationId: string,
  retrievalMode: OutlookEmailRetrievalMode
) {
  if (error instanceof OutlookEmailRetrievalError) return error;

  if (error instanceof MicrosoftGraphRequestError) {
    return new OutlookEmailRetrievalError({
      code: error.name.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase(),
      message: error.message,
      statusCode: error.statusCode ?? 502,
      correlationId: error.correlationId,
      retrievalMode,
      retryable: error.retryable
    });
  }

  return new OutlookEmailRetrievalError({
    code: "outlook_email_retrieval_failed",
    message: "Outlook email retrieval failed safely.",
    statusCode: 500,
    correlationId,
    retrievalMode,
    retryable: false
  });
}

/** Service for read-only Outlook email preview retrieval through Microsoft Graph or safe mocks. */
export class OutlookEmailRetrievalService {
  constructor(
    private readonly options: {
      graphClient?: OutlookGraphClient;
      mockMessages?: MicrosoftGraphOutlookMessage[];
      now?: () => Date;
    } = {}
  ) {}

  async retrieveRecentEmails(request: OutlookEmailRetrievalRequest): Promise<OutlookEmailRetrievalResult> {
    const limit = boundedNumber(request.limit, OUTLOOK_EMAIL_DEFAULT_LIMIT, OUTLOOK_EMAIL_MAX_LIMIT);
    const pageSize = boundedNumber(request.pageSize, OUTLOOK_EMAIL_DEFAULT_PAGE_SIZE, OUTLOOK_EMAIL_MAX_PAGE_SIZE);
    const now = this.options.now?.() ?? new Date();
    const graphMessages =
      request.retrievalMode === "mock"
        ? await this.retrieveMockMessages(limit)
        : await this.retrieveLiveMessages(request, limit, pageSize);
    const emails = graphMessages.slice(0, limit).map((message) => normalizeOutlookMessage(message, now));

    return {
      source: OUTLOOK_EMAIL_SOURCE_TYPE,
      retrievalMode: request.retrievalMode,
      count: emails.length,
      emails,
      metadata: {
        retrievalMode: request.retrievalMode,
        correlationId: request.correlationId,
        pageSize,
        limit,
        selectedFields: OUTLOOK_MESSAGE_SELECT_FIELDS,
        liveMailboxAccess: request.retrievalMode === "live" ? "attempted" : "disabled"
      }
    };
  }

  private async retrieveMockMessages(limit: number) {
    const messages = this.options.mockMessages ?? mockMessages;
    return messages.slice(0, limit);
  }

  private async retrieveLiveMessages(request: OutlookEmailRetrievalRequest, limit: number, pageSize: number) {
    if (!this.options.graphClient) {
      throw new OutlookEmailRetrievalError({
        code: "outlook_graph_client_missing",
        message: "Microsoft Graph client is unavailable for live Outlook email retrieval.",
        statusCode: 503,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode
      });
    }

    if (!request.providerAccountId) {
      throw new OutlookEmailRetrievalError({
        code: "outlook_provider_account_missing",
        message: "Microsoft provider account is required for live Outlook email retrieval.",
        statusCode: 400,
        correlationId: request.correlationId,
        retrievalMode: request.retrievalMode
      });
    }

    try {
      const result = await this.options.graphClient.paginate<MicrosoftGraphOutlookMessage>({
        userId: request.userId,
        providerAccountId: request.providerAccountId,
        path: "me/messages",
        query: buildOutlookMessagesQuery(limit, pageSize),
        correlationId: request.correlationId,
        pageLimit: Math.ceil(limit / pageSize),
        itemLimit: limit
      });

      return result.items;
    } catch (error) {
      throw toOutlookEmailRetrievalError(error, request.correlationId, request.retrievalMode);
    }
  }
}

/** Creates the Outlook email retrieval service with live Graph wiring only when live mode is explicit. */
export function createOutlookEmailRetrievalServiceFromEnv(
  env: Record<string, string | undefined> = process.env
): OutlookEmailRetrievalService {
  if (getOutlookEmailRetrievalMode(env) !== "live") {
    return new OutlookEmailRetrievalService();
  }

  const encryptionService = createEncryptionServiceFromEnv(env);
  const credentialRepository = createCredentialRepository(encryptionService);

  return new OutlookEmailRetrievalService({
    graphClient: new MicrosoftGraphClient({ credentialRepository })
  });
}
