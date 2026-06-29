import { AIProviderUnavailableError } from "@/domains/ai/gateway/ai-errors";
import type { AIGatewayRequest, AIProviderId, AIProviderMode } from "@/domains/ai/schemas";

/** Provider result returned to the AI Gateway before gateway-level response wrapping. */
export interface AIProviderResult<TOutput = unknown> {
  provider: AIProviderId;
  modelName: string;
  output: TOutput;
  rawOutputAvailable?: false;
}

/** Provider boundary implemented by mock and future live AI providers. */
export interface AIProvider {
  readonly provider: AIProviderId;
  readonly mode: AIProviderMode;
  readonly modelName: string;
  isAvailable(): boolean;
  generateStructuredOutput<TOutput = unknown>(request: AIGatewayRequest): Promise<AIProviderResult<TOutput>>;
  generateSummary<TOutput = unknown>(request: AIGatewayRequest): Promise<AIProviderResult<TOutput>>;
  classifyContent<TOutput = unknown>(request: AIGatewayRequest): Promise<AIProviderResult<TOutput>>;
}

/** Base class for future provider boundaries that are intentionally unavailable today. */
export abstract class PlaceholderAIProvider implements AIProvider {
  readonly mode = "placeholder" as const;

  constructor(
    readonly provider: AIProviderId,
    readonly modelName: string
  ) {}

  isAvailable() {
    return false;
  }

  async generateStructuredOutput<TOutput = unknown>(request: AIGatewayRequest): Promise<AIProviderResult<TOutput>> {
    throw this.unavailable(request);
  }

  async generateSummary<TOutput = unknown>(request: AIGatewayRequest): Promise<AIProviderResult<TOutput>> {
    throw this.unavailable(request);
  }

  async classifyContent<TOutput = unknown>(request: AIGatewayRequest): Promise<AIProviderResult<TOutput>> {
    throw this.unavailable(request);
  }

  private unavailable(request: AIGatewayRequest) {
    return new AIProviderUnavailableError({
      message: "Requested AI provider is a placeholder and is not available for live calls.",
      requestId: request.requestId,
      correlationId: request.correlationId,
      provider: this.provider
    });
  }
}

/** Placeholder boundary for a future OpenAI provider implementation. */
export class OpenAIProvider extends PlaceholderAIProvider {
  constructor() {
    super("openai", "openai-placeholder");
  }
}

/** Placeholder boundary for a future Azure OpenAI provider implementation. */
export class AzureOpenAIProvider extends PlaceholderAIProvider {
  constructor() {
    super("azure-openai", "azure-openai-placeholder");
  }
}

/** Placeholder boundary for a future Anthropic provider implementation. */
export class AnthropicProvider extends PlaceholderAIProvider {
  constructor() {
    super("anthropic", "anthropic-placeholder");
  }
}

/** Placeholder boundary for a future Gemini provider implementation. */
export class GeminiProvider extends PlaceholderAIProvider {
  constructor() {
    super("gemini", "gemini-placeholder");
  }
}

/** Placeholder boundary for a future local model provider implementation. */
export class LocalModelProvider extends PlaceholderAIProvider {
  constructor() {
    super("local-model", "local-model-placeholder");
  }
}
