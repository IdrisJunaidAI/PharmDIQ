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
  userId?: string;
  provider?: string;
  sourceType?: string;
  ingestionStatus?: SourceRecordIngestionStatus;
  limit?: number;
}

/** Duplicate lookup values used before creating source records. */
export interface SourceRecordDuplicateLookup {
  provider: string;
  sourceType: string;
  externalId?: string;
  conversationId?: string;
  internetMessageId?: string;
}

/** Provider-agnostic source record repository contract. Records are never deleted. */
export interface SourceRecordRepository {
  createSourceRecord(input: CreateSourceRecordInput): Promise<SourceRecord>;
  getSourceRecord(recordId: string): Promise<SourceRecord | null>;
  updateMetadata(recordId: string, metadata: Record<string, unknown>): Promise<SourceRecord>;
  listSourceRecords(input?: ListSourceRecordsInput): Promise<SourceRecord[]>;
  getByConversation(input: { provider: string; sourceType: string; conversationId: string }): Promise<SourceRecord[]>;
  exists(input: SourceRecordDuplicateLookup): Promise<SourceRecord | null>;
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

function cloneMetadata(metadata: Record<string, unknown> | undefined) {
  return { ...(metadata ?? {}) };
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

  async getSourceRecord(recordId: string) {
    const record = this.records.get(recordId);
    return record ? this.cloneRecord(record) : null;
  }

  async updateMetadata(recordId: string, metadata: Record<string, unknown>) {
    const record = this.records.get(recordId);
    if (!record) throw new Error("Source record not found.");

    const updated: SourceRecord = {
      ...record,
      metadata: cloneMetadata(metadata),
      updatedAt: new Date()
    };

    this.records.set(updated.id, updated);
    return this.cloneRecord(updated);
  }

  async listSourceRecords(input: ListSourceRecordsInput = {}) {
    const limit = input.limit ?? 100;
    return [...this.records.values()]
      .filter((record) => !input.userId || record.userId === input.userId)
      .filter((record) => !input.provider || record.provider === input.provider)
      .filter((record) => !input.sourceType || record.sourceType === input.sourceType)
      .filter((record) => !input.ingestionStatus || record.ingestionStatus === input.ingestionStatus)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map((record) => this.cloneRecord(record));
  }

  async getByConversation(input: { provider: string; sourceType: string; conversationId: string }) {
    return [...this.records.values()]
      .filter(
        (record) =>
          record.provider === input.provider &&
          record.sourceType === input.sourceType &&
          record.conversationId === input.conversationId
      )
      .map((record) => this.cloneRecord(record));
  }

  async exists(input: SourceRecordDuplicateLookup) {
    const record = [...this.records.values()].find((item) => {
      if (item.provider !== input.provider || item.sourceType !== input.sourceType) return false;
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

  async getSourceRecord(recordId: string) {
    const row = await this.prisma.sourceRecord.findUnique({ where: { id: recordId } });
    return row ? this.rowToRecord(row) : null;
  }

  async updateMetadata(recordId: string, metadata: Record<string, unknown>) {
    const row = await this.prisma.sourceRecord.update({
      where: { id: recordId },
      data: {
        metadata: cloneMetadata(metadata) as Prisma.InputJsonValue
      }
    });

    return this.rowToRecord(row);
  }

  async listSourceRecords(input: ListSourceRecordsInput = {}) {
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

  async getByConversation(input: { provider: string; sourceType: string; conversationId: string }) {
    const rows = await this.prisma.sourceRecord.findMany({
      where: {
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
            provider_sourceType_externalId: {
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
