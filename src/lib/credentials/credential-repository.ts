import { randomUUID } from "crypto";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "@/lib/db";
import type { CredentialAuditAction, CredentialAuditLogger } from "@/lib/credentials/audit";
import { buildCredentialAuditEvent, InMemoryCredentialAuditLogger } from "@/lib/credentials/audit";
import { EncryptionService } from "@/lib/credentials/encryption-service";

export type CredentialStatus = "Active" | "Pending Refresh" | "Refreshing" | "Expired" | "Revoked" | "Invalid";

export interface SaveCredentialInput {
  userId: string;
  provider: string;
  providerAccountId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  scope: string[];
  tenantId?: string;
  correlationId: string;
}

export interface UpdateCredentialInput {
  credentialId: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: Date;
  scope?: string[];
  tenantId?: string;
  status?: CredentialStatus;
  correlationId: string;
}

export interface RotateCredentialInput {
  credentialId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  correlationId: string;
}

export interface CredentialRecord {
  id: string;
  userId: string;
  provider: string;
  providerAccountId: string;
  expiresAt?: Date;
  scope: string[];
  tenantId?: string;
  status: CredentialStatus;
  encryptionVersion: string;
  lastRefresh?: Date;
  lastUsed?: Date;
  createdAt: Date;
  updatedAt: Date;
  revokedAt?: Date;
}

export interface CredentialSecretMaterial {
  credential: CredentialRecord;
  accessToken: string;
  refreshToken?: string;
}

interface StoredCredential extends CredentialRecord {
  encryptedAccessToken: string;
  encryptedRefreshToken?: string;
}

export interface CredentialRepository {
  saveCredential(input: SaveCredentialInput): Promise<CredentialRecord>;
  loadCredential(credentialId: string): Promise<CredentialRecord | null>;
  updateCredential(input: UpdateCredentialInput): Promise<CredentialRecord>;
  rotateCredential(input: RotateCredentialInput): Promise<CredentialRecord>;
  revokeCredential(credentialId: string, correlationId: string): Promise<CredentialRecord>;
  deleteCredential(credentialId: string, correlationId: string): Promise<void>;
  listCredentials(userId?: string): Promise<CredentialRecord[]>;
  retrieveCredentialSecret(credentialId: string): Promise<CredentialSecretMaterial | null>;
  refreshCredentialPlaceholder(credentialId: string, correlationId: string): Promise<CredentialRecord>;
}

function resolveStatus(expiresAt?: Date, status: CredentialStatus = "Active", now = new Date()): CredentialStatus {
  if (status === "Revoked" || status === "Invalid" || status === "Pending Refresh" || status === "Refreshing") {
    return status;
  }
  if (expiresAt && expiresAt.getTime() <= now.getTime()) return "Expired";
  return status;
}

function toSafeRecord(stored: StoredCredential): CredentialRecord {
  return {
    id: stored.id,
    userId: stored.userId,
    provider: stored.provider,
    providerAccountId: stored.providerAccountId,
    expiresAt: stored.expiresAt,
    scope: [...stored.scope],
    tenantId: stored.tenantId,
    status: resolveStatus(stored.expiresAt, stored.status),
    encryptionVersion: stored.encryptionVersion,
    lastRefresh: stored.lastRefresh,
    lastUsed: stored.lastUsed,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
    revokedAt: stored.revokedAt
  };
}

export class InMemoryCredentialRepository implements CredentialRepository {
  private readonly records = new Map<string, StoredCredential>();

  constructor(
    private readonly encryptionService: EncryptionService,
    private readonly auditLogger: CredentialAuditLogger = new InMemoryCredentialAuditLogger()
  ) {}

