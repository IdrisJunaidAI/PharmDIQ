import { BasePromptBuilder } from "@/domains/ai/prompt-builders/base-prompt-builder";
import type { PromptPackage } from "@/domains/ai/prompt-builders/prompt-builder";
import type { SourceRecord } from "@/lib/source-records/source-record-repository";

const TASK_CANDIDATE_OUTPUT_FORMAT = [
  "Structured JSON advisory output for TaskCandidate objects only.",
  "Do not create Task records.",
  "Do not deduplicate tasks.",
  "Do not invent dates, people, approvals, company names, dependencies, or criticality.",
  "Use null for unknown optional fields and lower confidence when uncertain."
].join(" ");

function participantLabel(participant: SourceRecord["participants"][number]) {
  return [participant.name, participant.email, participant.role].filter(Boolean).join(" | ");
}

function sourceRecordContent(sourceRecord: SourceRecord) {
  return [
    `Source record ID: ${sourceRecord.id}`,
    `Provider: ${sourceRecord.provider}`,
    `Source type: ${sourceRecord.sourceType}`,
    `Title: ${sourceRecord.title}`,
    `Sender: ${participantLabel(sourceRecord.sender)}`,
    `Participants: ${sourceRecord.participants.map(participantLabel).filter(Boolean).join("; ") || "None"}`,
    `Received at: ${sourceRecord.receivedAt?.toISOString() ?? "Unknown"}`,
    `Importance: ${sourceRecord.importance ?? "Unknown"}`,
    `Body preview: ${sourceRecord.bodyPreview ?? "No preview available"}`
  ].join("\n");
}

/** Builds safe prompt packages for future AI Task Candidate Extraction. */
export class TaskExtractionPromptBuilder extends BasePromptBuilder {
  buildFromSourceRecord(input: {
    sourceRecord: SourceRecord;
    correlationId: string;
    promptId?: string;
  }): PromptPackage {
    return this.buildPrompt({
      promptId: input.promptId ?? `task-extraction:${input.sourceRecord.id}:${input.correlationId}`,
      useCase: "executive-task-intelligence",
      content: sourceRecordContent(input.sourceRecord),
      sourceRecordIds: [input.sourceRecord.id],
      correlationId: input.correlationId,
      allowedOutputFormat: TASK_CANDIDATE_OUTPUT_FORMAT,
      metadata: {
        provider: input.sourceRecord.provider,
        sourceType: input.sourceRecord.sourceType,
        importance: input.sourceRecord.importance,
        receivedAt: input.sourceRecord.receivedAt?.toISOString(),
        ingestionStatus: input.sourceRecord.ingestionStatus
      }
    });
  }
}

/** Creates the default task extraction prompt builder. */
export function createTaskExtractionPromptBuilder(now?: () => Date) {
  return new TaskExtractionPromptBuilder(now);
}
