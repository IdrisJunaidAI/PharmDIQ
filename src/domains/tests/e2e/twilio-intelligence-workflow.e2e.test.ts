import { createHmac } from "crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminHealthPage from "@/app/admin/health/page";
import { IntegrationCard } from "@/components/IntegrationCard";
import { createAuditService } from "@/domains/audit";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import { TwilioAdvisoryActionExtractionService } from "@/domains/tasks/twilio-advisory-action-extraction";
import {
  collectReactText,
  createRecordingMockGateway,
  expectNoUnsafeIntegrationLeak
} from "@/domains/tests/integration/integration-test-helpers";
import {
  TWILIO_CALL_SOURCE_TYPE,
  TWILIO_SMS_SOURCE_TYPE,
  normalizeTwilioCall,
  normalizeTwilioSms
} from "@/lib/integrations/twilio-contracts";
import { getTwilioHealth, getTwilioIntegrationStatus } from "@/lib/integrations/twilio-health";
import {
  TwilioMockReadTransport,
  TwilioRetrievalService,
  TwilioTransportError,
  validateTwilioNextPageUri
} from "@/lib/integrations/twilio-retrieval";
import {
  TWILIO_SIGNATURE_HEADER,
  TwilioWebhookConfigurationError,
  TwilioWebhookValidationService,
  type TwilioInboundWebhookRequest
} from "@/lib/integrations/twilio-webhook-validation";
import { integrations } from "@/lib/sample-data";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";
import { TwilioSourceRecordPersistenceService } from "@/lib/source-records/twilio-source-record-service";

const userA = "twilio-e2e-owner-a";
const userB = "twilio-e2e-owner-b";
const correlationId = "corr-twilio-e2e";
const RECEIVED_AT = "2026-09-03T12:00:00.000Z";
const now = () => new Date(RECEIVED_AT);

const ENDPOINT = "https://hooks.pharmdiq.example.com/api/integrations/twilio/webhook";
const AUTH_TOKEN = "synthetic-e2e-auth-token-not-real";
const ACCOUNT_SID = `AC${"e".repeat(32)}`;
const ACTION_MESSAGE_SID = `SM${"1".repeat(32)}`;
const CHATTY_MESSAGE_SID = `SM${"2".repeat(32)}`;
const MISSED_CALL_SID = `CA${"1".repeat(32)}`;
const ANSWERED_CALL_SID = `CA${"2".repeat(32)}`;
const WEBHOOK_MESSAGE_SID = `SM${"9".repeat(32)}`;

const providerMessages = [
  {
    sid: ACTION_MESSAGE_SID,
    direction: "inbound",
    status: "received",
    from: "+15550000001",
    to: "+15550000002",
    body: "Please confirm the CAPA response by 2026-09-10.",
    date_created: "2026-09-03T11:00:00.000Z",
    date_sent: "2026-09-03T11:00:00.000Z",
    num_segments: 1,
    num_media: 0
  },
  {
    sid: CHATTY_MESSAGE_SID,
    direction: "inbound",
    status: "received",
    from: "+15550000003",
    to: "+15550000002",
    body: "Thanks, good to see you yesterday.",
    date_created: "2026-09-03T11:05:00.000Z",
    num_segments: 1,
    num_media: 0
  }
];

const providerCalls = [
  {
    sid: MISSED_CALL_SID,
    direction: "inbound",
    status: "no-answer",
    from: "+15550000001",
    to: "+15550000002",
    start_time: "2026-09-03T11:10:00.000Z",
    end_time: "2026-09-03T11:10:20.000Z",
    duration: "0",
    callbackIndicator: true
  },
  {
    sid: ANSWERED_CALL_SID,
    direction: "inbound",
    status: "completed",
    from: "+15550000003",
    to: "+15550000002",
    start_time: "2026-09-03T11:20:00.000Z",
    end_time: "2026-09-03T11:32:00.000Z",
    duration: "720"
  }
];

