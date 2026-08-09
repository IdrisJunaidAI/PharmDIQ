import type {
  TwilioCallEvidenceContract,
  TwilioSmsEvidenceContract
} from "@/lib/integrations/twilio-contracts";
import {
  TWILIO_MAX_WEBHOOK_BODY_BYTES,
  parseTwilioCallEvidence,
  parseTwilioSmsEvidence,
  parseTwilioWebhookInput
} from "@/lib/integrations/twilio-contracts";

const syntheticHex = (value: number) => value.toString(16).padStart(32, "0");
const smsSid = (value: number) => `SM${syntheticHex(value)}`;
const callSid = (value: number) => `CA${syntheticHex(value)}`;
const accountSid = "AC00000000000000000000000000000001";
const syntheticPhone = (value: number) => `+155500000${String(value).padStart(2, "0")}`;
const syntheticUrl = "https://synthetic.invalid/twilio/webhook";

const inboundParty = { value: syntheticPhone(1), type: "phone" as const };
const outboundParty = { value: syntheticPhone(2), type: "phone" as const };

const baseSms: TwilioSmsEvidenceContract = {
  messageSid: smsSid(1),
  direction: "inbound",
  status: "received",
  sender: inboundParty,
  recipient: outboundParty,
  body: "Synthetic callback requested for the next operating review.",
  bodyPreview: "Synthetic callback requested for the next operating review.",
  createdAt: "2026-08-09T14:00:00.000Z",
  sentAt: "2026-08-09T14:00:01.000Z",
  segmentCount: 1,
  mediaCount: 0,
  callbackIndicator: { status: "present", basis: "normalized_content" },
  urgentApprovalIndicator: { status: "none" }
};

/** Synthetic inbound SMS with callback evidence. */
export const twilioInboundSms = parseTwilioSmsEvidence(baseSms);

/** Synthetic historical outbound SMS. */
export const twilioOutboundSms = parseTwilioSmsEvidence({
  ...baseSms,
  messageSid: smsSid(2),
  direction: "outbound",
  status: "delivered",
  sender: outboundParty,
  recipient: inboundParty,
  body: "Synthetic status update sent to a synthetic recipient.",
  bodyPreview: "Synthetic status update sent to a synthetic recipient.",
  callbackIndicator: { status: "none" }
});

/** Short bounded SMS fixture. */
export const twilioShortSms = parseTwilioSmsEvidence({
  ...baseSms,
  messageSid: smsSid(3),
  body: "OK",
  bodyPreview: "OK",
  callbackIndicator: { status: "none" }
});

/** Long but bounded SMS fixture. */
export const twilioLongBoundedSms = parseTwilioSmsEvidence({
  ...baseSms,
  messageSid: smsSid(4),
  body: "Synthetic bounded message ".repeat(120).trim(),
  bodyPreview: "Synthetic bounded message ".repeat(38).trim().slice(0, 1_000),
  segmentCount: 6,
  callbackIndicator: { status: "none" }
});

/** Multi-segment SMS metadata fixture. */
export const twilioMultiSegmentSms = parseTwilioSmsEvidence({
  ...baseSms,
  messageSid: smsSid(5),
  body: "Synthetic multi-segment message with bounded content.",
  bodyPreview: "Synthetic multi-segment message with bounded content.",
  segmentCount: 3,
  mediaCount: 0,
  callbackIndicator: { status: "none" }
});

/** Failed SMS fixture with safe provider error code only. */
export const twilioFailedSms = parseTwilioSmsEvidence({
  ...baseSms,
  messageSid: smsSid(6),
  status: "failed",
  errorCode: "synthetic-30001",
  body: "Synthetic delivery failure notification.",
  bodyPreview: "Synthetic delivery failure notification.",
  callbackIndicator: { status: "none" }
});

/** SMS with media count metadata but no media content or URL. */
export const twilioSmsWithMediaMetadata = parseTwilioSmsEvidence({
  ...baseSms,
  messageSid: smsSid(7),
  mediaCount: 1,
  body: "Synthetic message with media metadata only.",
  bodyPreview: "Synthetic message with media metadata only.",
  callbackIndicator: { status: "none" }
});

/** SMS with explicit reply/conversation relationship and urgent approval indicator. */
export const twilioSmsReplyAndUrgentApproval = parseTwilioSmsEvidence({
  ...baseSms,
  messageSid: smsSid(8),
  conversationId: "synthetic-conversation-001",
  replyToMessageSid: smsSid(1),
  body: "Synthetic urgent approval is requested before the callback.",
  bodyPreview: "Synthetic urgent approval is requested before the callback.",
  callbackIndicator: { status: "present", basis: "normalized_content" },
  urgentApprovalIndicator: { status: "present", basis: "normalized_content" }
});

