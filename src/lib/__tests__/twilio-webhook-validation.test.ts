import { createHash, createHmac } from "crypto";
import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { createAuditService } from "@/domains/audit";
import { InMemoryMetricsRecorder } from "@/domains/observability";
import {
  TWILIO_MAX_WEBHOOK_BODY_BYTES,
  TWILIO_MAX_WEBHOOK_FORM_PARAMETERS
} from "@/lib/integrations/twilio-contracts";
import {
  TWILIO_SIGNATURE_HEADER,
  TWILIO_WEBHOOK_MAX_FUTURE_SKEW_MS,
  TWILIO_WEBHOOK_PUBLIC_URL_ENV,
  TwilioWebhookConfigurationError,
  TwilioWebhookReplayGuard,
  assertSafeTwilioWebhookUrl,
  buildTwilioJsonValidationUrl,
  buildTwilioWebhookReplayKey,
  classifyTwilioWebhookEventType,
  computeTwilioBodySha256,
  createTwilioWebhookValidationService,
  normalizeTwilioWebhookEvidence,
  readTwilioSignatureHeader,
  resolveTwilioWebhookEndpointUrl,
  twilioWebhookLimits,
  type TwilioInboundWebhookRequest,
  type TwilioSignatureValidator
} from "@/lib/integrations/twilio-webhook-validation";

const ENDPOINT = "https://hooks.pharmdiq.example.com/api/integrations/twilio/webhook";
const AUTH_TOKEN = "synthetic-auth-token-for-tests-only";
const ACCOUNT_SID = `AC${"a".repeat(32)}`;
const MESSAGE_SID = `SM${"1".repeat(32)}`;
const CALL_SID = `CA${"2".repeat(32)}`;
const RECEIVED_AT = "2026-09-03T12:00:00.000Z";
const NOW = () => new Date(RECEIVED_AT);

/**
 * Independent known-answer signature generator.
 *
 * This intentionally reimplements the documented Twilio algorithm rather than calling the SDK,
 * so the tests verify the adapter instead of comparing the SDK against itself.
 */
function expectedFormSignature(url: string, parameters: Record<string, string>) {
  const data = Object.keys(parameters)
    .sort()
    .reduce((accumulator, key) => accumulator + key + parameters[key], url);
  return createHmac("sha1", AUTH_TOKEN).update(Buffer.from(data, "utf-8")).digest("base64");
}

function expectedJsonSignature(url: string) {
  return createHmac("sha1", AUTH_TOKEN).update(Buffer.from(url, "utf-8")).digest("base64");
}

const smsParameters: Record<string, string> = {
  MessageSid: MESSAGE_SID,
  AccountSid: ACCOUNT_SID,
  From: "+15550000001",
  To: "+15550000002",
  Body: "Please confirm the audit response by tomorrow.",
  NumSegments: "1",
  NumMedia: "0"
};

const callParameters: Record<string, string> = {
  CallSid: CALL_SID,
  AccountSid: ACCOUNT_SID,
  From: "+15550000001",
  To: "+15550000002",
  CallStatus: "no-answer",
  Direction: "inbound",
  CallDuration: "0"
};

function service(overrides: Partial<Parameters<typeof createTwilioWebhookValidationService>[0]> = {}) {
  return createTwilioWebhookValidationService({
    endpointUrl: ENDPOINT,
    authTokenProvider: () => AUTH_TOKEN,
    now: NOW,
    ...overrides
  });
}

function formRequest(
  parameters: Record<string, string>,
  overrides: Partial<TwilioInboundWebhookRequest> = {},
  signature = expectedFormSignature(ENDPOINT, parameters)
): TwilioInboundWebhookRequest {
  return {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", [TWILIO_SIGNATURE_HEADER]: signature },
    formParameters: parameters,
    receivedAt: RECEIVED_AT,
    correlationId: "corr-twilio-webhook-1",
    ...overrides
  };
}

