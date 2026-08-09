/** Stable provider identifiers supported by the AI Gateway registry. */
export const AI_PROVIDER_IDS = ["mock", "openai", "azure-openai", "anthropic", "gemini", "local-model"] as const;

/** Provider identifiers that business logic may request through the AI Gateway. */
export type AIProviderId = (typeof AI_PROVIDER_IDS)[number];

/** Execution mode for a provider boundary. */
export type AIProviderMode = "mock" | "placeholder" | "live";

/** AI Gateway operations supported by the provider-agnostic facade. */
export type AIGatewayOperation = "generateStructuredOutput" | "generateSummary" | "classifyContent";

/** Safe output validation state returned by the gateway. */
export type AIOutputValidationStatus = "validated" | "not_required";

/** Lightweight schema descriptor for future structured AI responses. */
export interface AIOutputSchema {
  name: string;
  version?: string;
  description?: string;
  requiredFields?: readonly string[];
}

/** Provider-agnostic AI Gateway request contract. */
export interface AIGatewayRequest<TInput = unknown> {
  requestId: string;
  correlationId: string;
  useCase: string;
  modelProfile: string;
  input: TInput;
  outputSchema?: AIOutputSchema;
  metadata?: Record<string, unknown>;
}

/** Provider-agnostic AI Gateway response contract. */
export interface AIGatewayResponse<TOutput = unknown> {
  requestId: string;
  correlationId: string;
  useCase: string;
  provider: AIProviderId;
  modelProfile: string;
  modelName: string;
  output: TOutput;
  rawOutputAvailable: false;
  validationStatus: AIOutputValidationStatus;
  createdAt: string;
}

/** Deterministic structured output emitted by the mock AI provider. */
export interface MockStructuredOutput {
  mockMode: true;
  useCase: string;
  schemaName: string;
  inputFingerprint: string;
  fields: Record<string, string>;
}

/** Deterministic summary output emitted by the mock AI provider. */
export interface MockSummaryOutput {
  mockMode: true;
  summary: string;
  inputFingerprint: string;
}

/** Deterministic classification output emitted by the mock AI provider. */
export interface MockClassificationOutput {
  mockMode: true;
  label: string;
  confidence: number;
  inputFingerprint: string;
  reason: string;
}

/** Returns whether a string is a supported AI provider identifier. */
export function isAIProviderId(value: string | undefined): value is AIProviderId {
  return Boolean(value && (AI_PROVIDER_IDS as readonly string[]).includes(value));
}
