import { randomUUID } from "crypto";
import type {
  Prisma,
  PrismaClient,
  SourceRecord as PrismaSourceRecord,
  SourceRecordIngestionStatus as PrismaSourceRecordIngestionStatus
} from "@prisma/client";
import { getPrisma } from "@/lib/db";

/** Source record ingestion statuses supported by the persistence layer. */
export type SourceRecordIngestionStatus = "Pending" | "Stored" | "Duplicate" | "Skipped" | "Error";

/** Safe email or provider participant metadata persisted with a source record. */
export interface SourceRecordParticipant {
  name?: string;
  email?: string;
  role?: "sender" | "recipient" | "cc" | "unknown";
}

/** Immutable source record view returned by provider-agnostic repositories. */
export interface SourceRecord {
  id: string;
  userId: string;
  provider: string;
  sourceType: string;
  externalId: string;
  conversationId?: string;
  title: string;
  sender: SourceRecordParticipant;
  participants: SourceRecordParticipant[];
  receivedAt?: Date;
  bodyPreview?: string;
  importance?: string;
  webLink?: string;
  metadata: Record<string, unknown>;
  ingestionStatus: SourceRecordIngestionStatus;
  createdAt: Date;
  updatedAt: Date;
}

/** Input for creating an immutable source record. */
export interface CreateSourceRecordInput {
  userId: string;
  provider: string;
  sourceType: string;
  externalId: string;
  conversationId?: string;
  title: string;
  sender?: SourceRecordParticipant;
  participants?: SourceRecordParticipant[];
  receivedAt?: Date;
  bodyPreview?: string;
  importance?: string;
  webLink?: string;
  metadata?: Record<string, unknown>;
  ingestionStatus?: SourceRecordIngestionStatus;
}

/** Query filters for listing source records. */
export interface ListSourceRecordsInput {
  userId: string;
  provider?: string;
  sourceType?: string;
  ingestionStatus?: SourceRecordIngestionStatus;
  limit?: number;
}

/** Duplicate lookup values used before creating source records. */
export interface SourceRecordDuplicateLookup {
  userId: string;
  provider: string;
  sourceType: string;
  externalId?: string;
  conversationId?: string;
  internetMessageId?: string;
}

/** Atomic repository result for creating evidence or resolving its existing owner-scoped record. */
export interface SourceRecordIdempotentCreateResult {
  created: boolean;
  sourceRecord: SourceRecord;
}

export interface CreateSourceRecordIdempotentlyInput {
  sourceRecord: CreateSourceRecordInput;
  internetMessageId?: string;
}

/** Provider-agnostic source record repository contract. Records are never deleted. */
export interface SourceRecordRepository {
  createSourceRecord(input: CreateSourceRecordInput): Promise<SourceRecord>;
  createSourceRecordIdempotently(
    input: CreateSourceRecordIdempotentlyInput
  ): Promise<SourceRecordIdempotentCreateResult>;
  getSourceRecord(input: { userId: string; recordId: string }): Promise<SourceRecord | null>;
  updateMetadata(input: {
    userId: string;
    recordId: string;
    metadata: Record<string, unknown>;
  }): Promise<SourceRecord>;
  listSourceRecords(input: ListSourceRecordsInput): Promise<SourceRecord[]>;
  getByConversation(input: {
    userId: string;
    provider: string;
    sourceType: string;
    conversationId: string;
  }): Promise<SourceRecord[]>;
  exists(input: SourceRecordDuplicateLookup): Promise<SourceRecord | null>;
}

class SourceRecordUniqueConflictError extends Error {
  constructor() {
    super("Source record identity already exists for this user.");
    this.name = "SourceRecordUniqueConflictError";
  }
}

function duplicateLookupFromCreate(input: CreateSourceRecordIdempotentlyInput): SourceRecordDuplicateLookup {
  return {
    userId: input.sourceRecord.userId,
    provider: input.sourceRecord.provider,
    sourceType: input.sourceRecord.sourceType,
    externalId: input.sourceRecord.externalId,
    conversationId: input.sourceRecord.conversationId,
    internetMessageId: input.internetMessageId
  };
}

