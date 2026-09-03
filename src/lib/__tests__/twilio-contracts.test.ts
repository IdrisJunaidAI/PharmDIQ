import { describe, expect, it } from "vitest";
import {
  buildTwilioCallSourceRecordIdentity,
  buildTwilioSmsSourceRecordIdentity,
  buildTwilioWebhookReplayCandidateKey,
  normalizeTwilioCall,
  normalizeTwilioSms,
  parseTwilioCallEvidence,
  parseTwilioSmsEvidence,
  parseTwilioWebhookInput,
  TWILIO_CALL_SOURCE_TYPE,
  TWILIO_DEFAULT_PAGE_SIZE,
  TWILIO_MAX_CALL_DURATION_SECONDS,
  TWILIO_MAX_CALL_RECORDS,
  TWILIO_MAX_IDENTIFIER_LENGTH,
  TWILIO_MAX_MESSAGE_BODY_LENGTH,
  TWILIO_MAX_MESSAGE_PREVIEW_LENGTH,
  TWILIO_MAX_PAGES,
  TWILIO_MAX_PAGE_SIZE,
  TWILIO_MAX_SMS_RECORDS,
  TWILIO_MAX_WEBHOOK_BODY_BYTES,
  TWILIO_MAX_WEBHOOK_FORM_PARAMETERS,
  TWILIO_MAX_WEBHOOK_FIELD_LENGTH,
  TWILIO_PROPOSED_REPLAY_WINDOW_MS,
  TWILIO_PROVIDER,
  TWILIO_SMS_SOURCE_TYPE,
  TwilioContractValidationError
} from "@/domains/integrations";
import {
  twilioBusyCall,
  twilioCallWithTranscriptReference,
  twilioCallWithVoicemailReference,
  twilioChildCall,
  twilioCompletedInboundCall,
  twilioCompletedOutboundCall,
  twilioExcessiveFormParametersWebhook,
  twilioFailedCall,
  twilioFailedSms,
  twilioInboundSms,
  twilioInformationalSms,
  twilioLongBoundedCall,
  twilioLongBoundedSms,
  twilioMalformedSignatureWebhook,
  twilioMissingSignatureWebhook,
  twilioMockFixtureSet,
  twilioMissedCall,
  twilioMultiSegmentSms,
  twilioOutboundSms,
  twilioOversizedWebhook,
  twilioProviderInputWithUnexpectedFields,
  twilioReplayCandidateWebhook,
  twilioShortSms,
  twilioSmsReplyAndUrgentApproval,
  twilioSmsWithMediaMetadata,
  twilioValidCallWebhook,
  twilioValidJsonWebhook,
  twilioValidSmsWebhook
} from "@/lib/integrations/twilio-mock-fixtures";