/** Informational SMS with no actionable indicators. */
export const twilioInformationalSms = parseTwilioSmsEvidence({
  ...baseSms,
  messageSid: smsSid(9),
  body: "Synthetic informational status only.",
  bodyPreview: "Synthetic informational status only.",
  callbackIndicator: { status: "none" },
  urgentApprovalIndicator: { status: "none" }
});

const baseCall: TwilioCallEvidenceContract = {
  callSid: callSid(1),
  direction: "inbound",
  status: "completed",
  caller: inboundParty,
  called: outboundParty,
  startedAt: "2026-08-09T15:00:00.000Z",
  endedAt: "2026-08-09T15:12:00.000Z",
  durationSeconds: 720,
  missedCall: false,
  callbackIndicator: { status: "none" },
  urgentApprovalIndicator: { status: "none" }
};

/** Synthetic completed inbound call. */
export const twilioCompletedInboundCall = parseTwilioCallEvidence(baseCall);

/** Synthetic completed historical outbound call. */
export const twilioCompletedOutboundCall = parseTwilioCallEvidence({
  ...baseCall,
  callSid: callSid(2),
  direction: "outbound",
  caller: outboundParty,
  called: inboundParty
});

/** Synthetic missed call with callback indicator. */
export const twilioMissedCall = parseTwilioCallEvidence({
  ...baseCall,
  callSid: callSid(3),
  status: "no-answer",
  endedAt: "2026-08-09T15:00:30.000Z",
  durationSeconds: 0,
  missedCall: true,
  callbackIndicator: { status: "present", basis: "provider_metadata" }
});

/** Synthetic busy call. */
export const twilioBusyCall = parseTwilioCallEvidence({
  ...baseCall,
  callSid: callSid(4),
  status: "busy",
  endedAt: "2026-08-09T15:01:00.000Z",
  durationSeconds: 0,
  missedCall: true
});

/** Synthetic failed call. */
export const twilioFailedCall = parseTwilioCallEvidence({
  ...baseCall,
  callSid: callSid(5),
  status: "failed",
  endedAt: "2026-08-09T15:00:05.000Z",
  durationSeconds: 0,
  missedCall: true
});

/** Synthetic long bounded call duration. */
export const twilioLongBoundedCall = parseTwilioCallEvidence({
  ...baseCall,
  callSid: callSid(6),
  endedAt: "2026-08-10T15:00:00.000Z",
  durationSeconds: 86_400
});

/** Synthetic parent/child call relationship. */
export const twilioChildCall = parseTwilioCallEvidence({
  ...baseCall,
  callSid: callSid(7),
  parentCallSid: callSid(1)
});

/** Synthetic call with voicemail reference metadata only. */
export const twilioCallWithVoicemailReference = parseTwilioCallEvidence({
  ...baseCall,
  callSid: callSid(8),
  status: "no-answer",
  endedAt: "2026-08-09T15:00:30.000Z",
  durationSeconds: 0,
  missedCall: true,
  voicemailReference: { referenceId: "synthetic-voicemail-reference-001", available: true }
});

/** Synthetic call with transcript reference metadata only. */
export const twilioCallWithTranscriptReference = parseTwilioCallEvidence({
  ...baseCall,
  callSid: callSid(9),
  transcriptReference: { referenceId: "synthetic-transcript-reference-001", available: true }
});

/** Valid synthetic form-encoded SMS webhook representation. */
export const twilioValidSmsWebhook = parseTwilioWebhookInput({
  requestUrl: syntheticUrl,
  contentType: "application/x-www-form-urlencoded",
  signatureHeader: "synthetic-signature-placeholder",
  signatureState: "unverified",
  formParameters: {
    MessageSid: smsSid(10),
    AccountSid: accountSid,
    From: syntheticPhone(1),
    To: syntheticPhone(2),
    Body: "Synthetic webhook message"
  },
  eventType: "sms",
  providerResourceId: smsSid(10),
  providerAccountSid: accountSid,
  receivedAt: "2026-08-09T16:00:00.000Z",
  replayState: "not_checked"
});

