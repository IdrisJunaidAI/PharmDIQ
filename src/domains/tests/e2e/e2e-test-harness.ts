import { randomUUID } from "crypto";
import {
  AIGatewayError,
  createTaskExtractionPromptBuilder,
  type AIGateway,
  type AIGatewayRequest,
  type AIGatewayResponse
} from "@/domains/ai";
import { buildAuditEvent, createAuditService, type AuditEvent, type AuditRecordResponse } from "@/domains/audit";
import {
  createTaskDeduplicationEngine,
  evaluateTaskCandidateConfidence,
  generateTaskCandidateExplainabilityMetadata,
  TaskCandidateExtractor,
  type ConfidenceBand,
  type TaskCandidate,
  type TaskDeduplicationOutcome,
  type TaskDeduplicationOutcomeType,
  type TaskLikeDeduplicationRecord
} from "@/domains/tasks";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";
import {
  createE2EScenario,
  e2eIds,
  e2eTestNow,
  e2eUnsafeMarkers,
  type E2EScenario,
  type E2EWorkflowScenarioKind
} from "@/domains/tests/e2e/e2e-fixtures";
import {
  buildAuditEventForDeduplicationOutcome,
  sourceRecordSnapshot
} from "@/domains/tests/integration/integration-test-helpers";

/** Final safe workflow states emitted by the mock-first e2e harness. */
export type E2EWorkflowFinalStatus =
  | "advisory_ready"
  | "requires_human_review"
  | "rejected_for_security"
  | "failed_safely";

/** Safe serializable summary of one advisory e2e workflow run. */
export interface E2EWorkflowResult {
  workflowId: string;
  requestId: string;
  correlationId: string;
  sourceRecordId?: string;
  taskCandidateIds: string[];
  deduplicationOutcome?: TaskDeduplicationOutcomeType;
  confidenceScore?: number;
  confidenceBand?: ConfidenceBand;
  humanReviewRequired: boolean;
  humanReviewReasons: string[];
  auditEventIds: string[];
  warnings: string[];
  errors: string[];
  finalStatus: E2EWorkflowFinalStatus;
  externalMutationAttempted: boolean;
  taskRecordCreated: false;
  taskRecordUpdated: false;
  reviewQueuePersisted: false;
}

/** Full e2e workflow execution artifact used by tests to verify traceability and safety. */
export interface E2EWorkflowExecution {
  result: E2EWorkflowResult;
  sourceRecordBefore: ReturnType<typeof sourceRecordSnapshot>;
  sourceRecordAfter: ReturnType<typeof sourceRecordSnapshot>;
  gatewayRequests: AIGatewayRequest[];
  auditEvents: AuditEvent[];
  auditResponses: AuditRecordResponse[];
  candidate?: TaskCandidate;
  deduplicationOutcome?: TaskDeduplicationOutcome;
  existingRecordsBefore: string;
  existingRecordsAfter: string;
}

interface ControlledMockGatewayOptions {
  candidate?: Partial<TaskCandidate>;
  forceFailure?: boolean;
  forceInvalidJson?: boolean;
  requests: AIGatewayRequest[];
}

function isSecurityError(error: unknown) {
  return (
    error instanceof Error &&
    (/unsafe|secret|credential|provider payload|mailbox/i.test(error.message) ||
      /unsafe|secret|credential|payload/i.test("code" in error ? String(error.code) : ""))
  );
}

function safeErrorMessage(error: unknown) {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return "Unknown workflow error.";
}

function safeErrorCode(error: unknown) {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") return error.code;
  return error instanceof Error ? error.name : "unknown_error";
}

function redactUnsafeValue(value: unknown): unknown {
  if (typeof value === "string") {
    return Object.values(e2eUnsafeMarkers).reduce(
      (redacted, marker) => redacted.replaceAll(marker, "[REDACTED_E2E_UNSAFE_VALUE]"),
      value
    );
  }

  if (Array.isArray(value)) return value.map((item) => redactUnsafeValue(item));

  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, redactUnsafeValue(entry)]));
  }

  return value;
}

