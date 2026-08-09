import { createHash } from "crypto";
import type { AIProvider, AIProviderResult } from "@/domains/ai/providers/ai-provider";
import type {
  AIGatewayRequest,
  MockClassificationOutput,
  MockStructuredOutput,
  MockSummaryOutput
} from "@/domains/ai/schemas";

function stableSerialize(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;

  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`)
    .join(",")}}`;
}

function fingerprintRequest(request: AIGatewayRequest) {
  return createHash("sha256")
    .update(
      stableSerialize({
        input: request.input,
        modelProfile: request.modelProfile,
        outputSchema: request.outputSchema,
        useCase: request.useCase
      })
    )
    .digest("hex")
    .slice(0, 12);
}

function fieldValue(field: string, fingerprint: string) {
  const normalized = field.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 40) || "field";
  return `mock_${normalized}_${fingerprint}`;
}

function requiredFieldValues(request: AIGatewayRequest, fingerprint: string) {
  return Object.fromEntries((request.outputSchema?.requiredFields ?? []).map((field) => [field, fieldValue(field, fingerprint)]));
}

/** Deterministic mock provider used for local development and tests only. */
export class MockAIProvider implements AIProvider {
  readonly provider = "mock" as const;
  readonly mode = "mock" as const;
  readonly modelName = "mock-deterministic-v1";

  isAvailable() {
    return true;
  }

  async generateStructuredOutput<TOutput = MockStructuredOutput>(
    request: AIGatewayRequest
  ): Promise<AIProviderResult<TOutput>> {
    const inputFingerprint = fingerprintRequest(request);
    const output: MockStructuredOutput = {
      mockMode: true,
      useCase: request.useCase,
      schemaName: request.outputSchema?.name ?? "unspecified_schema",
      inputFingerprint,
      fields: requiredFieldValues(request, inputFingerprint)
    };

    return this.result(output as TOutput);
  }

  async generateSummary<TOutput = MockSummaryOutput>(request: AIGatewayRequest): Promise<AIProviderResult<TOutput>> {
    const inputFingerprint = fingerprintRequest(request);
    const output: MockSummaryOutput = {
      mockMode: true,
      summary: `Mock summary for ${request.useCase}. Input fingerprint ${inputFingerprint}.`,
      inputFingerprint
    };

    return this.result(output as TOutput);
  }

  async classifyContent<TOutput = MockClassificationOutput>(request: AIGatewayRequest): Promise<AIProviderResult<TOutput>> {
    const inputFingerprint = fingerprintRequest(request);
    const labelIndex = Number.parseInt(inputFingerprint.slice(0, 2), 16) % 3;
    const output: MockClassificationOutput = {
      mockMode: true,
      label: `mock_label_${labelIndex}`,
      confidence: 1,
      inputFingerprint,
      reason: "Deterministic mock classification for gateway tests."
    };

    return this.result(output as TOutput);
  }

  private result<TOutput>(output: TOutput): AIProviderResult<TOutput> {
    return {
      provider: this.provider,
      modelName: this.modelName,
      output,
      rawOutputAvailable: false
    };
  }
}
