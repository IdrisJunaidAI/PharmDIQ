import { z } from "zod";

/** Stable provider and Source Record labels reserved for Phase 5 Twilio evidence. */
export const TWILIO_PROVIDER = "TWILIO" as const;
export const TWILIO_SMS_SOURCE_TYPE = "sms" as const;
export const TWILIO_CALL_SOURCE_TYPE = "call_log" as const;

/** Explicit application bounds for future Twilio retrieval and webhook adapters. */
export const TWILIO_DEFAULT_PAGE_SIZE = 25;
export const TWILIO_MAX_PAGE_SIZE = 50;
export const TWILIO_MAX_PAGES = 4;
export const TWILIO_MAX_SMS_RECORDS = 100;
export const TWILIO_MAX_CALL_RECORDS = 100;
export const TWILIO_MAX_IDENTIFIER_LENGTH = 512;
export const TWILIO_MAX_PHONE_REFERENCE_LENGTH = 64;
export const TWILIO_MAX_MESSAGE_BODY_LENGTH = 4_000;
export const TWILIO_MAX_MESSAGE_PREVIEW_LENGTH = 1_000;
export const TWILIO_MAX_CALL_DURATION_SECONDS = 86_400;
export const TWILIO_MAX_ERROR_CODE_LENGTH = 64;
export const TWILIO_MAX_REFERENCE_LENGTH = 512;
export const TWILIO_MAX_WEBHOOK_BODY_BYTES = 64 * 1024;
export const TWILIO_MAX_WEBHOOK_FORM_PARAMETERS = 100;
export const TWILIO_MAX_WEBHOOK_FIELD_LENGTH = 2_048;
/** Proposed Phase 5.3 replay window; not enforced by this contracts foundation. */
export const TWILIO_PROPOSED_REPLAY_WINDOW_MS = 5 * 60 * 1_000;

const identifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(TWILIO_MAX_IDENTIFIER_LENGTH)
  .refine((value) => !/[\r\n]/.test(value), "Identifiers cannot contain line breaks.");

const referenceSchema = z
  .string()
  .trim()
  .min(1)
  .max(TWILIO_MAX_REFERENCE_LENGTH)
  .refine((value) => !/[\r\n]/.test(value), "References cannot contain line breaks.");

const phoneReferenceSchema = z
  .string()
  .trim()
  .min(1)
  .max(TWILIO_MAX_PHONE_REFERENCE_LENGTH)
  .refine((value) => !/[\r\n]/.test(value), "Phone references cannot contain line breaks.")
  .refine((value) => /^\+?[0-9][0-9 .()\-]{2,62}$/.test(value) || /^[a-z][a-z0-9:_-]{1,62}$/i.test(value), "Party reference is not a safe phone or service reference.");

const isoTimestampSchema = z.string().datetime({ offset: true });

const messageSidSchema = z.string().regex(/^(?:SM|MM)[0-9a-fA-F]{32}$/, "Message SID must be a Twilio-shaped SM or MM identifier.");
const callSidSchema = z.string().regex(/^CA[0-9a-fA-F]{32}$/, "Call SID must be a Twilio-shaped CA identifier.");
const accountSidSchema = z.string().regex(/^AC[0-9a-fA-F]{32}$/, "Account SID must be a Twilio-shaped AC identifier.");

export type TwilioMessageDirection = "inbound" | "outbound";
export type TwilioMessageStatus =
  | "accepted"
  | "canceled"
  | "queued"
  | "sending"
  | "sent"
  | "delivered"
  | "received"
  | "receiving"
  | "read"
  | "failed"
  | "undelivered"
  | "scheduled"
  | "unknown";
export type TwilioCallDirection = "inbound" | "outbound";
export type TwilioCallStatus = "queued" | "ringing" | "in-progress" | "completed" | "busy" | "failed" | "no-answer" | "canceled" | "unknown";
export type TwilioPartyType = "phone" | "service" | "unknown";
export type TwilioIndicatorBasis = "provider_metadata" | "normalized_content";
export type TwilioWebhookContentType = "application/x-www-form-urlencoded" | "application/json";
export type TwilioWebhookEventType = "sms" | "call" | "call_status" | "unknown";
export type TwilioWebhookSignatureState = "present" | "missing" | "malformed" | "unverified";
export type TwilioWebhookReplayState = "not_checked" | "candidate";

