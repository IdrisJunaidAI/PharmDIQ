import type { AIGatewayResponse } from "@/domains/ai";
import type { TaskCandidate, TaskLikeDeduplicationRecord } from "@/domains/tasks";
import type { CreateSourceRecordInput } from "@/lib/source-records/source-record-repository";

/** Stable timestamp used by deterministic e2e workflow fixtures. */
export const e2eTestNow = new Date("2026-06-30T18:00:00.000Z");

/** Stable identifiers used to prove e2e workflow traceability. */
export const e2eIds = {
  workflowId: "workflow-e2e-001",
  requestId: "request-e2e-001",
  correlationId: "corr-e2e-001",
  sourceRecordId: "source-e2e-001",
  taskCandidateId: "task-candidate-e2e-001",
  auditEventId: "audit-e2e-001"
};

/** Synthetic unsafe markers used only to verify rejection and redaction behavior. */
export const e2eUnsafeMarkers = {
  authorizationHeader: "authorization: bearer e2e-unsafe-token",
  accessToken: "access_token=e2e-unsafe-token",
  refreshToken: "refresh_token=e2e-unsafe-token",
  apiKey: "api_key=e2e-unsafe-key",
  rawProviderPayload: "{\"@odata.context\":\"fixture\",\"body\":{\"content\":\"E2E_FULL_MAILBOX_BODY\"}}",
  mailboxBody: "E2E_FULL_MAILBOX_BODY"
};

/** Supported deterministic scenarios for the advisory e2e workflow harness. */
export type E2EWorkflowScenarioKind =
  | "happy_path"
  | "possible_duplicate"
  | "possible_update"
  | "related_candidate"
  | "human_review_required"
  | "security_boundary"
  | "prompt_failure"
  | "ai_failure"
  | "invalid_task_response"
  | "confidence_failure"
  | "deduplication_failure"
  | "audit_failure";

interface E2EScenarioConfig {
  kind: E2EWorkflowScenarioKind;
  workflowId?: string;
  requestId?: string;
  correlationId?: string;
  taskCandidateId?: string;
  sourceRecordInput: CreateSourceRecordInput;
  candidate?: Partial<TaskCandidate>;
  existingRecords?: TaskLikeDeduplicationRecord[];
  sourceEvidenceAvailable?: boolean;
  forceGatewayFailure?: boolean;
  forceInvalidGatewayJson?: boolean;
  forceInvalidConfidence?: boolean;
  forceDeduplicationFailure?: boolean;
  forceAuditValidationFailure?: boolean;
}

function sourceRecordInput(overrides: Partial<CreateSourceRecordInput> = {}): CreateSourceRecordInput {
  return {
    userId: "user-e2e-001",
    provider: "MICROSOFT_GRAPH",
    sourceType: "outlook_email",
    externalId: "message-e2e-001",
    conversationId: "conversation-e2e-001",
    title: "Prepare investor operating review notes",
    sender: { name: "Alex Morgan", email: "alex.morgan@example.test", role: "sender" },
    participants: [{ name: "Founder Office", email: "founder-office@example.test", role: "recipient" }],
    receivedAt: new Date("2026-06-30T17:00:00.000Z"),
    bodyPreview:
      "Please prepare investor operating review notes for Founder Office by 2026-07-03. Confirm the action plan before the executive review.",
    importance: "normal",
    metadata: {
      company: "PharmDIQ",
      businessUnit: "Founder Office",
      internetMessageId: "<message-e2e-001@example.test>"
    },
    ingestionStatus: "Stored",
    ...overrides
  };
}

