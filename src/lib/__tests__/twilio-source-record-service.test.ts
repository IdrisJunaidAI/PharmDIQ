import { createHmac } from "crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createAuditService } from "@/domains/audit";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import {
  TWILIO_CALL_SOURCE_TYPE,
  TWILIO_PROVIDER,
  TWILIO_SMS_SOURCE_TYPE
} from "@/lib/integrations/twilio-contracts";
import {
  twilioCompletedOutboundCall,
  twilioInboundSms,
  twilioMissedCall,
  twilioOutboundSms,
  twilioSmsReplyAndUrgentApproval
} from "@/lib/integrations/twilio-mock-fixtures";
import {
  TWILIO_SIGNATURE_HEADER,
  createTwilioWebhookValidationService
} from "@/lib/integrations/twilio-webhook-validation";
import {
  InMemorySourceRecordRepository,
  type SourceRecord,
  type SourceRecordRepository
} from "@/lib/source-records/source-record-repository";
import {
  TwilioSourceRecordPersistenceService,
  maskTwilioPartyReference,
  toTwilioWebhookReceiptMetadata
} from "@/lib/source-records/twilio-source-record-service";

const OWNER = "user-founder-1";
const OTHER_OWNER = "user-founder-2";
const CORRELATION = "corr-twilio-persistence";
const ENDPOINT = "https://hooks.pharmdiq.example.com/api/integrations/twilio/webhook";
const AUTH_TOKEN = "synthetic-auth-token-for-tests-only";
const ACCOUNT_SID = `AC${"a".repeat(32)}`;
const MESSAGE_SID = `SM${"1".repeat(32)}`;
const RECEIVED_AT = "2026-09-03T12:00:00.000Z";

let repository: InMemorySourceRecordRepository;
let service: TwilioSourceRecordPersistenceService;

beforeEach(() => {
  repository = new InMemorySourceRecordRepository();
  service = new TwilioSourceRecordPersistenceService(repository);
});

function expectedFormSignature(url: string, parameters: Record<string, string>) {
  const data = Object.keys(parameters)
    .sort()
    .reduce((accumulator, key) => accumulator + key + parameters[key], url);
  return createHmac("sha1", AUTH_TOKEN).update(Buffer.from(data, "utf-8")).digest("base64");
}

describe("Twilio SMS and call Source Record persistence", () => {
  it("stores immutable owner-scoped SMS evidence under the provider SID identity", async () => {
    const result = await service.persistSms({ userId: OWNER, evidence: twilioInboundSms, correlationId: CORRELATION });
    expect(result.status).toBe("Stored");
    const record = result.sourceRecord as SourceRecord;
    expect(record.userId).toBe(OWNER);
    expect(record.provider).toBe(TWILIO_PROVIDER);
    expect(record.sourceType).toBe(TWILIO_SMS_SOURCE_TYPE);
    expect(record.externalId).toBe(twilioInboundSms.messageSid);
    expect(record.bodyPreview).toBe(twilioInboundSms.bodyPreview);
    expect(record.metadata.readOnly).toBe(true);
    expect(record.metadata.rawProviderPayload).toBe("disabled");
    expect(record.metadata.outboundActionCapability).toBe("disabled");
  });

  it("stores call evidence and preserves the missed-call outcome", async () => {
    const result = await service.persistCall({ userId: OWNER, evidence: twilioMissedCall, correlationId: CORRELATION });
    expect(result.status).toBe("Stored");
    const record = result.sourceRecord as SourceRecord;
    expect(record.sourceType).toBe(TWILIO_CALL_SOURCE_TYPE);
    expect(record.externalId).toBe(twilioMissedCall.callSid);
    expect(record.title).toBe("Missed inbound call");
    expect(record.metadata.missedCall).toBe(true);
    expect(record.metadata.recordingMediaPersistence).toBe("disabled");
    expect(record.metadata.voicemailAudioPersistence).toBe("disabled");
    expect(record.metadata.transcriptContentPersistence).toBe("disabled");
  });

  it("uses the parent call SID as the conversation grouping when present", async () => {
    const child = { ...twilioCompletedOutboundCall, callSid: `CA${"7".repeat(32)}`, parentCallSid: twilioMissedCall.callSid };
    const result = await service.persistCall({ userId: OWNER, evidence: child, correlationId: CORRELATION });
    expect(result.sourceRecord?.conversationId).toBe(twilioMissedCall.callSid);
    expect(result.sourceRecord?.externalId).toBe(child.callSid);
  });
});