/** A bounded party reference; full phone values are retained only in normalized evidence. */
export interface TwilioPartyReference {
  value: string;
  type: TwilioPartyType;
}

/** An advisory indicator with its non-content evidence basis. */
export interface TwilioIndicator {
  status: "none" | "present";
  basis?: TwilioIndicatorBasis;
}

export interface TwilioEvidenceReference {
  referenceId?: string;
  available: boolean;
}

/** Provider-neutral SMS evidence; raw Twilio resource fields and credentials are excluded. */
export interface TwilioSmsEvidenceContract {
  messageSid: string;
  direction: TwilioMessageDirection;
  status: TwilioMessageStatus;
  sender?: TwilioPartyReference;
  recipient?: TwilioPartyReference;
  body?: string;
  bodyPreview: string;
  createdAt: string;
  sentAt?: string;
  errorCode?: string;
  segmentCount?: number;
  mediaCount?: number;
  conversationId?: string;
  replyToMessageSid?: string;
  callbackIndicator?: TwilioIndicator;
  urgentApprovalIndicator?: TwilioIndicator;
}

/**
 * Provider-neutral call evidence; media and call-control fields are intentionally absent.
 *
 * `missedCall` means an inbound call the owner did not answer. Outbound calls are never
 * marked missed, because an unanswered outbound dial is not inbound evidence for the owner.
 */
export interface TwilioCallEvidenceContract {
  callSid: string;
  direction: TwilioCallDirection;
  status: TwilioCallStatus;
  caller?: TwilioPartyReference;
  called?: TwilioPartyReference;
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
  missedCall: boolean;
  callbackIndicator?: TwilioIndicator;
  urgentApprovalIndicator?: TwilioIndicator;
  parentCallSid?: string;
  voicemailReference?: TwilioEvidenceReference;
  transcriptReference?: TwilioEvidenceReference;
}

/** Provider input shape deliberately separated from the provider-neutral SMS contract. */
export interface TwilioMessageProviderInput {
  [key: string]: unknown;
  sid?: unknown;
  direction?: unknown;
  status?: unknown;
  from?: unknown;
  to?: unknown;
  body?: unknown;
  dateCreated?: unknown;
  dateSent?: unknown;
  errorCode?: unknown;
  numSegments?: unknown;
  numMedia?: unknown;
  conversationId?: unknown;
  replyToMessageSid?: unknown;
  callbackIndicator?: unknown;
  urgentApprovalIndicator?: unknown;
}

/** Provider input shape deliberately separated from the provider-neutral call contract. */
export interface TwilioCallProviderInput {
  [key: string]: unknown;
  sid?: unknown;
  direction?: unknown;
  status?: unknown;
  from?: unknown;
  to?: unknown;
  startTime?: unknown;
  endTime?: unknown;
  duration?: unknown;
  parentCallSid?: unknown;
  callbackIndicator?: unknown;
  urgentApprovalIndicator?: unknown;
  voicemailReferenceId?: unknown;
  voicemailAvailable?: unknown;
  transcriptReferenceId?: unknown;
  transcriptAvailable?: unknown;
}

/** Webhook input contract; authenticity and replay are represented as separate future outcomes. */
export interface TwilioWebhookInputContract {
  requestUrl: string;
  contentType: TwilioWebhookContentType;
  signatureHeader?: string;
  signatureState: TwilioWebhookSignatureState;
  formParameters?: Record<string, string>;
  rawBody?: string;
  bodySha256?: string;
  eventType: TwilioWebhookEventType;
  providerResourceId?: string;
  providerAccountSid?: string;
  receivedAt: string;
  replayState: TwilioWebhookReplayState;
  replayCandidateKey?: string;
}

const partySchema = z.object({
  value: phoneReferenceSchema,
  type: z.enum(["phone", "service", "unknown"])
}).strict();

const indicatorSchema = z
  .object({
    status: z.enum(["none", "present"]),
    basis: z.enum(["provider_metadata", "normalized_content"]).optional()
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status === "present" && !value.basis) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["basis"], message: "Present indicators require an evidence basis." });
    }
    if (value.status === "none" && value.basis) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["basis"], message: "Absent indicators cannot claim an evidence basis." });
    }
  });

const evidenceReferenceSchema = z.object({
  referenceId: referenceSchema.optional(),
  available: z.boolean()
}).strict();

