import { createHash } from "crypto";
import { validateRequest, validateRequestWithBody } from "twilio/lib/webhooks/webhooks";
import type { AuditService } from "@/domains/audit";
import type { InMemoryMetricsRecorder } from "@/domains/observability";
import {
  TWILIO_MAX_WEBHOOK_BODY_BYTES,
  TWILIO_MAX_WEBHOOK_FIELD_LENGTH,
  TWILIO_MAX_WEBHOOK_FORM_PARAMETERS,
  TWILIO_PROPOSED_REPLAY_WINDOW_MS,
  TWILIO_PROVIDER,
  normalizeTwilioCall,
  parseTwilioWebhookInput,
  normalizeTwilioSms,
  type TwilioCallEvidenceContract,
  type TwilioSmsEvidenceContract,
  type TwilioWebhookContentType,
  type TwilioWebhookEventType,
  type TwilioWebhookInputContract
} from "@/lib/integrations/twilio-contracts";
import { incrementTwilioMetric, recordTwilioAudit } from "@/lib/integrations/twilio-observability";

/**
 * Phase 5.3 signed webhook authenticity and replay boundary.
 *
 * Authority: `docs/ADR/0009-twilio-webhook-validation-and-credential-boundary.md`.
 *
 * - Signature validation delegates to the official Twilio helpers reached through the single
 *   approved import path `twilio/lib/webhooks/webhooks` (ADR 0009 D1/D2). No Twilio client is
 *   constructed here, so no Twilio network call is reachable from this module.
 * - The Express middleware and request-object helpers are deliberately unused (ADR 0009 D3).
 * - The signed URL always comes from server-side configuration, never from request headers
 *   such as `Host`, `X-Forwarded-Host`, `X-Forwarded-Proto`, or `Origin` (ADR 0009 D5).
 * - Authenticity uses the Account Auth Token, which is a distinct control from the read-only
 *   API Key/Secret proposed for future live retrieval (ADR 0009 D4).
 * - Replay state is process-local and non-durable (ADR 0009 D8). It is not sufficient for
 *   multi-instance production ingress on its own.
 *
 * This module exposes no route, reads no live credential, performs no network egress, persists
 * no Source Record, invokes no AI, creates no Task, and mutates nothing external.
 */

export const TWILIO_SIGNATURE_HEADER = "x-twilio-signature" as const;
export const TWILIO_WEBHOOK_ALLOWED_METHOD = "POST" as const;
export const TWILIO_WEBHOOK_AUTH_TOKEN_ENV = "TWILIO_AUTH_TOKEN" as const;
export const TWILIO_WEBHOOK_PUBLIC_URL_ENV = "TWILIO_WEBHOOK_PUBLIC_URL" as const;
export const TWILIO_WEBHOOK_REPLAY_WINDOW_MS = TWILIO_PROPOSED_REPLAY_WINDOW_MS;
export const TWILIO_WEBHOOK_MAX_REPLAY_ENTRIES = 5_000;
export const TWILIO_WEBHOOK_MAX_FUTURE_SKEW_MS = 60_000;
export const TWILIO_WEBHOOK_MAX_URL_LENGTH = 2_048;
export const TWILIO_WEBHOOK_BODY_HASH_QUERY_PARAM = "bodySHA256" as const;

const SIGNATURE_SHAPE = /^[A-Za-z0-9+/]{16,}={0,2}$/;
const MESSAGE_SID_SHAPE = /^(?:SM|MM)[0-9a-fA-F]{32}$/;
const CALL_SID_SHAPE = /^CA[0-9a-fA-F]{32}$/;
const ACCOUNT_SID_SHAPE = /^AC[0-9a-fA-F]{32}$/;

export type TwilioWebhookRejectionCode =
  | "method_not_allowed"
  | "content_type_unsupported"
  | "payload_bounds_exceeded"
  | "signature_missing"
  | "signature_malformed"
  | "signature_invalid"
  | "body_hash_mismatch"
  | "account_not_recognized"
  | "provider_identity_missing"
  | "event_unsupported"
  | "event_stale"
  | "event_replayed"
  | "normalization_failed";

export type TwilioWebhookOutcome = "accepted" | "rejected";

export type TwilioWebhookAuthenticity = "verified" | "rejected" | "not_evaluated";

export type TwilioWebhookReplayDecision = "fresh" | "replayed" | "not_evaluated";

