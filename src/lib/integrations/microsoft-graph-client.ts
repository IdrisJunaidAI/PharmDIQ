import type {
  CredentialRecord,
  CredentialRepository,
  CredentialSecretMaterial
} from "@/lib/credentials/credential-repository";
import { transitionCredential } from "@/lib/credentials/credential-state-machine";

const MICROSOFT_GRAPH_BASE_URL = "https://graph.microsoft.com";
const MICROSOFT_GRAPH_V1_BASE_URL = `${MICROSOFT_GRAPH_BASE_URL}/v1.0`;
const PROVIDER = "MICROSOFT_GRAPH";
const retryableStatusCodes = new Set([429, 500, 502, 503, 504]);
const idempotentMethods = new Set(["GET", "HEAD", "OPTIONS"]);

export type MicrosoftGraphHttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE" | "HEAD" | "OPTIONS";

export interface MicrosoftGraphRetryMetadata {
  attempt: number;
  maxRetries: number;
  retryAfterMs?: number;
  nextDelayMs?: number;
}

export interface MicrosoftGraphErrorShape {
  name: string;
  provider: typeof PROVIDER;
  message: string;
  correlationId: string;
  retryable: boolean;
  statusCode?: number;
  retry?: MicrosoftGraphRetryMetadata;
}

export class MicrosoftGraphRequestError extends Error {
  readonly provider = PROVIDER;
  readonly statusCode?: number;
  readonly correlationId: string;
  readonly retryable: boolean;
  readonly retry?: MicrosoftGraphRetryMetadata;

  constructor(params: {
    name?: string;
    message: string;
    correlationId: string;
    statusCode?: number;
    retryable?: boolean;
    retry?: MicrosoftGraphRetryMetadata;
  }) {
    super(params.message);
    this.name = params.name ?? "MicrosoftGraphRequestError";
    this.statusCode = params.statusCode;
    this.correlationId = params.correlationId;
    this.retryable = params.retryable ?? false;
    this.retry = params.retry;
  }

  toJSON(): MicrosoftGraphErrorShape {
    return {
      name: this.name,
      provider: this.provider,
      message: this.message,
      correlationId: this.correlationId,
      retryable: this.retryable,
      statusCode: this.statusCode,
      retry: this.retry
    };
  }
}

export class MicrosoftGraphAuthError extends MicrosoftGraphRequestError {
  constructor(params: { message: string; correlationId: string; statusCode?: number }) {
    super({
      name: "MicrosoftGraphAuthError",
      message: params.message,
      correlationId: params.correlationId,
      statusCode: params.statusCode,
      retryable: false
    });
  }
}

export class MicrosoftGraphRateLimitError extends MicrosoftGraphRequestError {
  constructor(params: {
    message: string;
    correlationId: string;
    statusCode: number;
    retry?: MicrosoftGraphRetryMetadata;
  }) {
    super({
      name: "MicrosoftGraphRateLimitError",
      message: params.message,
      correlationId: params.correlationId,
      statusCode: params.statusCode,
      retryable: true,
      retry: params.retry
    });
  }
}

export class MicrosoftGraphTokenExpiredError extends MicrosoftGraphRequestError {
  constructor(params: { message: string; correlationId: string; credentialId?: string }) {
    super({
      name: "MicrosoftGraphTokenExpiredError",
      message: params.message,
      correlationId: params.correlationId,
      statusCode: 401,
      retryable: false
    });
  }
}

export class MicrosoftGraphConfigurationError extends MicrosoftGraphRequestError {
  constructor(params: { message: string; correlationId: string }) {
    super({
      name: "MicrosoftGraphConfigurationError",
      message: params.message,
      correlationId: params.correlationId,
      retryable: false
    });
  }
}

export interface MicrosoftGraphLogger {
  info?(event: MicrosoftGraphSafeLogEvent): void;
  warn?(event: MicrosoftGraphSafeLogEvent): void;
  error?(event: MicrosoftGraphSafeLogEvent): void;
}

export interface MicrosoftGraphSafeLogEvent {
  provider: typeof PROVIDER;
  correlationId: string;
  method?: MicrosoftGraphHttpMethod;
  path?: string;
  statusCode?: number;
  retryable?: boolean;
  attempt?: number;
  message: string;
}

