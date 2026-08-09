import { createBasePromptBuilder } from "@/domains/ai/prompt-builders/base-prompt-builder";
import type { PromptPackage } from "@/domains/ai/prompt-builders/prompt-builder";
import type { TeamsTranscriptEvidenceContract } from "@/lib/integrations/teams-contracts";

/** Bounded, provider-neutral prompt input for Teams advisory action extraction. */
export interface TeamsAdvisoryPromptInput {
  correlationId: string;
  sourceRecordIds: readonly string[];
  meetingTitle?: string;
  transcript: TeamsTranscriptEvidenceContract;
}

const MAX_PROMPT_SEGMENTS = 80;
const MAX_PROMPT_TEXT = 10_000;

function safeText(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}...` : normalized;
}

/** Builds a sanitized prompt package; it never includes raw Graph envelopes or credentials. */
export class TeamsAdvisoryActionPromptBuilder {
  private readonly base = createBasePromptBuilder();

  build(input: TeamsAdvisoryPromptInput): PromptPackage {
    const segments = input.transcript.segments.slice(0, MAX_PROMPT_SEGMENTS);
    const transcriptText = segments
      .map((segment, index) => {
        const speaker = segment.speaker ? `${safeText(segment.speaker, 80)}: ` : "";
        return `[${index}] ${speaker}${safeText(segment.text, 400)}`;
      })
      .join("\n")
      .slice(0, MAX_PROMPT_TEXT);

    return this.base.buildPrompt({
      useCase: "executive-task-intelligence",
      correlationId: input.correlationId,
      sourceRecordIds: input.sourceRecordIds,
      content: [
        `Meeting context: ${safeText(input.meetingTitle ?? "Teams meeting", 180)}`,
        `Transcript metadata: format=${input.transcript.metadata.contentFormat}; speakerAttribution=${input.transcript.metadata.speakerAttribution}; availability=${input.transcript.metadata.availability}; segments=${segments.length}`,
        "Transcript evidence (bounded and normalized):",
        transcriptText
      ].join("\n"),
      metadata: {
        integration: "microsoft-teams",
        evidenceType: "normalized_transcript",
        contentFormat: input.transcript.metadata.contentFormat,
        speakerAttribution: input.transcript.metadata.speakerAttribution,
        segmentCount: segments.length,
        bounded: true,
        readOnly: true,
        noTaskCreation: true
      },
      allowedOutputFormat:
        "Structured JSON advisory action-item candidates only. Preserve explicit assignee and due-date evidence; do not infer either. Do not create or update Tasks or external systems."
    });
  }
}

export function createTeamsAdvisoryActionPromptBuilder() {
  return new TeamsAdvisoryActionPromptBuilder();
}