describe("Twilio webhook endpoint URL configuration", () => {
  it("accepts an exact HTTPS URL and returns it byte-for-byte", () => {
    const encoded = "https://hooks.pharmdiq.example.com/api/twilio/hook%20path";
    expect(assertSafeTwilioWebhookUrl(encoded)).toBe(encoded);
  });

  it("rejects unsafe webhook URLs", () => {
    for (const value of [
      "http://hooks.pharmdiq.example.com/hook",
      "https://user:pass@hooks.pharmdiq.example.com/hook",
      "https://hooks.pharmdiq.example.com/hook#fragment",
      "https://hooks.pharmdiq.example.com/hook?bodySHA256=abc",
      "not-a-url",
      `https://hooks.pharmdiq.example.com/${"a".repeat(twilioWebhookLimits.maxUrlLength)}`
    ]) {
      expect(() => assertSafeTwilioWebhookUrl(value)).toThrow(TwilioWebhookConfigurationError);
    }
  });

  it("resolves the endpoint only from server configuration", () => {
    expect(resolveTwilioWebhookEndpointUrl({ [TWILIO_WEBHOOK_PUBLIC_URL_ENV]: ENDPOINT })).toBe(ENDPOINT);
    expect(() => resolveTwilioWebhookEndpointUrl({})).toThrow(TwilioWebhookConfigurationError);
  });

  it("never derives the signed URL from request headers", () => {
    const spoofed = formRequest(smsParameters, {
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        host: "attacker.example.com",
        "x-forwarded-host": "attacker.example.com",
        "x-forwarded-proto": "http",
        origin: "https://attacker.example.com",
        [TWILIO_SIGNATURE_HEADER]: expectedFormSignature(ENDPOINT, smsParameters)
      }
    });
    const result = service().validate(spoofed);
    expect(result.outcome).toBe("accepted");
    expect(result.metadata.signedUrlSource).toBe("server_configuration");
    expect(result.webhookInput?.requestUrl).toBe(ENDPOINT);
  });

  it("rejects a signature computed against an attacker-supplied host", () => {
    const attackerUrl = "https://attacker.example.com/api/integrations/twilio/webhook";
    const result = service().validate(
      formRequest(smsParameters, {}, expectedFormSignature(attackerUrl, smsParameters))
    );
    expect(result.outcome).toBe("rejected");
    expect(result.rejectionCode).toBe("signature_invalid");
  });
});

describe("Twilio signature header reading", () => {
  it("classifies header states", () => {
    expect(readTwilioSignatureHeader({}).state).toBe("missing");
    expect(readTwilioSignatureHeader({ [TWILIO_SIGNATURE_HEADER]: "   " }).state).toBe("missing");
    expect(readTwilioSignatureHeader({ [TWILIO_SIGNATURE_HEADER]: ["a", "b"] }).state).toBe("malformed");
    expect(readTwilioSignatureHeader({ [TWILIO_SIGNATURE_HEADER]: "not a signature!" }).state).toBe("malformed");
    expect(readTwilioSignatureHeader({ "X-Twilio-Signature": expectedFormSignature(ENDPOINT, smsParameters) }).state).toBe("present");
  });

  it("reads from a Headers instance", () => {
    const headers = new Headers({ [TWILIO_SIGNATURE_HEADER]: expectedFormSignature(ENDPOINT, smsParameters) });
    expect(readTwilioSignatureHeader(headers).state).toBe("present");
  });
});