export interface TwilioWebhookNormalizedEvidence {
  kind: "sms" | "call";
  sms?: TwilioSmsEvidenceContract;
  call?: TwilioCallEvidenceContract;
}

/** Raw inbound request representation captured at the PharmDIQ ingress boundary. */
export interface TwilioInboundWebhookRequest {
  method: string;
  headers: Readonly<Record<string, string | string[] | undefined>> | Headers;
  contentType?: string;
  formParameters?: Readonly<Record<string, string>>;
  rawBody?: string;
  /** ISO instant stamped by PharmDIQ on receipt; it is never taken from the payload. */
  receivedAt: string;
  correlationId: string;
}

export interface TwilioWebhookValidationResult {
  outcome: TwilioWebhookOutcome;
  rejectionCode?: TwilioWebhookRejectionCode;
  authenticity: TwilioWebhookAuthenticity;
  replay: TwilioWebhookReplayDecision;
  eventType: TwilioWebhookEventType;
  providerResourceId?: string;
  replayKey?: string;
  webhookInput?: TwilioWebhookInputContract;
  evidence?: TwilioWebhookNormalizedEvidence;
  metadata: {
    correlationId: string;
    provider: typeof TWILIO_PROVIDER;
    readOnly: true;
    routeExposure: "disabled";
    sourceRecordPersistence: "deferred";
    aiInvocation: "disabled";
    externalMutation: "disabled";
    signatureValidator: string;
    signedUrlSource: "server_configuration";
    replayWindowMs: number;
    replayStorage: "in_memory_non_durable";
  };
}

export interface TwilioWebhookSafeLogEvent {
  provider: typeof TWILIO_PROVIDER;
  operation: "webhook_validation";
  correlationId: string;
  status: "started" | "accepted" | "rejected";
  eventType: TwilioWebhookEventType;
  rejectionCode?: TwilioWebhookRejectionCode;
  replay?: TwilioWebhookReplayDecision;
  durationMs?: number;
  message: string;
}

export class TwilioWebhookConfigurationError extends Error {
  readonly provider = TWILIO_PROVIDER;
  readonly code: string;

  constructor(input: { code: string; message: string }) {
    super(input.message);
    this.name = "TwilioWebhookConfigurationError";
    this.code = input.code;
  }

  toJSON() {
    return { name: this.name, provider: this.provider, code: this.code, message: this.message };
  }
}

/**
 * Validates the externally visible webhook URL.
 *
 * The original string is returned unchanged on success. It is never re-serialized through
 * `URL.toString()`, because re-encoding a URL Twilio signed causes validation to fail.
 */
export function assertSafeTwilioWebhookUrl(value: string): string {
  const candidate = value.trim();
  if (!candidate || candidate.length > TWILIO_WEBHOOK_MAX_URL_LENGTH || /[\s\r\n]/.test(candidate)) {
    throw new TwilioWebhookConfigurationError({ code: "twilio_webhook_url_invalid", message: "Twilio webhook URL is not a safe absolute value." });
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new TwilioWebhookConfigurationError({ code: "twilio_webhook_url_invalid", message: "Twilio webhook URL is not a safe absolute value." });
  }
  if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password || parsed.hash) {
    throw new TwilioWebhookConfigurationError({ code: "twilio_webhook_url_unsafe", message: "Twilio webhook URL must be HTTPS without credentials or a fragment." });
  }
  if (parsed.searchParams.has(TWILIO_WEBHOOK_BODY_HASH_QUERY_PARAM)) {
    throw new TwilioWebhookConfigurationError({ code: "twilio_webhook_url_reserved_parameter", message: "Twilio webhook URL must not preset the body hash parameter." });
  }
  return candidate;
}

/** Reads the configured externally visible webhook URL. Request headers are never consulted. */
export function resolveTwilioWebhookEndpointUrl(env: Record<string, string | undefined> = process.env): string {
  const configured = env[TWILIO_WEBHOOK_PUBLIC_URL_ENV];
  if (!configured?.trim()) {
    throw new TwilioWebhookConfigurationError({ code: "twilio_webhook_url_unconfigured", message: "Twilio webhook URL is not configured." });
  }
  return assertSafeTwilioWebhookUrl(configured);
}

/** Computes the SHA-256 body hash Twilio appends for JSON webhook requests. */
export function computeTwilioBodySha256(rawBody: string): string {
  return createHash("sha256").update(Buffer.from(rawBody, "utf-8")).digest("hex");
}