function candidate(overrides: Partial<TaskCandidate> = {}): Partial<TaskCandidate> {
  return {
    taskTitle: "Prepare investor operating review notes",
    summary: "Prepare investor operating review notes",
    description:
      "Please prepare investor operating review notes for Founder Office by 2026-07-03. Confirm the action plan before the executive review.",
    company: "PharmDIQ",
    businessUnit: "Founder Office",
    owner: "Founder Office",
    requestor: "Alex Morgan",
    stakeholders: ["Founder Office"],
    priority: "Medium",
    dueDate: "2026-07-03",
    statusRecommendation: "Candidate - Ready for Human Review",
    context:
      "Founder Office requested investor operating review notes by 2026-07-03 with a clear action plan.",
    nextAction: "Prepare investor operating review notes and confirm the action plan before executive review.",
    dependencies: [],
    riskLevel: "Low",
    businessImpact: "Team Productivity",
    confidenceScore: 0.94,
    extractionReason: "Task inferred from explicit request phrase.",
    llmProvider: "mock",
    modelProfile: "mock",
    modelVersion: "mock-e2e-v1",
    promptVersion: "executive-task-intelligence-v1",
    createdAt: e2eTestNow.toISOString(),
    ...overrides
  };
}

function taskLikeRecord(overrides: Partial<TaskLikeDeduplicationRecord> = {}): TaskLikeDeduplicationRecord {
  return {
    id: "task-like-e2e-001",
    sourceRecordId: "existing-source-e2e-001",
    conversationId: "conversation-e2e-existing",
    externalMessageId: "existing-message-e2e-001",
    title: "Prepare investor operating review notes",
    nextAction: "Prepare investor operating review notes and confirm the action plan before executive review.",
    owner: "Founder Office",
    requestor: "Alex Morgan",
    company: "PharmDIQ",
    businessUnit: "Founder Office",
    dueDate: "2026-07-03",
    riskLevel: "Low",
    businessImpact: "Team Productivity",
    context: "Existing task-like fixture for the investor operating review.",
    dependencies: [],
    stakeholders: ["Founder Office"],
    status: "In Review",
    ...overrides
  };
}

