import { beforeEach, describe, expect, it } from "vitest";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import {
  TwilioAdvisoryActionExtractionError,
  TwilioAdvisoryActionExtractionService
} from "@/domains/tasks/twilio-advisory-action-extraction";
import { createTwilioAdvisoryActionPromptBuilder } from "@/domains/ai";
import {
  TWILIO_CALL_SOURCE_TYPE,
  TWILIO_PROVIDER,
  TWILIO_SMS_SOURCE_TYPE,
  parseTwilioCallEvidence,
  parseTwilioSmsEvidence
} from "@/lib/integrations/twilio-contracts";
import {
  twilioCompletedInboundCall,
  twilioFailedSms,
  twilioInboundSms,
  twilioMissedCall
} from "@/lib/integrations/twilio-mock-fixtures";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";
import { TwilioSourceRecordPersistenceService } from "@/lib/source-records/twilio-source-record-service";

const OWNER = "user-founder-1";
const OTHER_OWNER = "user-founder-2";
const CORRELATION = "corr-twilio-advisory";
const NOW = () => new Date("2026-09-03T12:00:00.000Z");

const actionableSms = parseTwilioSmsEvidence({
  ...twilioInboundSms,
  messageSid: `SM${"3".repeat(32)}`,
  body: "Please confirm the CAPA response by 2026-09-10.",
  bodyPreview: "Please confirm the CAPA response by 2026-09-10."
});

const urgentSms = parseTwilioSmsEvidence({
  ...twilioInboundSms,
  messageSid: `SM${"4".repeat(32)}`,
  body: "Please approve the vendor qualification packet.",
  bodyPreview: "Please approve the vendor qualification packet.",
  urgentApprovalIndicator: { status: "present", basis: "provider_metadata" }
});

const chattySms = parseTwilioSmsEvidence({
  ...twilioInboundSms,
  messageSid: `SM${"5".repeat(32)}`,
  body: "Thanks, good to see you yesterday.",
  bodyPreview: "Thanks, good to see you yesterday."
});

const callbackCall = parseTwilioCallEvidence({
  ...twilioMissedCall,
  callSid: `CA${"9".repeat(32)}`,
  callbackIndicator: { status: "present", basis: "provider_metadata" }
});

let repository: InMemorySourceRecordRepository;
let persistence: TwilioSourceRecordPersistenceService;
let service: TwilioAdvisoryActionExtractionService;

beforeEach(() => {
  repository = new InMemorySourceRecordRepository();
  persistence = new TwilioSourceRecordPersistenceService(repository);
  service = new TwilioAdvisoryActionExtractionService({ repository, now: NOW });
});

async function storeSms(evidence: typeof actionableSms, userId = OWNER) {
  const result = await persistence.persistSms({ userId, evidence, correlationId: CORRELATION });
  return result.sourceRecord!;
}

async function storeCall(evidence: typeof callbackCall, userId = OWNER) {
  const result = await persistence.persistCall({ userId, evidence, correlationId: CORRELATION });
  return result.sourceRecord!;
}

describe("Twilio advisory SMS extraction", () => {
  it("extracts an explicit action item grounded in the stored SMS record", async () => {
    const record = await storeSms(actionableSms);
    const result = await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [record], correlationId: CORRELATION });

    expect(result.candidates).toHaveLength(1);
    const candidate = result.candidates[0];
    expect(candidate.ownerUserId).toBe(OWNER);
    expect(candidate.sourceRecordId).toBe(record.id);
    expect(candidate.signalType).toBe("sms_action_language");
    expect(candidate.dueDate).toBe("2026-09-10");
    expect(candidate.dueDateEvidence).toBe("explicit");
    expect(candidate.evidenceReferences[0]).toMatchObject({ sourceRecordId: record.id, evidenceKind: "sms_body_preview" });
    expect(candidate.explainability).toContain("Action language was explicitly present");
    expect(result.metadata.persistence).toBe("not_persisted");
    expect(result.metadata.outboundMessaging).toBe("disabled");
    expect(result.metadata.outcomes).toContainEqual({ sourceRecordId: record.id, reason: "usable_sms" });
  });

  it("raises priority and risk when the provider flags an urgent approval", async () => {
    const record = await storeSms(urgentSms);
    const result = await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [record], correlationId: CORRELATION });
    const candidate = result.candidates[0];
    expect(candidate.priority).toBe("High");
    expect(candidate.riskLevel).toBe("High");
    expect(candidate.businessImpact).toBe("Operational Continuity");
    expect(candidate.explainability).toContain("urgent-approval indicator");
  });

  it("returns no candidate when the message carries no explicit action language", async () => {
    const record = await storeSms(chattySms);
    const result = await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [record], correlationId: CORRELATION });
    expect(result.candidates).toHaveLength(0);
    expect(result.metadata.outcomes).toContainEqual({ sourceRecordId: record.id, reason: "no_explicit_action_signal" });
  });

  it("skips undelivered and failed messages", async () => {
    const record = await storeSms(parseTwilioSmsEvidence({ ...twilioFailedSms, body: "Please confirm the audit response.", bodyPreview: "Please confirm the audit response." }));
    const result = await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [record], correlationId: CORRELATION });
    expect(result.candidates).toHaveLength(0);
    expect(result.metadata.outcomes).toContainEqual({ sourceRecordId: record.id, reason: "undelivered_message_skipped" });
  });

  it("never invents an assignee or due date that is absent from the evidence", async () => {
    const record = await storeSms(urgentSms);
    const candidate = (await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [record], correlationId: CORRELATION })).candidates[0];
    expect(candidate.owner).toBeNull();
    expect(candidate.assigneeEvidence).toBe("absent");
    expect(candidate.dueDate).toBeNull();
    expect(candidate.dueDateEvidence).toBe("absent");
  });
});