export const twilioSmsEvidenceSchema = z
  .object({
    messageSid: messageSidSchema,
    direction: z.enum(["inbound", "outbound"]),
    status: z.enum(["accepted", "canceled", "queued", "sending", "sent", "delivered", "received", "receiving", "read", "failed", "undelivered", "scheduled", "unknown"]),
    sender: partySchema.optional(),
    recipient: partySchema.optional(),
    body: z.string().max(TWILIO_MAX_MESSAGE_BODY_LENGTH).optional(),
    bodyPreview: z.string().max(TWILIO_MAX_MESSAGE_PREVIEW_LENGTH),
    createdAt: isoTimestampSchema,
    sentAt: isoTimestampSchema.optional(),
    errorCode: z.string().trim().max(TWILIO_MAX_ERROR_CODE_LENGTH).optional(),
    segmentCount: z.number().int().min(1).max(999).optional(),
    mediaCount: z.number().int().nonnegative().max(999).optional(),
    conversationId: identifierSchema.optional(),
    replyToMessageSid: messageSidSchema.optional(),
    callbackIndicator: indicatorSchema.optional(),
    urgentApprovalIndicator: indicatorSchema.optional()
  })
  .strict()
  .superRefine((value, context) => {
    if (value.body && value.bodyPreview.length > value.body.length) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["bodyPreview"], message: "Body preview cannot exceed the normalized body." });
    }
    if (value.sentAt && new Date(value.sentAt).getTime() < new Date(value.createdAt).getTime()) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["sentAt"], message: "Sent time cannot precede creation time." });
    }
  });

export const twilioCallEvidenceSchema = z
  .object({
    callSid: callSidSchema,
    direction: z.enum(["inbound", "outbound"]),
    status: z.enum(["queued", "ringing", "in-progress", "completed", "busy", "failed", "no-answer", "canceled", "unknown"]),
    caller: partySchema.optional(),
    called: partySchema.optional(),
    startedAt: isoTimestampSchema.optional(),
    endedAt: isoTimestampSchema.optional(),
    durationSeconds: z.number().int().nonnegative().max(TWILIO_MAX_CALL_DURATION_SECONDS).optional(),
    missedCall: z.boolean(),
    callbackIndicator: indicatorSchema.optional(),
    urgentApprovalIndicator: indicatorSchema.optional(),
    parentCallSid: callSidSchema.optional(),
    voicemailReference: evidenceReferenceSchema.optional(),
    transcriptReference: evidenceReferenceSchema.optional()
  })
  .strict()
  .superRefine((value, context) => {
    if (value.startedAt && value.endedAt && new Date(value.endedAt).getTime() < new Date(value.startedAt).getTime()) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["endedAt"], message: "Call end cannot precede call start." });
    }
    const unanswered = value.status === "no-answer" || value.status === "busy" || value.status === "canceled";
    if (value.direction === "inbound" && unanswered && !value.missedCall) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["missedCall"], message: "Inbound no-answer, busy, and canceled calls must be marked missed." });
    }
    if (value.direction === "outbound" && value.missedCall) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["missedCall"], message: "Outbound calls are never missed inbound calls." });
    }
  });

const formParametersSchema = z
  .record(z.string().max(TWILIO_MAX_WEBHOOK_FIELD_LENGTH), z.string().max(TWILIO_MAX_WEBHOOK_FIELD_LENGTH))
  .refine((value) => Object.keys(value).length <= TWILIO_MAX_WEBHOOK_FORM_PARAMETERS, `Webhook form parameters cannot exceed ${TWILIO_MAX_WEBHOOK_FORM_PARAMETERS}.`);