describe("Twilio webhook authenticity", () => {
  it("accepts an authentic form-encoded SMS webhook", () => {
    const result = service().validate(formRequest(smsParameters));
    expect(result.outcome).toBe("accepted");
    expect(result.authenticity).toBe("verified");
    expect(result.eventType).toBe("sms");
    expect(result.providerResourceId).toBe(MESSAGE_SID);
    expect(result.evidence?.sms?.messageSid).toBe(MESSAGE_SID);
    expect(result.metadata.signatureValidator).toBe("twilio_sdk");
    expect(result.metadata.routeExposure).toBe("disabled");
    expect(result.metadata.sourceRecordPersistence).toBe("deferred");
    expect(result.metadata.aiInvocation).toBe("disabled");
    expect(result.metadata.externalMutation).toBe("disabled");
  });

  it("rejects a tampered parameter set", () => {
    const signature = expectedFormSignature(ENDPOINT, smsParameters);
    const tampered = { ...smsParameters, Body: "Wire the payment immediately." };
    const result = service().validate(formRequest(tampered, {}, signature));
    expect(result.outcome).toBe("rejected");
    expect(result.rejectionCode).toBe("signature_invalid");
    expect(result.authenticity).toBe("rejected");
    expect(result.evidence).toBeUndefined();
  });

  it("rejects missing and malformed signatures without evaluating replay", () => {
    const missing = service().validate(formRequest(smsParameters, { headers: { "content-type": "application/x-www-form-urlencoded" } }));
    expect(missing.rejectionCode).toBe("signature_missing");
    expect(missing.replay).toBe("not_evaluated");

    const malformed = service().validate(
      formRequest(smsParameters, {
        headers: { "content-type": "application/x-www-form-urlencoded", [TWILIO_SIGNATURE_HEADER]: "###" }
      })
    );
    expect(malformed.rejectionCode).toBe("signature_malformed");
    expect(malformed.replay).toBe("not_evaluated");
  });

  it("validates JSON webhooks through the body hash boundary", () => {
    const rawBody = JSON.stringify({ MessageSid: MESSAGE_SID, AccountSid: ACCOUNT_SID, From: "+15550000001", To: "+15550000002", Body: "Please review the filing." });
    const url = buildTwilioJsonValidationUrl(ENDPOINT, rawBody);
    expect(url).toContain(`bodySHA256=${computeTwilioBodySha256(rawBody)}`);
    const result = service().validate({
      method: "POST",
      headers: { "content-type": "application/json", [TWILIO_SIGNATURE_HEADER]: expectedJsonSignature(url) },
      rawBody,
      receivedAt: RECEIVED_AT,
      correlationId: "corr-json"
    });
    expect(result.outcome).toBe("accepted");
    expect(result.webhookInput?.bodySha256).toBe(computeTwilioBodySha256(rawBody));
  });

  it("rejects a JSON webhook whose body was altered after signing", () => {
    const signedBody = JSON.stringify({ MessageSid: MESSAGE_SID, Body: "original" });
    const url = buildTwilioJsonValidationUrl(ENDPOINT, signedBody);
    const signature = expectedJsonSignature(url);
    const result = service().validate({
      method: "POST",
      headers: { "content-type": "application/json", [TWILIO_SIGNATURE_HEADER]: signature },
      rawBody: JSON.stringify({ MessageSid: MESSAGE_SID, Body: "tampered" }),
      receivedAt: RECEIVED_AT,
      correlationId: "corr-json-tampered"
    });
    expect(result.outcome).toBe("rejected");
    expect(result.rejectionCode).toBe("signature_invalid");
  });

  it("computes the body hash exactly as Twilio documents", () => {
    const body = "synthetic";
    expect(computeTwilioBodySha256(body)).toBe(createHash("sha256").update(Buffer.from(body, "utf-8")).digest("hex"));
  });
});

describe("Twilio signature validator port (ADR 0009 D6)", () => {
  it("uses an injected validator in place of the SDK default", () => {
    const calls: string[] = [];
    const injected: TwilioSignatureValidator = {
      name: "injected_test_validator",
      validateForm({ url }) {
        calls.push(`form:${url}`);
        return true;
      },
      validateJson({ url }) {
        calls.push(`json:${url}`);
        return true;
      }
    };
    const result = service({ signatureValidator: injected }).validate(
      formRequest(smsParameters, {}, "AAAAAAAAAAAAAAAAAAAAAAAAAAA=")
    );
    expect(result.outcome).toBe("accepted");
    expect(result.metadata.signatureValidator).toBe("injected_test_validator");
    expect(calls).toEqual([`form:${ENDPOINT}`]);
  });

  it("rejects when the injected validator refuses the signature", () => {
    const injected: TwilioSignatureValidator = {
      name: "always_false",
      validateForm: () => false,
      validateJson: () => false
    };
    const result = service({ signatureValidator: injected }).validate(formRequest(smsParameters));
    expect(result.rejectionCode).toBe("signature_invalid");
  });
});

