import { describe, expect, it } from "vitest";
import { createAuditService } from "@/domains/audit";
import {
  createTaskDeduplicationEngine,
  type TaskCandidate,
  type TaskDeduplicationOutcome,
  type TaskLikeDeduplicationRecord
} from "@/domains/tasks";
import {
  createTaskCandidateFixture,
  createTaskLikeRecordFixture,
  integrationTestIds,
  integrationTestNow
} from "@/domains/tests/integration/integration-test-fixtures";
import {
  buildAuditEventForDeduplicationOutcome,
  expectNoUnsafeIntegrationLeak
} from "@/domains/tests/integration/integration-test-helpers";

function deduplicateOne(input: {
  candidate: TaskCandidate;
  existingRecords?: TaskLikeDeduplicationRecord[];
  sourceEvidenceAvailable?: boolean;
  conversationId?: string;
}) {
  const [outcome] = createTaskDeduplicationEngine().deduplicateCandidates({
    candidates: [input.candidate],
    existingRecords: input.existingRecords,
    candidateMetadata: {
      [input.candidate.sourceRecordId]: {
        candidateId: `${input.candidate.sourceRecordId}-candidate`,
        sourceRecordId: input.candidate.sourceRecordId,
        conversationId: input.conversationId,
        sourceEvidenceAvailable: input.sourceEvidenceAvailable ?? true
      }
    },
    now: () => integrationTestNow
  });

  return outcome;
}

function newCandidate() {
  return createTaskCandidateFixture({
    sourceRecordId: "source-new",
    priority: "Low",
    dueDate: null,
    riskLevel: "Low",
    businessImpact: "Team Productivity",
    confidenceScore: 0.76,
    taskTitle: "Prepare operating notes",
    nextAction: "Prepare operating notes and confirm whether a follow-up is needed.",
    context: "Routine operating note preparation.",
    description: "Prepare operating notes for the founder office."
  });
}

function possibleDuplicateCandidate() {
  return createTaskCandidateFixture({
    sourceRecordId: "source-duplicate",
    taskTitle: "Review quality remediation summary",
    nextAction: "Review the approval request and confirm whether an owner, deadline, and approval path are needed."
  });
}

function possibleUpdateCandidate() {
  return createTaskCandidateFixture({
    sourceRecordId: "source-update",
    owner: "Founder Office",
    taskTitle: "Review supplier qualification package",
    nextAction: "Review the supplier qualification package and confirm approval routing."
  });
}

function relatedCandidate() {
  return createTaskCandidateFixture({
    sourceRecordId: "source-related",
    priority: "Medium",
    riskLevel: "Moderate",
    businessImpact: "Team Productivity",
    confidenceScore: 0.72,
    taskTitle: "Prepare follow-up for operating review",
    nextAction: "Prepare a concise follow-up note for the operating review.",
    context: "Follow-up from the same conversation but not the same action."
  });
}

function humanReviewCandidate() {
  return createTaskCandidateFixture({
    sourceRecordId: "source-review",
    priority: "Low",
    riskLevel: "Low",
    businessImpact: "Team Productivity",
    confidenceScore: 0.42,
    taskTitle: "Review ambiguous note",
    nextAction: "Review the source",
    context: "Ambiguous note with weak evidence."
  });
}

describe("Deduplication to Audit integration", () => {
  it("audits every advisory deduplication outcome without creating or merging Task records", () => {
    const outcomes: TaskDeduplicationOutcome[] = [
      deduplicateOne({ candidate: newCandidate() }),
      deduplicateOne({
        candidate: possibleDuplicateCandidate(),
        existingRecords: [
          createTaskLikeRecordFixture({
            id: "task-like-duplicate",
            sourceRecordId: "source-duplicate",
            title: "Review quality remediation summary",
            nextAction: "Review the approval request and confirm whether an owner, deadline, and approval path are needed."
          })
        ]
      }),
      deduplicateOne({
        candidate: possibleUpdateCandidate(),
        conversationId: "conversation-update",
        existingRecords: [
          createTaskLikeRecordFixture({
            id: "task-like-update",
            sourceRecordId: "different-source-update",
            conversationId: "conversation-update",
            title: "Review supplier qualification package",
            nextAction: "Review the supplier qualification package and confirm approval routing.",
            owner: "Quality Lead",
            dueDate: "2026-07-04"
          })
        ]
      }),
      deduplicateOne({
        candidate: relatedCandidate(),
        conversationId: "conversation-related",
        existingRecords: [
          createTaskLikeRecordFixture({
            id: "task-like-related",
            sourceRecordId: "different-source-related",
            conversationId: "conversation-related",
            title: "Confirm investor update agenda",
            nextAction: "Confirm investor update agenda and participants.",
            owner: null,
            dueDate: null,
            riskLevel: "Low",
            businessImpact: "Team Productivity"
          })
        ]
      }),
      deduplicateOne({
        candidate: humanReviewCandidate(),
        sourceEvidenceAvailable: false
      })
    ];
    const auditEvents = outcomes.map((outcome) =>
      buildAuditEventForDeduplicationOutcome(outcome, {
        requestId: `${integrationTestIds.requestId}:${outcome.outcome}`,
        correlationId: integrationTestIds.correlationId
      })
    );
    const auditService = createAuditService();
    const responses = auditService.recordMany(auditEvents);
    const storedEvents = auditService.listEvents();

    expect(outcomes.map((outcome) => outcome.outcome)).toEqual([
      "new_candidate",
      "possible_duplicate",
      "possible_update",
      "related_candidate",
      "requires_human_review"
    ]);
    expect(storedEvents.map((event) => event.eventType)).toEqual([
      "DeduplicationEvaluated",
      "PossibleDuplicateDetected",
      "PossibleUpdateDetected",
      "RelatedCandidateDetected",
      "HumanReviewRequired"
    ]);
    expect(responses).toHaveLength(5);
    expect(responses.every((response) => response.accepted && response.persistence === "in_memory")).toBe(true);
    expect(storedEvents.every((event) => event.correlationId === integrationTestIds.correlationId)).toBe(true);
    expect(storedEvents.every((event) => event.requestId.startsWith(integrationTestIds.requestId))).toBe(true);
    expect(storedEvents.every((event) => event.sourceRecordIds.length === 1)).toBe(true);
    expect(storedEvents.every((event) => event.taskCandidateIds.length === 1)).toBe(true);
    expect(storedEvents.find((event) => event.deduplicationOutcome === "possible_duplicate")?.metadata).toEqual(
      expect.objectContaining({
        matchedRecordCount: 1,
        persistence: "in_memory"
      })
    );
    expect(storedEvents.find((event) => event.deduplicationOutcome === "requires_human_review")?.humanReviewRequired).toBe(
      true
    );
    storedEvents.forEach((event) => {
      expect((event as { taskId?: string; taskUpdateId?: string; mergedTaskId?: string }).taskId).toBeUndefined();
      expect((event as { taskId?: string; taskUpdateId?: string; mergedTaskId?: string }).taskUpdateId).toBeUndefined();
      expect((event as { taskId?: string; taskUpdateId?: string; mergedTaskId?: string }).mergedTaskId).toBeUndefined();
    });
    expectNoUnsafeIntegrationLeak({ responses, storedEvents });
  });
});