function isSourceRecordIdentityUniqueConstraintError(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error) || error.code !== "P2002") return false;

  const meta = "meta" in error && error.meta && typeof error.meta === "object" ? error.meta : undefined;
  const target = meta && "target" in meta ? meta.target : undefined;
  const identityFields = ["userId", "provider", "sourceType", "externalId"];

  if (Array.isArray(target)) {
    return target.length === identityFields.length && identityFields.every((field) => target.includes(field));
  }

  return typeof target === "string" && identityFields.every((field) => target.includes(field));
}

const prismaStatusByDomain: Record<SourceRecordIngestionStatus, PrismaSourceRecordIngestionStatus> = {
  Pending: "PENDING",
  Stored: "STORED",
  Duplicate: "DUPLICATE",
  Skipped: "SKIPPED",
  Error: "ERROR"
};

const domainStatusByPrisma: Record<PrismaSourceRecordIngestionStatus, SourceRecordIngestionStatus> = {
  PENDING: "Pending",
  STORED: "Stored",
  DUPLICATE: "Duplicate",
  SKIPPED: "Skipped",
  ERROR: "Error"
};

function toPrismaStatus(status: SourceRecordIngestionStatus) {
  return prismaStatusByDomain[status];
}

function toDomainStatus(status: PrismaSourceRecordIngestionStatus) {
  return domainStatusByPrisma[status];
}

function cloneJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cloneJsonValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, cloneJsonValue(nested)]));
  }
  return value;
}

function cloneMetadata(metadata: Record<string, unknown> | undefined) {
  return cloneJsonValue(metadata ?? {}) as Record<string, unknown>;
}

function cloneParticipant(participant: SourceRecordParticipant | undefined): SourceRecordParticipant {
  return { ...(participant ?? {}) };
}

function cloneParticipants(participants: SourceRecordParticipant[] | undefined) {
  return [...(participants ?? [])].map((participant) => ({ ...participant }));
}

function matchesInternetMessageId(record: SourceRecord, internetMessageId: string | undefined) {
  return Boolean(internetMessageId && record.metadata.internetMessageId === internetMessageId);
}