describe("Phase 5.1 Twilio contracts and synthetic fixtures", () => {
  it("defines bounded retrieval, content, webhook, and proposed replay limits", () => {
    expect(TWILIO_DEFAULT_PAGE_SIZE).toBe(25);
    expect(TWILIO_MAX_PAGE_SIZE).toBe(50);
    expect(TWILIO_MAX_PAGES).toBe(4);
    expect(TWILIO_MAX_SMS_RECORDS).toBe(100);
    expect(TWILIO_MAX_CALL_RECORDS).toBe(100);
    expect(TWILIO_MAX_IDENTIFIER_LENGTH).toBe(512);
    expect(TWILIO_MAX_MESSAGE_BODY_LENGTH).toBe(4_000);
    expect(TWILIO_MAX_MESSAGE_PREVIEW_LENGTH).toBe(1_000);
    expect(TWILIO_MAX_WEBHOOK_BODY_BYTES).toBe(65_536);
    expect(TWILIO_MAX_WEBHOOK_FORM_PARAMETERS).toBe(100);
    expect(TWILIO_MAX_WEBHOOK_FIELD_LENGTH).toBe(2_048);
    expect(TWILIO_MAX_CALL_DURATION_SECONDS).toBe(86_400);
    expect(TWILIO_PROPOSED_REPLAY_WINDOW_MS).toBe(300_000);
  });

  it("validates inbound and outbound SMS evidence", () => {
    expect(parseTwilioSmsEvidence(twilioInboundSms)).toEqual(twilioInboundSms);
    expect(parseTwilioSmsEvidence(twilioOutboundSms)).toEqual(twilioOutboundSms);
    expect(twilioInboundSms.direction).toBe("inbound");
    expect(twilioOutboundSms.direction).toBe("outbound");
    expect(twilioInboundSms.status).toBe("received");
    expect(twilioOutboundSms.status).toBe("delivered");
  });

  it("covers short, long bounded, multi-segment, failed, and media-metadata-only SMS", () => {
    expect(twilioShortSms.body).toBe("OK");
    expect(twilioLongBoundedSms.body?.length).toBeLessThanOrEqual(TWILIO_MAX_MESSAGE_BODY_LENGTH);
    expect(twilioLongBoundedSms.bodyPreview.length).toBeLessThanOrEqual(TWILIO_MAX_MESSAGE_PREVIEW_LENGTH);
    expect(twilioMultiSegmentSms.segmentCount).toBe(3);
    expect(twilioFailedSms.status).toBe("failed");
    expect(twilioFailedSms.errorCode).toBe("synthetic-30001");
    expect(twilioSmsWithMediaMetadata.mediaCount).toBe(1);
    expect(JSON.stringify(twilioSmsWithMediaMetadata)).not.toContain("mediaUrl");
  });

  it("retains reply/conversation and normalized indicator metadata without raw rationale", () => {
    expect(twilioSmsReplyAndUrgentApproval.conversationId).toBe("synthetic-conversation-001");
    expect(twilioSmsReplyAndUrgentApproval.replyToMessageSid).toBe(twilioInboundSms.messageSid);
    expect(twilioSmsReplyAndUrgentApproval.callbackIndicator).toEqual({ status: "present", basis: "normalized_content" });
    expect(twilioSmsReplyAndUrgentApproval.urgentApprovalIndicator).toEqual({ status: "present", basis: "normalized_content" });
    expect(twilioInformationalSms.callbackIndicator).toEqual({ status: "none" });
    expect(JSON.stringify(twilioSmsReplyAndUrgentApproval)).not.toContain("rawPayload");
  });

  it("rejects invalid SMS identifiers, directions, statuses, timestamps, and unbounded bodies", () => {
    expect(() => buildTwilioSmsSourceRecordIdentity("synthetic-message-id")).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioSmsEvidence({ ...twilioInboundSms, messageSid: "SM-not-a-sid" })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioSmsEvidence({ ...twilioInboundSms, direction: "sideways" })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioSmsEvidence({ ...twilioInboundSms, status: "unknown-provider-state" })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioSmsEvidence({ ...twilioInboundSms, createdAt: "not-a-time" })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioSmsEvidence({ ...twilioInboundSms, body: "x".repeat(TWILIO_MAX_MESSAGE_BODY_LENGTH + 1) })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioSmsEvidence({ ...twilioInboundSms, body: "short", bodyPreview: "longer than body" })).toThrow(TwilioContractValidationError);
  });

  it("validates callback and urgent indicator evidence requirements", () => {
    expect(() => parseTwilioSmsEvidence({ ...twilioInboundSms, callbackIndicator: { status: "present" } })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioSmsEvidence({ ...twilioInboundSms, callbackIndicator: { status: "none", basis: "provider_metadata" } })).toThrow(TwilioContractValidationError);
  });

  it("normalizes selected provider SMS fields and drops unexpected provider payload fields", () => {
    const normalized = normalizeTwilioSms(twilioProviderInputWithUnexpectedFields);
    expect(normalized.messageSid).toBe(twilioProviderInputWithUnexpectedFields.sid);
    expect(normalized.direction).toBe("inbound");
    expect(JSON.stringify(normalized)).not.toContain("secret");
    expect(JSON.stringify(normalized)).not.toContain("rawPayload");
    expect(() => normalizeTwilioSms({ ...twilioProviderInputWithUnexpectedFields, sid: undefined })).toThrow(TwilioContractValidationError);
  });

  it("validates completed inbound and historical outbound calls", () => {
    expect(parseTwilioCallEvidence(twilioCompletedInboundCall)).toEqual(twilioCompletedInboundCall);
    expect(parseTwilioCallEvidence(twilioCompletedOutboundCall)).toEqual(twilioCompletedOutboundCall);
    expect(twilioCompletedInboundCall.direction).toBe("inbound");
    expect(twilioCompletedOutboundCall.direction).toBe("outbound");
    expect(twilioCompletedInboundCall.status).toBe("completed");
  });

  it("covers missed, busy, failed, bounded duration, and parent-child calls", () => {
    expect(twilioMissedCall.missedCall).toBe(true);
    expect(twilioMissedCall.status).toBe("no-answer");
    expect(twilioBusyCall.missedCall).toBe(true);
    expect(twilioBusyCall.status).toBe("busy");
    expect(twilioFailedCall.missedCall).toBe(true);
    expect(twilioFailedCall.status).toBe("failed");
    expect(twilioLongBoundedCall.durationSeconds).toBe(TWILIO_MAX_CALL_DURATION_SECONDS);
    expect(twilioChildCall.parentCallSid).toBe(twilioCompletedInboundCall.callSid);
  });

  it("retains voicemail and transcript references without media content", () => {
    expect(twilioCallWithVoicemailReference.voicemailReference).toEqual({ referenceId: "synthetic-voicemail-reference-001", available: true });
    expect(twilioCallWithTranscriptReference.transcriptReference).toEqual({ referenceId: "synthetic-transcript-reference-001", available: true });
    expect(JSON.stringify(twilioCallWithVoicemailReference)).not.toContain("audio");
    expect(JSON.stringify(twilioCallWithTranscriptReference)).not.toContain("transcriptText");
  });

  it("rejects invalid call identifiers, ranges, durations, and missed-state combinations", () => {
    expect(() => buildTwilioCallSourceRecordIdentity("synthetic-call-id")).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioCallEvidence({ ...twilioCompletedInboundCall, callSid: "CA-invalid" })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioCallEvidence({ ...twilioCompletedInboundCall, durationSeconds: TWILIO_MAX_CALL_DURATION_SECONDS + 1 })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioCallEvidence({ ...twilioCompletedInboundCall, startedAt: "2026-08-10T00:00:00Z", endedAt: "2026-08-09T00:00:00Z" })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioCallEvidence({ ...twilioMissedCall, missedCall: false })).toThrow(TwilioContractValidationError);
  });

  it("normalizes selected provider call fields without media or raw payloads", () => {
    const normalized = normalizeTwilioCall({
      sid: twilioCompletedInboundCall.callSid,
      direction: "inbound",
      status: "completed",
      from: "+15550000001",
      to: "+15550000002",
      startTime: twilioCompletedInboundCall.startedAt,
      endTime: twilioCompletedInboundCall.endedAt,
      duration: "720",
      secret: "synthetic-secret-shaped-marker",
      recordingUrl: "https://synthetic.invalid/recording"
    });
    expect(normalized.durationSeconds).toBe(720);
    expect(JSON.stringify(normalized)).not.toContain("recordingUrl");
    expect(() => normalizeTwilioCall({ sid: twilioCompletedInboundCall.callSid })).toThrow(TwilioContractValidationError);
  });

  it("constructs stable owner-compatible SMS and call identities from SIDs", () => {
    expect(buildTwilioSmsSourceRecordIdentity(twilioInboundSms.messageSid)).toEqual({
      provider: TWILIO_PROVIDER,
      sourceType: TWILIO_SMS_SOURCE_TYPE,
      externalId: twilioInboundSms.messageSid
    });
    expect(buildTwilioCallSourceRecordIdentity(twilioCompletedInboundCall.callSid)).toEqual({
      provider: TWILIO_PROVIDER,
      sourceType: TWILIO_CALL_SOURCE_TYPE,
      externalId: twilioCompletedInboundCall.callSid
    });
    expect(buildTwilioSmsSourceRecordIdentity(twilioInboundSms.messageSid)).toEqual(buildTwilioSmsSourceRecordIdentity(twilioInboundSms.messageSid));
    expect(buildTwilioSmsSourceRecordIdentity(twilioInboundSms.messageSid)).not.toEqual(buildTwilioSmsSourceRecordIdentity(twilioOutboundSms.messageSid));
  });

  it("keeps same content distinct when provider SIDs differ", () => {
    const first = { ...twilioShortSms, messageSid: twilioInboundSms.messageSid };
    const second = { ...twilioShortSms, messageSid: twilioOutboundSms.messageSid };
    expect(first.body).toBe(second.body);
    expect(buildTwilioSmsSourceRecordIdentity(first.messageSid).externalId).not.toBe(buildTwilioSmsSourceRecordIdentity(second.messageSid).externalId);
  });

  it("validates form, JSON, signature-header, and bodySHA256 webhook representations", () => {
    expect(parseTwilioWebhookInput(twilioValidSmsWebhook)).toEqual(twilioValidSmsWebhook);
    expect(parseTwilioWebhookInput(twilioValidCallWebhook)).toEqual(twilioValidCallWebhook);
    expect(parseTwilioWebhookInput(twilioValidJsonWebhook)).toEqual(twilioValidJsonWebhook);
    expect(twilioValidSmsWebhook.signatureState).toBe("unverified");
    expect(twilioValidJsonWebhook.bodySha256).toHaveLength(64);
    expect(twilioValidSmsWebhook.formParameters?.MessageSid).toBe(twilioValidSmsWebhook.providerResourceId);
  });

  it("keeps authenticity separate from replay state", () => {
    expect(twilioReplayCandidateWebhook.signatureState).toBe("unverified");
    expect(twilioReplayCandidateWebhook.replayState).toBe("candidate");
    expect(twilioReplayCandidateWebhook.replayCandidateKey).toContain("sms:");
    expect(buildTwilioWebhookReplayCandidateKey(twilioValidSmsWebhook)).toContain("sms:");
    expect(buildTwilioWebhookReplayCandidateKey({ ...twilioValidSmsWebhook, providerResourceId: undefined })).toBeUndefined();
  });

  it("represents missing and malformed signatures as rejection inputs, not accepted events", () => {
    expect(parseTwilioWebhookInput(twilioMissingSignatureWebhook)).toEqual(twilioMissingSignatureWebhook);
    expect(twilioMissingSignatureWebhook.signatureState).toBe("missing");
    expect(() => parseTwilioWebhookInput(twilioMalformedSignatureWebhook)).toThrow(TwilioContractValidationError);
  });

  it("rejects unsafe webhook URL, unsigned form shape, JSON without raw body, and missing replay key", () => {
    expect(() => parseTwilioWebhookInput({ ...twilioValidSmsWebhook, requestUrl: "http://synthetic.invalid/twilio/webhook" })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioWebhookInput({ ...twilioValidSmsWebhook, formParameters: undefined })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioWebhookInput({ ...twilioValidJsonWebhook, rawBody: undefined })).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioWebhookInput({ ...twilioReplayCandidateWebhook, replayCandidateKey: undefined })).toThrow(TwilioContractValidationError);
  });

  it("rejects oversized bodies, excessive form parameters, and excessive field values", () => {
    expect(() => parseTwilioWebhookInput(twilioOversizedWebhook)).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioWebhookInput(twilioExcessiveFormParametersWebhook)).toThrow(TwilioContractValidationError);
    expect(() => parseTwilioWebhookInput({
      ...twilioValidSmsWebhook,
      formParameters: { ...twilioValidSmsWebhook.formParameters, Body: "x".repeat(TWILIO_MAX_WEBHOOK_FIELD_LENGTH + 1) }
    })).toThrow(TwilioContractValidationError);
  });

  it("marks unanswered inbound calls as missed and never marks outbound calls missed", () => {
    const inbound = normalizeTwilioCall({
      sid: `CA${"5".repeat(32)}`,
      direction: "inbound",
      status: "no-answer",
      from: "+15550000001",
      to: "+15550000002",
      startTime: "2026-08-09T15:00:00.000Z"
    });
    expect(inbound.missedCall).toBe(true);

    for (const status of ["busy", "no-answer", "canceled"]) {
      const outbound = normalizeTwilioCall({
        sid: `CA${"6".repeat(32)}`,
        direction: "outbound-api",
        status,
        from: "+15550000002",
        to: "+15550000001",
        startTime: "2026-08-09T15:00:00.000Z"
      });
      expect(outbound.direction).toBe("outbound");
      expect(outbound.missedCall).toBe(false);
    }
  });

  it("rejects call evidence that claims an outbound call was a missed inbound call", () => {
    expect(() => parseTwilioCallEvidence({
      ...twilioCompletedOutboundCall,
      status: "busy",
      missedCall: true
    })).toThrow(TwilioContractValidationError);
  });

  it("does not leak unexpected provider fields into normalized downstream evidence", () => {
    const normalized = normalizeTwilioSms(twilioProviderInputWithUnexpectedFields);
    expect(Object.keys(normalized)).not.toContain("secret");
    expect(Object.keys(normalized)).not.toContain("rawPayload");
    expect(JSON.stringify(twilioMockFixtureSet)).not.toContain("TWILIO_API_SECRET");
    expect(JSON.stringify(twilioMockFixtureSet)).not.toContain("AuthToken");
  });

  it("uses synthetic phone references and excludes media, voicemail content, transcript content, and credentials", () => {
    const serialized = JSON.stringify(twilioMockFixtureSet);
    expect(serialized).toContain("+15550000001");
    expect(serialized).not.toContain("+1415");
    expect(serialized).not.toContain("recordingUrl");
    expect(serialized).not.toContain("audioContent");
    expect(serialized).not.toContain("transcriptText");
    expect(serialized).not.toContain("apiKey");
    expect(serialized).not.toContain("authToken");
    expect(serialized).not.toContain("real customer");
  });
});