/** Builds the JSON validation URL from the configured endpoint and the received raw body. */
export function buildTwilioJsonValidationUrl(endpointUrl: string, rawBody: string): string {
  const separator = endpointUrl.includes("?") ? "&" : "?";
  return `${endpointUrl}${separator}${TWILIO_WEBHOOK_BODY_HASH_QUERY_PARAM}=${computeTwilioBodySha256(rawBody)}`;
}

export interface TwilioSignatureHeaderReading {
  state: "present" | "missing" | "malformed";
  value?: string;
}

/** Extracts and shape-checks the signature header without revealing its value to callers' logs. */
export function readTwilioSignatureHeader(
  headers: Readonly<Record<string, string | string[] | undefined>> | Headers
): TwilioSignatureHeaderReading {
  let raw: string | string[] | undefined;
  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    raw = headers.get(TWILIO_SIGNATURE_HEADER) ?? undefined;
  } else {
    const record = headers as Readonly<Record<string, string | string[] | undefined>>;
    const key = Object.keys(record).find((name) => name.toLowerCase() === TWILIO_SIGNATURE_HEADER);
    raw = key ? record[key] : undefined;
  }
  if (raw === undefined || raw === null) return { state: "missing" };
  if (Array.isArray(raw)) return { state: "malformed" };
  const value = raw.trim();
  if (!value) return { state: "missing" };
  if (value.length > TWILIO_MAX_WEBHOOK_FIELD_LENGTH || !SIGNATURE_SHAPE.test(value)) return { state: "malformed" };
  return { state: "present", value };
}

/**
 * Bounded, process-local replay guard.
 *
 * A valid signature proves authenticity, not freshness, so this is a separate control. Storage
 * is non-durable by design (ADR 0009 D8); durable distributed receipts remain a separate
 * database and security decision.
 */
export class TwilioWebhookReplayGuard {
  private readonly seen = new Map<string, number>();
  private readonly windowMsValue: number;
  private readonly maxEntries: number;

  constructor(options: { windowMs?: number; maxEntries?: number } = {}) {
    this.windowMsValue = Math.max(1, options.windowMs ?? TWILIO_WEBHOOK_REPLAY_WINDOW_MS);
    this.maxEntries = Math.max(1, options.maxEntries ?? TWILIO_WEBHOOK_MAX_REPLAY_ENTRIES);
  }

  get windowMs() {
    return this.windowMsValue;
  }

  get size() {
    return this.seen.size;
  }

  /** Returns `replayed` when the same authentic event was already accepted inside the window. */
  evaluate(key: string, atMs: number): TwilioWebhookReplayDecision {
    this.prune(atMs);
    const existingExpiry = this.seen.get(key);
    if (existingExpiry !== undefined && existingExpiry > atMs) return "replayed";
    this.seen.set(key, atMs + this.windowMsValue);
    this.evict();
    return "fresh";
  }

  clear() {
    this.seen.clear();
  }

  private prune(atMs: number) {
    for (const [key, expiry] of this.seen) {
      if (expiry <= atMs) this.seen.delete(key);
    }
  }

  private evict() {
    while (this.seen.size > this.maxEntries) {
      const oldest = this.seen.keys().next();
      if (oldest.done) return;
      this.seen.delete(oldest.value);
    }
  }
}

export interface TwilioSignatureValidator {
  readonly name: string;
  validateForm(input: { authToken: string; signature: string; url: string; formParameters: Readonly<Record<string, string>> }): boolean;
  validateJson(input: { authToken: string; signature: string; url: string; rawBody: string }): boolean;
}

/**
 * Default validator. It delegates to the official Twilio helpers, which perform the documented
 * URL/port/legacy-querystring handling and a constant-time comparison.
 */
export function createTwilioSdkSignatureValidator(): TwilioSignatureValidator {
  return {
    name: "twilio_sdk",
    validateForm({ authToken, signature, url, formParameters }) {
      return validateRequest(authToken, signature, url, { ...formParameters });
    },
    validateJson({ authToken, signature, url, rawBody }) {
      return validateRequestWithBody(authToken, signature, url, rawBody);
    }
  };
}

/**
 * Stable replay identity for an authentic Twilio event.
 *
 * The signature is included because a byte-identical redelivery produces an identical signature,
 * while a legitimately distinct status callback for the same SID produces a different one. The
 * signature is hashed, never stored or logged in clear form. Receipt time is deliberately
 * excluded, because including it would make every redelivery look new.
 */
