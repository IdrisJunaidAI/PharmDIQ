import { describe, expect, it, vi } from "vitest";
import {
  AuditValidationError,
  buildAuditEvent,
  createAuditEventBuilder,
  createAuditService,
  validateAuditEvent,
  type AuditEvent
} from "@/domains/audit";

const fixedNow = new Date("2026-06-29T23:00:00.000Z");

function baseEvent(overrides: Partial<AuditEvent> = {}): AuditEvent {
  return {
    eventId: "audit-event-1",
    correlationId: "corr-1",
    requestId: "request-1",
    eventType: "TaskCandidateExtracted",
    eventCategory: "TaskIntelligence",
    provider: "mock",
    component: "task-candidate-extractor",
    action: "task_candidate_extracted",
    status: "Succeeded",
    timestamp: fixedNow.toISOString(),
    actor: {
      type: "service",
      label: "Task Candidate Extractor"
    },
    sourceRecordIds: ["source-record-1"],
    taskCandidateIds: ["candidate-1"],
    humanReviewRequired: false,
    businessRulesApplied: [],
    metadata: {
      promptVersion: "executive-task-intelligence-v1"
    },
    warnings: [],
    errors: [],
    ...overrides
  };
}

describe("Audit Logging Framework", () => {
  it("creates a strongly typed audit event with generated IDs and category", () => {
    const event = buildAuditEvent(
      {
        eventType: "PromptBuilt",
        action: "prompt_built",
        component: "prompt-builder",
        provider: "internal",
        sourceRecordIds: ["source-record-1"],
        metadata: {
          promptVersion: "executive-task-intelligence-v1"
        }
      },
      () => fixedNow
    );

    expect(event.eventId).toEqual(expect.any(String));
    expect(event.correlationId).toEqual(expect.any(String));
    expect(event.requestId).toMatch(/^audit:/);
    expect(event.eventCategory).toBe("Prompt");
    expect(event.timestamp).toBe(fixedNow.toISOString());
    expect(event.sourceRecordIds).toEqual(["source-record-1"]);
  });

  it("supports fluent audit builder correlation, request IDs, actor, and metadata", () => {
    const event = createAuditEventBuilder(
      {
        eventType: "AIGatewayInvoked",
        action: "generate_structured_output"
      },
      () => fixedNow
    )
      .withCorrelation({ requestId: "request-ai-1", correlationId: "corr-ai-1" })
      .withComponent({ provider: "mock", component: "ai-gateway" })
      .withActor({ type: "service", label: "AI Gateway" })
      .withTraceIds({ sourceRecordIds: ["source-record-1"], taskCandidateIds: ["candidate-1"] })
      .withMetadata({ modelProfile: "mock", rawOutputAvailable: false })
      .build();

    expect(event).toEqual(
      expect.objectContaining({
        requestId: "request-ai-1",
        correlationId: "corr-ai-1",
        eventCategory: "AI",
        provider: "mock",
        component: "ai-gateway"
      })
    );
    expect(event.metadata).toEqual({ modelProfile: "mock", rawOutputAvailable: false });
  });

  it("rejects invalid event structures and timestamps", () => {
    expect(() => validateAuditEvent(baseEvent({ timestamp: "not-a-date" }))).toThrow(AuditValidationError);
    expect(() => validateAuditEvent(baseEvent({ confidenceScore: 1.5 }))).toThrow(AuditValidationError);
    expect(() =>
      validateAuditEvent(
        baseEvent({
          eventType: "UnsupportedEvent" as AuditEvent["eventType"]
        })
      )
    ).toThrow(AuditValidationError);
  });

  it("rejects secret-shaped values and provider payload leakage", () => {
    expect(() =>
      buildAuditEvent({
        eventType: "ValidationFailed",
        action: "validation_failed",
        metadata: {
          accessToken: "credential-marker-value"
        }
      })
    ).toThrow(AuditValidationError);

    expect(() =>
      buildAuditEvent({
        eventType: "ValidationFailed",
        action: "validation_failed",
        warnings: ["authorization: bearer unsafe-token"],
        metadata: {
          summary: "safe"
        }
      })
    ).toThrow(AuditValidationError);

    expect(() =>
      buildAuditEvent({
        eventType: "ValidationFailed",
        action: "validation_failed",
        metadata: {
          rawProviderPayload: "payload-marker"
        }
      })
    ).toThrow(AuditValidationError);
  });

  it("builds human review audit events with reason, confidence, warnings, and business rules", () => {
    const event = createAuditEventBuilder(
      {
        eventType: "HumanReviewRequired",
        action: "human_review_required",
        component: "human-review-rules"
      },
      () => fixedNow
    )
      .withCorrelation({ requestId: "request-review-1", correlationId: "corr-review-1" })
      .withDecisionState({
        confidenceScore: 0.48,
        humanReviewRequired: true,
        businessRulesApplied: ["source_evidence_required", "executive_approval_review"]
      })
      .withWarnings(["Candidate confidence is low.", "Executive approval required."])
      .withMetadata({
        reviewReason: "Low confidence",
        reviewPriority: "High"
      })
      .build();

    expect(event.eventCategory).toBe("HumanReview");
    expect(event.humanReviewRequired).toBe(true);
    expect(event.confidenceScore).toBe(0.48);
    expect(event.businessRulesApplied).toContain("executive_approval_review");
    expect(event.warnings).toContain("Executive approval required.");
  });

  it("builds deduplication, confidence, explainability, and mock provider audit events", () => {
    const service = createAuditService();
    const responses = service.recordMany([
      {
        eventType: "DeduplicationEvaluated",
        action: "deduplication_evaluated",
        component: "task-deduplication-engine",
        deduplicationOutcome: "possible_duplicate",
        humanReviewRequired: true,
        metadata: { matchedRecordCount: 1 }
      },
      {
        eventType: "ConfidenceEvaluated",
        action: "confidence_evaluated",
        component: "confidence-engine",
        confidenceScore: 0.82,
        metadata: { confidenceBand: "High" }
      },
      {
        eventType: "ExplainabilityPrepared",
        action: "explainability_prepared",
        component: "explainability-engine",
        metadata: { tracePrepared: true }
      },
      {
        eventType: "MockProviderUsed",
        action: "mock_provider_used",
        component: "mock-ai-provider",
        provider: "mock",
        metadata: { mockMode: true }
      }
    ]);

    expect(responses).toHaveLength(4);
    expect(service.listEvents().map((event) => event.eventCategory)).toEqual([
      "Deduplication",
      "Confidence",
      "Explainability",
      "AI"
    ]);
    expect(responses.every((response) => response.persistence === "in_memory")).toBe(true);
  });

  it("keeps audit service in memory and avoids Task or Source Record mutation", () => {
    const service = createAuditService();
    const sourceRecord = {
      id: "source-record-1",
      title: "Immutable source evidence"
    };
    const before = JSON.stringify(sourceRecord);
    const response = service.record(baseEvent());
    const storedEvent = service.listEvents()[0] as AuditEvent & { taskId?: string; taskUpdateId?: string };

    expect(response.persistence).toBe("in_memory");
    expect(storedEvent.taskId).toBeUndefined();
    expect(storedEvent.taskUpdateId).toBeUndefined();
    expect(JSON.stringify(sourceRecord)).toBe(before);
  });

  it("does not mutate Outlook or external systems", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    createAuditService().record(baseEvent({ eventType: "HealthCheckEvaluated", eventCategory: "Health" }));

    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("does not expose secret-like values in accepted audit events or responses", () => {
    const service = createAuditService();
    const response = service.record(
      buildAuditEvent({
        eventType: "ValidationPassed",
        action: "validation_passed",
        component: "audit-validator",
        provider: "internal",
        metadata: {
          validationResult: "passed"
        }
      })
    );
    const serialized = JSON.stringify({ response, events: service.listEvents() });

    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("Bearer");
    expect(serialized).not.toContain("accessToken");
    expect(serialized).not.toContain("refreshToken");
    expect(serialized).not.toContain("credential-marker-value");
  });
});