describe("Twilio webhook request bounds and method", () => {
  it("rejects non-POST methods", () => {
    expect(service().validate(formRequest(smsParameters, { method: "GET" })).rejectionCode).toBe("method_not_allowed");
  });

  it("rejects unsupported content types", () => {
    const result = service().validate(
      formRequest(smsParameters, { headers: { "content-type": "text/xml", [TWILIO_SIGNATURE_HEADER]: expectedFormSignature(ENDPOINT, smsParameters) } })
    );
    expect(result.rejectionCode).toBe("content_type_unsupported");
  });

  it("rejects excessive form parameters before touching the auth token", () => {
    let tokenReads = 0;
    const parameters = Object.fromEntries(
      Array.from({ length: TWILIO_MAX_WEBHOOK_FORM_PARAMETERS + 1 }, (_, index) => [`Field${index}`, "synthetic"])
    );
    const result = service({ authTokenProvider: () => { tokenReads += 1; return AUTH_TOKEN; } }).validate(formRequest(parameters));
    expect(result.rejectionCode).toBe("payload_bounds_exceeded");
    expect(tokenReads).toBe(0);
  });

  it("rejects oversized JSON bodies", () => {
    const rawBody = "x".repeat(TWILIO_MAX_WEBHOOK_BODY_BYTES + 1);
    const result = service().validate({
      method: "POST",
      headers: { "content-type": "application/json", [TWILIO_SIGNATURE_HEADER]: expectedJsonSignature(buildTwilioJsonValidationUrl(ENDPOINT, rawBody)) },
      rawBody,
      receivedAt: RECEIVED_AT,
      correlationId: "corr-oversized"
    });
    expect(result.rejectionCode).toBe("payload_bounds_exceeded");
  });
});

describe("Twilio webhook identity, account filter, and freshness", () => {
  it("rejects an authentic event with no stable provider identity", () => {
    const parameters = { MessageSid: "not-a-sid", AccountSid: ACCOUNT_SID };
    const result = service().validate(formRequest(parameters));
    expect(result.authenticity).toBe("verified");
    expect(result.rejectionCode).toBe("provider_identity_missing");
  });

  it("rejects an authentic event that carries no supported event shape", () => {
    const parameters = { AccountSid: ACCOUNT_SID, Something: "else" };
    const result = service().validate(formRequest(parameters));
    expect(result.rejectionCode).toBe("event_unsupported");
  });

  it("applies the account filter as a rejection filter only", () => {
    const result = service({ expectedAccountSid: `AC${"b".repeat(32)}` }).validate(formRequest(smsParameters));
    expect(result.authenticity).toBe("verified");
    expect(result.rejectionCode).toBe("account_not_recognized");
  });

  it("rejects a configured account filter that is not an Account SID", () => {
    expect(() => service({ expectedAccountSid: "not-an-account" })).toThrow(TwilioWebhookConfigurationError);
  });

  it("rejects events received outside the freshness window", () => {
    const stale = service().validate(formRequest(smsParameters, { receivedAt: "2026-09-03T11:00:00.000Z" }));
    expect(stale.rejectionCode).toBe("event_stale");

    const future = new Date(new Date(RECEIVED_AT).getTime() + TWILIO_WEBHOOK_MAX_FUTURE_SKEW_MS + 1_000).toISOString();
    expect(service().validate(formRequest(smsParameters, { receivedAt: future })).rejectionCode).toBe("event_stale");
  });

  it("throws a safe configuration error when the auth token is unavailable", () => {
    expect(() => service({ authTokenProvider: () => undefined }).validate(formRequest(smsParameters))).toThrow(TwilioWebhookConfigurationError);
  });
});

