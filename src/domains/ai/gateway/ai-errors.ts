import { isAIProviderId, type AIProviderId } from "@/domains/ai/schemas";

const sensitivePatterns = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /sk-[A-Za-z0-9_-]+/gi,
  /(access[_-]?token|refresh[_-]?token|authorization|client[_-]?secret|api[_-]?key)=?[A-Za-z0-9._~+/=-]*/gi
];

function sanitizeMessage(message: string) {
  return sensitivePatterns.reduce((safe, pattern) => safe.replace(pattern, "[redacted]"), message);
}

function sanitizeProvider(provider: string | undefined): AIProviderId | undefined {
  return isAIProviderId(provider) ? provider : undefined;
}

/** Parameters used to construct safe AI Gateway errors. */
export interface AIGatewayErrorParams {
  code: string;
  message: string;
  statusCode?: number;
  requestId?: string;
  correlationId?: string;
  provider?: string;
  retryable?: boolean;
}

/** Base safe error for AI Gateway failures. */
export class AIGatewayError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly requestId?: string;
  readonly correlationId?: string;
  readonly provider?: AIProviderId;
  readonly retryable: boolean;

  constructor(params: AIGatewayErrorParams) {
    super(sanitizeMessage(params.message));
    this.name = "AIGatewayError";
    this.code = params.code;
    this.statusCode = params.statusCode ?? 500;
    this.requestId = params.requestId;
    this.correlationId = params.correlationId;
    this.provider = sanitizeProvider(params.provider);
    this.retryable = params.retryable ?? false;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
      requestId: this.requestId,
      correlationId: this.correlationId,
      provider: this.provider,
      retryable: this.retryable
    };
  }
}

/** Safe error for unavailable or intentionally disabled AI providers. */
export class AIProviderUnavailableError extends AIGatewayError {
  constructor(params: Omit<AIGatewayErrorParams, "code" | "statusCode"> & { code?: string; statusCode?: number }) {
    super({
      code: params.code ?? "ai_provider_unavailable",
      message: params.message,
      statusCode: params.statusCode ?? 503,
      requestId: params.requestId,
      correlationId: params.correlationId,
      provider: params.provider,
      retryable: params.retryable ?? false
    });
    this.name = "AIProviderUnavailableError";
  }
}

/** Safe error for AI output that does not match the requested structured schema. */
export class AIOutputValidationError extends AIGatewayError {
  constructor(params: Omit<AIGatewayErrorParams, "code" | "statusCode"> & { code?: string; statusCode?: number }) {
    super({
      code: params.code ?? "ai_output_validation_failed",
      message: params.message,
      statusCode: params.statusCode ?? 422,
      requestId: params.requestId,
      correlationId: params.correlationId,
      provider: params.provider,
      retryable: false
    });
    this.name = "AIOutputValidationError";
  }
}

/** Safe error for invalid AI Gateway configuration or malformed gateway requests. */
export class AIConfigurationError extends AIGatewayError {
  constructor(params: Omit<AIGatewayErrorParams, "code" | "statusCode"> & { code?: string; statusCode?: number }) {
    super({
      code: params.code ?? "ai_configuration_error",
      message: params.message,
      statusCode: params.statusCode ?? 400,
      requestId: params.requestId,
      correlationId: params.correlationId,
      provider: params.provider,
      retryable: false
    });
    this.name = "AIConfigurationError";
  }
}