export interface MicrosoftGraphClientRequest<TBody = unknown> {
  userId: string;
  providerAccountId: string;
  method: MicrosoftGraphHttpMethod;
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: TBody;
  correlationId: string;
  allowUnsafeRetry?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface MicrosoftGraphClientResponse<TResponse> {
  data: TResponse;
  statusCode: number;
  correlationId: string;
  retry: {
    attempts: number;
    throttled: boolean;
  };
}

export interface MicrosoftGraphPage<TItem> {
  value?: TItem[];
  "@odata.nextLink"?: string;
}

export interface MicrosoftGraphPaginationResult<TItem> {
  items: TItem[];
  pagesFetched: number;
  itemCount: number;
  nextLink?: string;
  correlationId: string;
}

export interface MicrosoftGraphClientOptions {
  credentialRepository: CredentialRepository;
  fetchImpl?: typeof fetch;
  logger?: MicrosoftGraphLogger;
  retry?: {
    maxRetries?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    sleep?: (ms: number) => Promise<void>;
  };
  now?: () => Date;
}

function safeSleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function assertServerRuntime(correlationId: string) {
  if (typeof window !== "undefined") {
    throw new MicrosoftGraphConfigurationError({
      message: "Microsoft Graph client can only run on the server.",
      correlationId
    });
  }
}

function normalizeGraphPath(path: string, correlationId: string) {
  const trimmed = path.trim();

  if (!trimmed) {
    throw new MicrosoftGraphConfigurationError({
      message: "Microsoft Graph path is required.",
      correlationId
    });
  }

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) || trimmed.startsWith("//")) {
    throw new MicrosoftGraphConfigurationError({
      message: "Microsoft Graph requests must use relative paths.",
      correlationId
    });
  }

  const withoutLeadingSlash = trimmed.replace(/^\/+/, "");
  let decodedPath = withoutLeadingSlash;

  try {
    decodedPath = decodeURIComponent(withoutLeadingSlash);
  } catch {
    throw new MicrosoftGraphConfigurationError({
      message: "Microsoft Graph path is unsafe.",
      correlationId
    });
  }

  if (
    decodedPath.includes("..") ||
    decodedPath.includes("\\") ||
    decodedPath.includes("?") ||
    decodedPath.includes("#") ||
    decodedPath.startsWith("@")
  ) {
    throw new MicrosoftGraphConfigurationError({
      message: "Microsoft Graph path is unsafe.",
      correlationId
    });
  }

  return withoutLeadingSlash.startsWith("v1.0/") ? withoutLeadingSlash.slice("v1.0/".length) : withoutLeadingSlash;
}

function buildGraphUrl(path: string, correlationId: string, query?: MicrosoftGraphClientRequest["query"]) {
  const safePath = normalizeGraphPath(path, correlationId);
  const url = new URL(`${MICROSOFT_GRAPH_V1_BASE_URL}/${safePath}`);

  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) {
      url.searchParams.set(key, String(value));
    }
  }

  return url;
}

function isGraphNextLink(value: string) {
  try {
    const url = new URL(value);
    return url.origin === MICROSOFT_GRAPH_BASE_URL && url.pathname.startsWith("/v1.0/");
  } catch {
    return false;
  }
}

function parseRetryAfterMs(headerValue: string | null) {
  if (!headerValue) return undefined;

  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }

  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    return Math.max(dateMs - Date.now(), 0);
  }

  return undefined;
}

function shouldRetry(method: MicrosoftGraphHttpMethod, status: number, allowUnsafeRetry?: boolean) {
  if (!retryableStatusCodes.has(status)) return false;
  return allowUnsafeRetry || idempotentMethods.has(method);
}

async function parseResponseBody(response: Response) {
  if (response.status === 204) return null;

  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { rawText: text };
  }
}

function safeRequestError(params: {
  response: Response;
  correlationId: string;
  retry?: MicrosoftGraphRetryMetadata;
}) {
  if (params.response.status === 401 || params.response.status === 403) {
    return new MicrosoftGraphAuthError({
      message: "Microsoft Graph authentication failed.",
      correlationId: params.correlationId,
      statusCode: params.response.status
    });
  }

  if (params.response.status === 429) {
    return new MicrosoftGraphRateLimitError({
      message: "Microsoft Graph rate limit was reached.",
      correlationId: params.correlationId,
      statusCode: params.response.status,
      retry: params.retry
    });
  }

  return new MicrosoftGraphRequestError({
    message: "Microsoft Graph request failed.",
    correlationId: params.correlationId,
    statusCode: params.response.status,
    retryable: retryableStatusCodes.has(params.response.status),
    retry: params.retry
  });
}