describe("Twilio Source Record idempotency", () => {
  it("treats a repeated SID as a duplicate and annotates metadata without overwriting evidence", async () => {
    const first = await service.persistSms({ userId: OWNER, evidence: twilioInboundSms, correlationId: CORRELATION });
    const second = await service.persistSms({ userId: OWNER, evidence: twilioInboundSms, correlationId: "corr-second" });
    expect(first.status).toBe("Stored");
    expect(second.status).toBe("Duplicate");
    expect(second.duplicateOf?.id).toBe(first.sourceRecord?.id);
    const annotation = second.duplicateOf?.metadata.duplicateDetection as Record<string, unknown>;
    expect(annotation.strategy).toBe("twilio-source-record-identity");
    expect(annotation.lastDuplicateCorrelationId).toBe("corr-second");
    expect(second.duplicateOf?.metadata.smsEvidence).toEqual(first.sourceRecord?.metadata.smsEvidence);
    expect(await repository.listSourceRecords({ userId: OWNER })).toHaveLength(1);
  });

  it("resolves concurrent ingestion of the same SID to exactly one stored record", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        service.persistSms({ userId: OWNER, evidence: twilioInboundSms, correlationId: `corr-concurrent-${index}` })
      )
    );
    expect(results.filter((result) => result.status === "Stored")).toHaveLength(1);
    expect(results.filter((result) => result.status === "Duplicate")).toHaveLength(4);
    expect(await repository.listSourceRecords({ userId: OWNER })).toHaveLength(1);
  });

  it("keeps the same provider SID isolated between owners", async () => {
    const mine = await service.persistSms({ userId: OWNER, evidence: twilioInboundSms, correlationId: CORRELATION });
    const theirs = await service.persistSms({ userId: OTHER_OWNER, evidence: twilioInboundSms, correlationId: CORRELATION });
    expect(mine.status).toBe("Stored");
    expect(theirs.status).toBe("Stored");
    expect(mine.sourceRecord?.id).not.toBe(theirs.sourceRecord?.id);
    expect(await repository.listSourceRecords({ userId: OWNER })).toHaveLength(1);
    expect(await repository.listSourceRecords({ userId: OTHER_OWNER })).toHaveLength(1);
    expect(await service.getRelatedSms({ userId: OWNER, messageSid: twilioInboundSms.messageSid })).not.toBeNull();
  });

  it("rejects a repository result that resolves to another owner's record", async () => {
    const foreign: SourceRecord = {
      id: "foreign-record",
      userId: OTHER_OWNER,
      provider: TWILIO_PROVIDER,
      sourceType: TWILIO_SMS_SOURCE_TYPE,
      externalId: twilioInboundSms.messageSid,
      title: "Inbound SMS message",
      sender: {},
      participants: [],
      metadata: {},
      ingestionStatus: "Stored",
      createdAt: new Date(),
      updatedAt: new Date()
    };
    const hostile: SourceRecordRepository = {
      createSourceRecord: (input) => repository.createSourceRecord(input),
      createSourceRecordIdempotently: async () => ({ created: false, sourceRecord: foreign }),
      getSourceRecord: (input) => repository.getSourceRecord(input),
      updateMetadata: (input) => repository.updateMetadata(input),
      listSourceRecords: (input) => repository.listSourceRecords(input),
      getByConversation: (input) => repository.getByConversation(input),
      exists: (input) => repository.exists(input)
    };
    const result = await new TwilioSourceRecordPersistenceService(hostile).persistSms({ userId: OWNER, evidence: twilioInboundSms, correlationId: CORRELATION });
    expect(result.status).toBe("Error");
    expect(result.error?.code).toBe("duplicate_owner_mismatch");
  });

  it("skips persistence when no safe owner is supplied", async () => {
    const result = await service.persistSms({ userId: "   ", evidence: twilioInboundSms, correlationId: CORRELATION });
    expect(result.status).toBe("Skipped");
    expect(result.error?.code).toBe("missing_source_record_owner");
  });

  it("summarizes batch outcomes", async () => {
    const batch = await service.persistSmsBatch({
      userId: OWNER,
      evidence: [twilioInboundSms, twilioOutboundSms, twilioInboundSms],
      correlationId: CORRELATION
    });
    expect(batch.attempted).toBe(3);
    expect(batch.stored).toBe(2);
    expect(batch.duplicates).toBe(1);
    expect(batch.errors).toBe(0);
    expect(batch.status).toBe("Stored");
  });
});

