import { describe, expect, it } from "vitest";
import {
  assignConfidenceBand,
  ConfidenceValidationError,
  createAIDecisionTrace,
  evaluateTaskCandidateBusinessRules,
  evaluateTaskCandidateConfidence,
  generateTaskCandidateExplainabilityMetadata,
  normalizeConfidenceScore,
  type TaskCandidate
} from "@/domains/tasks";

function candidate(overrides: Partial<TaskCandidate> = {}): TaskCandidate {
  return {
    taskTitle: "Review approval request: Vendor qualification",
    summary: "Vendor qualification approval needed",
    description: "Need executive approval for vendor qualification before the audit.",
    sourceRecordId: "source-record-1",
    company: "PharmDIQ",
    businessUnit: "Founder Office",
    owner: null,
    requestor: "Alex Morgan",
    stakeholders: ["Founder"],
    priority: "High",
    dueDate: null,
    statusRecommendation: "Candidate - Needs Human Review",
    context: "Need executive approval for vendor qualification before the audit.",
    nextAction: "Review the approval request and confirm owner, deadline, and approval path.",
    dependencies: [],
    riskLevel: "High",
    businessImpact: "Compliance Exposure",
    confidenceScore: 0.82,
    extractionReason: "Approval candidate inferred from approval language.",
    llmProvider: "mock",
    modelProfile: "mock",
    modelVersion: "mock-deterministic-v1",
    promptVersion: "executive-task-intelligence-v1",
    createdAt: "2026-06-29T20:00:00.000Z",
    ...overrides
  };
}

describe("Confidence Engine", () => {
  it("assigns confidence bands at required thresholds", () => {
    expect(assignConfidenceBand(0.95)).toBe("Very High");
    expect(assignConfidenceBand(0.9)).toBe("Very High");
    expect(assignConfidenceBand(0.89)).toBe("High");
    expect(assignConfidenceBand(0.75)).toBe("High");
    expect(assignConfidenceBand(0.74)).toBe("Medium");
    expect(assignConfidenceBand(0.5)).toBe("Medium");
    expect(assignConfidenceBand(0.49)).toBe("Low");
  });

  it("normalizes valid scores and rejects invalid confidence values", () => {
    expect(normalizeConfidenceScore(0.876)).toBe(0.88);
    expect(() => normalizeConfidenceScore(Number.NaN)).toThrow(ConfidenceValidationError);
    expect(() => normalizeConfidenceScore(-0.01)).toThrow(ConfidenceValidationError);
    expect(() => normalizeConfidenceScore(1.01)).toThrow(ConfidenceValidationError);
  });

  it("does not allow high confidence when source evidence is missing", () => {
    const evaluation = evaluateTaskCandidateConfidence(candidate({ confidenceScore: 0.93 }), {
      sourceRecordIds: []
    });

    expect(evaluation.normalizedConfidenceScore).toBe(0.93);
    expect(evaluation.adjustedConfidenceScore).toBe(0.74);
    expect(evaluation.confidenceBand).toBe("Medium");
    expect(evaluation.requiresHumanReview).toBe(true);
    expect(evaluation.reviewReason).toContain("Missing source evidence");
  });

  it("flags weak due date inference", () => {
    const evaluation = evaluateTaskCandidateConfidence(
      candidate({
        confidenceScore: 0.91,
        dueDate: "2026-07-05",
        extractionReason: "Task inferred from vague request language.",
        context: "Please review the item soon."
      }),
      {
        sourceRecordIds: ["source-record-1"],
        sourceText: "Please review the item soon."
      }
    );

    expect(evaluation.adjustedConfidenceScore).toBe(0.74);
    expect(evaluation.reviewReason).toContain("Inferred deadline");
    expect(evaluation.warnings).toContain("Due date appears inferred without direct due date evidence.");
  });

  it("flags executive approval language and human review priority", () => {
    const evaluation = evaluateTaskCandidateConfidence(candidate(), {
      sourceRecordIds: ["source-record-1"],
      sourceText: "Need executive approval for vendor qualification before the audit."
    });

    expect(evaluation.requiresHumanReview).toBe(true);
    expect(evaluation.reviewPriority).toBe("High");
    expect(evaluation.reviewReason).toEqual(
      expect.arrayContaining(["Missing owner", "Executive approval required", "Possible compliance sensitivity"])
    );
  });

  it("flags business rule warnings for vague next actions and escalation language", () => {
    const rules = evaluateTaskCandidateBusinessRules(
      candidate({
        nextAction: "Review",
        context: "Urgent escalation is blocked.",
        description: "Urgent escalation is blocked."
      }),
      { sourceRecordIds: ["source-record-1"], sourceText: "Urgent escalation is blocked." }
    );

    expect(rules.warnings).toEqual(
      expect.arrayContaining([
        "Next action is too vague for confident execution.",
        "Candidate contains possible escalation language."
      ])
    );
    expect(rules.validationStatus).toBe("requires_review");
  });
});

