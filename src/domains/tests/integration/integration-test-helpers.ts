import { isValidElement, type ReactNode } from "react";
import { expect } from "vitest";
import {
  MockAIProvider,
  ProviderAgnosticAIGateway,
  AIProviderRegistry,
  type AIGatewayRequest,
  type AIProviderResult,
  type MockClassificationOutput,
  type MockStructuredOutput,
  type MockSummaryOutput
} from "@/domains/ai";
import { buildAuditEvent, type AuditEvent, type AuditEventType } from "@/domains/audit";
import type { TaskDeduplicationOutcome } from "@/domains/tasks";
import type { CredentialRepository } from "@/lib/credentials/credential-repository";
import type { SourceRecord } from "@/lib/source-records/source-record-repository";
import {
  integrationSecretMarkers,
  integrationTestIds,
  integrationTestNow
} from "@/domains/tests/integration/integration-test-fixtures";

/** Mock AI provider that records requests while still using deterministic mock output. */
export class RecordingMockAIProvider extends MockAIProvider {
  readonly requests: AIGatewayRequest[] = [];

  override async generateStructuredOutput<TOutput = MockStructuredOutput>(
    request: AIGatewayRequest
  ): Promise<AIProviderResult<TOutput>> {
    this.requests.push(request);
    return super.generateStructuredOutput<TOutput>(request);
  }

  override async generateSummary<TOutput = MockSummaryOutput>(
    request: AIGatewayRequest
  ): Promise<AIProviderResult<TOutput>> {
    this.requests.push(request);
    return super.generateSummary<TOutput>(request);
  }

  override async classifyContent<TOutput = MockClassificationOutput>(
    request: AIGatewayRequest
  ): Promise<AIProviderResult<TOutput>> {
    this.requests.push(request);
    return super.classifyContent<TOutput>(request);
  }
}

/** Creates an AI Gateway backed only by a recording deterministic mock provider. */
export function createRecordingMockGateway(now: () => Date = () => integrationTestNow) {
  const provider = new RecordingMockAIProvider();
  const registry = new AIProviderRegistry([provider]);

  return {
    gateway: new ProviderAgnosticAIGateway(registry, { now }),
    provider,
    requests: provider.requests
  };
}

/** Creates a serializable snapshot for proving Source Records were not mutated. */
export function sourceRecordSnapshot(record: SourceRecord | null) {
  if (!record) return null;

  return {
    ...record,
    sender: { ...record.sender },
    participants: record.participants.map((participant) => ({ ...participant })),
    metadata: { ...record.metadata },
    receivedAt: record.receivedAt?.toISOString(),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString()
  };
}

/** Verifies that synthetic unsafe fixture markers did not leak into safe outputs. */
export function expectNoUnsafeIntegrationLeak(value: unknown) {
  const serialized = JSON.stringify(value);

  Object.values(integrationSecretMarkers).forEach((marker) => {
    expect(serialized).not.toContain(marker);
  });
  expect(serialized).not.toMatch(/authorization\s*:\s*bearer/i);
  expect(serialized).not.toMatch(/access_token=/i);
  expect(serialized).not.toMatch(/refresh_token=/i);
  expect(serialized).not.toMatch(/api_key=/i);
  expect(serialized).not.toMatch(/encryption_key=/i);
  expect(serialized).not.toContain("FULL_MAILBOX_BODY_FIXTURE");
}

function deduplicationEventType(outcome: TaskDeduplicationOutcome): AuditEventType {
  if (outcome.outcome === "possible_duplicate") return "PossibleDuplicateDetected";
  if (outcome.outcome === "possible_update") return "PossibleUpdateDetected";
  if (outcome.outcome === "related_candidate") return "RelatedCandidateDetected";
  if (outcome.outcome === "requires_human_review") return "HumanReviewRequired";
  return "DeduplicationEvaluated";
}

/** Builds a safe audit event from an advisory deduplication outcome. */
export function buildAuditEventForDeduplicationOutcome(
  outcome: TaskDeduplicationOutcome,
  overrides: Partial<AuditEvent> = {}
) {
  return buildAuditEvent(
    {
      eventId: overrides.eventId,
      requestId: overrides.requestId ?? integrationTestIds.requestId,
      correlationId: overrides.correlationId ?? integrationTestIds.correlationId,
      eventType: overrides.eventType ?? deduplicationEventType(outcome),
      action: "deduplication_outcome_evaluated",
      component: "task-deduplication-engine",
      provider: "internal",
      status: overrides.status,
      actor: overrides.actor ?? { type: "service", label: "Task Deduplication Engine" },
      sourceRecordIds: [outcome.sourceRecordId],
      taskCandidateIds: outcome.candidateId ? [outcome.candidateId] : [],
      deduplicationOutcome: outcome.outcome,
      confidenceScore: outcome.deduplicationConfidence,
      humanReviewRequired: outcome.humanReviewRequired,
      metadata: {
        similarityScore: outcome.similarityScore,
        deduplicationConfidenceBand: outcome.deduplicationConfidenceBand,
        matchedRecordCount: outcome.matchedRecordIds.length,
        matchedCandidateCount: outcome.matchedCandidateIds.length,
        persistence: "in_memory"
      },
      warnings: outcome.humanReviewReason,
      errors: overrides.errors
    },
    () => integrationTestNow
  );
}

/** Collects visible text from a server-rendered React element tree for lightweight dashboard tests. */
export function collectReactText(node: ReactNode): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(collectReactText);
  if (isValidElement<{ children?: ReactNode; title?: string }>(node)) {
    return [node.props.title, ...collectReactText(node.props.children)].filter((value): value is string =>
      Boolean(value)
    );
  }
  return [];
}

/** Creates a credential repository that fails if a test accidentally crosses into credential lookup. */
export function createNeverUsedCredentialRepository(): CredentialRepository {
  const fail = async (): Promise<never> => {
    throw new Error("Credential repository should not be used by this integration boundary test.");
  };

  return {
    saveCredential: fail,
    loadCredential: fail,
    updateCredential: fail,
    rotateCredential: fail,
    revokeCredential: fail,
    deleteCredential: fail,
    listCredentials: fail,
    retrieveCredentialSecret: fail,
    refreshCredentialPlaceholder: fail
  };
}
