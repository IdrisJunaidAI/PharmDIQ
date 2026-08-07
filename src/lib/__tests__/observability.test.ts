import { describe, expect, it } from "vitest";
import {
  createSafeLogger,
  createStructuredLogEvent,
  createTraceContext,
  extendTraceContext,
  getMetricByName,
  isSensitiveKey,
  isValidTraceContext,
  operationalMetricsCatalog,
  redactOperationalMetadata,
  REDACTED
} from "@/domains/observability";

describe("observability redaction", () => {
  it("redacts secret keys, authorization headers, tokens, and database URLs", () => {
    const metadata = redactOperationalMetadata({
      authorization: "Bearer live-access-token-value",
      access_token: "access-token",
      refresh_token: "refresh-token",
      client_secret: "client-secret",
      api_key: "sk-test-token-placeholder",
      DATABASE_URL: "configured-database-url",
      databaseConnectionMessage: "postgresql" + "://user:pass@db.example/pharmdiq",
      safeCount: 3,
      nested: {
        password: "secret-password",
        businessUnit: "Quality"
      }
    });

    expect(metadata.authorization).toBe(REDACTED);
    expect(metadata.access_token).toBe(REDACTED);
    expect(metadata.refresh_token).toBe(REDACTED);
    expect(metadata.client_secret).toBe(REDACTED);
    expect(metadata.api_key).toBe(REDACTED);
    expect(metadata.DATABASE_URL).toBe(REDACTED);
    expect(metadata.databaseConnectionMessage).toBe(REDACTED);
    expect(metadata.safeCount).toBe(3);
    expect(metadata.nested).toEqual({
      password: REDACTED,
      businessUnit: "Quality"
    });
  });

  it("redacts mailbox bodies and raw provider payloads", () => {
    const metadata = redactOperationalMetadata({
      mailboxBody: "Patient-sensitive mailbox body",
      rawMicrosoftGraphPayload: { subject: "Do not expose" },
      promptText: "Prompt with credential-like material",
      sourceRecordId: "src_123"
    });

    expect(metadata.mailboxBody).toBe(REDACTED);
    expect(metadata.rawMicrosoftGraphPayload).toBe(REDACTED);
    expect(metadata.promptText).toBe(REDACTED);
    expect(metadata.sourceRecordId).toBe("src_123");
  });

  it("detects sensitive keys without treating safe operational IDs as secrets", () => {
    expect(isSensitiveKey("authorization")).toBe(true);
    expect(isSensitiveKey("MICROSOFT_CLIENT_SECRET")).toBe(true);
    expect(isSensitiveKey("sourceRecordId")).toBe(false);
    expect(isSensitiveKey("correlationId")).toBe(false);
  });
});

describe("structured logger", () => {
  it("creates a safe structured event shape", () => {
    const event = createStructuredLogEvent({
      timestamp: new Date("2026-07-11T12:00:00.000Z"),
      level: "info",
      message: "Source record workflow completed",
      component: "observability",
      operation: "workflow_complete",
      requestId: "req_123",
      correlationId: "corr_123",
      sourceRecordId: "src_123",
      taskCandidateId: "candidate_123",
      auditEventId: "audit_123",
      status: "succeeded",
      durationMs: 42,
      metadata: {
        DATABASE_URL: "configured-database-url",
        databaseConnectionMessage: "postgresql" + "://user:pass@db.example/pharmdiq",
        candidateCount: 1
      },
      warnings: ["mock-only path"],
      errors: [new Error("Bearer unsafe-token")]
    });

    expect(event).toEqual({
      timestamp: "2026-07-11T12:00:00.000Z",
      level: "info",
      message: "Source record workflow completed",
      component: "observability",
      operation: "workflow_complete",
      requestId: "req_123",
      correlationId: "corr_123",
      sourceRecordId: "src_123",
      taskCandidateId: "candidate_123",
      auditEventId: "audit_123",
      status: "succeeded",
      durationMs: 42,
      metadata: {
        DATABASE_URL: REDACTED,
        databaseConnectionMessage: REDACTED,
        candidateCount: 1
      },
      warnings: ["mock-only path"],
      errors: [REDACTED]
    });
  });

  it("emits through an injected sink only and does not mutate source objects", () => {
    const events: unknown[] = [];
    const { warn } = createSafeLogger((event) => events.push(event));
    const metadata = {
      rawProviderPayload: { unsafe: true },
      sourceRecordId: "src_123"
    };

    const event = warn({
      message: "Provider boundary skipped",
      component: "integrations",
      operation: "mock_boundary",
      metadata
    });

    expect(events).toHaveLength(1);
    expect(event.metadata).toEqual({
      rawProviderPayload: REDACTED,
      sourceRecordId: "src_123"
    });
    expect(metadata.rawProviderPayload).toEqual({ unsafe: true });
  });

  it("redacts secret-shaped warning messages and warning details", () => {
    const event = createSafeLogger().warn({
      message: "Bearer synthetic-warning-message-token",
      component: "observability",
      operation: "warning_redaction",
      warnings: ["Bearer synthetic-warning-detail-token"],
      metadata: { warningCode: "synthetic_only" }
    });

    expect(event.message).toBe(REDACTED);
    expect(event.warnings).toEqual([REDACTED]);
    expect(JSON.stringify(event)).not.toContain("synthetic-warning-message-token");
    expect(JSON.stringify(event)).not.toContain("synthetic-warning-detail-token");
  });
});

describe("trace context", () => {
  it("creates and extends trace context while preserving correlation ID", () => {
    const context = createTraceContext({
      requestId: "req_fixed",
      correlationId: "corr_fixed",
      workflowId: "workflow_1"
    });
    const extended = extendTraceContext(context, {
      sourceRecordId: "src_1",
      taskCandidateId: "candidate_1",
      auditEventId: "audit_1"
    });

    expect(isValidTraceContext(context)).toBe(true);
    expect(extended).toEqual({
      requestId: "req_fixed",
      correlationId: "corr_fixed",
      workflowId: "workflow_1",
      sourceRecordId: "src_1",
      taskCandidateId: "candidate_1",
      auditEventId: "audit_1"
    });
  });
});

describe("metrics catalog", () => {
  it("defines safe operational metrics without a live backend dependency", () => {
    expect(operationalMetricsCatalog.length).toBeGreaterThanOrEqual(10);
    expect(getMetricByName("health_check_status")).toEqual(
      expect.objectContaining({
        category: "application_health",
        currentStatus: "available",
        futureBackend: "Future metrics backend",
        sensitivity: "internal"
      })
    );
    expect(getMetricByName("external_mutation_protection_status")).toEqual(
      expect.objectContaining({
        currentStatus: "available",
        sensitivity: "internal"
      })
    );
  });
});
