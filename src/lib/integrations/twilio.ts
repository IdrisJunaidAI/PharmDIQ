import { assertHumanApprovalBeforeExternalAction } from "@/lib/approval-workflow";
import type { ApprovalItem } from "@/lib/types";

export function assertTwilioSecretsConfigured() {
  const missing = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN"].filter((key) => !process.env[key]);

  if (missing.length) {
    throw new Error(`Twilio integration is not configured. Missing: ${missing.join(", ")}`);
  }
}

export async function sendSmsAfterApproval(approval: ApprovalItem) {
  assertHumanApprovalBeforeExternalAction(approval);
  assertTwilioSecretsConfigured();

  return {
    queued: false,
    message: "SMS sending is intentionally disabled until the Phase 8 approval delivery service is connected."
  };
}
