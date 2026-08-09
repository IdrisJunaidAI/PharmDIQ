import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BasePromptBuilder,
  createBasePromptBuilder,
  getPromptVersionForUseCase,
  PROMPT_VERSION_BY_USE_CASE,
  PromptBuilderValidationError,
  sanitizePromptText,
  type PromptBuilder,
  type PromptBuilderInput
} from "@/domains/ai";

const fixedNow = new Date("2026-06-29T19:00:00.000Z");

function builder() {
  return createBasePromptBuilder(() => fixedNow);
}

function promptInput(overrides: Partial<PromptBuilderInput> = {}): PromptBuilderInput {
  return {
    useCase: "executive-task-intelligence",
    content: "Board packet review needs an executive follow-up before the operating review.",
    sourceRecordIds: ["source-record-1", "source-record-2"],
    correlationId: "corr-prompt-1",
    metadata: {
      companyHint: "Founder Office",
      sourceType: "outlook_email"
    },
    ...overrides
  };
}

describe("Prompt Builder Framework", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("exposes the PromptBuilder interface through the base implementation", () => {
    const promptBuilder: PromptBuilder = builder();

    expect(promptBuilder).toBeInstanceOf(BasePromptBuilder);
    expect(typeof promptBuilder.buildPrompt).toBe("function");
    expect(typeof promptBuilder.sanitizeInput).toBe("function");
    expect(typeof promptBuilder.validatePromptInput).toBe("function");
    expect(typeof promptBuilder.redactSensitiveMetadata).toBe("function");
    expect(typeof promptBuilder.getPromptVersion).toBe("function");
  });

  it("builds a safe structured prompt package", () => {
    const prompt = builder().buildPrompt(promptInput());

    expect(prompt).toEqual(
      expect.objectContaining({
        promptId: "executive-task-intelligence-v1:corr-prompt-1",
        promptVersion: "executive-task-intelligence-v1",
        useCase: "executive-task-intelligence",
        systemInstructions: expect.stringContaining("advisory executive operations intelligence"),
        userInstructions: expect.stringContaining("Do not extract final tasks"),
        inputSummary: "Board packet review needs an executive follow-up before the operating review.",
        allowedOutputFormat: expect.stringContaining("Structured JSON advisory output"),
        redactionApplied: false,
        sourceRecordIds: ["source-record-1", "source-record-2"],
        correlationId: "corr-prompt-1",
        createdAt: fixedNow.toISOString()
      })
    );
    expect(prompt.metadata).toEqual(
      expect.objectContaining({
        builder: "base-prompt-builder",
        safeMetadata: expect.objectContaining({
          companyHint: "Founder Office",
          sourceType: "outlook_email"
        }),
        redactedMetadataKeys: [],
        sourceRecordCount: 2
      })
    );
  });

  it("supports stable prompt versioning", () => {
    expect(PROMPT_VERSION_BY_USE_CASE).toEqual({
      "executive-task-intelligence": "executive-task-intelligence-v1",
      "meeting-intelligence": "meeting-intelligence-v1",
      "decision-tracking": "decision-tracking-v1",
      "executive-summary": "executive-summary-v1"
    });
    expect(getPromptVersionForUseCase("meeting-intelligence")).toBe("meeting-intelligence-v1");
    expect(builder().getPromptVersion("decision-tracking")).toBe("decision-tracking-v1");
  });

  it("validates required prompt inputs", () => {
    expect(() => builder().buildPrompt(promptInput({ sourceRecordIds: [] }))).toThrow(PromptBuilderValidationError);
    expect(() => builder().buildPrompt(promptInput({ correlationId: "" }))).toThrow(PromptBuilderValidationError);
    expect(() => builder().buildPrompt(promptInput({ content: "" }))).toThrow(PromptBuilderValidationError);
    expect(() =>
      builder().buildPrompt(promptInput({ useCase: "unsupported-use-case" as PromptBuilderInput["useCase"] }))
    ).toThrow(PromptBuilderValidationError);
  });

  it("redacts sensitive metadata without exposing values", () => {
    const prompt = builder().buildPrompt(
      promptInput({
        metadata: {
          companyHint: "Founder Office",
          accessToken: "credential-marker-value",
          refreshToken: "refresh-marker-value",
          encryptionKey: "encryption-marker-value"
        }
      })
    );
    const serialized = JSON.stringify(prompt);

    expect(prompt.redactionApplied).toBe(true);
    expect(prompt.metadata.safeMetadata).toEqual({ companyHint: "Founder Office" });
    expect(prompt.metadata.redactedMetadataKeys).toEqual(["accessToken", "refreshToken", "encryptionKey"]);
    expect(serialized).not.toContain("credential-marker-value");
    expect(serialized).not.toContain("refresh-marker-value");
    expect(serialized).not.toContain("encryption-marker-value");
  });

  it("rejects unsafe raw provider payload markers", () => {
    expect(() =>
      builder().buildPrompt(
        promptInput({
          content: "rawProviderPayload should never enter prompt packages."
        })
      )
    ).toThrow(PromptBuilderValidationError);

    expect(() =>
      builder().buildPrompt(
        promptInput({
          metadata: {
            rawProviderPayload: { id: "provider-record-1" }
          }
        })
      )
    ).toThrow(PromptBuilderValidationError);
  });

  it("tracks source record IDs and correlation IDs", () => {
    const prompt = builder().buildPrompt(
      promptInput({
        promptId: "prompt-explicit-id",
        sourceRecordIds: ["source-1"],
        correlationId: "corr-explicit"
      })
    );

    expect(prompt.promptId).toBe("prompt-explicit-id");
    expect(prompt.sourceRecordIds).toEqual(["source-1"]);
    expect(prompt.correlationId).toBe("corr-explicit");
    expect(prompt.userInstructions).toContain("corr-explicit");
    expect(prompt.userInstructions).toContain("source-1");
  });

  it("sanitizes token-like text before packaging prompts", () => {
    const unsafeApiKey = ["api", "key"].join("_") + "=credential-marker";
    const unsafeHeader = ["Authorization", "Bearer"].join(": ") + " credential-marker";
    const sanitized = sanitizePromptText(`${unsafeApiKey} ${unsafeHeader}`);

    expect(sanitized.redactionApplied).toBe(true);
    expect(sanitized.value).not.toContain("credential-marker");
  });

  it("does not call fetch or real AI providers", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const prompt = builder().buildPrompt(promptInput());

    expect(prompt.useCase).toBe("executive-task-intelligence");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
