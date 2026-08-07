import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTaskExtractionPromptBuilder,
  type AIGateway,
  type AIGatewayRequest,
  type AIGatewayResponse
} from "@/domains/ai";
import {
  TaskCandidateExtractionError,
  TaskCandidateExtractor,
  validateTaskCandidate,
  type TaskCandidate
} from "@/domains/tasks";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";

const fixedNow = new Date("2026-06-29T20:00:00.000Z");

function mockGateway(output: unknown = { mockMode: true }, calls: AIGatewayRequest[] = []): AIGateway {
  const response = <TOutput = unknown,>(request: AIGatewayRequest): AIGatewayResponse<TOutput> => ({
    requestId: request.requestId,
    correlationId: request.correlationId,
    useCase: request.useCase,
    provider: "mock",
    modelProfile: request.modelProfile,
    modelName: "mock-deterministic-v1",
    output: output as TOutput,
    rawOutputAvailable: false,
    validationStatus: "validated",
    createdAt: fixedNow.toISOString()
  });

  return {
    generateStructuredOutput: async <TOutput = unknown,>(request: AIGatewayRequest) => {
      calls.push(request);
      return response<TOutput>(request);
    },
    generateSummary: async <TOutput = unknown,>(request: AIGatewayRequest) => response<TOutput>(request),
    classifyContent: async <TOutput = unknown,>(request: AIGatewayRequest) => response<TOutput>(request)
  };
}

async function createSourceRecord(
  repository: InMemorySourceRecordRepository,
  overrides: Partial<Parameters<InMemorySourceRecordRepository["createSourceRecord"]>[0]> = {}
) {
  return repository.createSourceRecord({
    userId: "user-1",
    provider: "MICROSOFT_GRAPH",
    sourceType: "outlook_email",
    externalId: `message-${Math.random().toString(16).slice(2)}`,
    title: "Board packet review",
    sender: { name: "Alex Morgan", email: "alex.morgan@example.test", role: "sender" },
    participants: [{ name: "Founder", email: "founder@example.test", role: "recipient" }],
    receivedAt: new Date("2026-06-29T13:00:00.000Z"),
    bodyPreview: "Please review the board packet before the operating review.",
    importance: "normal",
    metadata: {
      company: "PharmDIQ",
      businessUnit: "Founder Office"
    },
    ingestionStatus: "Stored",
    ...overrides
  });
}

function extractor(repository: InMemorySourceRecordRepository, gateway: AIGateway = mockGateway()) {
  return new TaskCandidateExtractor({
    repository,
    aiGateway: gateway,
    now: () => fixedNow,
    modelProfile: "mock"
  });
}

