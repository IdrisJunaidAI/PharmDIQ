import { createBasePromptBuilder } from "@/domains/ai/prompt-builders/base-prompt-builder";
import type { PromptPackage } from "@/domains/ai/prompt-builders/prompt-builder";
import type {
  TwilioCallDirection,
  TwilioCallStatus,
  TwilioMessageDirection,
  TwilioMessageStatus
} from "@/lib/integrations/twilio-contracts";

/**
 * Bounded, provider-neutral prompt input for Twilio advisory action extraction.
 *
 * Party references are already masked by the persistence boundary. Full phone numbers, raw
 * provider payloads, credentials, signature values, and webhook URLs never reach a prompt.
 */
export interface TwilioAdvisoryPromptMessage {
  sourceRecordId: string;
  direction: TwilioMessageDirection;
  status: TwilioMessageStatus;
  bodyPreview: string;
  senderMasked?: string;
  recipientMasked?: string;
  callbackIndicator: "none" | "present";
  urgentApprovalIndicator: "none" | "present";
  occurredAt: string;
}

export interface TwilioAdvisoryPromptCall {
  sourceRecordId: string;
  direction: TwilioCallDirection;
  status: TwilioCallStatus;
  missedCall: boolean;
  durationSeconds?: number;
  callerMasked?: string;
  calledMasked?: string;
  callbackIndicator: "none" | "present";
  urgentApprovalIndicator: "none" | "present";
  voicemailReferenceAvailable: boolean;
  transcriptReferenceAvailable: boolean;
  occurredAt?: string;
}

export interface TwilioAdvisoryPromptInput {
  correlationId: string;
  sourceRecordIds: readonly string[];
  messages: readonly TwilioAdvisoryPromptMessage[];
  calls: readonly TwilioAdvisoryPromptCall[];
}

const MAX_PROMPT_MESSAGES = 40;
const MAX_PROMPT_CALLS = 40;
const MAX_PROMPT_TEXT = 8_000;
const MAX_BODY_PREVIEW = 400;

function safeText(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}...` : normalized;
}

/** Builds a sanitized prompt from normalized, masked Twilio evidence only. */
export class TwilioAdvisoryActionPromptBuilder {
  private readonly base = createBasePromptBuilder();

  build(input: TwilioAdvisoryPromptInput): PromptPackage {
    const messages = input.messages.slice(0, MAX_PROMPT_MESSAGES);
    const calls = input.calls.slice(0, MAX_PROMPT_CALLS);

    const messageLines = messages.map((message, index) =>
      [
        `[sms:${index}]`,
        `direction=${message.direction}`,
        `status=${message.status}`,
        `at=${safeText(message.occurredAt, 40)}`,
        `from=${message.senderMasked ?? "unavailable"}`,
        `to=${message.recipientMasked ?? "unavailable"}`,
        `callback=${message.callbackIndicator}`,
        `urgentApproval=${message.urgentApprovalIndicator}`,
        `body="${safeText(message.bodyPreview, MAX_BODY_PREVIEW)}"`
      ].join(" ")
    );

    const callLines = calls.map((call, index) =>
      [
        `[call:${index}]`,
        `direction=${call.direction}`,
        `status=${call.status}`,
        `missed=${call.missedCall}`,
        `at=${call.occurredAt ? safeText(call.occurredAt, 40) : "unavailable"}`,
        `durationSeconds=${call.durationSeconds ?? "unavailable"}`,
        `from=${call.callerMasked ?? "unavailable"}`,
        `to=${call.calledMasked ?? "unavailable"}`,
        `callback=${call.callbackIndicator}`,
        `urgentApproval=${call.urgentApprovalIndicator}`,
        `voicemailReference=${call.voicemailReferenceAvailable}`,
        `transcriptReference=${call.transcriptReferenceAvailable}`
      ].join(" ")
    );

    const content = [
      "Communication evidence (bounded, normalized, and masked):",
      messageLines.length ? messageLines.join("\n") : "No SMS evidence in scope.",
      callLines.length ? callLines.join("\n") : "No call evidence in scope.",
      "Call evidence is metadata only. No voicemail audio, recording media, or transcript content is available or permitted."
    ]
      .join("\n")
      .slice(0, MAX_PROMPT_TEXT);

    return this.base.buildPrompt({
      useCase: "executive-task-intelligence",
      correlationId: input.correlationId,
      sourceRecordIds: input.sourceRecordIds,
      content,
      metadata: {
        integration: "twilio",
        evidenceType: "normalized_communication",
        messageCount: messages.length,
        callCount: calls.length,
        partyReferences: "masked",
        bounded: true,
        readOnly: true,
        noTaskCreation: true,
        noOutboundMessaging: true,
        noMediaOrTranscriptContent: true
      },
      allowedOutputFormat:
        "Structured JSON advisory action-item candidates only. Preserve explicit assignee and due-date evidence; do not infer either. Do not send an SMS, place a call, deliver a callback or approval, or create or update Tasks or external systems."
    });
  }
}

export function createTwilioAdvisoryActionPromptBuilder() {
  return new TwilioAdvisoryActionPromptBuilder();
}
