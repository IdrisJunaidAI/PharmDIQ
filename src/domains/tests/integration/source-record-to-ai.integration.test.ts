import { afterEach, describe, expect, it, vi } from "vitest";
import { createTaskExtractionPromptBuilder } from "@/domains/ai";
import { TaskCandidateExtractor } from "@/domains/tasks";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";
import {
  createMockOutlookEmailPreview,
  createSourceRecordInputFixture,
  integrationTestIds,
  integrationTestNow,
  mockMicrosoftGraphResponse
} from "@/domains/tests/integration/integration-test-fixtures";
import {
  createRecordingMockGateway,
  expectNoUnsafeIntegrationLeak,
  sourceRecordSnapshot
} from "@/domains/tests/integration/integration-test-helpers";

describe("Source Record to AI integration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("moves source record metadata through Prompt Builder, mock AI Gateway, and Task Candidate Extraction safely", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await repository.createSourceRecord(createSourceRecordInputFixture());
    const before = sourceRecordSnapshot(
      await repository.getSourceRecord({ userId: sourceRecord.userId, recordId: sourceRecord.id })
    );
    const { gateway, requests } = createRecordingMockGateway();
    const extractor = new TaskCandidateExtractor({
      repository,
      aiGateway: gateway,
      promptBuilder: createTaskExtractionPromptBuilder(() => integrationTestNow),
      now: () => integrationTestNow,
      modelProfile: "mock"
    });

    const result = await extractor.extractFromRepository({
      userId: sourceRecord.userId,
      sourceRecordIds: [sourceRecord.id],
      correlationId: integrationTestIds.correlationId
    });
    const promptPackage = result.promptPackages[0];
    const candidate = result.candidates[0];
    const gatewayRequest = requests[0];
    const after = sourceRecordSnapshot(
      await repository.getSourceRecord({ userId: sourceRecord.userId, recordId: sourceRecord.id })
    );

    expect(result.candidates).toHaveLength(1);
    expect(result.metadata).toEqual(
      expect.objectContaining({
        correlationId: integrationTestIds.correlationId,
        sourceRecordCount: 1,
        candidateCount: 1,
        persistence: "not_persisted",
        deduplicationStatus: "not_performed"
      })
    );
    expect(promptPackage).toEqual(
      expect.objectContaining({
        useCase: "executive-task-intelligence",
        promptVersion: "executive-task-intelligence-v1",
        sourceRecordIds: [sourceRecord.id],
        correlationId: integrationTestIds.correlationId,
        redactionApplied: false
      })
    );
    expect(promptPackage?.metadata.safeMetadata).toEqual(
      expect.objectContaining({
        provider: "MICROSOFT_GRAPH",
        sourceType: "outlook_email",
        importance: "high",
        ingestionStatus: "Stored"
      })
    );
    expect(gatewayRequest).toEqual(
      expect.objectContaining({
        requestId: `task-candidate:${sourceRecord.id}:${integrationTestIds.correlationId}`,
        correlationId: integrationTestIds.correlationId,
        useCase: "task_candidate_extraction",
        modelProfile: "mock",
        input: promptPackage,
        metadata: expect.objectContaining({
          provider: "mock",
          sourceRecordId: sourceRecord.id,
          promptVersion: "executive-task-intelligence-v1"
        })
      })
    );
    expect(candidate).toEqual(
      expect.objectContaining({
        sourceRecordId: sourceRecord.id,
        company: "PharmDIQ",
        businessUnit: "Founder Office",
        llmProvider: "mock",
        modelProfile: "mock",
        modelVersion: "mock-deterministic-v1",
        promptVersion: "executive-task-intelligence-v1"
      })
    );
    expect((candidate as { id?: string; taskId?: string }).id).toBeUndefined();
    expect((candidate as { id?: string; taskId?: string }).taskId).toBeUndefined();
    expect(after).toEqual(before);
    expect(fetchSpy).not.toHaveBeenCalled();
    expectNoUnsafeIntegrationLeak({ promptPackage, candidate, gatewayRequest });
  });

  it("keeps Graph and Outlook fixtures metadata-only and mock-first", () => {
    const emailPreview = createMockOutlookEmailPreview();
    const serialized = JSON.stringify({ emailPreview, mockMicrosoftGraphResponse });

    expect(emailPreview.sourceType).toBe("outlook_email");
    expect(emailPreview.metadata.provider).toBe("MICROSOFT_GRAPH");
    expect(emailPreview.bodyPreview).toContain("Please review");
    expect(serialized).not.toContain("FULL_MAILBOX_BODY_FIXTURE");
    expect(serialized).not.toContain("mimeContent");
    expect(serialized).not.toContain("authorization");
  });
});