  async saveCredential(input: SaveCredentialInput) {
    const now = new Date();
    const stored: StoredCredential = {
      id: randomUUID(),
      userId: input.userId,
      provider: input.provider,
      providerAccountId: input.providerAccountId,
      encryptedAccessToken: this.encryptionService.encrypt(input.accessToken),
      encryptedRefreshToken: input.refreshToken ? this.encryptionService.encrypt(input.refreshToken) : undefined,
      expiresAt: input.expiresAt,
      scope: [...input.scope],
      tenantId: input.tenantId,
      status: resolveStatus(input.expiresAt),
      encryptionVersion: this.encryptionService.keyVersion,
      createdAt: now,
      updatedAt: now
    };

    this.records.set(stored.id, stored);
    await this.audit("Credential Saved", stored, input.correlationId, "Success");
    return toSafeRecord(stored);
  }

  async loadCredential(credentialId: string) {
    const stored = this.records.get(credentialId);
    return stored ? toSafeRecord(stored) : null;
  }

  async updateCredential(input: UpdateCredentialInput) {
    const stored = this.getExisting(input.credentialId);
    const updated: StoredCredential = {
      ...stored,
      encryptedAccessToken: input.accessToken
        ? this.encryptionService.encrypt(input.accessToken)
        : stored.encryptedAccessToken,
      encryptedRefreshToken: input.refreshToken
        ? this.encryptionService.encrypt(input.refreshToken)
        : stored.encryptedRefreshToken,
      expiresAt: input.expiresAt ?? stored.expiresAt,
      scope: input.scope ? [...input.scope] : stored.scope,
      tenantId: input.tenantId ?? stored.tenantId,
      status: resolveStatus(input.expiresAt ?? stored.expiresAt, input.status ?? stored.status),
      updatedAt: new Date()
    };

    this.records.set(updated.id, updated);
    await this.audit("Credential Updated", updated, input.correlationId, "Success");
    return toSafeRecord(updated);
  }

  async rotateCredential(input: RotateCredentialInput) {
    const stored = this.getExisting(input.credentialId);
    const updated: StoredCredential = {
      ...stored,
      encryptedAccessToken: this.encryptionService.encrypt(input.accessToken),
      encryptedRefreshToken: input.refreshToken
        ? this.encryptionService.encrypt(input.refreshToken)
        : stored.encryptedRefreshToken,
      expiresAt: input.expiresAt ?? stored.expiresAt,
      encryptionVersion: this.encryptionService.keyVersion,
      status: resolveStatus(input.expiresAt ?? stored.expiresAt, "Active"),
      lastRefresh: new Date(),
      updatedAt: new Date()
    };

    this.records.set(updated.id, updated);
    await this.audit("Credential Rotated", updated, input.correlationId, "Success");
    return toSafeRecord(updated);
  }

  async revokeCredential(credentialId: string, correlationId: string) {
    const stored = this.getExisting(credentialId);
    const updated: StoredCredential = {
      ...stored,
      status: "Revoked",
      revokedAt: new Date(),
      updatedAt: new Date()
    };

    this.records.set(updated.id, updated);
    await this.audit("Credential Revoked", updated, correlationId, "Placeholder");
    return toSafeRecord(updated);
  }

  async deleteCredential(credentialId: string, correlationId: string) {
    const stored = this.getExisting(credentialId);
    this.records.delete(credentialId);
    await this.audit("Credential Deleted", stored, correlationId, "Success");
  }

  async listCredentials(userId?: string) {
    return [...this.records.values()]
      .filter((record) => !userId || record.userId === userId)
      .map(toSafeRecord);
  }

  async retrieveCredentialSecret(credentialId: string) {
    const stored = this.records.get(credentialId);
    if (!stored || stored.status === "Revoked" || stored.status === "Invalid") return null;

    stored.lastUsed = new Date();
    stored.updatedAt = new Date();

    return {
      credential: toSafeRecord(stored),
      accessToken: this.encryptionService.decrypt(stored.encryptedAccessToken),
      refreshToken: stored.encryptedRefreshToken
        ? this.encryptionService.decrypt(stored.encryptedRefreshToken)
        : undefined
    };
  }

  async refreshCredentialPlaceholder(credentialId: string, correlationId: string) {
    const stored = this.getExisting(credentialId);
    const updated: StoredCredential = {
      ...stored,
      status: "Pending Refresh",
      updatedAt: new Date()
    };

    this.records.set(updated.id, updated);
    await this.audit("Credential Refreshed", updated, correlationId, "Placeholder");
    return toSafeRecord(updated);
  }

