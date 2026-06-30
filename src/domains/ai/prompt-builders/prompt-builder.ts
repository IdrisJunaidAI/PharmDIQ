import type { PromptUseCase, PromptVersion } from "@/domains/ai/prompt-builders/prompt-versioning";
import type { PromptMetadataRedactionResult } from "@/domains/ai/prompt-builders/prompt-sanitizer";

/** Input accepted by Prompt Builder implementations. */
export interface PromptBuilderInput {
  promptId?: string;
  useCase: PromptUseCase;
  content: string;
  sourceRecordIds: readonly string[];
  correlationId: string;
  metadata?: Record<string, unknown>;
  allowedOutputFormat?: string;
}

/** Sanitized prompt input prepared before package assembly. */
export interface SanitizedPromptInput {
  content: string;
  inputSummary: string;
  metadata: Record<string, unknown>;
  redactionApplied: boolean;
  redactedMetadataKeys: string[];
}

/** Safe prompt package returned by the Prompt Builder Framework. */
export interface PromptPackage {
  promptId: string;
  promptVersion: PromptVersion;
  useCase: PromptUseCase;
  systemInstructions: string;
  userInstructions: string;
  inputSummary: string;
  allowedOutputFormat: string;
  redactionApplied: boolean;
  sourceRecordIds: string[];
  correlationId: string;
  createdAt: string;
  metadata: {
    builder: "base-prompt-builder";
    safeMetadata: Record<string, unknown>;
    redactedMetadataKeys: string[];
    sourceRecordCount: number;
  };
}

/** Safe validation error emitted by prompt builders. */
export class PromptBuilderValidationError extends Error {
  readonly code: string;
  readonly correlationId?: string;

  constructor(params: { code: string; message: string; correlationId?: string }) {
    super(params.message);
    this.name = "PromptBuilderValidationError";
    this.code = params.code;
    this.correlationId = params.correlationId;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      correlationId: this.correlationId
    };
  }
}

/** Provider-agnostic prompt builder contract for future AI workflows. */
export interface PromptBuilder {
  buildPrompt(input: PromptBuilderInput): PromptPackage;
  sanitizeInput(input: PromptBuilderInput): SanitizedPromptInput;
  validatePromptInput(input: PromptBuilderInput): void;
  redactSensitiveMetadata(metadata?: Record<string, unknown>): PromptMetadataRedactionResult;
  getPromptVersion(useCase: PromptUseCase): PromptVersion;
}
