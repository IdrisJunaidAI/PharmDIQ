import { describe, expect, it, vi } from "vitest";
import {
  buildTwilioCallsListQuery,
  buildTwilioMessagesListQuery,
  createTwilioRetrievalService,
  TWILIO_API_BASE_URL,
  TWILIO_CALLS_LIST_PATH,
  TWILIO_MESSAGES_LIST_PATH,
  TWILIO_MAX_CALL_RECORDS,
  TWILIO_MAX_PAGE_SIZE,
  TWILIO_PROVIDER_MAX_PAGE_SIZE,
  TwilioMockReadTransport,
  TwilioRetrievalError,
  TwilioRetrievalService,
  TwilioTransportError,
  TwilioTransportTimeoutError,
  validateTwilioNextPageUri,
  type TwilioReadTransport,
} from "@/domains/integrations";
import { twilioSyntheticAccountSid } from "@/lib/integrations/twilio-mock-fixtures";

const context = {
  userId: "user-synthetic-001",
  providerAccountId: "integration-synthetic-001",
  providerAccountSid: twilioSyntheticAccountSid
};

const correlationId = "corr-twilio-retrieval-001";

describe("Phase 5.2 bounded Twilio retrieval", () => {
  it("uses the canonical GET list paths and only verified filters", () => {
    expect(TWILIO_MESSAGES_LIST_PATH).toContain("/2010-04-01/Accounts/{AccountSid}/Messages.json");
    expect(TWILIO_CALLS_LIST_PATH).toContain("/2010-04-01/Accounts/{AccountSid}/Calls.json");
    expect(TWILIO_PROVIDER_MAX_PAGE_SIZE).toBe(1_000);
    expect(buildTwilioMessagesListQuery({ from: "+15550000001", to: "+15550000002", dateSentAfter: "2026-08-01", dateSentBefore: "2026-08-09", pageSize: 25 })).toEqual({ PageSize: "25", To: "+15550000002", From: "+15550000001", DateSentAfter: "2026-08-01", DateSentBefore: "2026-08-09" });
    expect(buildTwilioCallsListQuery({ from: "+15550000001", to: "+15550000002", parentCallSid: "CA00000000000000000000000000000001", status: "completed", startTimeAfter: "2026-08-01", startTimeBefore: "2026-08-09", endTimeAfter: "2026-08-01", endTimeBefore: "2026-08-09", pageSize: 25 })).toMatchObject({ PageSize: "25", Status: "completed", StartTimeAfter: "2026-08-01", EndTimeBefore: "2026-08-09" });
  });

  it("retrieves synthetic SMS and calls with owner context separate from Account SID", async () => {
    const service = createTwilioRetrievalService();
    const sms = await service.retrieveSms({ context, correlationId });
    const calls = await service.retrieveCalls({ context, correlationId });
    expect(sms.count).toBeGreaterThan(0);
    expect(calls.count).toBeGreaterThan(0);
    expect(sms.ownerContext).toEqual({ userId: context.userId, providerAccountId: context.providerAccountId });
    expect(JSON.stringify(sms)).not.toContain(context.providerAccountSid);
    expect(JSON.stringify(calls)).not.toContain(context.providerAccountSid);
    expect(sms.metadata).toMatchObject({ readOnly: true, sourceRecordPersistence: "disabled", aiInvocation: "disabled", externalMutation: "disabled" });
    expect(sms.records.some((record) => record.direction === "outbound")).toBe(true);
    expect(calls.records.some((record) => record.missedCall)).toBe(true);
  });

  it("enforces page, item, and date bounds", async () => {
    const service = createTwilioRetrievalService();
    await expect(service.retrieveSms({ context, correlationId, pageSize: TWILIO_MAX_PAGE_SIZE + 1 })).rejects.toMatchObject({ code: "invalid_retrieval_bound", statusCode: 400 });
    await expect(service.retrieveCalls({ context, correlationId, maxRecords: TWILIO_MAX_CALL_RECORDS + 1 })).rejects.toMatchObject({ code: "invalid_retrieval_bound", statusCode: 400 });
    await expect(service.retrieveSms({ context, correlationId, dateSentAfter: "2026-08-10", dateSentBefore: "2026-08-01" })).rejects.toMatchObject({ code: "invalid_date_filter", statusCode: 400 });
    await expect(service.retrieveCalls({ context, correlationId, startTimeAfter: "08-01-2026" })).rejects.toMatchObject({ code: "invalid_date_filter", statusCode: 400 });
  });

  it("stops at the application item limit and reports truncation", async () => {
    const service = new TwilioRetrievalService({ transport: new TwilioMockReadTransport({ smsPages: [{ items: Array.from({ length: 3 }, (_, i) => ({ sid: `SM${String(i + 1).padStart(32, "0")}`, direction: "inbound", status: "received", from: "+15550000001", to: "+15550000002", body: "bounded", date_created: "2026-08-09T14:00:00.000Z" })) }] }) });
    const result = await service.retrieveSms({ context, correlationId, maxRecords: 2 });
    expect(result.count).toBe(2);
    expect(result.metadata.truncated).toBe(true);
  });

  it("follows only bounded approved pagination references and detects loops", async () => {
    const next = `/2010-04-01/Accounts/${twilioSyntheticAccountSid}/Messages.json?Page=1&PageToken=mock:messages:1`;
    const transport = new TwilioMockReadTransport({ smsPages: [
      { items: [{ sid: "SM00000000000000000000000000000001", direction: "inbound", status: "received", from: "+15550000001", to: "+15550000002", body: "first", date_created: "2026-08-09T14:00:00.000Z" }], nextPageUri: next },
      { items: [{ sid: "SM00000000000000000000000000000002", direction: "outbound-reply", status: "sent", from: "+15550000002", to: "+15550000001", body: "second", date_created: "2026-08-09T14:01:00.000Z" }] }
    ] });
    const result = await new TwilioRetrievalService({ transport }).retrieveSms({ context, correlationId });
    expect(result.count).toBe(2);
    expect(result.metadata.pagesFetched).toBe(2);
    expect(() => validateTwilioNextPageUri({ uri: "https://evil.example/2010-04-01/Accounts/AC00000000000000000000000000000001/Messages.json?PageToken=x", accountSid: twilioSyntheticAccountSid, resource: "Messages" })).toThrow();

    const loopTransport = new TwilioMockReadTransport({ smsPages: [{ items: [{ sid: "SM00000000000000000000000000000003", direction: "inbound", status: "received", from: "+15550000001", to: "+15550000002", body: "loop", date_created: "2026-08-09T14:00:00.000Z" }], nextPageToken: "mock:messages:0" }] });
    await expect(new TwilioRetrievalService({ transport: loopTransport }).retrieveSms({ context, correlationId, maxPages: 3 })).rejects.toMatchObject({ code: "twilio_pagination_loop" });
  });

  it("rejects unsafe pagination resource families and account changes", () => {
    expect(() => validateTwilioNextPageUri({ uri: `${TWILIO_API_BASE_URL}/2010-04-01/Accounts/${twilioSyntheticAccountSid}/Calls.json?PageToken=x`, accountSid: twilioSyntheticAccountSid, resource: "Messages" })).toThrow();
    expect(() => validateTwilioNextPageUri({ uri: `/2010-04-01/Accounts/AC00000000000000000000000000000002/Messages.json?PageToken=x`, accountSid: twilioSyntheticAccountSid, resource: "Messages" })).toThrow();
    expect(() => validateTwilioNextPageUri({ uri: `/2010-04-01/Accounts/${twilioSyntheticAccountSid}/Admin.json?PageToken=x`, accountSid: twilioSyntheticAccountSid, resource: "Messages" })).toThrow();
  });

  it("maps bounded transient failures, honors safe retry delay, and sanitizes errors", async () => {
    let attempts = 0;
    const sleep = vi.fn(async () => undefined);
    const transport: TwilioReadTransport = {
      getMessages: async () => {
        attempts += 1;
        if (attempts === 1) throw new TwilioTransportError({ statusCode: 429, retryAfterMs: 60_000, providerCode: "429" });
        return { statusCode: 200, data: { messages: [] } };
      },
      getCalls: async () => ({ statusCode: 200, data: { calls: [] } })
    };
    const result = await new TwilioRetrievalService({ transport, retry: { sleep } }).retrieveSms({ context, correlationId });
    expect(result.count).toBe(0);
    expect(attempts).toBe(2);
    expect(sleep).toHaveBeenCalledWith(2_000);

    const failing: TwilioReadTransport = {
      getMessages: async () => { throw new TwilioTransportError({ statusCode: 401, providerCode: "secret-shaped-provider-error" }); },
      getCalls: async () => ({ statusCode: 200, data: { calls: [] } })
    };
    await expect(new TwilioRetrievalService({ transport: failing }).retrieveSms({ context, correlationId })).rejects.toMatchObject({ code: "twilio_unauthorized", statusCode: 401 });
    await expect(new TwilioRetrievalService({ transport: failing }).retrieveSms({ context, correlationId })).rejects.not.toMatchObject({ providerCode: expect.anything() });
  });

  it("fails safely for malformed provider data and never enables live retrieval", async () => {
    const malformed = new TwilioMockReadTransport({ smsPages: [{ items: [{ sid: "not-a-message-sid", direction: "inbound", status: "received", date_created: "2026-08-09T14:00:00.000Z" }] }] });
    await expect(new TwilioRetrievalService({ transport: malformed }).retrieveSms({ context, correlationId })).rejects.toBeInstanceOf(TwilioRetrievalError);
    await expect(new TwilioRetrievalService().retrieveSms({ context, correlationId, retrievalMode: "live" })).rejects.toMatchObject({ code: "twilio_live_retrieval_disabled", statusCode: 501 });
    const timeout: TwilioReadTransport = {
      getMessages: async () => { throw new TwilioTransportTimeoutError(); },
      getCalls: async () => ({ statusCode: 200, data: { calls: [] } })
    };
    await expect(new TwilioRetrievalService({ transport: timeout, retry: { maxRetries: 0 } }).retrieveSms({ context, correlationId })).rejects.toMatchObject({ code: "twilio_timeout", statusCode: 504 });
    const oversized: TwilioReadTransport = {
      getMessages: async () => ({ statusCode: 200, data: { messages: [{ sid: "SM00000000000000000000000000000004", body: "x".repeat(1_000_001) }] } }),
      getCalls: async () => ({ statusCode: 200, data: { calls: [] } })
    };
    await expect(new TwilioRetrievalService({ transport: oversized, retry: { maxRetries: 0 } }).retrieveSms({ context, correlationId })).rejects.toMatchObject({ code: "twilio_response_too_large", statusCode: 502 });
  });

  it("does not expose raw provider fields, media, transcript content, or outbound capabilities", async () => {
    const result = await createTwilioRetrievalService().retrieveCalls({ context, correlationId });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("recordingUrl");
    expect(serialized).not.toContain("transcriptText");
    expect(serialized).not.toContain("AuthToken");
    expect(serialized).not.toContain("apiSecret");
    expect(result.metadata.externalMutation).toBe("disabled");
  });
});
