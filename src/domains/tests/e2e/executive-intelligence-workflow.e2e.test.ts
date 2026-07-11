import { afterEach, describe, expect, it, vi } from "vitest";
import AdminHealthPage from "@/app/admin/health/page";
import { GET } from "@/app/api/health/route";
import { getHealthSnapshot, type ConfigurationStatus } from "@/lib/health";
import { collectReactText } from "@/domains/tests/integration/integration-test-helpers";
import { executeExecutiveIntelligenceWorkflow } from "@/domains/tests/e2e/e2e-test-harness";
import {
  expectAdvisoryOnlyResult,
  expectFinalStatus,
  expectNoUnsafeE2ELeak,
  expectTraceableWorkflow
} from "@/domains/tests/e2e/e2e-assertions";

const approvedE2EStatuses: ConfigurationStatus[] = ["healthy", "configured", "placeholder", "unavailable"];

describe("Executive intelligence e2e workflow", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("runs the happy path as a safe advisory workflow", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const execution = await executeExecutiveIntelligenceWorkflow("happy_path");

    expect(execution.result.deduplicationOutcome).toBe("new_candidate");
    expect(execution.result.confidenceBand).toBe("Very High");
    expect(execution.result.humanReviewRequired).toBe(false);
    expect(execution.gatewayRequests).toHaveLength(1);
    expect(execution.gatewayRequests[0]).toEqual(
      expect.objectContaining({
        useCase: "task_candidate_extraction",
        modelProfile: "mock"
      })
    );
    expect(execution.auditEvents.map((event) => event.eventType)).toEqual(
      expect.arrayContaining([
        "PromptBuilt",
        "TaskCandidateExtracted",
        "ConfidenceEvaluated",
        "ExplainabilityPrepared",
        "DeduplicationEvaluated"
      ])
    );
    expectFinalStatus(execution, "advisory_ready");
    expectTraceableWorkflow(execution);
    expectAdvisoryOnlyResult(execution);
    expectNoUnsafeE2ELeak(execution);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("routes a possible duplicate through audit without merging or creating a Task", async () => {
    const execution = await executeExecutiveIntelligenceWorkflow("possible_duplicate");

    expect(execution.result.deduplicationOutcome).toBe("possible_duplicate");
    expect(execution.result.humanReviewRequired).toBe(true);
    expect(execution.deduplicationOutcome?.matchedRecordIds).toEqual(["task-like-e2e-duplicate"]);
    expect(execution.auditEvents.some((event) => event.eventType === "PossibleDuplicateDetected")).toBe(true);
    expectFinalStatus(execution, "requires_human_review");
    expectTraceableWorkflow(execution);
    expectAdvisoryOnlyResult(execution);
    expectNoUnsafeE2ELeak(execution);
  });

  it("routes a possible update through human review without modifying existing task-like records", async () => {
    const execution = await executeExecutiveIntelligenceWorkflow("possible_update");

    expect(execution.result.deduplicationOutcome).toBe("possible_update");
    expect(execution.result.humanReviewRequired).toBe(true);
    expect(execution.result.humanReviewReasons).toEqual(
      expect.arrayContaining(["Owner conflicts with a matched item.", "Due date conflicts with a matched item."])
    );
    expect(execution.auditEvents.some((event) => event.eventType === "PossibleUpdateDetected")).toBe(true);
    expectFinalStatus(execution, "requires_human_review");
    expectAdvisoryOnlyResult(execution);
    expectNoUnsafeE2ELeak(execution);
  });

  it("routes a related candidate as advisory context without merging", async () => {
    const execution = await executeExecutiveIntelligenceWorkflow("related_candidate");

    expect(execution.result.deduplicationOutcome).toBe("related_candidate");
    expect(execution.deduplicationOutcome?.recommendedAction).toContain("Review related context");
    expect(execution.auditEvents.some((event) => event.eventType === "RelatedCandidateDetected")).toBe(true);
    expectFinalStatus(execution, "requires_human_review");
    expectAdvisoryOnlyResult(execution);
    expectNoUnsafeE2ELeak(execution);
  });

  it("routes low-confidence and weak-evidence candidates to human review", async () => {
    const execution = await executeExecutiveIntelligenceWorkflow("human_review_required");

    expect(execution.result.deduplicationOutcome).toBe("requires_human_review");
    expect(execution.result.confidenceBand).toBe("Low");
    expect(execution.result.humanReviewRequired).toBe(true);
    expect(execution.result.humanReviewReasons).toEqual(
      expect.arrayContaining(["Missing source evidence", "Missing owner", "Vague next action", "Low confidence"])
    );
    expect(execution.auditEvents.some((event) => event.eventType === "HumanReviewRequired")).toBe(true);
    expectFinalStatus(execution, "requires_human_review");
    expectAdvisoryOnlyResult(execution);
    expectNoUnsafeE2ELeak(execution);
  });

  it("rejects unsafe workflow content safely without leaking secrets or raw mailbox payloads", async () => {
    const execution = await executeExecutiveIntelligenceWorkflow("security_boundary");

    expectFinalStatus(execution, "rejected_for_security");
    expect(execution.result.taskCandidateIds).toEqual([]);
    expect(execution.gatewayRequests).toEqual([]);
    expect(execution.auditEvents).toHaveLength(1);
    expect(execution.auditEvents[0]?.eventType).toBe("ValidationFailed");
    expectAdvisoryOnlyResult(execution);
    expectNoUnsafeE2ELeak(execution);
  });

  it("handles prompt builder failures as safe rejected workflows", async () => {
    const execution = await executeExecutiveIntelligenceWorkflow("prompt_failure");

    expectFinalStatus(execution, "rejected_for_security");
    expect(execution.result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Prompt Builder input must not include full raw provider payloads or credential payloads.")
      ])
    );
    expect(execution.auditEvents.some((event) => event.eventType === "ValidationFailed")).toBe(true);
    expectAdvisoryOnlyResult(execution);
    expectNoUnsafeE2ELeak(execution);
  });

  it("handles controlled workflow failures safely without partial Task creation or external mutation", async () => {
    const scenarios = [
      "ai_failure",
      "invalid_task_response",
      "confidence_failure",
      "deduplication_failure",
      "audit_failure"
    ] as const;
    const executions = await Promise.all(scenarios.map((scenario) => executeExecutiveIntelligenceWorkflow(scenario)));

    executions.forEach((execution) => {
      expect(execution.result.finalStatus).toBe("failed_safely");
      expect(execution.result.errors.length).toBeGreaterThanOrEqual(1);
      expect(execution.auditEvents.some((event) => event.eventType === "ValidationFailed")).toBe(true);
      expectAdvisoryOnlyResult(execution);
      expectNoUnsafeE2ELeak(execution);
    });
  });

  it("preserves request, correlation, source, candidate, and audit traceability", async () => {
    const execution = await executeExecutiveIntelligenceWorkflow("happy_path");

    expectTraceableWorkflow(execution);
    expect(execution.result.workflowId).toContain("happy_path");
    expect(execution.result.requestId).toContain("happy_path");
    expect(execution.result.correlationId).toContain("happy_path");
    expect(execution.result.taskCandidateIds[0]).toContain("happy_path");
    expect(execution.auditResponses.every((response) => response.persistence === "in_memory")).toBe(true);
    expectNoUnsafeE2ELeak(execution.result);
  });

  it("reports safe health statuses for e2e workflow readiness", async () => {
    const health = getHealthSnapshot({}, new Date("2026-06-30T18:00:00.000Z"));
    const response = await GET();
    const body = (await response.json()) as Record<string, unknown>;
    const dashboardText = collectReactText(AdminHealthPage()).join(" ");

    expect(approvedE2EStatuses).toContain(health.endToEndWorkflowTesting.status);
    expect(approvedE2EStatuses).toContain(health.workflowTraceability.status);
    expect(approvedE2EStatuses).toContain(health.advisoryPipelineSafety.status);
    expect(approvedE2EStatuses).toContain(health.humanReviewRouting.status);
    expect(approvedE2EStatuses).toContain(health.externalMutationProtection.status);
    expect(body).toEqual(
      expect.objectContaining({
        endToEndWorkflowTesting: expect.objectContaining({ status: expect.any(String) }),
        workflowTraceability: expect.objectContaining({ status: expect.any(String) }),
        advisoryPipelineSafety: expect.objectContaining({ status: expect.any(String) }),
        humanReviewRouting: expect.objectContaining({ status: expect.any(String) }),
        externalMutationProtection: expect.objectContaining({ status: expect.any(String) })
      })
    );
    expect(dashboardText).toContain("End to End Workflow Testing");
    expect(dashboardText).toContain("Workflow Traceability");
    expect(dashboardText).toContain("Advisory Pipeline Safety");
    expect(dashboardText).toContain("Human Review Routing");
    expect(dashboardText).toContain("External Mutation Protection");
    expectNoUnsafeE2ELeak({ health, body, dashboardText });
  });
});
