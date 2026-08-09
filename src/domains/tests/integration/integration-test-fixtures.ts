import type { AIGatewayResponse, MockStructuredOutput } from "@/domains/ai";
import { buildAuditEvent, type AuditEvent } from "@/domains/audit";
import type {
  TaskCandidate,
  TaskCandidateConfidenceEvaluation,
  TaskDeduplicationOutcome,
  TaskLikeDeduplicationRecord
} from "@/domains/tasks";
import type { NormalizedOutlookEmail } from "@/lib/integrations/outlook-email-retrieval";
import type { CreateSourceRecordInput, SourceRecord } from "@/lib/source-records/source-record-repository";

export const integrationTestNow = new Date("2026-06-30T15:00:00.000Z");

export const integrationTestIds = {
  requestId: "request-integration-001",
  correlationId: "corr-integration-001",
  sourceRecordId: "source-record-integration-001",
  taskCandidateId: "task-candidate-integration-001",
  traceId: "trace-integration-001",
  auditEventId: "audit-integration-001"
};

export const integrationSecretMarkers = {
  authorizationHeader: "authorization: bearer unsafe-token",
  accessToken: "access_token=unsafe-token",
  refreshToken: "refresh_token=unsafe-token",
  apiKey: "api_key=unsafe-key",
  encryptionKey: "encryption_key=unsafe-key",
  rawProviderPayload: "{\"@odata.context\":\"fixture\",\"body\":{\"content\":\"FULL_MAILBOX_BODY_FIXTURE\"}}",
  mailboxBody: "FULL_MAILBOX_BODY_FIXTURE_SHOULD_NOT_FLOW"
};

export const mockMicrosoftGraphResponse = {
  value: [
    {
      id: "mock-graph-message-001",
      subject: "Executive approval and quality review",
      from: {
        emailAddress: {
          name: "Alex Morgan",
          address: "alex.morgan@example.test"
        }
      },
      toRecipients: [
        {
          emailAddress: {
            name: "Founder",
            address: "founder@example.test"
          }
        }
      ],
      ccRecipients: [],
      receivedDateTime: "2026-06-30T14:00:00.000Z",
      conversationId: "conversation-integration-001",
      importance: "high",
      bodyPreview: "Please review and approve the quality remediation summary by 2026-07-02.",
      webLink: "https://outlook.office.com/mail/mock-graph-message-001",
      hasAttachments: false,
      internetMessageId: "<mock-graph-message-001@example.test>"
    }
  ]
};

/** Creates a safe normalized Outlook email preview fixture without full mailbox body content. */
export function createMockOutlookEmailPreview(
  overrides: Partial<NormalizedOutlookEmail> = {}
): NormalizedOutlookEmail {
  return {
    messageId: "mock-graph-message-001",
    subject: "Executive approval and quality review",
    senderName: "Alex Morgan",
    senderEmail: "alex.morgan@example.test",
    recipients: [{ name: "Founder", email: "founder@example.test" }],
    ccRecipients: [],
    receivedDateTime: "2026-06-30T14:00:00.000Z",
    conversationId: "conversation-integration-001",
    importance: "high",
    bodyPreview: "Please review and approve the quality remediation summary by 2026-07-02.",
    webLink: "https://outlook.office.com/mail/mock-graph-message-001",
    hasAttachments: false,
    internetMessageId: "<mock-graph-message-001@example.test>",
    sourceType: "outlook_email",
    metadata: {
      provider: "MICROSOFT_GRAPH",
      selectedFields: [
        "id",
        "subject",
        "from",
        "toRecipients",
        "ccRecipients",
        "receivedDateTime",
        "conversationId",
        "importance",
        "bodyPreview",
        "webLink",
        "hasAttachments",
        "internetMessageId"
      ],
      normalizedAt: integrationTestNow.toISOString()
    },
    ...overrides
  };
}

