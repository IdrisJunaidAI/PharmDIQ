export type CredentialAuditAction =
  | "Credential Saved"
  | "Credential Updated"
  | "Credential Refreshed"
  | "Credential Revoked"
  | "Credential Deleted"
  | "Credential Rotated";

export type CredentialAuditResult = "Success" | "Placeholder" | "Failure";

export interface CredentialAuditEvent {
  timestamp: string;
  userId: string;
  provider: string;
  credentialId: string;
  correlationId: string;
  action: CredentialAuditAction;
  result: CredentialAuditResult;
}

export interface CredentialAuditLogger {
  record(event: CredentialAuditEvent): Promise<void>;
  list(): CredentialAuditEvent[];
}

export class InMemoryCredentialAuditLogger implements CredentialAuditLogger {
  private readonly events: CredentialAuditEvent[] = [];

  async record(event: CredentialAuditEvent) {
    this.events.push(event);
  }

  list() {
    return [...this.events];
  }
}

export function buildCredentialAuditEvent(input: Omit<CredentialAuditEvent, "timestamp">): CredentialAuditEvent {
  return {
    ...input,
    timestamp: new Date().toISOString()
  };
}