function isObjectValue(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function toParticipant(value: unknown): SourceRecordParticipant {
  return isObjectValue(value) ? { ...(value as SourceRecordParticipant) } : {};
}

function toParticipants(value: unknown): SourceRecordParticipant[] {
  return Array.isArray(value) ? value.map(toParticipant) : [];
}

function toMetadata(value: unknown): Record<string, unknown> {
  return isObjectValue(value) ? { ...value } : {};
}

/** In-memory source record repository for local tests and placeholder runtime behavior. */
export class InMemorySourceRecordRepository implements SourceRecordRepository {
  private readonly records = new Map<string, SourceRecord>();

  async createSourceRecord(input: CreateSourceRecordInput) {
    const identityExists = [...this.records.values()].some(
      (record) =>
        record.userId === input.userId &&
        record.provider === input.provider &&
        record.sourceType === input.sourceType &&
        record.externalId === input.externalId
    );
    if (identityExists) throw new SourceRecordUniqueConflictError();

    const now = new Date();
    const record: SourceRecord = {
      id: randomUUID(),
      userId: input.userId,
      provider: input.provider,
      sourceType: input.sourceType,
      externalId: input.externalId,
      conversationId: input.conversationId,
      title: input.title,
      sender: cloneParticipant(input.sender),
      participants: cloneParticipants(input.participants),
      receivedAt: input.receivedAt,
      bodyPreview: input.bodyPreview,
      importance: input.importance,
      webLink: input.webLink,
      metadata: cloneMetadata(input.metadata),
      ingestionStatus: input.ingestionStatus ?? "Pending",
      createdAt: now,
      updatedAt: now
    };

    this.records.set(record.id, record);
    return this.cloneRecord(record);
  }

  async createSourceRecordIdempotently(input: CreateSourceRecordIdempotentlyInput) {
    const lookup = duplicateLookupFromCreate(input);
    const existing = await this.exists(lookup);
    if (existing) return { created: false, sourceRecord: existing };

    try {
      return { created: true, sourceRecord: await this.createSourceRecord(input.sourceRecord) };
    } catch (error) {
      if (!(error instanceof SourceRecordUniqueConflictError)) throw error;
      const concurrent = await this.exists(lookup);
      if (!concurrent) throw error;
      return { created: false, sourceRecord: concurrent };
    }
  }

  async getSourceRecord(input: { userId: string; recordId: string }) {
    const record = this.records.get(input.recordId);
    return record?.userId === input.userId ? this.cloneRecord(record) : null;
  }

  async updateMetadata(input: { userId: string; recordId: string; metadata: Record<string, unknown> }) {
    const record = this.records.get(input.recordId);
    if (!record || record.userId !== input.userId) throw new Error("Source record not found for user.");

    const updated: SourceRecord = {
      ...record,
      metadata: cloneMetadata(input.metadata),
      updatedAt: new Date()
    };

    this.records.set(updated.id, updated);
    return this.cloneRecord(updated);
  }

  async listSourceRecords(input: ListSourceRecordsInput) {
    const limit = input.limit ?? 100;
    return [...this.records.values()]
      .filter((record) => record.userId === input.userId)
      .filter((record) => !input.provider || record.provider === input.provider)
      .filter((record) => !input.sourceType || record.sourceType === input.sourceType)
      .filter((record) => !input.ingestionStatus || record.ingestionStatus === input.ingestionStatus)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map((record) => this.cloneRecord(record));
  }

  async getByConversation(input: { userId: string; provider: string; sourceType: string; conversationId: string }) {
    return [...this.records.values()]
      .filter(
        (record) =>
          record.userId === input.userId &&
          record.provider === input.provider &&
          record.sourceType === input.sourceType &&
          record.conversationId === input.conversationId
      )
      .map((record) => this.cloneRecord(record));
  }

  async exists(input: SourceRecordDuplicateLookup) {
    const record = [...this.records.values()].find((item) => {
      if (item.userId !== input.userId || item.provider !== input.provider || item.sourceType !== input.sourceType) {
        return false;
      }
      if (input.externalId && item.externalId === input.externalId) return true;
      if (matchesInternetMessageId(item, input.internetMessageId)) return true;
      return Boolean(
        input.conversationId &&
          item.conversationId === input.conversationId &&
          matchesInternetMessageId(item, input.internetMessageId)
      );
    });

    return record ? this.cloneRecord(record) : null;
  }

  private cloneRecord(record: SourceRecord): SourceRecord {
    return {
      ...record,
      sender: cloneParticipant(record.sender),
      participants: cloneParticipants(record.participants),
      metadata: cloneMetadata(record.metadata)
    };
  }
}

/** Prisma-backed source record repository for PostgreSQL persistence. */
export class PrismaSourceRecordRepository implements SourceRecordRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createSourceRecord(input: CreateSourceRecordInput) {
    const row = await this.prisma.sourceRecord.create({
      data: {
        userId: input.userId,
        provider: input.provider,
        sourceType: input.sourceType,
        externalId: input.externalId,
        conversationId: input.conversationId,
        title: input.title,
        sender: cloneParticipant(input.sender) as Prisma.InputJsonValue,
        participants: cloneParticipants(input.participants) as Prisma.InputJsonValue,
        receivedAt: input.receivedAt,
        bodyPreview: input.bodyPreview,
        importance: input.importance,
        webLink: input.webLink,
        metadata: cloneMetadata(input.metadata) as Prisma.InputJsonValue,
        ingestionStatus: toPrismaStatus(input.ingestionStatus ?? "Pending")
      }
    });

    return this.rowToRecord(row);
  }

  async createSourceRecordIdempotently(input: CreateSourceRecordIdempotentlyInput) {
    const lookup = duplicateLookupFromCreate(input);
    const existing = await this.exists(lookup);
    if (existing) return { created: false, sourceRecord: existing };

    try {
      return { created: true, sourceRecord: await this.createSourceRecord(input.sourceRecord) };
    } catch (error) {
      if (!isSourceRecordIdentityUniqueConstraintError(error)) throw error;
      const concurrent = await this.exists(lookup);
      if (!concurrent) throw error;
      return { created: false, sourceRecord: concurrent };
    }
  }

  async getSourceRecord(input: { userId: string; recordId: string }) {
    const row = await this.prisma.sourceRecord.findFirst({
      where: { id: input.recordId, userId: input.userId }
    });
    return row ? this.rowToRecord(row) : null;
  }

  async updateMetadata(input: { userId: string; recordId: string; metadata: Record<string, unknown> }) {
    const result = await this.prisma.sourceRecord.updateMany({
      where: { id: input.recordId, userId: input.userId },
      data: {
        metadata: cloneMetadata(input.metadata) as Prisma.InputJsonValue
      }
    });
    if (result.count !== 1) throw new Error("Source record not found for user.");

    const row = await this.prisma.sourceRecord.findUnique({ where: { id: input.recordId } });
    if (!row || row.userId !== input.userId) throw new Error("Source record not found for user.");

    return this.rowToRecord(row);
  }

  async listSourceRecords(input: ListSourceRecordsInput) {
    const rows = await this.prisma.sourceRecord.findMany({
      where: {
        userId: input.userId,
        provider: input.provider,
        sourceType: input.sourceType,
        ingestionStatus: input.ingestionStatus ? toPrismaStatus(input.ingestionStatus) : undefined
      },
      take: input.limit ?? 100,
      orderBy: { createdAt: "desc" }
    });

    return rows.map((row) => this.rowToRecord(row));
  }

  async getByConversation(input: { userId: string; provider: string; sourceType: string; conversationId: string }) {
    const rows = await this.prisma.sourceRecord.findMany({
      where: {
        userId: input.userId,
        provider: input.provider,
        sourceType: input.sourceType,
        conversationId: input.conversationId
      },
      orderBy: { receivedAt: "desc" }
    });

    return rows.map((row) => this.rowToRecord(row));
  }

  async exists(input: SourceRecordDuplicateLookup) {
    const byExternalId = input.externalId
      ? await this.prisma.sourceRecord.findUnique({
          where: {
            userId_provider_sourceType_externalId: {
              userId: input.userId,
              provider: input.provider,
              sourceType: input.sourceType,
              externalId: input.externalId
            }
          }
        })
      : null;

    if (byExternalId) return this.rowToRecord(byExternalId);

    if (!input.internetMessageId) return null;

    const rows = await this.prisma.sourceRecord.findMany({
      where: {
        userId: input.userId,
        provider: input.provider,
        sourceType: input.sourceType,
        conversationId: input.conversationId,
        metadata: {
          path: ["internetMessageId"],
          equals: input.internetMessageId
        }
      },
      take: 1
    });

    return rows[0] ? this.rowToRecord(rows[0]) : null;
  }

  private rowToRecord(row: PrismaSourceRecord): SourceRecord {
    return {
      id: row.id,
      userId: row.userId,
      provider: row.provider,
      sourceType: row.sourceType,
      externalId: row.externalId,
      conversationId: row.conversationId ?? undefined,
      title: row.title,
      sender: toParticipant(row.sender),
      participants: toParticipants(row.participants),
      receivedAt: row.receivedAt ?? undefined,
      bodyPreview: row.bodyPreview ?? undefined,
      importance: row.importance ?? undefined,
      webLink: row.webLink ?? undefined,
      metadata: toMetadata(row.metadata),
      ingestionStatus: toDomainStatus(row.ingestionStatus),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    };
  }
}

/** Creates a source record repository using Prisma when a usable database URL exists. */
export function createSourceRecordRepository() {
  const prisma = getPrisma();
  return prisma ? new PrismaSourceRecordRepository(prisma) : new InMemorySourceRecordRepository();
}