describe("Twilio advisory call extraction", () => {
  it("produces a callback candidate from missed-call metadata only", async () => {
    const record = await storeCall(callbackCall);
    const result = await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [record], correlationId: CORRELATION });
    const candidate = result.candidates[0];
    expect(candidate.signalType).toBe("missed_call_callback");
    expect(candidate.evidenceReferences[0].evidenceKind).toBe("call_metadata");
    expect(candidate.extractionReason).toContain("No call content was available or used.");
    expect(candidate.description).toContain("Missed inbound call");
    expect(candidate.description).not.toContain("voicemail audio");
    expect(result.metadata.outcomes).toContainEqual({ sourceRecordId: record.id, reason: "missed_call_signal" });
  });

  it("lowers confidence when no explicit callback indicator was supplied", async () => {
    const withIndicator = await storeCall(callbackCall);
    const withoutIndicator = await storeCall(parseTwilioCallEvidence({ ...twilioMissedCall, callSid: `CA${"8".repeat(32)}`, callbackIndicator: { status: "none" } }));
    const strong = (await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [withIndicator], correlationId: CORRELATION })).candidates[0];
    const weak = (await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [withoutIndicator], correlationId: CORRELATION })).candidates[0];
    expect(weak.confidenceScore).toBeLessThan(strong.confidenceScore);
    expect(weak.explainability).toContain("No explicit callback indicator");
  });

  it("does not produce a candidate for an answered call", async () => {
    const record = await storeCall(twilioCompletedInboundCall);
    const result = await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [record], correlationId: CORRELATION });
    expect(result.candidates).toHaveLength(0);
    expect(result.metadata.outcomes).toContainEqual({ sourceRecordId: record.id, reason: "call_metadata_only" });
  });
});

