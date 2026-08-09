import { describe, expect, it } from "vitest";
import {
  evaluateTaskCandidateConfidence,
  generateTaskCandidateExplainabilityMetadata
} from "@/domains/tasks";
import {
  createTaskCandidateFixture,
  integrationSecretMarkers,
  integrationTestIds,
  integrationTestNow
} from "@/domains/tests/integration/integration-test-fixtures";
import { expectNoUnsafeIntegrationLeak } from "@/domains/tests/integration/integration-test-helpers";

describe("Task Intelligence integration", () => {
  it("evaluates candidates through confidence, explainability, business rules, and AI Decision Trace safely", () => {
    const candidate = createTaskCandidateFixture();
    const confidence = evaluateTaskCandidateConfidence(candidate, {
      sourceRecordIds: [candidate.sourceRecordId],
      sourceText: "Please review and approve the quality remediation summary by 2026-07-02.",
      dueDateEvidence: "2026-07-02"
    });
    const explanation = generateTaskCandidateExplainabilityMetadata({
      candidate,
      confidenceEvaluation: confidence,
      taskCandidateId: integrationTestIds.taskCandidateId,
      traceId: integrationTestIds.traceId,
      createdAt: integrationTestNow.toISOString(),
      evidence: {
        sourceRecordIds: [candidate.sourceRecordId],
        sourceText: "Executive approval and compliance-sensitive quality remediation summary.",
        dueDateEvidence: "2026-07-02"
      }
    });

    expect(confidence).toEqual(
      expect.objectContaining({
        confidenceScore: 0.78,
        normalizedConfidenceScore: 0.78,
        adjustedConfidenceScore: 0.78,
        confidenceBand: "High",
        requiresHumanReview: true,
        reviewPriority: "High",
        validationStatus: "requires_review"
      })
    );
    expect(confidence.reviewReason).toEqual(
      expect.arrayContaining(["Missing owner", "Executive approval required", "Possible compliance sensitivity"])
    );
    expect(confidence.warnings).toEqual(
      expect.arrayContaining([
        "Candidate requires human review because owner is missing.",
        "Candidate contains executive approval language.",
        "Candidate contains compliance-sensitive language."
      ])
    );
    expect(explanation.sourceEvidence).toEqual({
      sourceRecordIds: [candidate.sourceRecordId],
      evidenceAvailable: true
    });
    expect(explanation.aiDecisionTrace).toEqual(
      expect.objectContaining({
        traceId: integrationTestIds.traceId,
        taskCandidateId: integrationTestIds.taskCandidateId,
        sourceRecordIds: [candidate.sourceRecordId],
        promptVersion: "executive-task-intelligence-v1",
        modelProfile: "mock",
        provider: "mock",
        modelName: "mock-deterministic-v1",
        confidenceScore: 0.78,
        confidenceBand: "High",
        validationStatus: "requires_review",
        createdAt: integrationTestNow.toISOString()
      })
    );
    expect((candidate as { id?: string; taskId?: string; reviewQueueId?: string }).id).toBeUndefined();
    expect((candidate as { id?: string; taskId?: string; reviewQueueId?: string }).taskId).toBeUndefined();
    expect((candidate as { id?: string; taskId?: string; reviewQueueId?: string }).reviewQueueId).toBeUndefined();
    expect(JSON.stringify(explanation)).not.toContain("reviewQueueId");
    expectNoUnsafeIntegrationLeak({ confidence, explanation });
  });

  it("routes low confidence and missing evidence to human review without persistence", () => {
    const candidate = createTaskCandidateFixture({
      confidenceScore: 0.42,
      owner: "Founder Office",
      dueDate: "2026-07-02",
      nextAction: "Review",
      summary: "Approval requested without direct date evidence.",
      description: "Approval requested without direct date evidence.",
      context: "Approval requested with weak evidence.",
      extractionReason: integrationSecretMarkers.authorizationHeader
    });
    const confidence = evaluateTaskCandidateConfidence(candidate, {
      sourceRecordIds: [],
      sourceText: "Approval requested without direct due date or owner evidence."
    });
    const explanation = generateTaskCandidateExplainabilityMetadata({
      candidate,
      confidenceEvaluation: confidence,
      taskCandidateId: integrationTestIds.taskCandidateId,
      traceId: "trace-low-confidence",
      createdAt: integrationTestNow.toISOString(),
      evidence: {
        sourceRecordIds: []
      }
    });

    expect(confidence.confidenceBand).toBe("Low");
    expect(confidence.requiresHumanReview).toBe(true);
    expect(confidence.reviewReason).toEqual(
      expect.arrayContaining(["Missing source evidence", "Inferred owner", "Inferred deadline", "Vague next action", "Low confidence"])
    );
    expect(explanation.aiDecisionTrace.extractionReason).toBe("[REDACTED]");
    expect(explanation.sourceEvidence.evidenceAvailable).toBe(false);
    expect(JSON.stringify(explanation)).not.toContain("taskId");
    expectNoUnsafeIntegrationLeak(explanation);
  });
});
