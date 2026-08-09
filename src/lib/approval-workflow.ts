import type { ApprovalItem } from "@/lib/types";

const externalActionStatusesAllowedToSend = new Set<ApprovalItem["status"]>(["Approved"]);

export function assertHumanApprovalBeforeExternalAction(approval: ApprovalItem) {
  if (!externalActionStatusesAllowedToSend.has(approval.status)) {
    throw new Error("Human approval is required before PharmDIQ can send external communication.");
  }
}

export function describeApprovalGate(approval: ApprovalItem) {
  return {
    approvalId: approval.id,
    canSend: externalActionStatusesAllowedToSend.has(approval.status),
    status: approval.status,
    reason:
      approval.status === "Approved"
        ? "Approved by a human reviewer."
        : "External emails, SMS messages, calendar updates, and meeting responses remain blocked until approved."
  };
}