describe("Explainability Engine and AI Decision Trace", () => {
  it("generates explainability metadata with an AI decision trace", () => {
    const explanation = generateTaskCandidateExplainabilityMetadata({
      candidate: candidate(),
      evidence: {
        sourceRecordIds: ["source-record-1"],
        sourceText: "Need executive approval for vendor qualification before the audit."
      },
      traceId: "trace-1",
      createdAt: "2026-06-29T21:00:00.000Z"
    });

    expect(explanation).toEqual(
      expect.objectContaining({
        extractionReason: "Approval candidate inferred from approval language.",
        confidence: expect.objectContaining({
          score: 0.82,
          band: "High"
        }),
        businessRulesApplied: expect.arrayContaining(["executive_approval_review"]),
        humanReview: expect.objectContaining({
          requiresHumanReview: true,
          reviewPriority: "High"
        })
      })
    );
    expect(explanation.aiDecisionTrace).toEqual(
      expect.objectContaining({
        traceId: "trace-1",
        sourceRecordIds: ["source-record-1"],
        promptVersion: "executive-task-intelligence-v1",
        modelProfile: "mock",
        provider: "mock",
        modelName: "mock-deterministic-v1",
        confidenceScore: 0.82,
        confidenceBand: "High",
        validationStatus: "requires_review",
        createdAt: "2026-06-29T21:00:00.000Z"
      })
    );
  });

  it("creates the AI decision trace shape without persistence fields", () => {
    const trace = createAIDecisionTrace({
      traceId: "trace-shape",
      sourceRecordIds: ["source-record-1"],
      promptVersion: "executive-task-intelligence-v1",
      modelProfile: "mock",
      provider: "mock",
      modelName: "mock-deterministic-v1",
      confidenceScore: 0.61,
      confidenceBand: "Medium",
      extractionReason: "Task inferred from explicit request phrase.",
      businessRulesApplied: ["source_evidence_required"],
      warnings: [],
      validationStatus: "passed",
      createdAt: "2026-06-29T21:30:00.000Z"
    });
    const traceWithPersistence = trace as typeof trace & { id?: string; taskId?: string };

    expect(trace).toEqual({
      traceId: "trace-shape",
      taskCandidateId: undefined,
      sourceRecordIds: ["source-record-1"],
      promptVersion: "executive-task-intelligence-v1",
      modelProfile: "mock",
      provider: "mock",
      modelName: "mock-deterministic-v1",
      confidenceScore: 0.61,
      confidenceBand: "Medium",
      extractionReason: "Task inferred from explicit request phrase.",
      businessRulesApplied: ["source_evidence_required"],
      warnings: [],
      validationStatus: "passed",
      createdAt: "2026-06-29T21:30:00.000Z"
    });
    expect(traceWithPersistence.id).toBeUndefined();
    expect(traceWithPersistence.taskId).toBeUndefined();
  });

  it("does not expose secret-like values in explanation metadata", () => {
    const explanation = generateTaskCandidateExplainabilityMetadata({
      candidate: candidate({
        context: "credential-marker-value should never appear in explanation output",
        description: "credential-marker-value should never appear in explanation output",
        extractionReason: "authorization: bearer unsafe-token access_token: unsafe-token"
      }),
      evidence: {
        sourceRecordIds: ["source-record-1"],
        sourceText: "Need executive approval for vendor qualification."
      },
      traceId: "trace-secret"
    });
    const serialized = JSON.stringify(explanation);

    expect(serialized).not.toContain("credential-marker-value");
    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("Bearer");
    expect(serialized).not.toContain("authorization");
    expect(serialized).not.toContain("bearer");
    expect(serialized).not.toContain("unsafe-token");
    expect(serialized).not.toContain("accessToken");
    expect(serialized).not.toContain("refreshToken");
  });
});