  private getExisting(credentialId: string) {
    const stored = this.records.get(credentialId);
    if (!stored) throw new Error("Credential not found.");
    return stored;
  }

  private async audit(
    action: CredentialAuditAction,
    credential: StoredCredential,
    correlationId: string,
    result: "Success" | "Placeholder" | "Failure"
  ) {
    await this.auditLogger.record(
      buildCredentialAuditEvent({
        userId: credential.userId,
        provider: credential.provider,
        credentialId: credential.id,
        correlationId,
        action,
        result
      })
    );
  }
}

export class PrismaCredentialRepository implements CredentialRepository {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly encryptionService: EncryptionService,
    private readonly auditLogger: CredentialAuditLogger = new InMemoryCredentialAuditLogger()
  ) {}

  async saveCredential(input: SaveCredentialInput) {
    const row = await this.prisma.integrationCredential.upsert({
      where: {
        userId_provider_providerAccountId: {
          userId: input.userId,
          provider: input.provider,
          providerAccountId: input.providerAccountId
        }
      },
      create: {
        userId: input.userId,
        provider: input.provider,
        providerAccountId: input.providerAccountId,
        encryptedAccessToken: this.encryptionService.encrypt(input.accessToken),
        encryptedRefreshToken: input.refreshToken ? this.encryptionService.encrypt(input.refreshToken) : undefined,
        expiresAt: input.expiresAt,
        scope: input.scope,
        tenantId: input.tenantId,
        status: resolveStatus(input.expiresAt).toUpperCase().replaceAll(" ", "_") as never,
        encryptionVersion: this.encryptionService.keyVersion
      },
      update: {
        encryptedAccessToken: this.encryptionService.encrypt(input.accessToken),
        encryptedRefreshToken: input.refreshToken ? this.encryptionService.encrypt(input.refreshToken) : undefined,
        expiresAt: input.expiresAt,
        scope: input.scope,
        tenantId: input.tenantId,
        status: resolveStatus(input.expiresAt).toUpperCase().replaceAll(" ", "_") as never,
        encryptionVersion: this.encryptionService.keyVersion,
        revokedAt: null
      }
    });

    await this.auditLogger.record(
      buildCredentialAuditEvent({
        userId: row.userId,
        provider: row.provider,
        credentialId: row.id,
        correlationId: input.correlationId,
        action: "Credential Saved",
        result: "Success"
      })
    );

    return this.rowToSafeRecord(row);
  }

  async loadCredential(credentialId: string) {
    const row = await this.prisma.integrationCredential.findUnique({ where: { id: credentialId } });
    return row ? this.rowToSafeRecord(row) : null;
  }

  async updateCredential(input: UpdateCredentialInput) {
    const row = await this.prisma.integrationCredential.update({
      where: { id: input.credentialId },
      data: {
        encryptedAccessToken: input.accessToken ? this.encryptionService.encrypt(input.accessToken) : undefined,
        encryptedRefreshToken: input.refreshToken ? this.encryptionService.encrypt(input.refreshToken) : undefined,
        expiresAt: input.expiresAt,
        scope: input.scope,
        tenantId: input.tenantId,
        status: input.status?.toUpperCase().replaceAll(" ", "_") as never
      }
    });

    await this.auditLogger.record(
      buildCredentialAuditEvent({
        userId: row.userId,
        provider: row.provider,
        credentialId: row.id,
        correlationId: input.correlationId,
        action: "Credential Updated",
        result: "Success"
      })
    );

    return this.rowToSafeRecord(row);
  }

  async rotateCredential(input: RotateCredentialInput) {
    const row = await this.prisma.integrationCredential.update({
      where: { id: input.credentialId },
      data: {
        encryptedAccessToken: this.encryptionService.encrypt(input.accessToken),
        encryptedRefreshToken: input.refreshToken ? this.encryptionService.encrypt(input.refreshToken) : undefined,
        expiresAt: input.expiresAt,
        encryptionVersion: this.encryptionService.keyVersion,
        status: "ACTIVE",
        lastRefresh: new Date()
      }
    });

    await this.auditLogger.record(
      buildCredentialAuditEvent({
        userId: row.userId,
        provider: row.provider,
        credentialId: row.id,
        correlationId: input.correlationId,
        action: "Credential Rotated",
        result: "Success"
      })
    );

    return this.rowToSafeRecord(row);
  }

  async revokeCredential(credentialId: string, correlationId: string) {
    const row = await this.prisma.integrationCredential.update({
      where: { id: credentialId },
      data: {
        status: "REVOKED",
        revokedAt: new Date()
      }
    });

    await this.auditLogger.record(
      buildCredentialAuditEvent({
        userId: row.userId,
        provider: row.provider,
        credentialId: row.id,
        correlationId,
        action: "Credential Revoked",
        result: "Placeholder"
      })
    );

    return this.rowToSafeRecord(row);
  }

  async deleteCredential(credentialId: string, correlationId: string) {
    const row = await this.prisma.integrationCredential.delete({ where: { id: credentialId } });
    await this.auditLogger.record(
      buildCredentialAuditEvent({
        userId: row.userId,
        provider: row.provider,
        credentialId: row.id,
        correlationId,
        action: "Credential Deleted",
        result: "Success"
      })
    );
  }

  async listCredentials(userId?: string) {
    const rows = await this.prisma.integrationCredential.findMany({
      where: userId ? { userId } : undefined,
      orderBy: { updatedAt: "desc" }
    });

    return rows.map((row) => this.rowToSafeRecord(row));
  }

  async retrieveCredentialSecret(credentialId: string) {
    const row = await this.prisma.integrationCredential.update({
      where: { id: credentialId },
      data: { lastUsed: new Date() }
    });

    if (row.status === "REVOKED" || row.status === "INVALID") return null;

    return {
      credential: this.rowToSafeRecord(row),
      accessToken: this.encryptionService.decrypt(row.encryptedAccessToken),
      refreshToken: row.encryptedRefreshToken ? this.encryptionService.decrypt(row.encryptedRefreshToken) : undefined
    };
  }

  async refreshCredentialPlaceholder(credentialId: string, correlationId: string) {
    const row = await this.prisma.integrationCredential.update({
      where: { id: credentialId },
      data: { status: "PENDING_REFRESH" }
    });

    await this.auditLogger.record(
      buildCredentialAuditEvent({
        userId: row.userId,
        provider: row.provider,
        credentialId: row.id,
        correlationId,
        action: "Credential Refreshed",
        result: "Placeholder"
      })
    );

    return this.rowToSafeRecord(row);
  }

  private rowToSafeRecord(row: {
    id: string;
    userId: string;
    provider: string;
    providerAccountId: string;
    expiresAt: Date | null;
    scope: string[];
    tenantId: string | null;
    status: string;
    encryptionVersion: string;
    lastRefresh: Date | null;
    lastUsed: Date | null;
    createdAt: Date;
    updatedAt: Date;
    revokedAt: Date | null;
  }): CredentialRecord {
    const status = row.status
      .toLowerCase()
      .replaceAll("_", " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase()) as CredentialStatus;

    return {
      id: row.id,
      userId: row.userId,
      provider: row.provider,
      providerAccountId: row.providerAccountId,
      expiresAt: row.expiresAt ?? undefined,
      scope: row.scope,
      tenantId: row.tenantId ?? undefined,
      status: resolveStatus(row.expiresAt ?? undefined, status),
      encryptionVersion: row.encryptionVersion,
      lastRefresh: row.lastRefresh ?? undefined,
      lastUsed: row.lastUsed ?? undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      revokedAt: row.revokedAt ?? undefined
    };
  }
}

export function createCredentialRepository(encryptionService: EncryptionService) {
  const prisma = getPrisma();
  return prisma
    ? new PrismaCredentialRepository(prisma, encryptionService)
    : new InMemoryCredentialRepository(encryptionService);
}