/** Valid synthetic form-encoded call webhook representation. */
export const twilioValidCallWebhook = parseTwilioWebhookInput({
  requestUrl: syntheticUrl,
  contentType: "application/x-www-form-urlencoded",
  signatureHeader: "synthetic-signature-placeholder",
  signatureState: "unverified",
  formParameters: {
    CallSid: callSid(10),
    AccountSid: accountSid,
    From: syntheticPhone(1),
    To: syntheticPhone(2),
    CallStatus: "no-answer"
  },
  eventType: "call_status",
  providerResourceId: callSid(10),
  providerAccountSid: accountSid,
  receivedAt: "2026-08-09T16:01:00.000Z",
  replayState: "not_checked"
});

/** Valid synthetic JSON-style webhook representation; no signature verification occurs here. */
export const twilioValidJsonWebhook = parseTwilioWebhookInput({
  requestUrl: syntheticUrl,
  contentType: "application/json",
  signatureHeader: "synthetic-signature-placeholder",
  signatureState: "unverified",
  rawBody: JSON.stringify({ MessageSid: smsSid(11), AccountSid: accountSid, Body: "Synthetic JSON webhook" }),
  bodySha256: "0".repeat(64),
  eventType: "sms",
  providerResourceId: smsSid(11),
  providerAccountSid: accountSid,
  receivedAt: "2026-08-09T16:02:00.000Z",
  replayState: "not_checked"
});

/** Missing signature representation; it is valid as a rejection fixture, not an accepted event. */
export const twilioMissingSignatureWebhook = {
  ...twilioValidSmsWebhook,
  signatureHeader: undefined,
  signatureState: "missing" as const
};

/** Malformed signature representation; it is valid as a rejection fixture, not an accepted event. */
export const twilioMalformedSignatureWebhook = {
  ...twilioValidSmsWebhook,
  signatureHeader: "not-a-valid-synthetic-signature",
  signatureState: "malformed" as const
};

/** Replay candidate representation; replay protection remains unimplemented in Phase 5.1. */
export const twilioReplayCandidateWebhook = parseTwilioWebhookInput({
  ...twilioValidSmsWebhook,
  replayState: "candidate",
  replayCandidateKey: `sms:${smsSid(10)}:synthetic-event-001`
});

/** Oversized body rejection fixture. */
export const twilioOversizedWebhook = {
  ...twilioValidJsonWebhook,
  rawBody: "x".repeat(TWILIO_MAX_WEBHOOK_BODY_BYTES + 1)
};

/** Excessive form parameter rejection fixture. */
export const twilioExcessiveFormParametersWebhook = {
  ...twilioValidSmsWebhook,
  formParameters: Object.fromEntries(Array.from({ length: 101 }, (_, index) => [`Field${index}`, "synthetic"]))
};

/** Unexpected provider fields stay at the provider boundary and are not part of normalized contracts. */
export const twilioProviderInputWithUnexpectedFields = {
  sid: smsSid(12),
  direction: "inbound",
  status: "received",
  from: syntheticPhone(1),
  to: syntheticPhone(2),
  body: "Synthetic provider input",
  dateCreated: "2026-08-09T16:03:00.000Z",
  secret: "synthetic-secret-shaped-marker",
  rawPayload: { authorization: "synthetic-token-marker" }
};

/** Complete deterministic fixture set for Phase 5.1 contract and boundary tests. */
export const twilioMockFixtureSet = {
  sms: {
    inbound: twilioInboundSms,
    outbound: twilioOutboundSms,
    short: twilioShortSms,
    longBounded: twilioLongBoundedSms,
    multiSegment: twilioMultiSegmentSms,
    failed: twilioFailedSms,
    mediaMetadataOnly: twilioSmsWithMediaMetadata,
    replyAndUrgentApproval: twilioSmsReplyAndUrgentApproval,
    informational: twilioInformationalSms
  },
  calls: {
    completedInbound: twilioCompletedInboundCall,
    completedOutbound: twilioCompletedOutboundCall,
    missed: twilioMissedCall,
    busy: twilioBusyCall,
    failed: twilioFailedCall,
    longBounded: twilioLongBoundedCall,
    child: twilioChildCall,
    voicemailReference: twilioCallWithVoicemailReference,
    transcriptReference: twilioCallWithTranscriptReference
  },
  webhooks: {
    validSms: twilioValidSmsWebhook,
    validCall: twilioValidCallWebhook,
    validJson: twilioValidJsonWebhook,
    missingSignature: twilioMissingSignatureWebhook,
    malformedSignature: twilioMalformedSignatureWebhook,
    replayCandidate: twilioReplayCandidateWebhook,
    oversized: twilioOversizedWebhook,
    excessiveFormParameters: twilioExcessiveFormParametersWebhook
  }
} as const;

/** Prevents unused synthetic account fixture values from being mistaken for runtime credentials. */
export const twilioSyntheticAccountSid = accountSid;