function safeSourceRecordSnapshot(record: Parameters<typeof sourceRecordSnapshot>[0]) {
  return redactUnsafeValue(sourceRecordSnapshot(record)) as ReturnType<typeof sourceRecordSnapshot>;
}

function linkedCandidateOutput(request: AIGatewayRequest, candidate: Partial<TaskCandidate> | undefined) {
  const sourceRecordId = request.metadata?.sourceRecordId;

  if (!candidate || typeof sourceRecordId !== "string") return candidate;

  return {
    ...candidate,
    sourceRecordId
  };
}

function createControlledMockGateway(options: ControlledMockGatewayOptions): AIGateway {
  const response = <TOutput,>(
    request: AIGatewayRequest,
    output: TOutput,
    validationStatus: AIGatewayResponse<TOutput>["validationStatus"] = "validated"
  ): AIGatewayResponse<TOutput> => ({
    requestId: request.requestId,
    correlationId: request.correlationId,
    useCase: request.useCase,
    provider: "mock",
    modelProfile: request.modelProfile,
    modelName: "mock-e2e-v1",
    output,
    rawOutputAvailable: false,
    validationStatus,
    createdAt: e2eTestNow.toISOString()
  });

  return {
    generateStructuredOutput: async <TOutput = unknown,>(request: AIGatewayRequest) => {
      options.requests.push(request);

      if (options.forceFailure) {
        throw new AIGatewayError({
          code: "e2e_mock_ai_failure",
          message: "Mock AI provider failed safely for e2e workflow testing.",
          requestId: request.requestId,
          correlationId: request.correlationId,
          provider: "mock"
        });
      }

      if (options.forceInvalidJson) {
        return response<TOutput>(request, "{not-valid-json" as TOutput);
      }

      return response<TOutput>(request, linkedCandidateOutput(request, options.candidate) as TOutput);
    },
    generateSummary: async <TOutput = unknown,>(request: AIGatewayRequest) => {
      options.requests.push(request);
      return response<TOutput>(request, { summary: "mock e2e summary" } as TOutput, "not_required");
    },
    classifyContent: async <TOutput = unknown,>(request: AIGatewayRequest) => {
      options.requests.push(request);
      return response<TOutput>(request, { label: "mock_e2e_label" } as TOutput, "not_required");
    }
  };
}

function sourceText(candidate: TaskCandidate) {
  return [candidate.summary, candidate.description, candidate.context, candidate.nextAction].filter(Boolean).join(" ");
}

function cloneTaskLikeRecords(records: TaskLikeDeduplicationRecord[] = []) {
  return records.map((record) => ({
    ...record,
    dependencies: [...(record.dependencies ?? [])],
    stakeholders: [...(record.stakeholders ?? [])]
  }));
}

function prepareExistingRecords(scenario: E2EScenario, sourceRecordId: string) {
  const records = cloneTaskLikeRecords(scenario.existingRecords);
  if (scenario.kind === "possible_duplicate") {
    return records.map((record) => ({
      ...record,
      sourceRecordId
    }));
  }
  return records;
}

function finalStatusFor(params: {
  confidenceHumanReview: boolean;
  deduplicationOutcome: TaskDeduplicationOutcome;
}) {
  if (params.confidenceHumanReview || params.deduplicationOutcome.humanReviewRequired) return "requires_human_review";
  return "advisory_ready";
}