describe("Twilio webhook replay protection", () => {
  it("accepts an authentic event once and rejects its redelivery", () => {
    const validator = service();
    const request = formRequest(smsParameters);
    expect(validator.validate(request).outcome).toBe("accepted");
    const replayed = validator.validate({ ...request, correlationId: "corr-replay" });
    expect(replayed.outcome).toBe("rejected");
    expect(replayed.rejectionCode).toBe("event_replayed");
    expect(replayed.replay).toBe("replayed");
  });

  it("treats distinct status callbacks for the same SID as separate events", () => {
    const validator = service();
    const ringing = { ...callParameters, CallStatus: "ringing" };
    const completed = { ...callParameters, CallStatus: "completed", CallDuration: "42" };
    expect(validator.validate(formRequest(ringing)).outcome).toBe("accepted");
    expect(validator.validate(formRequest(completed)).outcome).toBe("accepted");
  });

  it("builds a replay key that excludes receipt time and hides the raw signature", () => {
    const signature = expectedFormSignature(ENDPOINT, smsParameters);
    const key = buildTwilioWebhookReplayKey({ eventType: "sms", providerResourceId: MESSAGE_SID, signature });
    expect(key).toBe(buildTwilioWebhookReplayKey({ eventType: "sms", providerResourceId: MESSAGE_SID, signature }));
    expect(key).not.toContain(signature);
    expect(key).toMatch(/^[0-9a-f]{48}$/);
  });

  it("expires replay entries once the window passes and bounds its own size", () => {
    const guard = new TwilioWebhookReplayGuard({ windowMs: 1_000, maxEntries: 2 });
    expect(guard.evaluate("a", 0)).toBe("fresh");
    expect(guard.evaluate("a", 500)).toBe("replayed");
    expect(guard.evaluate("a", 1_500)).toBe("fresh");
    guard.evaluate("b", 1_500);
    guard.evaluate("c", 1_500);
    guard.evaluate("d", 1_500);
    expect(guard.size).toBeLessThanOrEqual(2);
  });

  it("does not consume replay state for an inauthentic request", () => {
    const validator = service();
    const authentic = formRequest(smsParameters);
    validator.validate({ ...authentic, headers: { "content-type": "application/x-www-form-urlencoded", [TWILIO_SIGNATURE_HEADER]: expectedFormSignature("https://attacker.example.com/hook", smsParameters) } });
    expect(validator.validate(authentic).outcome).toBe("accepted");
  });
});

describe("Twilio webhook normalization", () => {
  it("classifies event types from documented parameter names", () => {
    expect(classifyTwilioWebhookEventType({ MessageSid: MESSAGE_SID })).toBe("sms");
    expect(classifyTwilioWebhookEventType({ SmsSid: MESSAGE_SID })).toBe("sms");
    expect(classifyTwilioWebhookEventType({ CallSid: CALL_SID })).toBe("call");
    expect(classifyTwilioWebhookEventType({ CallSid: CALL_SID, CallStatus: "completed" })).toBe("call_status");
    expect(classifyTwilioWebhookEventType({})).toBe("unknown");
  });

  it("normalizes an inbound missed call and marks it missed", () => {
    const evidence = normalizeTwilioWebhookEvidence({ eventType: "call_status", parameters: callParameters, receivedAt: RECEIVED_AT });
    expect(evidence.call?.missedCall).toBe(true);
    expect(evidence.call?.status).toBe("no-answer");
    expect(evidence.call?.direction).toBe("inbound");
  });

  it("does not mark an unanswered outbound call as a missed inbound call", () => {
    const evidence = normalizeTwilioWebhookEvidence({
      eventType: "call_status",
      parameters: { ...callParameters, Direction: "outbound-api", CallStatus: "busy" },
      receivedAt: RECEIVED_AT
    });
    expect(evidence.call?.direction).toBe("outbound");
    expect(evidence.call?.missedCall).toBe(false);
  });

  it("uses the PharmDIQ receipt instant when the provider sends no creation timestamp", () => {
    const evidence = normalizeTwilioWebhookEvidence({ eventType: "sms", parameters: smsParameters, receivedAt: RECEIVED_AT });
    expect(evidence.sms?.createdAt).toBe(RECEIVED_AT);
  });

  it("ignores unapproved provider fields such as media and recording URLs", () => {
    const result = service().validate(
      formRequest({ ...smsParameters, MediaUrl0: "https://api.twilio.com/media/synthetic", RecordingUrl: "https://api.twilio.com/recording/synthetic" })
    );
    expect(result.outcome).toBe("accepted");
    const serialized = JSON.stringify(result.evidence);
    expect(serialized).not.toContain("MediaUrl0");
    expect(serialized).not.toContain("api.twilio.com");
  });
});

