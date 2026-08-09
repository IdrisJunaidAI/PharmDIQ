import {
  AIGatewayError,
  AIConfigurationError,
  AIOutputValidationError,
  AIProviderUnavailableError
} from "@/domains/ai/gateway/ai-errors";
import { createDefaultAIProviderRegistry, type AIProviderRegistry } from "@/domains/ai/providers";
import {
  isAIProviderId,
  type AIGatewayOperation,
  type AIGatewayRequest,
  type AIGatewayResponse,
  type AIOutputValidationStatus,
  type AIProviderId
} from "@/domains/ai/schemas";

interface AIGatewayOptions {
  defaultProvider?: AIProviderId;
  now?: () => Date;
}

/** Provider-agnostic AI Gateway interface used by PharmDIQ business logic. */
export interface AIGateway {
  generateStructuredOutput<TOutput = unknown>(request: AIGatewayRequest): Promise<AIGatewayResponse<TOutput>>;
  generateSummary<TOutput = unknown>(request: AIGatewayRequest): Promise<AIGatewayResponse<TOutput>>;
  classifyContent<TOutput = unknown>(request: AIGatewayRequest): Promise<AIGatewayResponse<TOutput>>;
}

/** Provider-agnostic AI Gateway facade with mock-only live behavior today. */
export class ProviderAgnosticAIGateway implements AIGateway {
  private readonly defaultProvider: AIProviderId;
  private readonly now: () => Date;

  constructor(
    private readonly registry: AIProviderRegistry = createDefaultAIProviderRegistry(),
    options: AIGatewayOptions = {}
  ) {
    this.defaultProvider = options.defaultProvider ?? "mock";
    this.now = options.now ?? (() => new Date());
  }

  async generateStructuredOutput<TOutput = unknown>(
    request: AIGatewayRequest
  ): Promise<AIGatewayResponse<TOutput>> {
    return this.execute("generateStructuredOutput", request, (provider) =>
      provider.generateStructuredOutput<TOutput>(request)
    );
  }

  async generateSummary<TOutput = unknown>(request: AIGatewayRequest): Promise<AIGatewayResponse<TOutput>> {
    return this.execute("generateSummary", request, (provider) => provider.generateSummary<TOutput>(request));
  }

  async classifyContent<TOutput = unknown>(request: AIGatewayRequest): Promise<AIGatewayResponse<TOutput>> {
    return this.execute("classifyContent", request, (provider) => provider.classifyContent<TOutput>(request));
  }

  private async execute<TOutput>(
    _operation: AIGatewayOperation,
    request: AIGatewayRequest,
    invoke: (provider: ReturnType<AIProviderRegistry["getProvider"]>) => Promise<{ provider: AIProviderId; modelName: string; output: TOutput }>
  ): Promise<AIGatewayResponse<TOutput>> {
    this.validateRequest(request);
    const provider = this.resolveProvider(request);

    if (!provider.isAvailable()) {
      throw new AIProviderUnavailableError({
        message: "Requested AI provider is not available. Use the deterministic mock provider until live AI is approved.",
        requestId: request.requestId,
        correlationId: request.correlationId,
        provider: provider.provider
      });
    }

    try {
      const result = await invoke(provider);
      const validationStatus = this.validateOutput(request, result.output);

      return {
        requestId: request.requestId,
        correlationId: request.correlationId,
        useCase: request.useCase,
        provider: result.provider,
        modelProfile: request.modelProfile,
        modelName: result.modelName,
        output: result.output,
        rawOutputAvailable: false,
        validationStatus,
        createdAt: this.now().toISOString()
      };
    } catch (error) {
      if (error instanceof AIGatewayError) throw error;

      throw new AIGatewayError({
        code: "ai_gateway_request_failed",
        message: "AI Gateway request failed safely.",
        requestId: request.requestId,
        correlationId: request.correlationId,
        provider: provider.provider
      });
    }
  }

  private resolveProvider(request: AIGatewayRequest) {
    const requestedProvider = request.metadata?.provider ?? request.metadata?.providerId;

    if (typeof requestedProvider === "string" && !isAIProviderId(requestedProvider)) {
      throw new AIProviderUnavailableError({
        message: "Requested AI provider is not registered.",
        requestId: request.requestId,
        correlationId: request.correlationId
      });
    }

    return this.registry.getProvider(typeof requestedProvider === "string" ? requestedProvider : this.defaultProvider);
  }

  private validateRequest(request: AIGatewayRequest) {
    const requiredFields = [
      ["requestId", request.requestId],
      ["correlationId", request.correlationId],
      ["useCase", request.useCase],
      ["modelProfile", request.modelProfile]
    ] as const;

    const missingField = requiredFields.find(([, value]) => !value?.trim());
    if (missingField) {
      throw new AIConfigurationError({
        message: `AI Gateway request is missing ${missingField[0]}.`,
        requestId: request.requestId,
        correlationId: request.correlationId
      });
    }
  }

  private validateOutput(request: AIGatewayRequest, output: unknown): AIOutputValidationStatus {
    const requiredFields = request.outputSchema?.requiredFields ?? [];
    if (requiredFields.length === 0) return "not_required";

    if (!output || typeof output !== "object") {
      throw new AIOutputValidationError({
        message: "AI output did not match the requested structured schema.",
        requestId: request.requestId,
        correlationId: request.correlationId
      });
    }

    const record = output as Record<string, unknown>;
    const nestedFields = record.fields && typeof record.fields === "object" ? (record.fields as Record<string, unknown>) : {};
    const missingFields = requiredFields.filter((field) => !(field in record) && !(field in nestedFields));

    if (missingFields.length > 0) {
      throw new AIOutputValidationError({
        message: "AI output did not include all required structured fields.",
        requestId: request.requestId,
        correlationId: request.correlationId
      });
    }

    return "validated";
  }
}

/** Creates the default provider-agnostic AI Gateway. */
export function createAIGateway(options: AIGatewayOptions = {}) {
  return new ProviderAgnosticAIGateway(createDefaultAIProviderRegistry(), options);
}

function configuredProviderFromEnv(env: Record<string, string | undefined>) {
  return env.AI_GATEWAY_PROVIDER ?? env.AI_PROVIDER;
}

/** Returns safe AI Gateway health statuses without probing any live AI provider. */
export function getAIGatewayHealth(env: Record<string, string | undefined> = process.env) {
  const registry = createDefaultAIProviderRegistry();
  const configuredProvider = configuredProviderFromEnv(env)?.trim().toLowerCase();
  const selectedProvider = configuredProvider || "mock";
  const provider = isAIProviderId(selectedProvider) ? registry.getProvider(selectedProvider) : null;

  return {
    aiGateway: {
      status: "healthy" as const,
      message: "Provider-agnostic AI Gateway is available."
    },
    mockAIProvider: {
      status: "mock" as const,
      message: "Deterministic mock AI provider is active and does not call external AI services."
    },
    providerRegistry: {
      status: "configured" as const,
      message: "AI provider registry includes the mock provider and live-provider placeholders."
    },
    aiConfiguration: {
      status: !configuredProvider
        ? ("mock" as const)
        : !provider
          ? ("unavailable" as const)
          : provider.mode === "mock"
            ? ("mock" as const)
            : ("placeholder" as const),
      message: !configuredProvider
        ? "AI Gateway defaults to mock mode; no API key is required."
        : !provider
          ? "Configured AI provider is not registered."
          : provider.mode === "mock"
            ? "AI Gateway is configured for deterministic mock mode."
            : "Configured AI provider is a placeholder until live AI access is approved."
    }
  };
}