function recordAuditChain(input: {
  workflowId: string;
  requestId: string;
  correlationId: string;
  sourceRecordId: string;
  taskCandidateId: string;
  candidate: TaskCandidate;
  confidenceScore: number;
  confidenceBand: ConfidenceBand;
  humanReviewRequired: boolean;
  humanReviewReasons: string[];
  deduplicationOutcome: TaskDeduplicationOutcome;
  forceAuditValidationFailure?: boolean;
}) {
  const auditService = createAuditService();

  if (input.forceAuditValidationFailure) {
    buildAuditEvent({
      eventType: "ValidationFailed",
      action: "",
      component: "e2e-workflow-harness",
      requestId: input.requestId,
      correlationId: input.correlationId
    });
  }

  const events = [
    buildAuditEvent(
      {
        eventId: `${input.workflowId}:prompt-built`,
        requestId: input.requestId,
        correlationId: input.correlationId,
        eventType: "PromptBuilt",
        action: "prompt_built",
        component: "task-extraction-prompt-builder",
        provider: "internal",
        sourceRecordIds: [input.sourceRecordId],
        metadata: {
          promptVersion: input.candidate.promptVersion
        }
      },
      () => e2eTestNow
    ),
    buildAuditEvent(
      {
        eventId: `${input.workflowId}:task-candidate-extracted`,
        requestId: input.requestId,
        correlationId: input.correlationId,
        eventType: "TaskCandidateExtracted",
        action: "task_candidate_extracted",
        component: "task-candidate-extractor",
        provider: "mock",
        sourceRecordIds: [input.sourceRecordId],
        taskCandidateIds: [input.taskCandidateId],
        confidenceScore: input.candidate.confidenceScore,
        metadata: {
          modelProfile: input.candidate.modelProfile,
          modelVersion: input.candidate.modelVersion
        }
      },
      () => e2eTestNow
    ),
    buildAuditEvent(
      {
        eventId: `${input.workflowId}:confidence-evaluated`,
        requestId: input.requestId,
        correlationId: input.correlationId,
        eventType: "ConfidenceEvaluated",
        action: "confidence_evaluated",
        component: "confidence-engine",
        provider: "internal",
        sourceRecordIds: [input.sourceRecordId],
        taskCandidateIds: [input.taskCandidateId],
        confidenceScore: input.confidenceScore,
        humanReviewRequired: input.humanReviewRequired,
        metadata: {
          confidenceBand: input.confidenceBand
        },
        warnings: input.humanReviewReasons
      },
      () => e2eTestNow
    ),
    buildAuditEvent(
      {
        eventId: `${input.workflowId}:explainability-prepared`,
        requestId: input.requestId,
        correlationId: input.correlationId,
        eventType: "ExplainabilityPrepared",
        action: "explainability_prepared",
        component: "explainability-engine",
        provider: "internal",
        sourceRecordIds: [input.sourceRecordId],
        taskCandidateIds: [input.taskCandidateId],
        metadata: {
          tracePrepared: true
        }
      },
      () => e2eTestNow
    ),
    buildAuditEventForDeduplicationOutcome(input.deduplicationOutcome, {
      eventId: `${input.workflowId}:deduplication-${input.deduplicationOutcome.outcome}`,
      requestId: input.requestId,
      correlationId: input.correlationId
    })
  ];

  const responses = auditService.recordMany(events);
  return {
    auditEvents: auditService.listEvents(),
    auditResponses: responses
  };
}

function safeFailureResult(input: {
  workflowId: string;
  requestId: string;
  correlationId: string;
  sourceRecordId?: string;
  error: unknown;
  auditEvents?: AuditEvent[];
  auditResponses?: AuditRecordResponse[];
}): E2EWorkflowExecution {
  const finalStatus = isSecurityError(input.error) ? "rejected_for_security" : "failed_safely";

  return {
    result: {
      workflowId: input.workflowId,
      requestId: input.requestId,
      correlationId: input.correlationId,
      sourceRecordId: input.sourceRecordId,
      taskCandidateIds: [],
      humanReviewRequired: false,
      humanReviewReasons: [],
      auditEventIds: input.auditEvents?.map((event) => event.eventId) ?? [],
      warnings: [],
      errors: [safeErrorMessage(input.error)],
      finalStatus,
      externalMutationAttempted: false,
      taskRecordCreated: false,
      taskRecordUpdated: false,
      reviewQueuePersisted: false
    },
    sourceRecordBefore: null,
    sourceRecordAfter: null,
    gatewayRequests: [],
    auditEvents: input.auditEvents ?? [],
    auditResponses: input.auditResponses ?? [],
    existingRecordsBefore: "[]",
    existingRecordsAfter: "[]"
  };
}