export const twilioWebhookInputSchema = z
  .object({
    requestUrl: z.string().url().refine((value) => value.startsWith("https://"), "Webhook request URL must use HTTPS."),
    contentType: z.enum(["application/x-www-form-urlencoded", "application/json"]),
    signatureHeader: z.string().trim().max(TWILIO_MAX_WEBHOOK_FIELD_LENGTH).optional(),
    signatureState: z.enum(["present", "missing", "malformed", "unverified"]),
    formParameters: formParametersSchema.optional(),
    rawBody: z.string().max(TWILIO_MAX_WEBHOOK_BODY_BYTES).optional(),
    bodySha256: z.string().regex(/^[0-9a-f]{64}$/i).optional(),
    eventType: z.enum(["sms", "call", "call_status", "unknown"]),
    providerResourceId: z.union([messageSidSchema, callSidSchema]).optional(),
    providerAccountSid: accountSidSchema.optional(),
    receivedAt: isoTimestampSchema,
    replayState: z.enum(["not_checked", "candidate"]),
    replayCandidateKey: identifierSchema.optional()
  })
  .strict()
  .superRefine((value, context) => {
    if (value.signatureState === "present" && !value.signatureHeader) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["signatureHeader"], message: "Present signature state requires a signature header." });
    }
    if ((value.signatureState === "missing" || value.signatureState === "malformed") && value.signatureHeader) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["signatureState"], message: "Non-present signature state cannot carry a signature header." });
    }
    if (value.contentType === "application/x-www-form-urlencoded" && !value.formParameters) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["formParameters"], message: "Form webhook input requires form parameters." });
    }
    if (value.contentType === "application/json" && !value.rawBody) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["rawBody"], message: "JSON webhook input requires the raw body." });
    }
    if (value.replayState === "candidate" && !value.replayCandidateKey) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["replayCandidateKey"], message: "Replay candidates require a candidate key." });
    }
  });

export class TwilioContractValidationError extends Error {
  readonly issues: z.ZodIssue[];

  constructor(message: string, issues: z.ZodIssue[]) {
    super(message);
    this.name = "TwilioContractValidationError";
    this.issues = issues;
  }
}

function parseContract<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new TwilioContractValidationError(`${label} contract is invalid.`, result.error.issues);
  return result.data;
}

function safeString(value: unknown) {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  return normalized || undefined;
}

function normalizeTimestamp(value: unknown, label: string) {
  const normalized = safeString(value);
  if (!normalized) return undefined;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) throw new TwilioContractValidationError(`${label} timestamp is invalid.`, []);
  return parsed.toISOString();
}

function normalizeParty(value: unknown): TwilioPartyReference | undefined {
  const normalized = safeString(value);
  if (!normalized) return undefined;
  const parsed = parseContract(phoneReferenceSchema, normalized, "Twilio party reference");
  return { value: parsed, type: parsed.startsWith("+") ? "phone" : "service" };
}

function normalizeIndicator(value: unknown): TwilioIndicator | undefined {
  if (typeof value !== "boolean") return undefined;
  return value ? { status: "present", basis: "provider_metadata" } : { status: "none" };
}

function normalizeMessageDirection(value: unknown): TwilioMessageDirection {
  const normalized = safeString(value)?.toLowerCase();
  if (normalized === "inbound" || normalized === "received") return "inbound";
  if (normalized === "outbound" || normalized === "outbound-api" || normalized === "outbound-call" || normalized === "outbound-dial" || normalized === "outbound-reply") return "outbound";
  throw new TwilioContractValidationError("Twilio message direction is invalid.", []);
}

function normalizeCallDirection(value: unknown): TwilioCallDirection {
  const normalized = safeString(value)?.toLowerCase();
  if (normalized === "inbound") return "inbound";
  if (normalized === "outbound" || normalized === "outbound-api" || normalized === "outbound-dial") return "outbound";
  throw new TwilioContractValidationError("Twilio call direction is invalid.", []);
}

function normalizeStatus<T extends string>(value: unknown, allowed: readonly T[]): T | "unknown" {
  const normalized = safeString(value)?.toLowerCase() as T | undefined;
  return normalized && allowed.includes(normalized) ? normalized : "unknown";
}

/** Validates provider-neutral SMS evidence without contacting Twilio. */
export function parseTwilioSmsEvidence(value: unknown): TwilioSmsEvidenceContract {
  return parseContract(twilioSmsEvidenceSchema, value, "Twilio SMS");
}

/** Validates provider-neutral call evidence without contacting Twilio. */
export function parseTwilioCallEvidence(value: unknown): TwilioCallEvidenceContract {
  return parseContract(twilioCallEvidenceSchema, value, "Twilio call");
}

/** Validates webhook input shape; this does not verify signatures or replay state. */
export function parseTwilioWebhookInput(value: unknown): TwilioWebhookInputContract {
  return parseContract(twilioWebhookInputSchema, value, "Twilio webhook input");
}

