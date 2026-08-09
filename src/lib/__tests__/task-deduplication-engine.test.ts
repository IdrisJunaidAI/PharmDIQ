import { describe, expect, it, vi } from "vitest";
import {
  createTaskDeduplicationEngine,
  taskLikeRecordFromTaskIntelligence,
  type TaskCandidate,
  type TaskDeduplicationOutcome,
  type TaskLikeDeduplicationRecord
} from "@/domains/tasks";
import { tasks } from "@/lib/sample-data";

const fixedNow = new Date("2026-06-29T22:00:00.000Z");

function candidate(overrides: Partial<TaskCandidate> = {}): TaskCandidate {
  return {
    taskTitle: "Approve deviation response package before QA review",
    summary: "Approve deviation response package",
    description: "QA requested founder approval on the deviation response package.",
    sourceRecordId: "source-record-1",
    company: "PharmDIQ Quality Operations",
    businessUnit: "Quality Operations",
    owner: "Founder",
    requestor: "VP Quality",
    stakeholders: ["QA", "Regulatory"],
    priority: "High",
    dueDate: "2026-07-01",
    statusRecommendation: "Candidate - Ready for Human Review",
    context:
      "QA requested founder approval on the deviation response package before the readiness review.",
    nextAction: "Review the response package and either approve or request edits before the QA review.",
    dependencies: ["Final QA attachment"],
    riskLevel: "Moderate",
    businessImpact: "Team Productivity",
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

function record(overrides: Partial<TaskLikeDeduplicationRecord> = {}): TaskLikeDeduplicationRecord {
  return {
    id: "task-like-1",
    sourceRecordId: "existing-source-record",
    sourceReference: "MSG-A1D9-QA",
    conversationId: "conversation-1",
    externalMessageId: "message-1",
    title: "Approve deviation response package before QA review",
    nextAction: "Review the response package and either approve or request edits before the QA review.",
    owner: "Founder",
    requestor: "VP Quality",
    company: "PharmDIQ Quality Operations",
    businessUnit: "Quality Operations",
    dueDate: "2026-07-01",
    riskLevel: "Moderate",
    businessImpact: "Team Productivity",
    context:
      "QA requested founder approval on the deviation response package before the readiness review.",
    dependencies: ["Final QA attachment"],
    stakeholders: ["QA", "Regulatory"],
    status: "Waiting on Founder",
    ...overrides
  };
}

function run(candidates: TaskCandidate[], existingRecords: TaskLikeDeduplicationRecord[] = []) {
  return createTaskDeduplicationEngine().deduplicateCandidates({
    candidates,
    existingRecords,
    now: () => fixedNow,
    candidateMetadata: {
      "source-record-1": {
        candidateId: "candidate-1",
        conversationId: "conversation-1",
        externalMessageId: "message-1"
      },
      "source-record-2": {
        candidateId: "candidate-2",
        conversationId: "conversation-1",
        externalMessageId: "message-2"
      },
      "source-record-3": {
        candidateId: "candidate-3",
        conversationId: "conversation-3",
        externalMessageId: "message-3"
      }
    }
  });
}

function firstOutcome(outcomes: TaskDeduplicationOutcome[]) {
  return outcomes[0] as TaskDeduplicationOutcome;
}

describe("TaskDeduplicationEngine", () => {
  it("detects a new candidate without creating Task records", () => {
    const outcome = firstOutcome(
      run([
        candidate({
          taskTitle: "Prepare board agenda",
          sourceRecordId: "source-record-3",
          company: "Founder Office",
          businessUnit: "Founder Office",
          owner: "Founder",
          requestor: "Board Coordinator",
          dueDate: null,
          riskLevel: "Low",
          businessImpact: "Team Productivity",
          context: "Prepare a lightweight board agenda.",
          nextAction: "Review agenda draft and confirm board topics.",
          dependencies: [],
          stakeholders: ["Board"]
        })
      ])
    );
    const outcomeWithPersistence = outcome as typeof outcome & { taskId?: string; id?: string };

    expect(outcome.outcome).toBe("new_candidate");
    expect(outcome.humanReviewRequired).toBe(false);
    expect(outcome.matchedRecordIds).toEqual([]);
    expect(outcomeWithPersistence.taskId).toBeUndefined();
    expect(outcomeWithPersistence.id).toBeUndefined();
  });

  it("detects possible duplicates through same source record and similar action", () => {
    const outcome = firstOutcome(run([candidate()], [record({ sourceRecordId: "source-record-1" })]));

    expect(outcome.outcome).toBe("possible_duplicate");
    expect(outcome.matchedRecordIds).toEqual(["task-like-1"]);
    expect(outcome.similarityScore).toBeGreaterThanOrEqual(0.9);
    expect(outcome.evidence.map((item) => item.signal)).toContain("exact_source_record_match");
  });

  it("detects possible duplicates through similar title, owner, and due date", () => {
    const outcome = firstOutcome(run([candidate()], [record({ sourceRecordId: "other-source", externalMessageId: "other-message" })]));

    expect(outcome.outcome).toBe("possible_duplicate");
    expect(outcome.deduplicationConfidenceBand).toMatch(/High|Very High/);
    expect(outcome.evidence.map((item) => item.signal)).toEqual(
      expect.arrayContaining(["similar_title", "same_owner", "same_due_date"])
    );
  });

  it("detects related candidates through same conversation when not decisive", () => {
    const outcome = firstOutcome(
      run(
        [
          candidate({
            taskTitle: "Confirm QA room booking",
            nextAction: "Confirm the room booking for the QA readiness discussion.",
            context: "Same thread, different operational detail.",
            dueDate: null
          })
        ],
        [
          record({
            title: "Finalize deviation response package",
            nextAction: "Review final response package.",
            context: "Readiness review thread.",
            conversationId: "conversation-1",
            externalMessageId: "different-message"
          })
        ]
      )
    );

    expect(outcome.outcome).toBe("related_candidate");
    expect(outcome.humanReviewRequired).toBe(true);
    expect(outcome.humanReviewReason).toContain("Candidate is related by conversation but not a decisive duplicate.");
  });

  it("detects possible updates when owner or due date conflicts", () => {
    const outcome = firstOutcome(
      run(
        [
          candidate({
            owner: "Quality Lead",
            dueDate: "2026-07-08"
          })
        ],
        [record()]
      )
    );

    expect(outcome.outcome).toBe("possible_update");
    expect(outcome.humanReviewReason).toEqual(
      expect.arrayContaining(["Owner conflicts with a matched item.", "Due date conflicts with a matched item."])
    );
  });

  it("requires human review when the same source has different next actions", () => {
    const outcome = firstOutcome(
      run(
        [
          candidate({
            nextAction: "Ask the CFO to prepare investor talking points."
          })
        ],
        [record({ sourceRecordId: "source-record-1" })]
      )
    );

    expect(outcome.outcome).toBe("requires_human_review");
    expect(outcome.humanReviewReason).toContain("Same source has different next actions.");
  });

  it("requires human review for low confidence or high-risk candidates", () => {
    const lowConfidenceOutcome = firstOutcome(
      run([
        candidate({
          sourceRecordId: "source-record-3",
          confidenceScore: 0.32,
          riskLevel: "Low",
          businessImpact: "Team Productivity"
        })
      ])
    );
    const highRiskOutcome = firstOutcome(
      run([
        candidate({
          sourceRecordId: "source-record-3",
          confidenceScore: 0.9,
          riskLevel: "High",
          businessImpact: "Compliance Exposure"
        })
      ])
    );

    expect(lowConfidenceOutcome.outcome).toBe("requires_human_review");
    expect(lowConfidenceOutcome.humanReviewReason).toContain("Candidate confidence is low.");
    expect(highRiskOutcome.humanReviewRequired).toBe(true);
    expect(highRiskOutcome.humanReviewReason).toEqual(
      expect.arrayContaining(["Business impact is high.", "Risk level or priority is high."])
    );
  });

  it("supports batch deduplication between candidates in the same extraction batch", () => {
    const outcomes = run([
      candidate({ sourceRecordId: "source-record-1" }),
      candidate({ sourceRecordId: "source-record-2", taskTitle: "Approve deviation response package before QA review" })
    ]);

    expect(outcomes[0]?.matchedCandidateIds).toEqual(["candidate-2"]);
    expect(outcomes[1]?.matchedCandidateIds).toEqual(["candidate-1"]);
    expect(outcomes.every((outcome) => outcome.outcome === "possible_duplicate")).toBe(true);
  });

  it("can adapt existing task fixtures without modifying them", () => {
    const sourceTask = tasks[0];
    const taskLike = taskLikeRecordFromTaskIntelligence(sourceTask);
    const before = JSON.stringify(sourceTask);
    const outcome = firstOutcome(
      createTaskDeduplicationEngine().deduplicateCandidates({
        candidates: [
          candidate({
            taskTitle: sourceTask.title,
            nextAction: sourceTask.nextAction,
            owner: sourceTask.owner,
            requestor: sourceTask.requestor,
            company: sourceTask.companyOrBusinessUnit,
            businessUnit: sourceTask.companyOrBusinessUnit,
            context: sourceTask.context,
            dependencies: sourceTask.dependencies,
            stakeholders: sourceTask.stakeholders
          })
        ],
        existingRecords: [taskLike],
        now: () => fixedNow
      })
    );

    expect(outcome.matchedRecordIds).toEqual([sourceTask.id]);
    expect(JSON.stringify(sourceTask)).toBe(before);
  });

  it("does not mutate Source Records, Outlook, or external systems", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const sourceRecord = {
      id: "source-record-1",
      metadata: { retained: true },
      title: "Source record remains immutable"
    };
    const before = JSON.stringify(sourceRecord);

    run([candidate()], [record({ sourceRecordId: "source-record-1" })]);

    expect(JSON.stringify(sourceRecord)).toBe(before);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("keeps advisory outcomes free of secret-like source content", () => {
    const outcome = firstOutcome(
      run([
        candidate({
          taskTitle: "authorization bearer unsafe-token should not be echoed",
          context: "access_token: unsafe-token",
          nextAction: "Review source safely.",
          sourceRecordId: "source-record-3"
        })
      ])
    );
    const serialized = JSON.stringify(outcome);

    expect(serialized).not.toContain("unsafe-token");
    expect(serialized).not.toContain("authorization");
    expect(serialized).not.toContain("access_token");
  });
});