describe("Twilio advisory safety boundaries", () => {
  it("rejects evidence owned by another user", async () => {
    const foreign = await storeSms(actionableSms, OTHER_OWNER);
    await expect(service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [foreign], correlationId: CORRELATION })).rejects.toBeInstanceOf(
      TwilioAdvisoryActionExtractionError
    );
  });

  it("rejects Source Records from another provider", async () => {
    const record = await repository.createSourceRecord({
      userId: OWNER,
      provider: "ZOOM",
      sourceType: "meeting",
      externalId: "zoom-1",
      title: "Zoom meeting",
      metadata: {}
    });
    await expect(service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [record], correlationId: CORRELATION })).rejects.toMatchObject({
      code: "unsupported_twilio_source_record"
    });
  });

  it("rejects a Twilio record whose evidence is not a valid contract", async () => {
    const record = await repository.createSourceRecord({
      userId: OWNER,
      provider: TWILIO_PROVIDER,
      sourceType: TWILIO_SMS_SOURCE_TYPE,
      externalId: `SM${"6".repeat(32)}`,
      title: "Inbound SMS message",
      metadata: { smsEvidence: { messageSid: "not-a-sid" } }
    });
    await expect(service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [record], correlationId: CORRELATION })).rejects.toMatchObject({
      code: "invalid_sms_evidence"
    });
  });

  it("only loads records the authenticated owner owns when reading from the repository", async () => {
    await storeSms(actionableSms, OWNER);
    await storeCall(callbackCall, OWNER);
    await storeSms(parseTwilioSmsEvidence({ ...actionableSms, messageSid: `SM${"7".repeat(32)}` }), OTHER_OWNER);

    const mine = await service.extractFromRepository({ userId: OWNER, correlationId: CORRELATION });
    expect(mine.metadata.sourceRecordCount).toBe(2);
    expect(mine.metadata.smsCount).toBe(1);
    expect(mine.metadata.callCount).toBe(1);
    expect(mine.candidates.every((candidate) => candidate.ownerUserId === OWNER)).toBe(true);
  });

  it("deduplicates identical advisory signals within one owner scope", async () => {
    const first = await storeSms(actionableSms);
    const duplicateText = await storeSms(parseTwilioSmsEvidence({ ...actionableSms, messageSid: `SM${"a".repeat(32)}` }));
    const result = await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [first, duplicateText], correlationId: CORRELATION });
    expect(result.candidates.length).toBeGreaterThanOrEqual(1);
    expect(new Set(result.candidates.map((candidate) => candidate.candidateIdentity)).size).toBe(result.candidates.length);
  });

  it("emits human-review and no-task-creation audit evidence and never persists a candidate", async () => {
    const record = await storeSms(actionableSms);
    await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [record], correlationId: CORRELATION });
    const events = service.getAuditEvents();
    expect(events.some((event) => event.eventType === "TaskCandidateExtracted")).toBe(true);
    expect(events.some((event) => event.eventType === "HumanReviewRequired")).toBe(true);
    expect(events.some((event) => event.eventType === "MockProviderUsed")).toBe(true);
    expect(JSON.stringify(events)).toContain("not_persisted");
    expect(await repository.listSourceRecords({ userId: OWNER })).toHaveLength(1);
  });

  it("records metrics without provider identifiers", async () => {
    const metrics = new InMemoryMetricsRecorder();
    const observed = new TwilioAdvisoryActionExtractionService({ repository, now: NOW, metrics });
    const record = await storeSms(actionableSms);
    await observed.extractFromSourceRecords({ userId: OWNER, sourceRecords: [record], correlationId: CORRELATION });
    const serialized = JSON.stringify(metrics.list());
    expect(serialized).toContain("twilio_advisory_extraction_count");
    expect(serialized).not.toContain(actionableSms.messageSid);
    expect(serialized).not.toContain(actionableSms.sender?.value);
  });
});

describe("Twilio advisory prompt safety", () => {
  it("masks party references and excludes full phone values, media, and raw payloads", async () => {
    const smsRecord = await storeSms(actionableSms);
    const callRecord = await storeCall(callbackCall);
    const result = await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [smsRecord, callRecord], correlationId: CORRELATION });
    const serialized = JSON.stringify(result.promptPackages);

    expect(serialized).not.toContain(actionableSms.sender?.value ?? "");
    expect(serialized).not.toContain(actionableSms.recipient?.value ?? "");
    expect(serialized).not.toContain(callbackCall.caller?.value ?? "");
    expect(serialized).toContain("partyReferences");
    expect(serialized).toContain("noTaskCreation");
    expect(serialized).toContain("noOutboundMessaging");
  });

  it("states that call evidence is metadata only", () => {
    const promptPackage = createTwilioAdvisoryActionPromptBuilder().build({
      correlationId: CORRELATION,
      sourceRecordIds: ["record-1"],
      messages: [],
      calls: [
        {
          sourceRecordId: "record-1",
          direction: "inbound",
          status: "no-answer",
          missedCall: true,
          callbackIndicator: "present",
          urgentApprovalIndicator: "none",
          voicemailReferenceAvailable: true,
          transcriptReferenceAvailable: false
        }
      ]
    });
    expect(promptPackage.inputSummary).toContain("metadata only");
    expect(promptPackage.allowedOutputFormat).toContain("Do not send an SMS");
    expect(promptPackage.sourceRecordIds).toEqual(["record-1"]);
  });

  it("keeps Twilio call and SMS source types provider-neutral in the result metadata", async () => {
    const smsRecord = await storeSms(actionableSms);
    const callRecord = await storeCall(callbackCall);
    expect(smsRecord.sourceType).toBe(TWILIO_SMS_SOURCE_TYPE);
    expect(callRecord.sourceType).toBe(TWILIO_CALL_SOURCE_TYPE);
    const result = await service.extractFromSourceRecords({ userId: OWNER, sourceRecords: [smsRecord, callRecord], correlationId: CORRELATION });
    expect(result.metadata.smsCount).toBe(1);
    expect(result.metadata.callCount).toBe(1);
  });
});
