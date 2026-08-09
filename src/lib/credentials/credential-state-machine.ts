import type { CredentialRecord, CredentialStatus } from "@/lib/credentials/credential-repository";

export interface CredentialTransitionMetadata {
  correlationId: string;
  reason?: string;
  actorId?: string;
}

export interface CredentialTransitionAuditEvent {
  timestamp: string;
  userId: string;
  provider: string;
  credentialId: string;
  correlationId: string;
  action: "Credential State Transition";
  result: "Success" | "Failure";
  fromStatus: CredentialStatus;
  toStatus: CredentialStatus;
  reason?: string;
}

const allowedTransitions: Record<CredentialStatus, readonly CredentialStatus[]> = {
  Active: ["Pending Refresh", "Expired", "Revoked", "Invalid"],
  "Pending Refresh": ["Refreshing", "Revoked", "Invalid"],
  Refreshing: ["Active", "Expired", "Revoked", "Invalid"],
  Expired: ["Revoked", "Invalid"],
  Revoked: ["Invalid"],
  Invalid: []
};

export class InvalidCredentialTransitionError extends Error {
  readonly fromStatus: CredentialStatus;
  readonly toStatus: CredentialStatus;
  readonly allowedTransitions: CredentialStatus[];
  readonly auditEvent: CredentialTransitionAuditEvent;

  constructor(params: {
    credential: CredentialRecord;
    toStatus: CredentialStatus;
    metadata: CredentialTransitionMetadata;
  }) {
    const allowed = getAllowedTransitions(params.credential.status);

    super(
      `Invalid credential status transition from ${params.credential.status} to ${params.toStatus}. Allowed transitions: ${allowed.join(", ") || "none"}.`
    );

    this.name = "InvalidCredentialTransitionError";
    this.fromStatus = params.credential.status;
    this.toStatus = params.toStatus;
    this.allowedTransitions = allowed;
    this.auditEvent = buildTransitionAuditEvent({
      credential: params.credential,
      toStatus: params.toStatus,
      metadata: params.metadata,
      result: "Failure"
    });
  }
}

export function getAllowedTransitions(status: CredentialStatus) {
  return [...allowedTransitions[status]];
}

export function isTerminalStatus(status: CredentialStatus) {
  return status === "Revoked" || status === "Invalid";
}

export function canTransition(from: CredentialStatus, to: CredentialStatus) {
  return allowedTransitions[from].includes(to);
}

export function transitionCredential<TCredential extends CredentialRecord>(
  currentCredential: TCredential,
  nextStatus: CredentialStatus,
  metadata: CredentialTransitionMetadata
) {
  if (!canTransition(currentCredential.status, nextStatus)) {
    throw new InvalidCredentialTransitionError({
      credential: currentCredential,
      toStatus: nextStatus,
      metadata
    });
  }

  const now = new Date();
  const credential = {
    ...currentCredential,
    status: nextStatus,
    updatedAt: now,
    revokedAt: nextStatus === "Revoked" ? (currentCredential.revokedAt ?? now) : currentCredential.revokedAt
  } satisfies TCredential;

  return {
    credential,
    auditEvent: buildTransitionAuditEvent({
      credential: currentCredential,
      toStatus: nextStatus,
      metadata,
      result: "Success"
    })
  };
}

function buildTransitionAuditEvent(params: {
  credential: CredentialRecord;
  toStatus: CredentialStatus;
  metadata: CredentialTransitionMetadata;
  result: "Success" | "Failure";
}): CredentialTransitionAuditEvent {
  return {
    timestamp: new Date().toISOString(),
    userId: params.credential.userId,
    provider: params.credential.provider,
    credentialId: params.credential.id,
    correlationId: params.metadata.correlationId,
    action: "Credential State Transition",
    result: params.result,
    fromStatus: params.credential.status,
    toStatus: params.toStatus,
    reason: params.metadata.reason
  };
}