const webhookParameters: Record<string, string> = {
  MessageSid: WEBHOOK_MESSAGE_SID,
  AccountSid: ACCOUNT_SID,
  From: "+15550000004",
  To: "+15550000002",
  Body: "Please approve the shipment release today."
};

/** Maps a snake_case provider fixture into the camelCase provider-input shape the contracts accept. */
function toMessageProviderInput(message: (typeof providerMessages)[number]) {
  return { ...message, dateCreated: message.date_created, dateSent: message.date_sent, numSegments: message.num_segments, numMedia: message.num_media };
}

function toCallProviderInput(call: (typeof providerCalls)[number]) {
  return { ...call, startTime: call.start_time, endTime: call.end_time };
}

function expectedFormSignature(url: string, parameters: Record<string, string>) {
  const data = Object.keys(parameters)
    .sort()
    .reduce((accumulator, key) => accumulator + key + parameters[key], url);
  return createHmac("sha1", AUTH_TOKEN).update(Buffer.from(data, "utf-8")).digest("base64");
}

function webhookRequest(overrides: Partial<TwilioInboundWebhookRequest> = {}, parameters = webhookParameters): TwilioInboundWebhookRequest {
  return {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", [TWILIO_SIGNATURE_HEADER]: expectedFormSignature(ENDPOINT, parameters) },
    formParameters: parameters,
    receivedAt: RECEIVED_AT,
    correlationId,
    ...overrides
  };
}

function webhookService(auditService?: ReturnType<typeof createAuditService>, metrics?: InMemoryMetricsRecorder) {
  return new TwilioWebhookValidationService({
    endpointUrl: ENDPOINT,
    authTokenProvider: () => AUTH_TOKEN,
    expectedAccountSid: ACCOUNT_SID,
    now,
    auditService,
    metrics
  });
}

async function runMockTwilioFlow() {
  const auditService = createAuditService();
  const metrics = new InMemoryMetricsRecorder();
  const repository = new InMemorySourceRecordRepository();

  const retrieval = new TwilioRetrievalService({
    transport: new TwilioMockReadTransport({ smsPages: [{ items: providerMessages }], callPages: [{ items: providerCalls }] }),
    retry: { sleep: async () => undefined }
  });
  const context = { userId: userA, providerAccountId: "pharmdiq-twilio-integration-1", providerAccountSid: ACCOUNT_SID };
  const smsResult = await retrieval.retrieveSms({ context, correlationId });
  const callResult = await retrieval.retrieveCalls({ context, correlationId });

  const persistence = new TwilioSourceRecordPersistenceService(repository, { auditService, metrics });
  const smsPersistence = await persistence.persistSmsBatch({ userId: userA, evidence: smsResult.records, correlationId });
  const callPersistence = await persistence.persistCallBatch({ userId: userA, evidence: callResult.records, correlationId });
  const repeatedSms = await persistence.persistSmsBatch({ userId: userA, evidence: smsResult.records, correlationId: `${correlationId}-repeat` });

  const validation = webhookService(auditService, metrics).validate(webhookRequest());
  const webhookPersistence = await persistence.persistWebhookEvent({ userId: userA, validation, correlationId });

  const { gateway, requests } = createRecordingMockGateway(now);
  const stored = await repository.listSourceRecords({ userId: userA });
  const extraction = await new TwilioAdvisoryActionExtractionService({ repository, aiGateway: gateway, auditService, metrics, now }).extractFromSourceRecords({
    userId: userA,
    sourceRecords: stored,
    correlationId
  });

  return { auditService, metrics, repository, smsResult, callResult, smsPersistence, callPersistence, repeatedSms, validation, webhookPersistence, extraction, requests, stored };
}

