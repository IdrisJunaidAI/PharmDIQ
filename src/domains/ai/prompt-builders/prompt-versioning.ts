/** Prompt use cases supported by the Prompt Builder Framework. */
export type PromptUseCase =
  | "executive-task-intelligence"
  | "meeting-intelligence"
  | "decision-tracking"
  | "executive-summary";

/** Stable prompt versions mapped by use case. */
export const PROMPT_VERSION_BY_USE_CASE = {
  "executive-task-intelligence": "executive-task-intelligence-v1",
  "meeting-intelligence": "meeting-intelligence-v1",
  "decision-tracking": "decision-tracking-v1",
  "executive-summary": "executive-summary-v1"
} as const satisfies Record<PromptUseCase, string>;

/** Stable prompt version values supported by the Prompt Builder Framework. */
export type PromptVersion = (typeof PROMPT_VERSION_BY_USE_CASE)[PromptUseCase];

/** Returns whether a value is a supported prompt use case. */
export function isPromptUseCase(value: string | undefined): value is PromptUseCase {
  return Boolean(value && value in PROMPT_VERSION_BY_USE_CASE);
}

/** Returns the stable prompt version for a supported prompt use case. */
export function getPromptVersionForUseCase(useCase: PromptUseCase): PromptVersion {
  return PROMPT_VERSION_BY_USE_CASE[useCase];
}