/** Creates a safe Source Record create input for integration tests. */
export function createSourceRecordInputFixture(overrides: Partial<CreateSourceRecordInput> = {}): CreateSourceRecordInput {
  return {
    userId: "user-integration-001",
    provider: "MICROSOFT_GRAPH",
    sourceType: "outlook_email",
    externalId: "mock-graph-message-001",
    conversationId: "conversation-integration-001",
    title: "Executive approval and quality review",
    sender: { name: "Alex Morgan", email: "alex.morgan@example.test", role: "sender" },
    participants: [{ name: "Founder", email: "founder@example.test", role: "recipient" }],
    receivedAt: new Date("2026-06-30T14:00:00.000Z"),
    bodyPreview: "Please review and approve the quality remediation summary by 2026-07-02.",
    importance: "high",
    webLink: "https://outlook.office.com/mail/mock-graph-message-001",
    metadata: {
      company: "PharmDIQ",
      businessUnit: "Founder Office",
      internetMessageId: "<mock-graph-message-001@example.test>",
      provider: "MICROSOFT_GRAPH",
      fullMailboxBodyMarker: integrationSecretMarkers.mailboxBody
    },
    ingestionStatus: "Stored",
    ...overrides
  };
}

/** Creates an immutable Source Record fixture without requiring repository persistence. */
export function createSourceRecordFixture(overrides: Partial<SourceRecord> = {}): SourceRecord {
  return {
    id: integrationTestIds.sourceRecordId,
    userId: "user-integration-001",
    provider: "MICROSOFT_GRAPH",
    sourceType: "outlook_email",
    externalId: "mock-graph-message-001",
    conversationId: "conversation-integration-001",
    title: "Executive approval and quality review",
    sender: { name: "Alex Morgan", email: "alex.morgan@example.test", role: "sender" },
    participants: [{ name: "Founder", email: "founder@example.test", role: "recipient" }],
    receivedAt: new Date("2026-06-30T14:00:00.000Z"),
    bodyPreview: "Please review and approve the quality remediation summary by 2026-07-02.",
    importance: "high",
    webLink: "https://outlook.office.com/mail/mock-graph-message-001",
    metadata: {
      company: "PharmDIQ",
      businessUnit: "Founder Office",
      internetMessageId: "<mock-graph-message-001@example.test>",
      provider: "MICROSOFT_GRAPH"
    },
    ingestionStatus: "Stored",
    createdAt: integrationTestNow,
    updatedAt: integrationTestNow,
    ...overrides
  };
}

/** Creates an advisory Task Candidate fixture that is not a persisted Task record. */
export function createTaskCandidateFixture(overrides: Partial<TaskCandidate> = {}): TaskCandidate {
  const sourceRecordId = overrides.sourceRecordId ?? integrationTestIds.sourceRecordId;

  return {
    taskTitle: "Review approval request: Executive approval and quality review",
    summary: "Executive approval and quality review",
    description: "Please review and approve the quality remediation summary by 2026-07-02.",
    company: "PharmDIQ",
    businessUnit: "Founder Office",
    owner: null,
    requestor: "Alex Morgan",
    stakeholders: ["Founder"],
    priority: "High",
    dueDate: "2026-07-02",
    statusRecommendation: "Candidate - Ready for Human Review",
    context: "Approval needed for a compliance-sensitive quality remediation summary.",
    nextAction: "Review the approval request and confirm whether an owner, deadline, and approval path are needed.",
    dependencies: [],
    riskLevel: "High",
    businessImpact: "Compliance Exposure",
    confidenceScore: 0.78,
    extractionReason: "Approval candidate inferred from approval language.",
    llmProvider: "mock",
    modelProfile: "mock",
    modelVersion: "mock-deterministic-v1",
    promptVersion: "executive-task-intelligence-v1",
    createdAt: integrationTestNow.toISOString(),
    ...overrides,
    sourceRecordId
  };
}

/** Creates a safe mock AI Gateway response fixture. */
export function createMockAIGatewayResponse(
  overrides: Partial<AIGatewayResponse<MockStructuredOutput>> = {}
): AIGatewayResponse<MockStructuredOutput> {
  return {
    requestId: integrationTestIds.requestId,
    correlationId: integrationTestIds.correlationId,
    useCase: "task_candidate_extraction",
    provider: "mock",
    modelProfile: "mock",
    modelName: "mock-deterministic-v1",
    output: {
      mockMode: true,
      useCase: "task_candidate_extraction",
      schemaName: "pharmdiq_task_candidate_extraction",
      inputFingerprint: "mockfinger001",
      fields: {
        taskTitle: "mock_taskTitle_mockfinger001",
        summary: "mock_summary_mockfinger001"
      }
    },
    rawOutputAvailable: false,
    validationStatus: "validated",
    createdAt: integrationTestNow.toISOString(),
    ...overrides
  };
}

