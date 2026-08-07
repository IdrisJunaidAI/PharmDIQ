import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAIGateway,
  createBasePromptBuilder,
  type AIGateway,
  type AIGatewayRequest,
  type AIGatewayResponse
} from "@/domains/ai";
import { buildAuditEvent } from "@/domains/audit";
import {
  createTaskDeduplicationEngine,
  normalizeConfidenceScore,
  TaskCandidateExtractor,
  type TaskCandidate
} from "@/domains/tasks";
import { getHealthSnapshot } from "@/lib/health";
import { MicrosoftGraphClient, MicrosoftGraphConfigurationError } from "@/lib/integrations/microsoft-graph-client";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";
import {
  SourceRecordPersistenceError,
  transitionSourceRecordStatus
} from "@/lib/source-records/source-record-service";
import {
  createSourceRecordInputFixture,
  createTaskCandidateFixture,
  integrationSecretMarkers,
  integrationTestIds,
  integrationTestNow
} from "@/domains/tests/integration/integration-test-fixtures";
import {
  createNeverUsedCredentialRepository,
  expectNoUnsafeIntegrationLeak,
  sourceRecordSnapshot
} from "@/domains/tests/integration/integration-test-helpers";

function invalidJsonGateway(calls: AIGatewayRequest[] = []): AIGateway {
  const response = <TOutput,>(
    request: AIGatewayRequest,
    output: TOutput,
    validationStatus: AIGatewayResponse<TOutput>["validationStatus"] = "not_required"
  ): AIGatewayResponse<TOutput> => ({
    requestId: request.requestId,
    correlationId: request.correlationId,
    useCase: request.useCase,
    provider: "mock",
    modelProfile: request.modelProfile,
    modelName: "mock-deterministic-v1",
    output,
    rawOutputAvailable: false,
    validationStatus,
    createdAt: integrationTestNow.toISOString()
  });

  return {
    generateStructuredOutput: async <TOutput = unknown,>(request: AIGatewayRequest) => {
      calls.push(request);
      return response<TOutput>(request, "{not-json" as TOutput, "validated");
    },
    generateSummary: async <TOutput = unknown,>(request: AIGatewayRequest) =>
      response<TOutput>(request, "safe summary" as TOutput),
    classifyContent: async <TOutput = unknown,>(request: AIGatewayRequest) =>
      response<TOutput>(request, { label: "safe" } as TOutput)
  };
}

function safeErrorShape(error: unknown) {
  if (error && typeof error === "object" && "toJSON" in error && typeof error.toJSON === "function") {
    return error.toJSON() as unknown;
  }

  return {
    name: error instanceof Error ? error.name : "UnknownError",
    message: error instanceof Error ? error.message : "Unknown error"
  };
}

describe("Error propagation integration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps cross-boundary errors typed, correlated, and secret-safe without external mutation", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const capturedErrors: unknown[] = [];
    const graphClient = new MicrosoftGraphClient({
      credentialRepository: createNeverUsedCredentialRepository(),
      fetchImpl: fetchSpy as unknown as typeof fetch
    });

    await graphClient
      .request({
        userId: "user-integration-001",
        providerAccountId: "provider-account-001",
        method: "GET",
        path: "https://graph.microsoft.com/v1.0/me/messages",
        correlationId: integrationTestIds.correlationId
      })
      .catch((error: unknown) => {
        capturedErrors.push(error);
        expect(error).toBeInstanceOf(MicrosoftGraphConfigurationError);
      });

    try {
      transitionSourceRecordStatus("Stored", "Pending", integrationTestIds.correlationId);
    } catch (error) {
      capturedErrors.push(error);
      expect(error).toBeInstanceOf(SourceRecordPersistenceError);
    }

    try {
      createBasePromptBuilder(() => integrationTestNow).buildPrompt({
        useCase: "executive-task-intelligence",
        content: integrationSecretMarkers.rawProviderPayload,
        sourceRecordIds: [integrationTestIds.sourceRecordId],
        correlationId: integrationTestIds.correlationId
      });
    } catch (error) {
      capturedErrors.push(error);
    }

    await createAIGateway()
      .generateStructuredOutput({
        requestId: integrationTestIds.requestId,
        correlationId: integrationTestIds.correlationId,
        useCase: "security-boundary",
        modelProfile: "placeholder",
        input: {
          marker: integrationSecretMarkers.accessToken
        },
        metadata: {
          provider: "openai"
        }
      })
      .catch((error: unknown) => {
        capturedErrors.push(error);
      });

    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await repository.createSourceRecord(createSourceRecordInputFixture());
    const before = sourceRecordSnapshot(
      await repository.getSourceRecord({ userId: sourceRecord.userId, recordId: sourceRecord.id })
    );
    const extractor = new TaskCandidateExtractor({
      repository,
      aiGateway: invalidJsonGateway(),
      now: () => integrationTestNow
    });

    await extractor.extractFromSourceRecord(sourceRecord, integrationTestIds.correlationId).catch((error: unknown) => {
      capturedErrors.push(error);
    });

    try {
      normalizeConfidenceScore(1.2);
    } catch (error) {
      capturedErrors.push(error);
    }

    try {
      buildAuditEvent({
        eventType: "ValidationFailed",
        action: "validation_failed",
        component: "error-propagation-test",
        warnings: [integrationSecretMarkers.authorizationHeader]
      });
    } catch (error) {
      capturedErrors.push(error);
    }

    const lowConfidenceCandidate = createTaskCandidateFixture({
      sourceRecordId: "source-error-low-confidence",
      confidenceScore: 0.42,
      priority: "Low",
      riskLevel: "Low",
      businessImpact: "Team Productivity"
    });
    const [deduplicationOutcome] = createTaskDeduplicationEngine().deduplicateCandidates({
      candidates: [lowConfidenceCandidate],
      now: () => integrationTestNow
    });
    const health = getHealthSnapshot(
      {
        NODE_ENV: "test",
        MICROSOFT_CLIENT_SECRET: integrationSecretMarkers.accessToken,
        OPENAI_API_KEY: integrationSecretMarkers.apiKey
      },
      integrationTestNow
    );
    const after = sourceRecordSnapshot(
      await repository.getSourceRecord({ userId: sourceRecord.userId, recordId: sourceRecord.id })
    );

    expect(capturedErrors.map((error) => (error instanceof Error ? error.name : "UnknownError"))).toEqual(
      expect.arrayContaining([
        "MicrosoftGraphConfigurationError",
        "SourceRecordPersistenceError",
        "PromptBuilderValidationError",
        "AIProviderUnavailableError",
        "TaskCandidateExtractionError",
        "ConfidenceValidationError",
        "AuditValidationError"
      ])
    );
    expect(capturedErrors.map(safeErrorShape)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ correlationId: integrationTestIds.correlationId }),
        expect.objectContaining({ requestId: integrationTestIds.requestId })
      ])
    );
    expect(deduplicationOutcome).toEqual(
      expect.objectContaining({
        outcome: "requires_human_review",
        humanReviewRequired: true
      })
    );
    expect(health.integrationTestReadiness.status).toBe("healthy");
    expect(after).toEqual(before);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect((lowConfidenceCandidate as TaskCandidate & { id?: string; taskId?: string }).id).toBeUndefined();
    expect((lowConfidenceCandidate as TaskCandidate & { id?: string; taskId?: string }).taskId).toBeUndefined();
    expectNoUnsafeIntegrationLeak({
      errors: capturedErrors.map(safeErrorShape),
      deduplicationOutcome,
      health
    });
  });
});
