import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AIConfigurationError,
  AIOutputValidationError,
  AIProviderRegistry,
  AIProviderUnavailableError,
  createAIGateway,
  getAIGatewayHealth,
  MockAIProvider,
  OpenAIProvider,
  ProviderAgnosticAIGateway,
  type AIProvider,
  type AIProviderResult
} from "@/domains/ai";

const fixedNow = new Date("2026-06-29T18:00:00.000Z");

function gateway() {
  return createAIGateway({ now: () => fixedNow });
}

function request(overrides: Record<string, unknown> = {}) {
  return {
    requestId: "req-ai-1",
    correlationId: "corr-ai-1",
    useCase: "ai_gateway_foundation",
    modelProfile: "mock",
    input: {
      sourceRecordId: "source-1",
      preview: "Follow up on vendor qualification before the operating review."
    },
    metadata: {},
    ...overrides
  };
}

describe("AI Gateway", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("handles structured output requests through the mock provider", async () => {
    const response = await gateway().generateStructuredOutput(
      request({
        outputSchema: {
          name: "mock_structured_response",
          requiredFields: ["title", "recommendedAction"]
        }
      })
    );

    expect(response).toEqual(
      expect.objectContaining({
        requestId: "req-ai-1",
        correlationId: "corr-ai-1",
        useCase: "ai_gateway_foundation",
        provider: "mock",
        modelProfile: "mock",
        modelName: "mock-deterministic-v1",
        rawOutputAvailable: false,
        validationStatus: "validated",
        createdAt: fixedNow.toISOString()
      })
    );
    expect(response.output).toEqual(
      expect.objectContaining({
        mockMode: true,
        schemaName: "mock_structured_response",
        fields: expect.objectContaining({
          title: expect.stringMatching(/^mock_title_/),
          recommendedAction: expect.stringMatching(/^mock_recommendedAction_/)
        })
      })
    );
  });

  it("returns deterministic mock summaries for identical requests", async () => {
    const first = await gateway().generateSummary(request());
    const second = await gateway().generateSummary(request());

    expect(first).toEqual(second);
    expect(JSON.stringify(first)).toContain("Mock summary");
    expect(first.provider).toBe("mock");
  });

  it("keeps classification deterministic without echoing input content", async () => {
    const response = await gateway().classifyContent(
      request({
        input: {
          content: "confidential-redaction-marker should not be echoed."
        },
        metadata: {
          sensitiveMarker: "metadata-redaction-marker"
        }
      })
    );
    const serialized = JSON.stringify(response);

    expect(response.output).toEqual(
      expect.objectContaining({
        mockMode: true,
        label: expect.stringMatching(/^mock_label_/),
        confidence: 1
      })
    );
    expect(serialized).not.toContain("confidential-redaction-marker");
    expect(serialized).not.toContain("metadata-redaction-marker");
    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("Bearer");
  });

  it("lists mock and placeholder providers through the registry", () => {
    const registry = new AIProviderRegistry();
    const providers = registry.listProviders();

    expect(providers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ provider: "mock", mode: "mock", available: true }),
        expect.objectContaining({ provider: "openai", mode: "placeholder", available: false }),
        expect.objectContaining({ provider: "azure-openai", mode: "placeholder", available: false }),
        expect.objectContaining({ provider: "anthropic", mode: "placeholder", available: false }),
        expect.objectContaining({ provider: "gemini", mode: "placeholder", available: false }),
        expect.objectContaining({ provider: "local-model", mode: "placeholder", available: false })
      ])
    );
  });

  it("rejects placeholder providers without making live AI calls", async () => {
    await expect(
      gateway().generateSummary(
        request({
          metadata: { provider: "openai" }
        })
      )
    ).rejects.toBeInstanceOf(AIProviderUnavailableError);
  });

  it("propagates request and correlation IDs through safe provider errors", async () => {
    try {
      await gateway().generateSummary(
        request({
          requestId: "req-provider-unavailable",
          correlationId: "corr-provider-unavailable",
          metadata: { provider: "anthropic" }
        })
      );
    } catch (error) {
      expect(error).toBeInstanceOf(AIProviderUnavailableError);
      expect((error as AIProviderUnavailableError).toJSON()).toEqual(
        expect.objectContaining({
          requestId: "req-provider-unavailable",
          correlationId: "corr-provider-unavailable",
          provider: "anthropic"
        })
      );
    }
  });

  it("returns safe error shapes without secrets or raw provider payloads", () => {
    const error = new AIConfigurationError({
      message: "AI provider configuration failed safely.",
      requestId: "req-secret",
      correlationId: "corr-secret",
      provider: "not-a-provider"
    });
    const serialized = JSON.stringify(error);

    expect(error.toJSON()).toEqual(
      expect.objectContaining({
        name: "AIConfigurationError",
        code: "ai_configuration_error",
        requestId: "req-secret",
        correlationId: "corr-secret"
      })
    );
    expect(serialized).not.toContain("raw-provider-payload");
    expect(serialized).not.toContain("Bearer");
    expect(serialized).not.toContain("not-a-provider");
  });

  it("raises validation errors when provider output misses required fields", async () => {
    const badResult = <TOutput,>(): AIProviderResult<TOutput> => ({
      provider: "mock",
      modelName: "bad-mock",
      output: {} as TOutput
    });
    const badProvider: AIProvider = {
      provider: "mock",
      mode: "mock",
      modelName: "bad-mock",
      isAvailable: () => true,
      generateStructuredOutput: async <TOutput,>() => badResult<TOutput>(),
      generateSummary: async <TOutput,>() => badResult<TOutput>(),
      classifyContent: async <TOutput,>() => badResult<TOutput>()
    };
    const registry = new AIProviderRegistry([badProvider]);
    const brokenGateway = new ProviderAgnosticAIGateway(registry, { now: () => fixedNow });

    await expect(
      brokenGateway.generateStructuredOutput(
        request({
          outputSchema: {
            name: "requires_title",
            requiredFields: ["title"]
          }
        })
      )
    ).rejects.toBeInstanceOf(AIOutputValidationError);
  });

  it("does not call fetch or any live AI provider in mock mode", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await gateway().generateSummary(request());

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports safe AI Gateway health statuses", () => {
    expect(getAIGatewayHealth({}).aiConfiguration.status).toBe("mock");
    expect(getAIGatewayHealth({ AI_GATEWAY_PROVIDER: "mock" }).mockAIProvider.status).toBe("mock");
    expect(getAIGatewayHealth({ AI_GATEWAY_PROVIDER: "openai" }).aiConfiguration.status).toBe("placeholder");
    expect(getAIGatewayHealth({ AI_GATEWAY_PROVIDER: "not-real" }).aiConfiguration.status).toBe("unavailable");
  });
});

describe("AI provider placeholders", () => {
  it("keeps future live provider placeholders unavailable", async () => {
    const provider = new OpenAIProvider();

    expect(provider.isAvailable()).toBe(false);
    await expect(provider.generateSummary(request())).rejects.toBeInstanceOf(AIProviderUnavailableError);
  });

  it("keeps MockAIProvider explicit about mock mode", () => {
    const provider = new MockAIProvider();

    expect(provider.provider).toBe("mock");
    expect(provider.mode).toBe("mock");
    expect(provider.modelName).toBe("mock-deterministic-v1");
    expect(provider.isAvailable()).toBe(true);
  });
});