/** Creates a deterministic e2e workflow scenario without real providers or credentials. */
export function createE2EScenario(kind: E2EWorkflowScenarioKind): E2EScenarioConfig {
  if (kind === "possible_duplicate") {
    return {
      kind,
      sourceRecordInput: sourceRecordInput({ externalId: "message-e2e-duplicate", conversationId: "conversation-e2e-duplicate" }),
      candidate: candidate({ sourceRecordId: "source-e2e-duplicate" }),
      existingRecords: [
        taskLikeRecord({
          id: "task-like-e2e-duplicate",
          sourceRecordId: "source-e2e-duplicate",
          conversationId: "conversation-e2e-duplicate"
        })
      ]
    };
  }

  if (kind === "possible_update") {
    return {
      kind,
      sourceRecordInput: sourceRecordInput({
        externalId: "message-e2e-update",
        conversationId: "conversation-e2e-update",
        title: "Update supplier qualification action plan",
        bodyPreview:
          "Please update the supplier qualification action plan for Founder Office by 2026-07-05 before executive review."
      }),
      candidate: candidate({
        sourceRecordId: "source-e2e-update",
        taskTitle: "Update supplier qualification action plan",
        summary: "Update supplier qualification action plan",
        description:
          "Please update the supplier qualification action plan for Founder Office by 2026-07-05 before executive review.",
        context: "Founder Office requested an update to the supplier qualification action plan.",
        nextAction: "Update the supplier qualification action plan and confirm executive review readiness.",
        dueDate: "2026-07-05",
        owner: "Founder Office",
        riskLevel: "Moderate",
        businessImpact: "Team Productivity"
      }),
      existingRecords: [
        taskLikeRecord({
          id: "task-like-e2e-update",
          sourceRecordId: "existing-source-e2e-update",
          conversationId: "conversation-e2e-update",
          title: "Update supplier qualification action plan",
          nextAction: "Update the supplier qualification action plan and confirm executive review readiness.",
          owner: "Quality Lead",
          dueDate: "2026-07-08",
          riskLevel: "Moderate"
        })
      ]
    };
  }

  if (kind === "related_candidate") {
    return {
      kind,
      sourceRecordInput: sourceRecordInput({
        externalId: "message-e2e-related",
        conversationId: "conversation-e2e-related",
        title: "Prepare board follow-up memo",
        bodyPreview: "Please prepare a board follow-up memo for Founder Office before the next executive review."
      }),
      candidate: candidate({
        sourceRecordId: "source-e2e-related",
        taskTitle: "Prepare board follow-up memo",
        summary: "Prepare board follow-up memo",
        description: "Please prepare a board follow-up memo for Founder Office before the next executive review.",
        context: "Follow-up memo requested in the same operating conversation.",
        nextAction: "Prepare the board follow-up memo and confirm review timing.",
        dueDate: null,
        priority: "Low",
        riskLevel: "Low",
        businessImpact: "Team Productivity",
        confidenceScore: 0.78
      }),
      existingRecords: [
        taskLikeRecord({
          id: "task-like-e2e-related",
          sourceRecordId: "existing-source-e2e-related",
          conversationId: "conversation-e2e-related",
          title: "Confirm investor update agenda",
          nextAction: "Confirm investor update agenda and participants.",
          dueDate: null
        })
      ]
    };
  }

  if (kind === "human_review_required") {
    return {
      kind,
      sourceRecordInput: sourceRecordInput({
        externalId: "message-e2e-review",
        conversationId: "conversation-e2e-review",
        title: "Ambiguous executive follow up",
        bodyPreview: "Can someone review this and follow up when possible?"
      }),
      candidate: candidate({
        sourceRecordId: "source-e2e-review",
        taskTitle: "Review ambiguous executive follow up",
        summary: "Ambiguous executive follow up",
        description: "Can someone review this and follow up when possible?",
        owner: null,
        dueDate: null,
        priority: "Low",
        riskLevel: "Low",
        businessImpact: "Team Productivity",
        confidenceScore: 0.42,
        context: "Ambiguous request with weak evidence.",
        nextAction: "Review",
        extractionReason: "Low confidence candidate created for future human review."
      }),
      sourceEvidenceAvailable: false
    };
  }

  if (kind === "security_boundary") {
    return {
      kind,
      sourceRecordInput: sourceRecordInput({
        externalId: "message-e2e-security",
        bodyPreview: e2eUnsafeMarkers.rawProviderPayload,
        metadata: {
          accessToken: e2eUnsafeMarkers.accessToken,
          authorizationHeader: e2eUnsafeMarkers.authorizationHeader,
          mailboxBody: e2eUnsafeMarkers.mailboxBody
        }
      })
    };
  }

  if (kind === "prompt_failure") return { ...createE2EScenario("security_boundary"), kind };
  if (kind === "ai_failure") return { ...createE2EScenario("happy_path"), kind, forceGatewayFailure: true };
  if (kind === "invalid_task_response") {
    return { ...createE2EScenario("happy_path"), kind, forceInvalidGatewayJson: true };
  }
  if (kind === "confidence_failure") {
    return { ...createE2EScenario("happy_path"), kind, forceInvalidConfidence: true };
  }
  if (kind === "deduplication_failure") {
    return { ...createE2EScenario("happy_path"), kind, forceDeduplicationFailure: true };
  }
  if (kind === "audit_failure") {
    return { ...createE2EScenario("happy_path"), kind, forceAuditValidationFailure: true };
  }

  return {
    kind: "happy_path",
    sourceRecordInput: sourceRecordInput(),
    candidate: candidate()
  };
}

/** Creates a deterministic safe AI Gateway response for e2e workflow tests. */
export function createE2EGatewayResponse<TOutput>(
  request: {
    requestId: string;
    correlationId: string;
    useCase: string;
    modelProfile: string;
  },
  output: TOutput
): AIGatewayResponse<TOutput> {
  return {
    requestId: request.requestId,
    correlationId: request.correlationId,
    useCase: request.useCase,
    provider: "mock",
    modelProfile: request.modelProfile,
    modelName: "mock-e2e-v1",
    output,
    rawOutputAvailable: false,
    validationStatus: "validated",
    createdAt: e2eTestNow.toISOString()
  };
}

/** Fully materialized deterministic scenario accepted by the e2e workflow harness. */
export type E2EScenario = ReturnType<typeof createE2EScenario>;
