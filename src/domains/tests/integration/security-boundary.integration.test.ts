import { afterEach, describe, expect, it, vi } from "vitest";
import { createBasePromptBuilder, PromptBuilderValidationError, createTaskExtractionPromptBuilder } from "@/domains/ai";
import { AuditValidationError, buildAuditEvent } from "@/domains/audit";
import { TaskCandidateExtractor } from "@/domains/tasks";
import { InMemorySourceRecordRepository } from "@/lib/source-records/source-record-repository";
import {
  createSourceRecordInputFixture,
  integrationSecretMarkers,
  integrationTestIds,
  integrationTestNow
} from "@/domains/tests/integration/integration-test-fixtures";
import {
  createRecordingMockGateway,
  expectNoUnsafeIntegrationLeak
} from "@/domains/tests/integration/integration-test-helpers";

describe("Security boundary integration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("redacts sensitive prompt text and metadata before AI Gateway usage", () => {
    const prompt = createBasePromptBuilder(() => integrationTestNow).buildPrompt({
      promptId: "prompt-security-boundary",
      useCase: "executive-task-intelligence",
      content: `Please review this approval request. ${integrationSecretMarkers.authorizationHeader}`,
      sourceRecordIds: [integrationTestIds.sourceRecordId],
      correlationId: integrationTestIds.correlationId,
      metadata: {
        safeBusinessUnit: "Founder Office",
        accessToken: integrationSecretMarkers.accessToken,
        authorizationHeader: integrationSecretMarkers.authorizationHeader,
        encryptionKey: integrationSecretMarkers.encryptionKey
      }
    });

    expect(prompt.redactionApplied).toBe(true);
    expect(prompt.inputSummary).toContain("[REDACTED]");
    expect(prompt.metadata.safeMetadata).toEqual({ safeBusinessUnit: "Founder Office" });
    expect(prompt.metadata.redactedMetadataKeys).toEqual(
      expect.arrayContaining(["accessToken", "authorizationHeader", "encryptionKey"])
    );
    expectNoUnsafeIntegrationLeak(prompt);
  });

  it("rejects raw provider payloads and unsafe audit metadata", () => {
    expect(() =>
      createBasePromptBuilder(() => integrationTestNow).buildPrompt({
        useCase: "executive-task-intelligence",
        content: integrationSecretMarkers.rawProviderPayload,
        sourceRecordIds: [integrationTestIds.sourceRecordId],
        correlationId: integrationTestIds.correlationId
      })
    ).toThrow(PromptBuilderValidationError);

    expect(() =>
      buildAuditEvent({
        eventType: "ValidationFailed",
        action: "validation_failed",
        component: "security-boundary-test",
        metadata: {
          accessToken: integrationSecretMarkers.accessToken
        }
      })
    ).toThrow(AuditValidationError);

    expect(() =>
      buildAuditEvent({
        eventType: "ValidationFailed",
        action: "validation_failed",
        component: "security-boundary-test",
        warnings: [integrationSecretMarkers.authorizationHeader]
      })
    ).toThrow(AuditValidationError);
  });

  it("excludes private source metadata from the Source Record to AI extraction path", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const repository = new InMemorySourceRecordRepository();
    const sourceRecord = await repository.createSourceRecord(
      createSourceRecordInputFixture({
        metadata: {
          company: "PharmDIQ",
          accessToken: integrationSecretMarkers.accessToken,
          refreshToken: integrationSecretMarkers.refreshToken,
          authorizationHeader: integrationSecretMarkers.authorizationHeader,
          rawProviderPayload: integrationSecretMarkers.rawProviderPayload,
          privateCredentialMetadata: "credential-fixture-marker"
        }
      })
    );
    const { gateway } = createRecordingMockGateway();
    const extractor = new TaskCandidateExtractor({
      repository,
      aiGateway: gateway,
      promptBuilder: createTaskExtractionPromptBuilder(() => integrationTestNow),
      now: () => integrationTestNow,
      modelProfile: "mock"
    });

    const result = await extractor.extractFromSourceRecord(sourceRecord, integrationTestIds.correlationId);

    expect(result.promptPackage.metadata.safeMetadata).toEqual(
      expect.objectContaining({
        provider: "MICROSOFT_GRAPH",
        sourceType: "outlook_email"
      })
    );
    expect(result.promptPackage.metadata.safeMetadata).not.toHaveProperty("accessToken");
    expect(result.promptPackage.metadata.safeMetadata).not.toHaveProperty("rawProviderPayload");
    expect(result.candidate?.sourceRecordId).toBe(sourceRecord.id);
    expect(fetchSpy).not.toHaveBeenCalled();
    expectNoUnsafeIntegrationLeak(result);
    expect(JSON.stringify(result)).not.toContain("privateCredentialMetadata");
    expect(JSON.stringify(result)).not.toContain("credential-fixture-marker");
  });
});
