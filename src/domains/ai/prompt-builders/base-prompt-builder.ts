import {
  type PromptBuilder,
  type PromptBuilderInput,
  type PromptPackage,
  PromptBuilderValidationError,
  type SanitizedPromptInput
} from "@/domains/ai/prompt-builders/prompt-builder";
import {
  getPromptVersionForUseCase,
  isPromptUseCase,
  type PromptUseCase
} from "@/domains/ai/prompt-builders/prompt-versioning";
import {
  containsUnsafePromptPayload,
  redactPromptMetadata,
  sanitizePromptText
} from "@/domains/ai/prompt-builders/prompt-sanitizer";

const INPUT_SUMMARY_MAX_LENGTH = 900;

const allowedOutputFormatByUseCase: Record<PromptUseCase, string> = {
  "executive-task-intelligence":
    "Structured JSON advisory output for future task candidates. Do not create tasks or send external communication.",
  "meeting-intelligence":
    "Structured JSON advisory output for future meeting insight candidates. Do not create calendar updates.",
  "decision-tracking":
    "Structured JSON advisory output for future decision records. Do not finalize decisions.",
  "executive-summary": "Structured JSON advisory output for future executive summaries."
};

const systemInstructionsByUseCase: Record<PromptUseCase, string> = {
  "executive-task-intelligence":
    "You prepare advisory executive operations intelligence for PharmDIQ. Return structured output only in later AI steps. Do not create Task records, bypass validation, expose secrets, or send external communications.",
  "meeting-intelligence":
    "You prepare advisory meeting intelligence for PharmDIQ. Return structured output only in later AI steps. Do not update calendars, send responses, or bypass validation.",
  "decision-tracking":
    "You prepare advisory decision tracking context for PharmDIQ. Return structured output only in later AI steps. Do not finalize or approve business decisions.",
  "executive-summary":
    "You prepare advisory executive summaries for PharmDIQ. Return structured output only in later AI steps. Do not expose secrets or treat AI output as final business truth."
};

function truncateSummary(value: string) {
  if (value.length <= INPUT_SUMMARY_MAX_LENGTH) return value;
  return `${value.slice(0, INPUT_SUMMARY_MAX_LENGTH - 1)}...`;
}

function buildPromptId(input: PromptBuilderInput) {
  return input.promptId ?? `${getPromptVersionForUseCase(input.useCase)}:${input.correlationId}`;
}

function buildUserInstructions(input: PromptBuilderInput, sanitized: SanitizedPromptInput) {
  return [
    `Use case: ${input.useCase}`,
    `Correlation ID: ${input.correlationId}`,
    `Source record IDs: ${input.sourceRecordIds.join(", ")}`,
    "Prepare a reusable prompt package only. Do not extract final tasks, create Task records, deduplicate tasks, call providers, or produce external communication.",
    `Input summary: ${sanitized.inputSummary}`
  ].join("\n");
}

/** Base implementation for safe, versioned PharmDIQ prompt packages. */
export class BasePromptBuilder implements PromptBuilder {
  constructor(private readonly now: () => Date = () => new Date()) {}

  buildPrompt(input: PromptBuilderInput): PromptPackage {
    this.validatePromptInput(input);
    const sanitized = this.sanitizeInput(input);
    const promptVersion = this.getPromptVersion(input.useCase);

    return {
      promptId: buildPromptId(input),
      promptVersion,
      useCase: input.useCase,
      systemInstructions: systemInstructionsByUseCase[input.useCase],
      userInstructions: buildUserInstructions(input, sanitized),
      inputSummary: sanitized.inputSummary,
      allowedOutputFormat: input.allowedOutputFormat ?? allowedOutputFormatByUseCase[input.useCase],
      redactionApplied: sanitized.redactionApplied,
      sourceRecordIds: [...input.sourceRecordIds],
      correlationId: input.correlationId,
      createdAt: this.now().toISOString(),
      metadata: {
        builder: "base-prompt-builder",
        safeMetadata: sanitized.metadata,
        redactedMetadataKeys: sanitized.redactedMetadataKeys,
        sourceRecordCount: input.sourceRecordIds.length
      }
    };
  }

  sanitizeInput(input: PromptBuilderInput): SanitizedPromptInput {
    const sanitizedText = sanitizePromptText(input.content);
    const metadata = this.redactSensitiveMetadata(input.metadata);
    const inputSummary = truncateSummary(sanitizedText.value);

    return {
      content: sanitizedText.value,
      inputSummary,
      metadata: metadata.metadata,
      redactionApplied: sanitizedText.redactionApplied || metadata.redactionApplied,
      redactedMetadataKeys: metadata.redactedMetadataKeys
    };
  }

  validatePromptInput(input: PromptBuilderInput) {
    if (!isPromptUseCase(input.useCase)) {
      throw new PromptBuilderValidationError({
        code: "unsupported_prompt_use_case",
        message: "Prompt Builder use case is not supported.",
        correlationId: input.correlationId
      });
    }

    if (!input.correlationId?.trim()) {
      throw new PromptBuilderValidationError({
        code: "missing_prompt_correlation_id",
        message: "Prompt Builder input requires a correlation ID."
      });
    }

    if (!input.content?.trim()) {
      throw new PromptBuilderValidationError({
        code: "missing_prompt_content",
        message: "Prompt Builder input requires safe source content.",
        correlationId: input.correlationId
      });
    }

    if (input.sourceRecordIds.length === 0 || input.sourceRecordIds.some((id) => !id.trim())) {
      throw new PromptBuilderValidationError({
        code: "missing_prompt_source_records",
        message: "Prompt Builder input requires at least one source record ID.",
        correlationId: input.correlationId
      });
    }

    if (containsUnsafePromptPayload(input.content)) {
      throw new PromptBuilderValidationError({
        code: "unsafe_prompt_payload",
        message: "Prompt Builder input must not include full raw provider payloads or credential payloads.",
        correlationId: input.correlationId
      });
    }

    const metadataText = JSON.stringify(input.metadata ?? {});
    if (containsUnsafePromptPayload(metadataText)) {
      throw new PromptBuilderValidationError({
        code: "unsafe_prompt_metadata",
        message: "Prompt Builder metadata must not include full raw provider payloads or credential payloads.",
        correlationId: input.correlationId
      });
    }
  }

  redactSensitiveMetadata(metadata?: Record<string, unknown>) {
    return redactPromptMetadata(metadata);
  }

  getPromptVersion(useCase: PromptUseCase) {
    return getPromptVersionForUseCase(useCase);
  }
}

/** Creates the default PharmDIQ base prompt builder. */
export function createBasePromptBuilder(now?: () => Date) {
  return new BasePromptBuilder(now);
}