export class MicrosoftGraphClient {
  private readonly fetchImpl: typeof fetch;
  private readonly logger?: MicrosoftGraphLogger;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => Date;

  constructor(private readonly options: MicrosoftGraphClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.logger = options.logger;
    this.maxRetries = options.retry?.maxRetries ?? 2;
    this.baseDelayMs = options.retry?.baseDelayMs ?? 250;
    this.maxDelayMs = options.retry?.maxDelayMs ?? 2000;
    this.sleep = options.retry?.sleep ?? safeSleep;
    this.now = options.now ?? (() => new Date());
  }

  async request<TResponse = unknown, TBody = unknown>(
    request: MicrosoftGraphClientRequest<TBody>
  ): Promise<MicrosoftGraphClientResponse<TResponse>> {
    assertServerRuntime(request.correlationId);

    const url = buildGraphUrl(request.path, request.correlationId, request.query);
    const credentialSecret = await this.loadCredentialSecret(request);

    await this.assertCredentialFresh(credentialSecret.credential, request.correlationId);

    const method = request.method;
    const maxRetries = request.maxRetries ?? this.maxRetries;
    let attempt = 0;
    let throttled = false;

    while (true) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), request.timeoutMs ?? 10_000);

      try {
        this.logger?.info?.({
          provider: PROVIDER,
          correlationId: request.correlationId,
          method,
          path: url.pathname,
          attempt,
          message: "Microsoft Graph request started."
        });

        const response = await this.fetchImpl(url, {
          method,
          headers: {
            Authorization: `Bearer ${credentialSecret.accessToken}`,
            "Content-Type": "application/json",
            "client-request-id": request.correlationId
          },
          body: request.body === undefined ? undefined : JSON.stringify(request.body),
          signal: controller.signal
        });

        clearTimeout(timeout);

        if (response.ok) {
          return {
            data: (await parseResponseBody(response)) as TResponse,
            statusCode: response.status,
            correlationId: request.correlationId,
            retry: {
              attempts: attempt,
              throttled
            }
          };
        }

        const retryAfterMs = parseRetryAfterMs(response.headers.get("Retry-After"));
        const retryMetadata: MicrosoftGraphRetryMetadata = {
          attempt,
          maxRetries,
          retryAfterMs
        };

        if (shouldRetry(method, response.status, request.allowUnsafeRetry) && attempt < maxRetries) {
          throttled = throttled || response.status === 429;
          const delay = retryAfterMs ?? Math.min(this.baseDelayMs * 2 ** attempt, this.maxDelayMs);
          retryMetadata.nextDelayMs = delay;
          this.logger?.warn?.({
            provider: PROVIDER,
            correlationId: request.correlationId,
            method,
            path: url.pathname,
            statusCode: response.status,
            retryable: true,
            attempt,
            message: "Microsoft Graph request will retry."
          });
          await this.sleep(delay);
          attempt += 1;
          continue;
        }

        throw safeRequestError({
          response,
          correlationId: request.correlationId,
          retry: retryMetadata
        });
      } catch (error) {
        clearTimeout(timeout);

        if (error instanceof MicrosoftGraphRequestError) {
          this.logger?.error?.({
            provider: PROVIDER,
            correlationId: error.correlationId,
            method,
            path: url.pathname,
            statusCode: error.statusCode,
            retryable: error.retryable,
            attempt,
            message: error.message
          });
          throw error;
        }

        if (error instanceof DOMException && error.name === "AbortError") {
          if (shouldRetry(method, 504, request.allowUnsafeRetry) && attempt < maxRetries) {
            const delay = Math.min(this.baseDelayMs * 2 ** attempt, this.maxDelayMs);
            this.logger?.warn?.({
              provider: PROVIDER,
              correlationId: request.correlationId,
              method,
              path: url.pathname,
              statusCode: 504,
              retryable: true,
              attempt,
              message: "Microsoft Graph request timed out and will retry."
            });
            await this.sleep(delay);
            attempt += 1;
            continue;
          }

          throw new MicrosoftGraphRequestError({
            message: "Microsoft Graph request timed out.",
            correlationId: request.correlationId,
            retryable: shouldRetry(method, 504, request.allowUnsafeRetry),
            statusCode: 504
          });
        }

        throw new MicrosoftGraphRequestError({
          message: "Microsoft Graph request failed before receiving a response.",
          correlationId: request.correlationId,
          retryable: false
        });
      }
    }
  }

  async paginate<TItem>(
    request: Omit<MicrosoftGraphClientRequest, "method" | "body"> & {
      pageLimit?: number;
      itemLimit?: number;
    }
  ): Promise<MicrosoftGraphPaginationResult<TItem>> {
    const items: TItem[] = [];
    const pageLimit = request.pageLimit ?? 10;
    const itemLimit = request.itemLimit ?? 1000;
    let pagesFetched = 0;
    let path = request.path;
    let query = request.query;
    let nextLink: string | undefined;

    while (pagesFetched < pageLimit && items.length < itemLimit) {
      const response = await this.request<MicrosoftGraphPage<TItem>>({
        ...request,
        method: "GET",
        path,
        query
      });

      const pageItems = response.data.value ?? [];
      items.push(...pageItems.slice(0, itemLimit - items.length));
      pagesFetched += 1;
      nextLink = response.data["@odata.nextLink"];

      if (!nextLink) break;
      if (!isGraphNextLink(nextLink)) {
        throw new MicrosoftGraphRequestError({
          message: "Microsoft Graph pagination returned an unsafe nextLink.",
          correlationId: request.correlationId,
          retryable: false
        });
      }

      const nextUrl = new URL(nextLink);
      path = nextUrl.pathname.replace(/^\/v1\.0\/?/, "");
      query = Object.fromEntries(nextUrl.searchParams.entries());
    }

    return {
      items,
      pagesFetched,
      itemCount: items.length,
      nextLink: pagesFetched >= pageLimit || items.length >= itemLimit ? nextLink : undefined,
      correlationId: request.correlationId
    };
  }

  private async loadCredentialSecret(request: MicrosoftGraphClientRequest): Promise<CredentialSecretMaterial> {
    const credentials = await this.options.credentialRepository.listCredentials(request.userId);
    const credential = credentials.find(
      (item) => item.provider === PROVIDER && item.providerAccountId === request.providerAccountId
    );

    if (!credential) {
      throw new MicrosoftGraphConfigurationError({
        message: "Microsoft Graph credential was not found.",
        correlationId: request.correlationId
      });
    }

    const secret = await this.options.credentialRepository.retrieveCredentialSecret(credential.id);

    if (!secret) {
      throw new MicrosoftGraphAuthError({
        message: "Microsoft Graph credential is unavailable.",
        correlationId: request.correlationId
      });
    }

    return secret;
  }

  private async assertCredentialFresh(credential: CredentialRecord, correlationId: string) {
    if (credential.status === "Expired" || (credential.expiresAt && credential.expiresAt <= this.now())) {
      if (credential.status === "Active") {
        transitionCredential(credential, "Pending Refresh", {
          correlationId,
          reason: "access token expired"
        });
      }

      await this.options.credentialRepository.refreshCredentialPlaceholder(credential.id, correlationId);

      throw new MicrosoftGraphTokenExpiredError({
        message: "Microsoft Graph token is expired and refresh is not implemented yet.",
        correlationId,
        credentialId: credential.id
      });
    }

    if (credential.status === "Pending Refresh" || credential.status === "Refreshing") {
      throw new MicrosoftGraphTokenExpiredError({
        message: "Microsoft Graph token refresh is pending and not implemented yet.",
        correlationId,
        credentialId: credential.id
      });
    }
  }
}

export function getMicrosoftGraphClientHealth() {
  return {
    graphClient: {
      status: "configured" as const,
      message: "Microsoft Graph client SDK is available."
    },
    retryPolicy: {
      status: "configured" as const,
      message: "Retry policy supports throttling and transient server errors."
    },
    paginationHelper: {
      status: "configured" as const,
      message: "Pagination helper validates Microsoft Graph nextLink values."
    },
    tokenRefresh: {
      status: "placeholder" as const,
      message: "Token refresh boundary is implemented as a placeholder."
    }
  };
}