describe("Phase 5.7 Twilio mock end-to-end workflow", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("verifies the complete bounded Twilio path through advisory candidates and readiness UI", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const flow = await runMockTwilioFlow();
    const auditEvents = flow.auditService.listEvents();
    const metrics = flow.metrics.list();
    const health = getTwilioHealth({});
    const status = getTwilioIntegrationStatus({});
    const cardText = collectReactText(IntegrationCard({ integration: integrations.find((item) => item.id === "twilio")! })).join(" ");
    const healthText = collectReactText(AdminHealthPage()).join(" ");

    expect(flow.smsResult.count).toBe(2);
    expect(flow.callResult.count).toBe(2);
    expect(flow.smsResult.retrievalMode).toBe("mock");
    expect(flow.smsResult.metadata.sourceRecordPersistence).toBe("disabled");
    expect(JSON.stringify(flow.smsResult.ownerContext)).not.toContain(ACCOUNT_SID);

    expect(flow.smsPersistence.stored).toBe(2);
    expect(flow.callPersistence.stored).toBe(2);
    expect(flow.repeatedSms.duplicates).toBe(2);
    expect(flow.repeatedSms.stored).toBe(0);

    expect(flow.validation.outcome).toBe("accepted");
    expect(flow.validation.authenticity).toBe("verified");
    expect(flow.webhookPersistence.status).toBe("Stored");

    const bySourceType = flow.stored.reduce<Record<string, number>>((accumulator, record) => {
      accumulator[record.sourceType] = (accumulator[record.sourceType] ?? 0) + 1;
      return accumulator;
    }, {});
    expect(bySourceType[TWILIO_SMS_SOURCE_TYPE]).toBe(3);
    expect(bySourceType[TWILIO_CALL_SOURCE_TYPE]).toBe(2);

    const smsCandidate = flow.extraction.candidates.find((candidate) => candidate.signalType === "sms_action_language" && candidate.dueDate === "2026-09-10");
    const callbackCandidate = flow.extraction.candidates.find((candidate) => candidate.signalType === "missed_call_callback");
    expect(smsCandidate).toBeDefined();
    expect(callbackCandidate).toBeDefined();
    expect(smsCandidate?.dueDateEvidence).toBe("explicit");
    expect(callbackCandidate?.extractionReason).toContain("No call content was available or used.");
    expect(flow.extraction.candidates.every((candidate) => candidate.evidenceReferences.length > 0 && candidate.explainabilityMetadata)).toBe(true);
    expect(flow.extraction.metadata.persistence).toBe("not_persisted");
    expect(flow.extraction.metadata.outboundMessaging).toBe("disabled");
    expect(new Set(flow.extraction.candidates.map((candidate) => candidate.candidateIdentity)).size).toBe(flow.extraction.candidates.length);
    expect(flow.requests).toHaveLength(1);
    expect(flow.requests[0]?.metadata).toEqual(expect.objectContaining({ provider: "mock" }));

    expect(auditEvents.some((event) => event.action === "twilio_source_record_persistence_stored")).toBe(true);
    expect(auditEvents.some((event) => event.action === "twilio_source_record_persistence_duplicate")).toBe(true);
    expect(auditEvents.some((event) => event.action === "twilio_webhook_validation_accepted")).toBe(true);
    expect(auditEvents.some((event) => event.action === "Twilio advisory action candidate extracted")).toBe(true);
    expect(auditEvents.some((event) => event.eventType === "HumanReviewRequired")).toBe(true);
    expect(metrics.some((point) => point.name === "twilio_webhook_validation_count")).toBe(true);
    expect(metrics.some((point) => point.name === "twilio_source_record_persistence_count")).toBe(true);
    expect(metrics.some((point) => point.name === "twilio_advisory_extraction_count")).toBe(true);
    expect(metrics.every((point) => Object.keys(point.labels).every((key) => !/token|secret|tenant|user|email|payload|prompt|content|host|account|url/i.test(key)))).toBe(true);

    const observed = JSON.stringify({ auditEvents, metrics });
    for (const secret of [AUTH_TOKEN, ACCOUNT_SID, "+15550000001", "+15550000002", "Please confirm the CAPA response", "Please approve the shipment release", expectedFormSignature(ENDPOINT, webhookParameters), ENDPOINT]) {
      expect(observed).not.toContain(secret);
    }
    expect(fetchSpy).not.toHaveBeenCalled();

    expect(health.twilioIntegration.status).toBe("mock_ready");
    expect(health.twilioWebhookIngress.status).toBe("production_blocked");
    expect(health.twilioProductionReadiness.status).toBe("production_blocked");
    expect(health.twilioSourceRecordPersistence.status).toBe("migration_dependency");
    expect(status.permissions.writePermissions).toBe("none");
    expect(status.automaticTaskCreation).toBe(false);
    expect(status.externalMutation).toBe(false);
    expect(cardText).toContain("Signed webhook validation");
    expect(cardText).toContain("No live Twilio credential");
    expect(healthText).toContain("Twilio Production Readiness");
    expectNoUnsafeIntegrationLeak({ auditEvents, metrics, status });

    for (const candidate of flow.extraction.candidates) {
      expect((candidate as { id?: string; taskId?: string }).id).toBeUndefined();
      expect((candidate as { id?: string; taskId?: string }).taskId).toBeUndefined();
    }
  });

  it("isolates identical provider identities across owners and rejects cross-owner access", async () => {
    const flow = await runMockTwilioFlow();
    const persistence = new TwilioSourceRecordPersistenceService(flow.repository);
    const mine = flow.stored.find((record) => record.externalId === ACTION_MESSAGE_SID)!;
    const theirs = await persistence.persistSms({ userId: userB, evidence: normalizeTwilioSms(toMessageProviderInput(providerMessages[0])), correlationId: "corr-twilio-owner-b" });

    expect(theirs.status).toBe("Stored");
    expect(theirs.sourceRecord?.externalId).toBe(mine.externalId);
    expect(theirs.sourceRecord?.id).not.toBe(mine.id);
    await expect(flow.repository.getSourceRecord({ userId: userB, recordId: mine.id })).resolves.toBeNull();
    await expect(
      new TwilioAdvisoryActionExtractionService({ repository: flow.repository, now }).extractFromRepository({
        userId: userB,
        sourceRecordIds: [mine.id],
        correlationId: "corr-twilio-cross-user"
      })
    ).rejects.toMatchObject({ code: "source_record_not_found" });
  });

  it("rejects every negative webhook path without creating evidence", async () => {
    const repository = new InMemorySourceRecordRepository();
    const persistence = new TwilioSourceRecordPersistenceService(repository);
    const service = webhookService();

    const cases: Array<{ label: string; request: TwilioInboundWebhookRequest; code: string }> = [
      { label: "wrong method", request: webhookRequest({ method: "GET" }), code: "method_not_allowed" },
      {
        label: "missing signature",
        request: webhookRequest({ headers: { "content-type": "application/x-www-form-urlencoded" } }),
        code: "signature_missing"
      },
      {
        label: "malformed signature",
        request: webhookRequest({ headers: { "content-type": "application/x-www-form-urlencoded", [TWILIO_SIGNATURE_HEADER]: "%%%" } }),
        code: "signature_malformed"
      },
      {
        label: "forged signature",
        request: webhookRequest({ headers: { "content-type": "application/x-www-form-urlencoded", [TWILIO_SIGNATURE_HEADER]: "AAAAAAAAAAAAAAAAAAAAAAAAAAA=" } }),
        code: "signature_invalid"
      },
      {
        label: "attacker host in the signed URL",
        request: webhookRequest({
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            host: "attacker.example.com",
            "x-forwarded-host": "attacker.example.com",
            [TWILIO_SIGNATURE_HEADER]: expectedFormSignature("https://attacker.example.com/api/integrations/twilio/webhook", webhookParameters)
          }
        }),
        code: "signature_invalid"
      },
      {
        label: "unsupported content type",
        request: webhookRequest({ headers: { "content-type": "text/xml", [TWILIO_SIGNATURE_HEADER]: expectedFormSignature(ENDPOINT, webhookParameters) } }),
        code: "content_type_unsupported"
      },
      { label: "stale event", request: webhookRequest({ receivedAt: "2026-09-03T10:00:00.000Z" }), code: "event_stale" }
    ];

    for (const testCase of cases) {
      const result = service.validate(testCase.request);
      expect(result.outcome, testCase.label).toBe("rejected");
      expect(result.rejectionCode, testCase.label).toBe(testCase.code);
      const stored = await persistence.persistWebhookEvent({ userId: userA, validation: result, correlationId });
      expect(stored.status, testCase.label).toBe("Skipped");
    }

    const foreignAccount = { ...webhookParameters, AccountSid: `AC${"f".repeat(32)}` };
    const foreign = service.validate(webhookRequest({}, foreignAccount));
    expect(foreign.rejectionCode).toBe("account_not_recognized");

    const noIdentity = { AccountSid: ACCOUNT_SID, Body: "no sid" };
    expect(service.validate(webhookRequest({}, noIdentity)).rejectionCode).toBe("event_unsupported");

    expect(await repository.listSourceRecords({ userId: userA })).toHaveLength(0);
  });

  it("rejects a replayed authentic event while accepting a distinct later event", () => {
    const service = webhookService();
    const first = service.validate(webhookRequest());
    expect(first.outcome).toBe("accepted");
    expect(service.validate(webhookRequest({ correlationId: "corr-replay" })).rejectionCode).toBe("event_replayed");

    const distinct = { ...webhookParameters, MessageSid: `SM${"8".repeat(32)}`, Body: "Please review the second request." };
    expect(service.validate(webhookRequest({}, distinct)).outcome).toBe("accepted");
  });

  it("refuses to run without a configured endpoint or auth token", () => {
    expect(() => webhookService().validate(webhookRequest({ headers: { "content-type": "application/x-www-form-urlencoded", [TWILIO_SIGNATURE_HEADER]: expectedFormSignature(ENDPOINT, webhookParameters) } }))).not.toThrow();
    expect(
      () =>
        new TwilioWebhookValidationService({ endpointUrl: "http://hooks.pharmdiq.example.com/hook", authTokenProvider: () => AUTH_TOKEN, now })
    ).toThrow(TwilioWebhookConfigurationError);
    expect(() =>
      new TwilioWebhookValidationService({ endpointUrl: ENDPOINT, authTokenProvider: () => undefined, now }).validate(webhookRequest())
    ).toThrow(TwilioWebhookConfigurationError);
  });

  it("covers retrieval negative paths, pagination safety, and status normalization", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const context = { userId: userA, providerAccountId: "pharmdiq-twilio-integration-1", providerAccountSid: ACCOUNT_SID };

    const empty = await new TwilioRetrievalService({ transport: new TwilioMockReadTransport({ smsPages: [{ items: [] }] }) }).retrieveSms({ context, correlationId: "corr-empty" });
    expect(empty.count).toBe(0);

    await expect(
      new TwilioRetrievalService({ transport: new TwilioMockReadTransport({ smsPages: [{ items: [], error: new TwilioTransportError({ statusCode: 401 }) }] }) }).retrieveSms({ context, correlationId: "corr-401" })
    ).rejects.toMatchObject({ code: "twilio_unauthorized", statusCode: 401 });

    await expect(
      new TwilioRetrievalService({
        transport: new TwilioMockReadTransport({ smsPages: [{ items: [], error: new TwilioTransportError({ statusCode: 429 }) }] }),
        retry: { sleep: async () => undefined }
      }).retrieveSms({ context, correlationId: "corr-429" })
    ).rejects.toMatchObject({ code: "twilio_rate_limited", retryable: true });

    await expect(new TwilioRetrievalService().retrieveSms({ context, retrievalMode: "live", correlationId: "corr-live" })).rejects.toMatchObject({
      code: "twilio_live_retrieval_disabled",
      statusCode: 501
    });

    await expect(new TwilioRetrievalService().retrieveSms({ context, dateSentAfter: "2026-09-10", dateSentBefore: "2026-09-01", correlationId: "corr-dates" })).rejects.toMatchObject({
      code: "invalid_date_filter"
    });

    await expect(new TwilioRetrievalService().retrieveSms({ context: { ...context, providerAccountSid: "not-an-account" }, correlationId: "corr-account" })).rejects.toMatchObject({
      code: "invalid_provider_account"
    });

    for (const uri of [
      "https://attacker.example.com/2010-04-01/Accounts/AC/Messages.json",
      `http://api.twilio.com/2010-04-01/Accounts/${ACCOUNT_SID}/Messages.json`,
      `https://api.twilio.com/2010-04-01/Accounts/${ACCOUNT_SID}/Recordings.json`
    ]) {
      expect(() => validateTwilioNextPageUri({ uri, accountSid: ACCOUNT_SID, resource: "Messages" })).toThrow();
    }
    expect(validateTwilioNextPageUri({ uri: `https://api.twilio.com/2010-04-01/Accounts/${ACCOUNT_SID}/Messages.json?PageToken=abc`, accountSid: ACCOUNT_SID, resource: "Messages" })).toContain("PageToken=abc");

    expect(normalizeTwilioCall({ ...toCallProviderInput(providerCalls[0]), status: "busy" }).missedCall).toBe(true);
    expect(normalizeTwilioCall({ ...toCallProviderInput(providerCalls[0]), direction: "outbound-api", status: "busy" }).missedCall).toBe(false);
    expect(normalizeTwilioSms({ ...toMessageProviderInput(providerMessages[0]), status: "not-a-real-status" }).status).toBe("unknown");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("covers empty evidence, malformed AI output, gateway failure, and no live calls", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const flow = await runMockTwilioFlow();
    const smsRecordId = flow.stored.find((record) => record.externalId === ACTION_MESSAGE_SID)!.id;

    const emptyRepository = new InMemorySourceRecordRepository();
    const emptyExtraction = await new TwilioAdvisoryActionExtractionService({ repository: emptyRepository, now }).extractFromRepository({ userId: userA, correlationId: "corr-empty-evidence" });
    expect(emptyExtraction.candidates).toHaveLength(0);
    expect(emptyExtraction.metadata.sourceRecordCount).toBe(0);

    const invalidGateway = {
      generateStructuredOutput: vi.fn().mockResolvedValue({
        provider: "mock",
        modelProfile: "mock",
        modelName: "mock",
        rawOutputAvailable: false,
        validationStatus: "not_required",
        output: {},
        requestId: "request",
        correlationId: "corr-invalid-ai",
        useCase: "twilio_advisory_action_extraction",
        createdAt: now().toISOString()
      }),
      generateSummary: vi.fn(),
      classifyContent: vi.fn()
    } as never;
    await expect(
      new TwilioAdvisoryActionExtractionService({ repository: flow.repository, aiGateway: invalidGateway, now }).extractFromRepository({ userId: userA, sourceRecordIds: [smsRecordId], correlationId: "corr-invalid-ai" })
    ).rejects.toMatchObject({ code: "invalid_ai_output" });

    const failingGateway = {
      generateStructuredOutput: vi.fn().mockRejectedValue(new Error("provider failure with api_key=unsafe")),
      generateSummary: vi.fn(),
      classifyContent: vi.fn()
    } as never;
    await expect(
      new TwilioAdvisoryActionExtractionService({ repository: flow.repository, aiGateway: failingGateway, now }).extractFromRepository({ userId: userA, sourceRecordIds: [smsRecordId], correlationId: "corr-ai-failure" })
    ).rejects.toMatchObject({ code: "ai_gateway_failed" });

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
