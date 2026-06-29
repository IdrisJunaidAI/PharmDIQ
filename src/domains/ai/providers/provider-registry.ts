import { AIProviderUnavailableError } from "@/domains/ai/gateway/ai-errors";
import {
  AnthropicProvider,
  AzureOpenAIProvider,
  GeminiProvider,
  LocalModelProvider,
  OpenAIProvider,
  type AIProvider
} from "@/domains/ai/providers/ai-provider";
import { MockAIProvider } from "@/domains/ai/providers/mock-ai-provider";
import { isAIProviderId, type AIProviderId, type AIProviderMode } from "@/domains/ai/schemas";

/** Safe provider registry listing returned for diagnostics and tests. */
export interface AIProviderRegistryEntry {
  provider: AIProviderId;
  mode: AIProviderMode;
  modelName: string;
  available: boolean;
}

/** Registry for selecting AI providers without coupling business logic to provider implementations. */
export class AIProviderRegistry {
  private readonly providers = new Map<AIProviderId, AIProvider>();

  constructor(providers: AIProvider[] = createDefaultAIProviders()) {
    providers.forEach((provider) => this.registerProvider(provider));
  }

  registerProvider(provider: AIProvider) {
    this.providers.set(provider.provider, provider);
  }

  getProvider(providerId: string | undefined = "mock") {
    if (!isAIProviderId(providerId)) {
      throw new AIProviderUnavailableError({
        message: "Requested AI provider is not registered.",
        provider: undefined
      });
    }

    const provider = this.providers.get(providerId);
    if (!provider) {
      throw new AIProviderUnavailableError({
        message: "Requested AI provider is not registered.",
        provider: providerId
      });
    }

    return provider;
  }

  listProviders(): AIProviderRegistryEntry[] {
    return [...this.providers.values()].map((provider) => ({
      provider: provider.provider,
      mode: provider.mode,
      modelName: provider.modelName,
      available: provider.isAvailable()
    }));
  }
}

/** Creates the default AI provider set with mock enabled and live providers as placeholders. */
export function createDefaultAIProviders(): AIProvider[] {
  return [
    new MockAIProvider(),
    new OpenAIProvider(),
    new AzureOpenAIProvider(),
    new AnthropicProvider(),
    new GeminiProvider(),
    new LocalModelProvider()
  ];
}

/** Creates the default AI provider registry. */
export function createDefaultAIProviderRegistry() {
  return new AIProviderRegistry(createDefaultAIProviders());
}