function validationFailureAudit(params: {
  workflowId: string;
  requestId: string;
  correlationId: string;
  sourceRecordId?: string;
  error: unknown;
}) {
  const auditService = createAuditService();
  const event = buildAuditEvent(
    {
      eventId: `${params.workflowId}:validation-failed`,
      requestId: params.requestId,
      correlationId: params.correlationId,
      eventType: "ValidationFailed",
      action: "workflow_validation_failed",
      component: "e2e-workflow-harness",
      provider: "internal",
      sourceRecordIds: params.sourceRecordId ? [params.sourceRecordId] : [],
      status: "Failed",
      errors: [safeErrorCode(params.error)]
    },
    () => e2eTestNow
  );
  const [response] = auditService.recordMany([event]);

  return {
    auditEvents: auditService.listEvents(),
    auditResponses: response ? [response] : []
  };
}

/** Executes the full advisory executive intelligence workflow with mock-only dependencies. */
export async function executeExecutiveIntelligenceWorkflow(
  scenarioInput: E2EWorkflowScenarioKind | E2EScenario
): Promise<E2EWorkflowExecution> {
  const scenario = typeof scenarioInput === "string" ? createE2EScenario(scenarioInput) : scenarioInput;
  const workflowId = scenario.workflowId ?? `${e2eIds.workflowId}:${scenario.kind}:${randomUUID()}`;
  const requestId = scenario.requestId ?? `${e2eIds.requestId}:${scenario.kind}`;
  const correlationId = scenario.correlationId ?? `${e2eIds.correlationId}:${scenario.kind}`;
  const taskCandidateId = scenario.taskCandidateId ?? `${e2eIds.taskCandidateId}:${scenario.kind}`;
  const gatewayRequests: AIGatewayRequest[] = [];
  const repository = new InMemorySourceRecordRepository();
  const sourceRecord = await repository.createSourceRecord(scenario.sourceRecordInput);
  const sourceRecordBefore = safeSourceRecordSnapshot(
    await repository.getSourceRecord({ userId: sourceRecord.userId, recordId: sourceRecord.id })
  );
  const gateway = createControlledMockGateway({
    candidate: scenario.candidate,
    forceFailure: scenario.forceGatewayFailure,
    forceInvalidJson: scenario.forceInvalidGatewayJson,
    requests: gatewayRequests
  });
  const existingRecords = prepareExistingRecords(scenario, sourceRecord.id);
  const existingRecordsBefore = JSON.stringify(existingRecords);

  try {
    const extractor = new TaskCandidateExtractor({
      repository,
      aiGateway: gateway,
      promptBuilder: createTaskExtractionPromptBuilder(() => e2eTestNow),
      now: () => e2eTestNow,
      modelProfile: "mock"
    });
    const extraction = await extractor.extractFromSourceRecord(sourceRecord, correlationId);
    const candidate = extraction.candidate as TaskCandidate;

    if (scenario.forceInvalidConfidence) candidate.confidenceScore = 1.2;

    const confidence = evaluateTaskCandidateConfidence(candidate, {
      sourceRecordIds: scenario.sourceEvidenceAvailable === false ? [] : [sourceRecord.id],
      sourceText: sourceText(candidate),
      dueDateEvidence: candidate.dueDate,
      ownerEvidence: candidate.owner
    });
    generateTaskCandidateExplainabilityMetadata({
      candidate,
      confidenceEvaluation: confidence,
      taskCandidateId,
      traceId: `${workflowId}:trace`,
      createdAt: e2eTestNow.toISOString(),
      evidence: {
        sourceRecordIds: scenario.sourceEvidenceAvailable === false ? [] : [sourceRecord.id],
        sourceText: sourceText(candidate),
        dueDateEvidence: candidate.dueDate,
        ownerEvidence: candidate.owner
      }
    });

    const deduplicationEngine = createTaskDeduplicationEngine();
    const [deduplicationOutcome] = scenario.forceDeduplicationFailure
      ? deduplicationEngine.deduplicateCandidates({ candidates: [undefined as unknown as TaskCandidate] })
      : deduplicationEngine.deduplicateCandidates({
          candidates: [candidate],
          existingRecords,
          candidateMetadata: {
            [candidate.sourceRecordId]: {
              candidateId: taskCandidateId,
              sourceRecordId: sourceRecord.id,
              conversationId: sourceRecord.conversationId,
              externalMessageId: sourceRecord.externalId,
              internetMessageId:
                typeof sourceRecord.metadata.internetMessageId === "string"
                  ? sourceRecord.metadata.internetMessageId
                  : undefined,
              sourceEvidenceAvailable: scenario.sourceEvidenceAvailable ?? true
            }
          },
          now: () => e2eTestNow
        });

    if (!deduplicationOutcome) throw new Error("Deduplication did not return an advisory outcome.");

    const audit = recordAuditChain({
      workflowId,
      requestId,
      correlationId,
      sourceRecordId: sourceRecord.id,
      taskCandidateId,
      candidate,
      confidenceScore: confidence.adjustedConfidenceScore,
      confidenceBand: confidence.confidenceBand,
      humanReviewRequired: confidence.requiresHumanReview || deduplicationOutcome.humanReviewRequired,
      humanReviewReasons: [...confidence.reviewReason, ...deduplicationOutcome.humanReviewReason],
      deduplicationOutcome,
      forceAuditValidationFailure: scenario.forceAuditValidationFailure
    });
    const sourceRecordAfter = safeSourceRecordSnapshot(
      await repository.getSourceRecord({ userId: sourceRecord.userId, recordId: sourceRecord.id })
    );
    const existingRecordsAfter = JSON.stringify(existingRecords);
    const humanReviewReasons = [...new Set([...confidence.reviewReason, ...deduplicationOutcome.humanReviewReason])];
    const humanReviewRequired = confidence.requiresHumanReview || deduplicationOutcome.humanReviewRequired;

    return {
      result: {
        workflowId,
        requestId,
        correlationId,
        sourceRecordId: sourceRecord.id,
        taskCandidateIds: [taskCandidateId],
        deduplicationOutcome: deduplicationOutcome.outcome,
        confidenceScore: confidence.adjustedConfidenceScore,
        confidenceBand: confidence.confidenceBand,
        humanReviewRequired,
        humanReviewReasons,
        auditEventIds: audit.auditEvents.map((event) => event.eventId),
        warnings: [...confidence.warnings, ...deduplicationOutcome.humanReviewReason],
        errors: [],
        finalStatus: finalStatusFor({
          confidenceHumanReview: confidence.requiresHumanReview,
          deduplicationOutcome
        }),
        externalMutationAttempted: false,
        taskRecordCreated: false,
        taskRecordUpdated: false,
        reviewQueuePersisted: false
      },
      sourceRecordBefore,
      sourceRecordAfter,
      gatewayRequests,
      auditEvents: audit.auditEvents,
      auditResponses: audit.auditResponses,
      candidate,
      deduplicationOutcome,
      existingRecordsBefore,
      existingRecordsAfter
    };
  } catch (error) {
    const sourceRecordAfter = safeSourceRecordSnapshot(
      await repository.getSourceRecord({ userId: sourceRecord.userId, recordId: sourceRecord.id })
    );
    const audit = validationFailureAudit({
      workflowId,
      requestId,
      correlationId,
      sourceRecordId: sourceRecord.id,
      error
    });
    const failed = safeFailureResult({
      workflowId,
      requestId,
      correlationId,
      sourceRecordId: sourceRecord.id,
      error,
      auditEvents: audit.auditEvents,
      auditResponses: audit.auditResponses
    });

    return {
      ...failed,
      sourceRecordBefore,
      sourceRecordAfter,
      gatewayRequests,
      existingRecordsBefore,
      existingRecordsAfter: JSON.stringify(existingRecords)
    };
  }
}