describe("Twilio webhook evidence persistence", () => {
  const parameters: Record<string, string> = {
    MessageSid: MESSAGE_SID,
    AccountSid: ACCOUNT_SID,
    From: "+15550000001",
    To: "+15550000002",
    Body: "Please confirm the audit response by tomorrow."
  };

  function acceptedValidation() {
    const validator = createTwilioWebhookValidationService({
      endpointUrl: ENDPOINT,
      authTokenProvider: () => AUTH_TOKEN,
      now: () => new Date(RECEIVED_AT)
    });
    return validator.validate({
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", [TWILIO_SIGNATURE_HEADER]: expectedFormSignature(ENDPOINT, parameters) },
      formParameters: parameters,
      receivedAt: RECEIVED_AT,
      correlationId: CORRELATION
    });
  }

  it("persists authentic webhook evidence without any authentication material", async () => {
    const validation = acceptedValidation();
    expect(validation.outcome).toBe("accepted");
    const result = await service.persistWebhookEvent({ userId: OWNER, validation, correlationId: CORRELATION });
    expect(result.status).toBe("Stored");

    const serialized = JSON.stringify(result.sourceRecord);
    expect(serialized).not.toContain(AUTH_TOKEN);
    expect(serialized).not.toContain(expectedFormSignature(ENDPOINT, parameters));
    expect(serialized).not.toContain("MessageSid=");
    const receipt = result.sourceRecord?.metadata.webhookReceipt as Record<string, unknown>;
    expect(receipt.signatureHeaderPersistence).toBe("disabled");
    expect(receipt.rawPayloadPersistence).toBe("disabled");
    expect(receipt.authenticity).toBe("verified");
    expect(Object.keys(receipt)).not.toContain("signatureHeader");
    expect(Object.keys(receipt)).not.toContain("rawBody");
    expect(Object.keys(receipt)).not.toContain("formParameters");
  });

  it("refuses to persist an event that was not authenticated", async () => {
    const validator = createTwilioWebhookValidationService({
      endpointUrl: ENDPOINT,
      authTokenProvider: () => AUTH_TOKEN,
      now: () => new Date(RECEIVED_AT)
    });
    const rejected = validator.validate({
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", [TWILIO_SIGNATURE_HEADER]: "AAAAAAAAAAAAAAAAAAAAAAAAAAA=" },
      formParameters: parameters,
      receivedAt: RECEIVED_AT,
      correlationId: CORRELATION
    });
    expect(rejected.outcome).toBe("rejected");
    const result = await service.persistWebhookEvent({ userId: OWNER, validation: rejected, correlationId: CORRELATION });
    expect(result.status).toBe("Skipped");
    expect(result.error?.code).toBe("webhook_not_authenticated");
    expect(await repository.listSourceRecords({ userId: OWNER })).toHaveLength(0);
  });

  it("reduces a validation result to safe receipt metadata only", () => {
    const receipt = toTwilioWebhookReceiptMetadata(acceptedValidation());
    expect(receipt.replayStorage).toBe("in_memory_non_durable");
    expect(receipt.signedUrlSource).toBe("server_configuration");
    expect(JSON.stringify(receipt)).not.toContain(ENDPOINT);
  });
});

describe("Twilio persistence PII minimization and observability safety", () => {
  it("keeps full phone values only inside normalized evidence", async () => {
    const result = await service.persistSms({ userId: OWNER, evidence: twilioSmsReplyAndUrgentApproval, correlationId: CORRELATION });
    const record = result.sourceRecord as SourceRecord;
    const sender = twilioSmsReplyAndUrgentApproval.sender?.value as string;
    expect(record.title).not.toContain(sender);
    expect(JSON.stringify(record.sender)).not.toContain(sender);
    expect(record.metadata.senderMasked).not.toContain(sender);
    expect(JSON.stringify(record.metadata.smsEvidence)).toContain(sender);
  });

  it("masks phone references without revealing the full value", () => {
    expect(maskTwilioPartyReference({ value: "+15550000001", type: "phone" })).toBe("+15***0001");
    expect(maskTwilioPartyReference({ value: "whatsapp:support", type: "service" })).toBe("wha***");
    expect(maskTwilioPartyReference(undefined)).toBeUndefined();
  });

  it("never writes bodies, phone numbers, or SIDs into audit metadata or metric labels", async () => {
    const auditService = createAuditService();
    const metrics = new InMemoryMetricsRecorder();
    const observed = new TwilioSourceRecordPersistenceService(repository, { auditService, metrics });
    await observed.persistSms({ userId: OWNER, evidence: twilioInboundSms, correlationId: CORRELATION });
    await observed.persistSms({ userId: OWNER, evidence: twilioInboundSms, correlationId: CORRELATION });
    await observed.persistCall({ userId: OWNER, evidence: twilioMissedCall, correlationId: CORRELATION });

    const serialized = JSON.stringify({ audit: auditService.listEvents(), metrics: metrics.list() });
    for (const secret of [
      twilioInboundSms.bodyPreview,
      twilioInboundSms.sender?.value ?? "",
      twilioInboundSms.recipient?.value ?? "",
      twilioInboundSms.messageSid,
      twilioMissedCall.callSid
    ].filter(Boolean)) {
      expect(serialized).not.toContain(secret);
    }
    expect(serialized).toContain("twilio_source_record_persistence_stored");
    expect(serialized).toContain("twilio_source_record_persistence_duplicate");
  });
});