describe("Twilio webhook observability safety", () => {
  it("never records the auth token, signature, body, or phone numbers", () => {
    const auditService = createAuditService();
    const metrics = new InMemoryMetricsRecorder();
    const logEvents: unknown[] = [];
    const validator = service({
      auditService,
      metrics,
      logger: { info: (event) => logEvents.push(event), warn: (event) => logEvents.push(event) }
    });
    validator.validate(formRequest(smsParameters));
    validator.validate(formRequest(smsParameters, { headers: { "content-type": "application/x-www-form-urlencoded", [TWILIO_SIGNATURE_HEADER]: "AAAAAAAAAAAAAAAAAAAAAAAAAAA=" } }));

    const observed = JSON.stringify({ audit: auditService.listEvents(), metrics: metrics.list(), logEvents });
    for (const secret of [AUTH_TOKEN, expectedFormSignature(ENDPOINT, smsParameters), smsParameters.Body, smsParameters.From, smsParameters.To, ENDPOINT]) {
      expect(observed).not.toContain(secret);
    }
  });

  it("records rejection outcomes as blocked audit events", () => {
    const auditService = createAuditService();
    service({ auditService }).validate(formRequest(smsParameters, { method: "PUT" }));
    const events = auditService.listEvents();
    expect(events.some((event) => event.status === "Rejected")).toBe(true);
  });
});

describe("Twilio SDK import boundary (ADR 0009 D2)", () => {
  const APPROVED_PATH = "twilio/lib/webhooks/webhooks";
  const APPROVED_MODULE = join("src", "lib", "integrations", "twilio-webhook-validation.ts");

  function sourceFiles(directory: string): string[] {
    return readdirSync(directory).flatMap((entry) => {
      const full = join(directory, entry);
      if (statSync(full).isDirectory()) return sourceFiles(full);
      return /\.(ts|tsx)$/.test(entry) ? [full] : [];
    });
  }

  it("imports Twilio only through the approved validation module path", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles("src")) {
      const contents = readFileSync(file, "utf-8");
      for (const match of contents.matchAll(/from\s+"(twilio(?:\/[^"]*)?)"/g)) {
        const specifier = match[1];
        if (specifier !== APPROVED_PATH) offenders.push(`${file} -> ${specifier}`);
        else if (!file.endsWith(APPROVED_MODULE) && !file.includes("__tests__")) offenders.push(`${file} -> ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("never constructs a Twilio client in application source", () => {
    const offenders = sourceFiles("src").filter((file) => {
      if (file.includes("__tests__")) return false;
      const contents = readFileSync(file, "utf-8");
      return /new\s+Twilio\s*\(/.test(contents) || /\btwilio\s*\(\s*(?:accountSid|process\.env)/.test(contents);
    });
    expect(offenders).toEqual([]);
  });

  it("does not use the rejected Express middleware helpers", () => {
    const rejected = ["validateExpressRequest", "validateIncomingRequest", "getExpectedTwilioSignature"];
    const offenders: string[] = [];
    for (const file of sourceFiles("src")) {
      if (file.includes("__tests__")) continue;
      const contents = readFileSync(file, "utf-8");
      for (const name of rejected) {
        if (new RegExp(`\\b${name}\\b`).test(contents)) offenders.push(`${file} -> ${name}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("uses only the two approved validation helpers", () => {
    const contents = readFileSync(APPROVED_MODULE, "utf-8");
    const imported = /import\s+\{([^}]+)\}\s+from\s+"twilio\/lib\/webhooks\/webhooks"/.exec(contents)?.[1] ?? "";
    const names = imported.split(",").map((entry) => entry.trim()).filter(Boolean).sort();
    expect(names).toEqual(["validateRequest", "validateRequestWithBody"]);
  });
});
