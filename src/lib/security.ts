export const externalCommunicationPolicy = {
  requiresHumanApproval: true,
  blockedActions: ["email", "sms", "calendar_update", "meeting_response"],
  auditRequired: true
};

export function redactSecret(value?: string) {
  if (!value) return "not configured";
  if (value.length <= 8) return "configured";
  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}
