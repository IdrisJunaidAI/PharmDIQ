import { describe, expect, it } from "vitest";
import {
  canTransition,
  getAllowedTransitions,
  InvalidCredentialTransitionError,
  isTerminalStatus,
  transitionCredential
} from "@/lib/credentials/credential-state-machine";
import type { CredentialRecord, CredentialStatus } from "@/lib/credentials/credential-repository";

function credential(status: CredentialStatus): CredentialRecord {
  return {
    id: "cred-1",
    userId: "user-1",
    provider: "MICROSOFT_GRAPH",
    providerAccountId: "founder@example.test",
    status,
    scope: ["Mail.Read"],
    encryptionVersion: "v1",
    createdAt: new Date("2026-06-28T12:00:00.000Z"),
    updatedAt: new Date("2026-06-28T12:00:00.000Z")
  };
}

describe("credential state machine", () => {
  it("allows all approved lifecycle transitions", () => {
    expect(canTransition("Active", "Pending Refresh")).toBe(true);
    expect(canTransition("Pending Refresh", "Refreshing")).toBe(true);
    expect(canTransition("Refreshing", "Active")).toBe(true);
    expect(canTransition("Refreshing", "Expired")).toBe(true);
    expect(canTransition("Active", "Expired")).toBe(true);
    expect(canTransition("Expired", "Revoked")).toBe(true);
    expect(canTransition("Active", "Revoked")).toBe(true);
    expect(canTransition("Pending Refresh", "Revoked")).toBe(true);
    expect(canTransition("Refreshing", "Revoked")).toBe(true);
  });

  it("allows every non-invalid state to transition to Invalid", () => {
    const states: CredentialStatus[] = ["Active", "Pending Refresh", "Refreshing", "Expired", "Revoked"];

    for (const state of states) {
      expect(canTransition(state, "Invalid")).toBe(true);
    }
  });

  it("rejects invalid transitions with a typed error and failed audit placeholder", () => {
    const current = credential("Active");

    expect(() =>
      transitionCredential(current, "Refreshing", {
        correlationId: "corr-invalid",
        reason: "skip required pending state"
      })
    ).toThrow(InvalidCredentialTransitionError);

    try {
      transitionCredential(current, "Refreshing", {
        correlationId: "corr-invalid",
        reason: "skip required pending state"
      });
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidCredentialTransitionError);
      const transitionError = error as InvalidCredentialTransitionError;
      expect(transitionError.auditEvent.result).toBe("Failure");
      expect(transitionError.auditEvent.fromStatus).toBe("Active");
      expect(transitionError.auditEvent.toStatus).toBe("Refreshing");
      expect(JSON.stringify(transitionError.auditEvent)).not.toContain("token");
    }
  });

  it("returns allowed transitions and terminal status information", () => {
    expect(getAllowedTransitions("Active")).toEqual(["Pending Refresh", "Expired", "Revoked", "Invalid"]);
    expect(getAllowedTransitions("Invalid")).toEqual([]);
    expect(isTerminalStatus("Revoked")).toBe(true);
    expect(isTerminalStatus("Invalid")).toBe(true);
    expect(isTerminalStatus("Expired")).toBe(false);
  });

  it("transitions credentials and prepares success audit events without secrets", () => {
    const result = transitionCredential(credential("Pending Refresh"), "Refreshing", {
      correlationId: "corr-success",
      reason: "begin refresh"
    });

    expect(result.credential.status).toBe("Refreshing");
    expect(result.auditEvent.result).toBe("Success");
    expect(result.auditEvent.fromStatus).toBe("Pending Refresh");
    expect(result.auditEvent.toStatus).toBe("Refreshing");
    expect(JSON.stringify(result)).not.toContain("access");
    expect(JSON.stringify(result)).not.toContain("refresh-token");
  });
});
