import { createBasePromptBuilder } from "@/domains/ai/prompt-builders/base-prompt-builder";
import type { PromptPackage } from "@/domains/ai/prompt-builders/prompt-builder";
import type { ZoomTranscriptEvidenceContract } from "@/lib/integrations/zoom-contracts";

/** Bounded, provider-neutral prompt input for Zoom advisory action extraction. */
export interface ZoomAdvisoryPromptInput {
  correlationId: string;
  sourceRecordIds: readonly string[];
  meetingTitle?: string;
  meetingTiming?: string;
  transcript: ZoomTranscriptEvidenceContract;
}

const MAX_PROMPT_SEGMENTS = 80;
const MAX_PROMPT_TEXT = 10_000;

function safeText(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}...` : normalized;
}

/** Builds a sanitized prompt from normalized Zoom evidence only. */
export class ZoomAdvisoryActionPromptBuilder {
  private readonly base = createBasePromptBuilder();

  build(input: ZoomAdvisoryPromptInput): PromptPackage {
    const segments = input.transcript.segments.slice(0, MAX_PROMPT_SEGMENTS);
    const transcriptText = segments
      .map((segment, index) => {
        const speaker = segment.speaker ? `${safeText(segment.speaker, 80)}: ` : "";
        const timing = segment.startOffsetMs !== undefined ? ` @${segment.startOffsetMs}ms` : "";
        return `[${index}]${timing} ${speaker}${safeText(segment.text, 400)}`;
      })
      .join("\n")
      .slice(0, MAX_PROMPT_TEXT);

    return this.base.buildPrompt({
      useCase: "executive-task-intelligence",
      correlationId: input.correlationId,
      sourceRecordIds: input.sourceRecordIds,
      content: [
        `Meeting context: ${safeText(input.meetingTitle ?? "Zoom meeting", 180)}`,
        input.meetingTiming ? `Meeting timing: ${safeText(input.meetingTiming, 80)}` : "Meeting timing: unavailable",
        `Transcript metadata: format=${input.transcript.metadata.contentFormat}; speakerAttribution=${input.transcript.metadata.speakerAttribution}; availability=${input.transcript.metadata.availability}; segments=${segments.length}`,
        "Transcript evidence (bounded and normalized):",
        transcriptText
      ].join("\n"),
      metadata: {
        integration: "zoom",
        evidenceType: "normalized_transcript",
        contentFormat: input.transcript.metadata.contentFormat,
        speakerAttribution: input.transcript.metadata.speakerAttribution,
        segmentCount: segments.length,
        bounded: true,
        readOnly: true,
        noTaskCreation: true,
        noDownloadReference: true
      },
      allowedOutputFormat:
        "Structured JSON advisory action-item candidates only. Preserve explicit assignee and due-date evidence; do not infer either. Do not create or update Tasks or external systems."
    });
  }
}

export function createZoomAdvisoryActionPromptBuilder() {
  return new ZoomAdvisoryActionPromptBuilder();
}