/** Normalizes selected provider message fields and ignores all unapproved provider fields. */
export function normalizeTwilioSms(input: TwilioMessageProviderInput): TwilioSmsEvidenceContract {
  const messageSid = safeString(input.sid);
  const createdAt = normalizeTimestamp(input.dateCreated, "Twilio message creation");
  if (!messageSid || !createdAt) throw new TwilioContractValidationError("Twilio SMS normalization requires sid and dateCreated.", []);
  const body = safeString(input.body)?.slice(0, TWILIO_MAX_MESSAGE_BODY_LENGTH);
  const bodyPreview = (body ?? "").slice(0, TWILIO_MAX_MESSAGE_PREVIEW_LENGTH);
  return parseTwilioSmsEvidence({
    messageSid,
    direction: normalizeMessageDirection(input.direction),
    status: normalizeStatus(input.status, ["accepted", "canceled", "queued", "sending", "sent", "delivered", "received", "receiving", "read", "failed", "undelivered", "scheduled"] as const),
    sender: normalizeParty(input.from),
    recipient: normalizeParty(input.to),
    body,
    bodyPreview,
    createdAt,
    sentAt: normalizeTimestamp(input.dateSent, "Twilio message sent"),
    errorCode: safeString(input.errorCode)?.slice(0, TWILIO_MAX_ERROR_CODE_LENGTH),
    segmentCount: typeof input.numSegments === "number" ? input.numSegments : undefined,
    mediaCount: typeof input.numMedia === "number" ? input.numMedia : undefined,
    conversationId: safeString(input.conversationId),
    replyToMessageSid: safeString(input.replyToMessageSid),
    callbackIndicator: normalizeIndicator(input.callbackIndicator),
    urgentApprovalIndicator: normalizeIndicator(input.urgentApprovalIndicator)
  });
}

/** Normalizes selected provider call fields and ignores media, URLs, credentials, and raw payloads. */
export function normalizeTwilioCall(input: TwilioCallProviderInput): TwilioCallEvidenceContract {
  const callSid = safeString(input.sid);
  if (!callSid) throw new TwilioContractValidationError("Twilio call normalization requires sid.", []);
  const status = normalizeStatus(input.status, ["queued", "ringing", "in-progress", "completed", "busy", "failed", "no-answer", "canceled"] as const);
  const startedAt = normalizeTimestamp(input.startTime, "Twilio call start");
  const endedAt = normalizeTimestamp(input.endTime, "Twilio call end");
  const durationSeconds = typeof input.duration === "number" ? input.duration : typeof input.duration === "string" && /^\d+$/.test(input.duration) ? Number(input.duration) : undefined;
  return parseTwilioCallEvidence({
    callSid,
    direction: normalizeCallDirection(input.direction),
    status,
    caller: normalizeParty(input.from),
    called: normalizeParty(input.to),
    startedAt,
    endedAt,
    durationSeconds,
    missedCall: normalizeCallDirection(input.direction) === "inbound" && ["busy", "failed", "no-answer", "canceled"].includes(status),
    callbackIndicator: normalizeIndicator(input.callbackIndicator),
    urgentApprovalIndicator: normalizeIndicator(input.urgentApprovalIndicator),
    parentCallSid: safeString(input.parentCallSid),
    voicemailReference: input.voicemailAvailable === true ? { referenceId: safeString(input.voicemailReferenceId), available: true } : undefined,
    transcriptReference: input.transcriptAvailable === true ? { referenceId: safeString(input.transcriptReferenceId), available: true } : undefined
  });
}

/** Builds the stable Source Record identity for a Twilio SMS resource. */
export function buildTwilioSmsSourceRecordIdentity(messageSid: string) {
  const parsed = parseContract(messageSidSchema, messageSid, "Twilio message SID");
  return { provider: TWILIO_PROVIDER, sourceType: TWILIO_SMS_SOURCE_TYPE, externalId: parsed } as const;
}

/** Builds the stable Source Record identity for a Twilio Call resource. */
export function buildTwilioCallSourceRecordIdentity(callSid: string) {
  const parsed = parseContract(callSidSchema, callSid, "Twilio call SID");
  return { provider: TWILIO_PROVIDER, sourceType: TWILIO_CALL_SOURCE_TYPE, externalId: parsed } as const;
}

/** Builds a non-durable candidate replay key from stable webhook inputs for Phase 5.3. */
export function buildTwilioWebhookReplayCandidateKey(input: Pick<TwilioWebhookInputContract, "providerResourceId" | "eventType" | "receivedAt">) {
  if (!input.providerResourceId) return undefined;
  return `${input.eventType}:${input.providerResourceId}:${input.receivedAt}`;
}