describe("TaskCandidateExtractor", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("extracts a structured Task Candidate from a mock persisted Source Record", async () => {
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await createSourceRecord(repository);
    const result = await extractor(repository).extractFromRepository({
      userId: sourceRecord.userId,
      sourceRecordIds: [sourceRecord.id],
      correlationId: "corr-candidate"
    });

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toEqual(
      expect.objectContaining({
        taskTitle: "Prepare for meeting: Board packet review",
        sourceRecordId: sourceRecord.id,
        company: "PharmDIQ",
        businessUnit: "Founder Office",
        requestor: "Alex Morgan",
        stakeholders: ["Founder"],
        priority: "Low",
        riskLevel: "Low",
        businessImpact: "Team Productivity",
        llmProvider: "mock",
        modelProfile: "mock",
        modelVersion: "mock-deterministic-v1",
        promptVersion: "executive-task-intelligence-v1",
        createdAt: fixedNow.toISOString()
      })
    );
    expect(result.metadata).toEqual(
      expect.objectContaining({
        sourceRecordCount: 1,
        candidateCount: 1,
        persistence: "not_persisted",
        deduplicationStatus: "not_performed"
      })
    );
  });

  it("cannot load another user's Source Record by identifier", async () => {
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await createSourceRecord(repository, { userId: "user-a" });

    await expect(
      extractor(repository).extractFromRepository({
        userId: "user-b",
        sourceRecordIds: [sourceRecord.id],
        correlationId: "corr-cross-user"
      })
    ).rejects.toMatchObject({ code: "source_record_not_found", sourceRecordId: sourceRecord.id });
  });

  it("detects explicit task language", async () => {
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await createSourceRecord(repository, {
      title: "Quality review",
      bodyPreview: "Please complete the quality review by 2026-07-05."
    });

    const result = await extractor(repository).extractFromSourceRecord(sourceRecord, "corr-explicit");

    expect(result.candidate?.extractionReason).toBe("Task inferred from explicit request phrase.");
    expect(result.candidate?.dueDate).toBe("2026-07-05");
    expect(result.candidate?.confidenceScore).toBeGreaterThanOrEqual(0.5);
  });

  it("detects follow-up and waiting-on-third-party signals", async () => {
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await createSourceRecord(repository, {
      title: "Vendor qualification follow up",
      bodyPreview: "Follow up with the vendor. We are waiting on the third party response."
    });

    const result = await extractor(repository).extractFromSourceRecord(sourceRecord, "corr-follow-up");

    expect(result.candidate?.taskTitle).toContain("Follow up");
    expect(result.candidate?.dependencies).toEqual(["Third-party response"]);
    expect(result.candidate?.extractionReason).toBe("Follow up inferred from follow-up or waiting language.");
  });

  it("detects approval candidates", async () => {
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await createSourceRecord(repository, {
      title: "Approval needed",
      bodyPreview: "Need founder approval for the supplier qualification change."
    });

    const result = await extractor(repository).extractFromSourceRecord(sourceRecord, "corr-approval");

    expect(result.candidate?.taskTitle).toContain("Review approval request");
    expect(result.candidate?.nextAction).toContain("approval request");
    expect(result.candidate?.riskLevel).toBe("Moderate");
  });

  it("handles safe tomorrow deadline language", async () => {
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await createSourceRecord(repository, {
      title: "Investor update",
      bodyPreview: "Please prepare the investor update by tomorrow."
    });

    const result = await extractor(repository).extractFromSourceRecord(sourceRecord, "corr-tomorrow");

    expect(result.candidate?.dueDate).toBe("2026-06-30");
  });

  it("keeps uncertain candidates low confidence without invented critical fields", async () => {
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await createSourceRecord(repository, {
      title: "FYI",
      bodyPreview: "Sharing this for awareness.",
      importance: "normal",
      metadata: {}
    });

    const result = await extractor(repository).extractFromSourceRecord(sourceRecord, "corr-low");

    expect(result.candidate?.confidenceScore).toBeLessThan(0.5);
    expect(result.candidate?.priority).toBe("Low");
    expect(result.candidate?.riskLevel).toBe("Low");
    expect(result.candidate?.dueDate).toBeNull();
    expect(result.candidate?.owner).toBeNull();
    expect(result.candidate?.company).toBeNull();
    expect(result.candidate?.statusRecommendation).toBe("Candidate - Low Confidence Review Required");
  });

  it("integrates the task extraction prompt builder and AI Gateway abstraction", async () => {
    const repository = new InMemorySourceRecordRepository();
    const calls: AIGatewayRequest[] = [];
    const sourceRecord = await createSourceRecord(repository);
    const service = new TaskCandidateExtractor({
      repository,
      aiGateway: mockGateway({ mockMode: true }, calls),
      promptBuilder: createTaskExtractionPromptBuilder(() => fixedNow),
      now: () => fixedNow
    });

    const result = await service.extractFromSourceRecord(sourceRecord, "corr-integration");

    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual(
      expect.objectContaining({
        correlationId: "corr-integration",
        useCase: "task_candidate_extraction",
        modelProfile: "mock",
        outputSchema: expect.objectContaining({ name: "pharmdiq_task_candidate_extraction" })
      })
    );
    expect(result.promptPackage.sourceRecordIds).toEqual([sourceRecord.id]);
    expect(result.promptPackage.allowedOutputFormat).toContain("TaskCandidate");
  });

  it("handles invalid JSON from a gateway implementation safely", async () => {
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await createSourceRecord(repository);

    await expect(
      extractor(repository, mockGateway("{invalid-json")).extractFromSourceRecord(sourceRecord, "corr-invalid-json")
    ).rejects.toMatchObject({
      code: "invalid_ai_task_candidate_json",
      correlationId: "corr-invalid-json",
      sourceRecordId: sourceRecord.id
    });
  });

  it("validates required fields and confidence safety", async () => {
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await createSourceRecord(repository);
    const result = await extractor(repository).extractFromSourceRecord(sourceRecord, "corr-validation");
    const candidate = result.candidate as TaskCandidate;

    expect(() => validateTaskCandidate({ ...candidate, taskTitle: "" }, sourceRecord, "corr-validation")).toThrow(
      TaskCandidateExtractionError
    );
    expect(() =>
      validateTaskCandidate(
        { ...candidate, confidenceScore: 0.2, priority: "Critical", dueDate: "2026-07-05" },
        sourceRecord,
        "corr-validation"
      )
    ).toThrow(TaskCandidateExtractionError);
  });

  it("does not create Task records, deduplicate, mutate Source Records, or call real AI providers", async () => {
    const repository = new InMemorySourceRecordRepository();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const sourceRecord = await createSourceRecord(repository);
    const before = await repository.getSourceRecord({ userId: sourceRecord.userId, recordId: sourceRecord.id });

    const result = await extractor(repository).extractFromRepository({
      userId: sourceRecord.userId,
      sourceRecordIds: [sourceRecord.id],
      correlationId: "corr-boundary"
    });
    const after = await repository.getSourceRecord({ userId: sourceRecord.userId, recordId: sourceRecord.id });
    const candidate = result.candidates[0] as TaskCandidate & { id?: string; taskId?: string };

    expect(candidate.id).toBeUndefined();
    expect(candidate.taskId).toBeUndefined();
    expect(result.metadata.persistence).toBe("not_persisted");
    expect(result.metadata.deduplicationStatus).toBe("not_performed");
    expect(after).toEqual(before);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("keeps candidates and prompt packages free of secret-like source metadata", async () => {
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await createSourceRecord(repository, {
      metadata: {
        accessToken: "credential-marker-value",
        company: "PharmDIQ"
      }
    });

    const result = await extractor(repository).extractFromSourceRecord(sourceRecord, "corr-secret-scan");
    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain("credential-marker-value");
    expect(serialized).not.toContain("accessToken");
    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("Bearer");
  });
});
