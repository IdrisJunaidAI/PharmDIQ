import { randomBytes } from "crypto";
import { describe, expect, it } from "vitest";
import { InMemoryCredentialAuditLogger } from "@/lib/credentials/audit";
import { InMemoryCredentialRepository } from "@/lib/credentials/credential-repository";
import {
  EncryptionConfigurationError,
  EncryptionService,
  validateMicrosoftTokenEncryptionKey
} from "@/lib/credentials/encryption-service";

function strongKey() {
  return randomBytes(32).toString("base64");
}

describe("EncryptionService", () => {
  it("encrypts and decrypts with AES-256-GCM", () => {
    const service = new EncryptionService(strongKey());
    const encrypted = service.encrypt("access-token-value");

    expect(encrypted).not.toContain("access-token-value");
    expect(service.decrypt(encrypted)).toBe("access-token-value");
  });

  it("validates authentication tags during decryption", () => {
    const service = new EncryptionService(strongKey());
    const encrypted = service.encrypt("refresh-token-value");
    const tampered = `${encrypted.slice(0, -1)}A`;

    expect(() => service.decrypt(tampered)).toThrow();
  });

  it("rejects missing, invalid, and weak Microsoft token encryption keys", () => {
    expect(validateMicrosoftTokenEncryptionKey({}).status).toBe("missing");
    expect(validateMicrosoftTokenEncryptionKey({ MICROSOFT_TOKEN_ENCRYPTION_KEY: "short-key" }).status).toBe("weak");
    expect(
      validateMicrosoftTokenEncryptionKey({ MICROSOFT_TOKEN_ENCRYPTION_KEY: "replace_with_base64_32_byte_key" }).status
    ).toBe("weak");
    expect(() => new EncryptionService("short-key")).toThrow(EncryptionConfigurationError);
  });
});

describe("CredentialRepository", () => {
  it("saves, loads, and retrieves credentials without exposing tokens in safe records", async () => {
    const auditLogger = new InMemoryCredentialAuditLogger();
    const repository = new InMemoryCredentialRepository(new EncryptionService(strongKey()), auditLogger);

    const record = await repository.saveCredential({
      userId: "founder-1",
      provider: "MICROSOFT_GRAPH",
      providerAccountId: "founder@example.test",
      accessToken: "access-token-secret",
      refreshToken: "refresh-token-secret",
      expiresAt: new Date(Date.now() + 60_000),
      scope: ["Mail.Read"],
      tenantId: "tenant-id",
      correlationId: "corr-save"
    });

    const safeRecord = await repository.loadCredential(record.id);
    const serializedSafeRecord = JSON.stringify(safeRecord);

    expect(safeRecord?.status).toBe("Active");
    expect(serializedSafeRecord).not.toContain("access-token-secret");
    expect(serializedSafeRecord).not.toContain("refresh-token-secret");

    const secret = await repository.retrieveCredentialSecret(record.id);
    expect(secret?.accessToken).toBe("access-token-secret");
    expect(secret?.refreshToken).toBe("refresh-token-secret");

    const serializedAudit = JSON.stringify(auditLogger.list());
    expect(serializedAudit).toContain("Credential Saved");
    expect(serializedAudit).not.toContain("access-token-secret");
    expect(serializedAudit).not.toContain("refresh-token-secret");
  });

  it("detects expiration and supports refresh, rotation, revocation, and deletion placeholders", async () => {
    const auditLogger = new InMemoryCredentialAuditLogger();
    const repository = new InMemoryCredentialRepository(new EncryptionService(strongKey()), auditLogger);

    const expired = await repository.saveCredential({
      userId: "founder-1",
      provider: "MICROSOFT_GRAPH",
      providerAccountId: "founder@example.test",
      accessToken: "expired-access-token",
      refreshToken: "expired-refresh-token",
      expiresAt: new Date(Date.now() - 60_000),
      scope: ["Mail.Read"],
      correlationId: "corr-expired"
    });

    expect(expired.status).toBe("Expired");

    const pendingRefresh = await repository.refreshCredentialPlaceholder(expired.id, "corr-refresh");
    expect(pendingRefresh.status).toBe("Pending Refresh");

    const rotated = await repository.rotateCredential({
      credentialId: expired.id,
      accessToken: "rotated-access-token",
      refreshToken: "rotated-refresh-token",
      expiresAt: new Date(Date.now() + 60_000),
      correlationId: "corr-rotate"
    });
    expect(rotated.status).toBe("Active");

    const revoked = await repository.revokeCredential(expired.id, "corr-revoke");
    expect(revoked.status).toBe("Revoked");
    expect(await repository.retrieveCredentialSecret(expired.id)).toBeNull();

    await repository.deleteCredential(expired.id, "corr-delete");
    expect(await repository.loadCredential(expired.id)).toBeNull();

    const auditActions = auditLogger.list().map((event) => event.action);
    expect(auditActions).toEqual(
      expect.arrayContaining([
        "Credential Saved",
        "Credential Refreshed",
        "Credential Rotated",
        "Credential Revoked",
        "Credential Deleted"
      ])
    );
  });
});