/** Creates a safe confidence evaluation fixture for cross-domain tests. */
export function createMockConfidenceResult(
  overrides: Partial<TaskCandidateConfidenceEvaluation> = {}
): TaskCandidateConfidenceEvaluation {
  return {
    confidenceScore: 0.78,
    normalizedConfidenceScore: 0.78,
    adjustedConfidenceScore: 0.74,
    confidenceBand: "Medium",
    isLowConfidence: false,
    requiresHumanReview: true,
    reviewReason: ["Missing owner", "Executive approval required", "Possible compliance sensitivity"],
    reviewPriority: "High",
    businessRulesApplied: [
      "source_evidence_required",
      "due_date_evidence_required",
      "owner_evidence_required",
      "next_action_specificity_required",
      "escalation_language_review",
      "executive_approval_review",
      "compliance_language_review"
    ],
    warnings: [
      "Candidate requires human review because owner is missing.",
      "Candidate contains executive approval language.",
      "Candidate contains compliance-sensitive language."
    ],
    validationStatus: "requires_review",
    businessRuleEvaluation: {
      requiresHumanReview: true,
      reviewReason: ["Missing owner", "Executive approval required", "Possible compliance sensitivity"],
      reviewPriority: "High",
      businessRulesApplied: [
        "source_evidence_required",
        "due_date_evidence_required",
        "owner_evidence_required",
        "next_action_specificity_required",
        "escalation_language_review",
        "executive_approval_review",
        "compliance_language_review"
      ],
      warnings: [
        "Candidate requires human review because owner is missing.",
        "Candidate contains executive approval language.",
        "Candidate contains compliance-sensitive language."
      ],
      validationStatus: "requires_review"
    },
    ...overrides
  };
}

/** Creates an advisory task-like record fixture for deduplication integration tests. */
export function createTaskLikeRecordFixture(
  overrides: Partial<TaskLikeDeduplicationRecord> = {}
): TaskLikeDeduplicationRecord {
  return {
    id: "task-like-record-001",
    sourceRecordId: integrationTestIds.sourceRecordId,
    conversationId: "conversation-integration-001",
    externalMessageId: "mock-graph-message-001",
    title: "Review approval request: Executive approval and quality review",
    nextAction: "Review the approval request and confirm whether an owner, deadline, and approval path are needed.",
    owner: "Founder Office",
    requestor: "Alex Morgan",
    company: "PharmDIQ",
    businessUnit: "Founder Office",
    dueDate: "2026-07-02",
    riskLevel: "High",
    businessImpact: "Compliance Exposure",
    context: "Approval needed for a compliance-sensitive quality remediation summary.",
    dependencies: [],
    stakeholders: ["Founder"],
    status: "In Review",
    ...overrides
  };
}

/** Creates a safe advisory deduplication outcome fixture without persistence. */
export function createMockDeduplicationOutcome(
  overrides: Partial<TaskDeduplicationOutcome> = {}
): TaskDeduplicationOutcome {
  return {
    candidateId: integrationTestIds.taskCandidateId,
    sourceRecordId: integrationTestIds.sourceRecordId,
    outcome: "possible_duplicate",
    matchedRecordIds: ["task-like-record-001"],
    matchedCandidateIds: [],
    similarityScore: 0.91,
    deduplicationConfidence: 0.91,
    deduplicationConfidenceBand: "Very High",
    humanReviewRequired: true,
    humanReviewReason: ["Review matched evidence before future task creation."],
    evidence: [
      {
        signal: "exact_source_record_match",
        score: 1,
        weight: 0.55,
        matchedRecordId: "task-like-record-001"
      }
    ],
    recommendedAction: "Review matched evidence before allowing any future task creation.",
    createdAt: integrationTestNow.toISOString(),
    ...overrides
  };
}

/** Creates a safe audit event fixture for integration tests. */
export function createMockAuditEvent(overrides: Partial<AuditEvent> = {}): AuditEvent {
  return buildAuditEvent(
    {
      eventId: integrationTestIds.auditEventId,
      requestId: integrationTestIds.requestId,
      correlationId: integrationTestIds.correlationId,
      eventType: "DeduplicationEvaluated",
      action: "deduplication_evaluated",
      component: "task-deduplication-engine",
      provider: "internal",
      sourceRecordIds: [integrationTestIds.sourceRecordId],
      taskCandidateIds: [integrationTestIds.taskCandidateId],
      deduplicationOutcome: "possible_duplicate",
      confidenceScore: 0.91,
      humanReviewRequired: true,
      metadata: {
        persistence: "in_memory",
        matchedRecordCount: 1
      },
      ...overrides
    },
    () => integrationTestNow
  );
}