export function buildTwilioWebhookReplayKey(input: {
  eventType: TwilioWebhookEventType;
  providerResourceId: string;
  signature: string;
}): string {
  return createHash("sha256")
    .update(`${input.eventType}|${input.providerResourceId}|${input.signature}`)
    .digest("hex")
    .slice(0, 48);
}

function parameterValue(parameters: Readonly<Record<string, string>>, ...names: readonly string[]) {
  for (const name of names) {
    const value = parameters[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

/** Classifies a bounded parameter set into a provider-neutral event type. */
export function classifyTwilioWebhookEventType(parameters: Readonly<Record<string, string>>): TwilioWebhookEventType {
  const callSid = parameterValue(parameters, "CallSid");
  if (callSid) return parameterValue(parameters, "CallStatus") ? "call_status" : "call";
  if (parameterValue(parameters, "MessageSid", "SmsSid", "SmsMessageSid")) return "sms";
  return "unknown";
}

function providerResourceIdFor(eventType: TwilioWebhookEventType, parameters: Readonly<Record<string, string>>) {
  if (eventType === "sms") {
    const sid = parameterValue(parameters, "MessageSid", "SmsSid", "SmsMessageSid");
    return sid && MESSAGE_SID_SHAPE.test(sid) ? sid : undefined;
  }
  if (eventType === "call" || eventType === "call_status") {
    const sid = parameterValue(parameters, "CallSid");
    return sid && CALL_SID_SHAPE.test(sid) ? sid : undefined;
  }
  return undefined;
}

function smsDirectionFor(parameters: Readonly<Record<string, string>>) {
  const explicit = parameterValue(parameters, "Direction");
  if (explicit) return explicit;
  const status = parameterValue(parameters, "MessageStatus", "SmsStatus")?.toLowerCase();
  if (!status || status === "received" || status === "receiving") return "inbound";
  return "outbound";
}

/**
 * Normalizes an authenticated, bounded webhook parameter set into provider-neutral evidence.
 *
 * Twilio's inbound message webhook does not carry a creation timestamp, so the PharmDIQ receipt
 * instant is used and the substitution is recorded by the caller. Media URLs, recording URLs,
 * and every other unapproved provider field are ignored rather than normalized.
 */
export function normalizeTwilioWebhookEvidence(input: {
  eventType: TwilioWebhookEventType;
  parameters: Readonly<Record<string, string>>;
  receivedAt: string;
}): TwilioWebhookNormalizedEvidence {
  const { parameters } = input;
  if (input.eventType === "sms") {
    const numeric = (name: string) => {
      const raw = parameterValue(parameters, name);
      return raw && /^\d+$/.test(raw) ? Number(raw) : undefined;
    };
    return {
      kind: "sms",
      sms: normalizeTwilioSms({
        sid: parameterValue(parameters, "MessageSid", "SmsSid", "SmsMessageSid"),
        direction: smsDirectionFor(parameters),
        status: parameterValue(parameters, "MessageStatus", "SmsStatus") ?? "received",
        from: parameterValue(parameters, "From"),
        to: parameterValue(parameters, "To"),
        body: parameterValue(parameters, "Body"),
        dateCreated: input.receivedAt,
        errorCode: parameterValue(parameters, "ErrorCode"),
        numSegments: numeric("NumSegments"),
        numMedia: numeric("NumMedia")
      })
    };
  }
  const duration = parameterValue(parameters, "CallDuration", "Duration");
  return {
    kind: "call",
    call: normalizeTwilioCall({
      sid: parameterValue(parameters, "CallSid"),
      direction: parameterValue(parameters, "Direction") ?? "inbound",
      status: parameterValue(parameters, "CallStatus"),
      from: parameterValue(parameters, "From"),
      to: parameterValue(parameters, "To"),
      duration: duration && /^\d+$/.test(duration) ? Number(duration) : undefined,
      parentCallSid: parameterValue(parameters, "ParentCallSid")
    })
  };
}

export interface TwilioWebhookValidationServiceOptions {
  /** Exact externally visible HTTPS URL registered with Twilio. */
  endpointUrl: string;
  /** Server-side Auth Token lookup. It is invoked only after payload bounds pass. */
  authTokenProvider: () => string | undefined;
  /** Optional Account SID filter. This is a rejection filter, never tenant authority. */
  expectedAccountSid?: string;
  signatureValidator?: TwilioSignatureValidator;
  replayGuard?: TwilioWebhookReplayGuard;
  now?: () => Date;
  logger?: { info?(event: TwilioWebhookSafeLogEvent): void; warn?(event: TwilioWebhookSafeLogEvent): void };
  auditService?: AuditService;
  metrics?: InMemoryMetricsRecorder;
}

/**
 * Validates authenticity first, then freshness, then normalizes.
 *
 * Ordering is deliberate: cheap payload bounds run first as a denial-of-service guard, but no
 * semantic parsing, replay evaluation, normalization, persistence, or AI invocation happens
 * before the signature is verified.
 */
export class TwilioWebhookValidationService {
  private readonly endpointUrl: string;
  private readonly authTokenProvider: () => string | undefined;
  private readonly expectedAccountSid?: string;
  private readonly signatureValidator: TwilioSignatureValidator;
  private readonly replayGuard: TwilioWebhookReplayGuard;
  private readonly now: () => Date;
  private readonly logger?: TwilioWebhookValidationServiceOptions["logger"];
  private readonly auditService?: AuditService;
  private readonly metrics?: InMemoryMetricsRecorder;

  constructor(options: TwilioWebhookValidationServiceOptions) {
    this.endpointUrl = assertSafeTwilioWebhookUrl(options.endpointUrl);
    this.authTokenProvider = options.authTokenProvider;
    if (options.expectedAccountSid !== undefined) {
      if (!ACCOUNT_SID_SHAPE.test(options.expectedAccountSid)) {
        throw new TwilioWebhookConfigurationError({ code: "twilio_account_filter_invalid", message: "Configured Twilio account filter is not a valid Account SID." });
      }
      this.expectedAccountSid = options.expectedAccountSid;
    }
    this.signatureValidator = options.signatureValidator ?? createTwilioSdkSignatureValidator();
    this.replayGuard = options.replayGuard ?? new TwilioWebhookReplayGuard();
    this.now = options.now ?? (() => new Date());
    this.logger = options.logger;
    this.auditService = options.auditService;
    this.metrics = options.metrics;
  }

  validate(request: TwilioInboundWebhookRequest): TwilioWebhookValidationResult {
    const startedAt = this.now().getTime();
    this.logger?.info?.({ provider: TWILIO_PROVIDER, operation: "webhook_validation", correlationId: request.correlationId, status: "started", eventType: "unknown", message: "Twilio webhook validation started." });
    this.observe("twilio_webhook_validation_started", "started", request.correlationId, { stage: "received" });

    if (request.method?.toUpperCase() !== TWILIO_WEBHOOK_ALLOWED_METHOD) {
      return this.reject(request, "unknown", "method_not_allowed", "not_evaluated", startedAt);
    }

    const contentType = this.resolveContentType(request);
    if (!contentType) return this.reject(request, "unknown", "content_type_unsupported", "not_evaluated", startedAt);

    const bounds = this.checkBounds(contentType, request);
    if (!bounds.ok) return this.reject(request, "unknown", "payload_bounds_exceeded", "not_evaluated", startedAt);

    const header = readTwilioSignatureHeader(request.headers);
    if (header.state === "missing") return this.reject(request, "unknown", "signature_missing", "not_evaluated", startedAt);
    if (header.state === "malformed" || !header.value) return this.reject(request, "unknown", "signature_malformed", "not_evaluated", startedAt);

    const authToken = this.authTokenProvider();
    if (!authToken?.trim()) {
      throw new TwilioWebhookConfigurationError({ code: "twilio_auth_token_unavailable", message: "Twilio Auth Token is unavailable for webhook validation." });
    }

    const signature = header.value;
    const authentic =
      contentType === "application/x-www-form-urlencoded"
        ? this.signatureValidator.validateForm({ authToken, signature, url: this.endpointUrl, formParameters: request.formParameters ?? {} })
        : this.signatureValidator.validateJson({ authToken, signature, url: buildTwilioJsonValidationUrl(this.endpointUrl, request.rawBody ?? ""), rawBody: request.rawBody ?? "" });

    if (!authentic) return this.reject(request, "unknown", "signature_invalid", "not_evaluated", startedAt, "rejected");

    const parameters = contentType === "application/x-www-form-urlencoded" ? request.formParameters ?? {} : this.jsonParameters(request.rawBody ?? "");
    if (!parameters) return this.reject(request, "unknown", "body_hash_mismatch", "not_evaluated", startedAt, "verified");

    if (this.expectedAccountSid) {
      const accountSid = parameterValue(parameters, "AccountSid");
      if (accountSid !== this.expectedAccountSid) return this.reject(request, "unknown", "account_not_recognized", "not_evaluated", startedAt, "verified");
    }

    const eventType = classifyTwilioWebhookEventType(parameters);
    if (eventType === "unknown") return this.reject(request, eventType, "event_unsupported", "not_evaluated", startedAt, "verified");

    const providerResourceId = providerResourceIdFor(eventType, parameters);
    if (!providerResourceId) return this.reject(request, eventType, "provider_identity_missing", "not_evaluated", startedAt, "verified");

    const receivedAtMs = new Date(request.receivedAt).getTime();
    const nowMs = this.now().getTime();
    if (Number.isNaN(receivedAtMs) || nowMs - receivedAtMs > this.replayGuard.windowMs || receivedAtMs - nowMs > TWILIO_WEBHOOK_MAX_FUTURE_SKEW_MS) {
      return this.reject(request, eventType, "event_stale", "not_evaluated", startedAt, "verified", providerResourceId);
    }

    const replayKey = buildTwilioWebhookReplayKey({ eventType, providerResourceId, signature });
    const replay = this.replayGuard.evaluate(replayKey, receivedAtMs);
    if (replay === "replayed") {
      return this.reject(request, eventType, "event_replayed", "replayed", startedAt, "verified", providerResourceId, replayKey);
    }

    let evidence: TwilioWebhookNormalizedEvidence;
    let webhookInput: TwilioWebhookInputContract;
    try {
      evidence = normalizeTwilioWebhookEvidence({ eventType, parameters, receivedAt: request.receivedAt });
      webhookInput = parseTwilioWebhookInput({
        requestUrl: this.endpointUrl,
        contentType,
        signatureHeader: signature,
        signatureState: "present",
        ...(contentType === "application/x-www-form-urlencoded"
          ? { formParameters: { ...parameters } }
          : { rawBody: request.rawBody ?? "", bodySha256: computeTwilioBodySha256(request.rawBody ?? "") }),
        eventType,
        providerResourceId,
        ...(parameterValue(parameters, "AccountSid") ? { providerAccountSid: parameterValue(parameters, "AccountSid") } : {}),
        receivedAt: new Date(receivedAtMs).toISOString(),
        replayState: "candidate",
        replayCandidateKey: replayKey
      });
    } catch {
      return this.reject(request, eventType, "normalization_failed", replay, startedAt, "verified", providerResourceId, replayKey);
    }

    const result: TwilioWebhookValidationResult = {
      outcome: "accepted",
      authenticity: "verified",
      replay,
      eventType,
      providerResourceId,
      replayKey,
      webhookInput,
      evidence,
      metadata: this.resultMetadata(request.correlationId)
    };
    this.logger?.info?.({ provider: TWILIO_PROVIDER, operation: "webhook_validation", correlationId: request.correlationId, status: "accepted", eventType, replay, durationMs: Math.max(0, this.now().getTime() - startedAt), message: "Twilio webhook validation accepted an authentic event." });
    this.observe("twilio_webhook_validation_accepted", "succeeded", request.correlationId, { eventType, replay, authenticity: "verified" });
    return result;
  }

  private resolveContentType(request: TwilioInboundWebhookRequest): TwilioWebhookContentType | undefined {
    const declared = (request.contentType ?? this.headerValue(request.headers, "content-type") ?? "").split(";")[0]?.trim().toLowerCase();
    if (declared === "application/x-www-form-urlencoded") return request.formParameters ? declared : undefined;
    if (declared === "application/json") return typeof request.rawBody === "string" ? declared : undefined;
    return undefined;
  }

  private headerValue(headers: TwilioInboundWebhookRequest["headers"], name: string) {
    if (typeof Headers !== "undefined" && headers instanceof Headers) return headers.get(name) ?? undefined;
    const record = headers as Readonly<Record<string, string | string[] | undefined>>;
    const key = Object.keys(record).find((candidate) => candidate.toLowerCase() === name);
    const value = key ? record[key] : undefined;
    return Array.isArray(value) ? undefined : value;
  }

  private checkBounds(contentType: TwilioWebhookContentType, request: TwilioInboundWebhookRequest) {
    if (contentType === "application/x-www-form-urlencoded") {
      const parameters = request.formParameters ?? {};
      const keys = Object.keys(parameters);
      if (keys.length > TWILIO_MAX_WEBHOOK_FORM_PARAMETERS) return { ok: false as const };
      for (const key of keys) {
        const value = parameters[key];
        if (key.length > TWILIO_MAX_WEBHOOK_FIELD_LENGTH || typeof value !== "string" || value.length > TWILIO_MAX_WEBHOOK_FIELD_LENGTH) return { ok: false as const };
      }
      return { ok: true as const };
    }
    const rawBody = request.rawBody ?? "";
    return { ok: Buffer.byteLength(rawBody, "utf-8") <= TWILIO_MAX_WEBHOOK_BODY_BYTES };
  }

  private jsonParameters(rawBody: string): Readonly<Record<string, string>> | undefined {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return undefined;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const entries = Object.entries(parsed as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string" && entry[0].length <= TWILIO_MAX_WEBHOOK_FIELD_LENGTH && entry[1].length <= TWILIO_MAX_WEBHOOK_FIELD_LENGTH
    );
    if (entries.length > TWILIO_MAX_WEBHOOK_FORM_PARAMETERS) return undefined;
    return Object.fromEntries(entries);
  }

  private reject(
    request: TwilioInboundWebhookRequest,
    eventType: TwilioWebhookEventType,
    rejectionCode: TwilioWebhookRejectionCode,
    replay: TwilioWebhookReplayDecision,
    startedAt: number,
    authenticity: TwilioWebhookAuthenticity = "not_evaluated",
    providerResourceId?: string,
    replayKey?: string
  ): TwilioWebhookValidationResult {
    this.logger?.warn?.({ provider: TWILIO_PROVIDER, operation: "webhook_validation", correlationId: request.correlationId, status: "rejected", eventType, rejectionCode, replay, durationMs: Math.max(0, this.now().getTime() - startedAt), message: "Twilio webhook validation rejected the request." });
    this.observe("twilio_webhook_validation_rejected", "blocked", request.correlationId, { eventType, rejectionCode, replay, authenticity }, rejectionCode);
    return {
      outcome: "rejected",
      rejectionCode,
      authenticity,
      replay,
      eventType,
      ...(providerResourceId ? { providerResourceId } : {}),
      ...(replayKey ? { replayKey } : {}),
      metadata: this.resultMetadata(request.correlationId)
    };
  }

  private observe(
    action: string,
    status: "started" | "succeeded" | "blocked",
    correlationId: string,
    metadata: Record<string, string | number | boolean>,
    warningCode?: string
  ) {
    if (this.auditService) {
      recordTwilioAudit({ auditService: this.auditService, action, status, correlationId, metadata: { ...metadata, routeExposure: "disabled", externalMutation: false }, ...(warningCode ? { warningCode } : {}) });
    }
    if (this.metrics) incrementTwilioMetric(this.metrics, "twilio_webhook_validation_count", metadata);
  }

  private resultMetadata(correlationId: string) {
    return {
      correlationId,
      provider: TWILIO_PROVIDER,
      readOnly: true,
      routeExposure: "disabled",
      sourceRecordPersistence: "deferred",
      aiInvocation: "disabled",
      externalMutation: "disabled",
      signatureValidator: this.signatureValidator.name,
      signedUrlSource: "server_configuration",
      replayWindowMs: this.replayGuard.windowMs,
      replayStorage: "in_memory_non_durable"
    } as const;
  }
}

/** Creates the mock-first webhook validation service. No route is exposed by this factory. */
export function createTwilioWebhookValidationService(options: TwilioWebhookValidationServiceOptions) {
  return new TwilioWebhookValidationService(options);
}

export const twilioWebhookLimits = {
  maxBodyBytes: TWILIO_MAX_WEBHOOK_BODY_BYTES,
  maxFormParameters: TWILIO_MAX_WEBHOOK_FORM_PARAMETERS,
  maxFieldLength: TWILIO_MAX_WEBHOOK_FIELD_LENGTH,
  maxUrlLength: TWILIO_WEBHOOK_MAX_URL_LENGTH,
  replayWindowMs: TWILIO_WEBHOOK_REPLAY_WINDOW_MS,
  maxReplayEntries: TWILIO_WEBHOOK_MAX_REPLAY_ENTRIES,
  maxFutureSkewMs: TWILIO_WEBHOOK_MAX_FUTURE_SKEW_MS
} as const;
