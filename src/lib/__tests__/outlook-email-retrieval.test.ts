import { randomBytes } from "crypto";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/integrations/microsoft/outlook/emails/route";
import { EncryptionService } from "@/lib/credentials/encryption-service";
import { InMemoryCredentialRepository } from "@/lib/credentials/credential-repository";
import {
  MicrosoftGraphClient,
  MicrosoftGraphRateLimitError,
  type MicrosoftGraphPaginationResult
} from "@/lib/integrations/microsoft-graph-client";
import {
  buildOutlookMessagesQuery,
  normalizeOutlookMessage,
  OutlookEmailRetrievalService,
  OUTLOOK_EMAIL_MAX_LIMIT,
  OUTLOOK_EMAIL_SOURCE_TYPE,
  OUTLOOK_MESSAGE_SELECT_FIELDS,
  validateOutlookEmailRetrievalQuery
} from "@/lib/integrations/outlook-email-retrieval";

function strongKey() {
  return randomBytes(32).toString("base64");
}

async function createRepository(expiresAt = new Date(Date.now() + 60_000)) {
  const repository = new InMemoryCredentialRepository(new EncryptionService(strongKey()));
  await repository.saveCredential({
    userId: "user-1",
    provider: "MICROSOFT_GRAPH",
    providerAccountId: "founder@example.test",
    accessToken: "synthetic-access-material",
    refreshToken: "synthetic-refresh-material",
    expiresAt,
    scope: ["Mail.Read"],
    tenantId: "tenant-1",
    correlationId: "corr-save"
  });

  return repository;
}

const graphMessage = {
  id: "message-1",
  subject: "Quality review",
  from: { emailAddress: { name: "Taylor Reed", address: "taylor.reed@example.test" } },
  toRecipients: [{ emailAddress: { name: "Founder", address: "founder@example.test" } }],
  ccRecipients: [{ emailAddress: { name: "QA Lead", address: "qa.lead@example.test" } }],
  receivedDateTime: "2026-06-29T14:00:00.000Z",
  conversationId: "conversation-1",
  importance: "high",
  bodyPreview: "Please review the quality summary before the supplier call.",
  webLink: "https://outlook.office.com/mail/message-1",
  hasAttachments: true,
  internetMessageId: "<message-1@example.test>"
};

describe("OutlookEmailRetrievalService", () => {
  afterEach(() => {
    delete process.env.OUTLOOK_EMAIL_RETRIEVAL_MODE;
  });

  it("normalizes Outlook email metadata without raw body or secret fields", () => {
    const normalized = normalizeOutlookMessage(
      {
        ...graphMessage,
        body: { content: "full mailbox body must not be normalized" },
        accessToken: "synthetic-access-material"
      } as never,
      new Date("2026-06-29T14:30:00.000Z")
    );
    const serialized = JSON.stringify(normalized);

    expect(normalized).toEqual(
      expect.objectContaining({
        messageId: "message-1",
        subject: "Quality review",
        senderName: "Taylor Reed",
        senderEmail: "taylor.reed@example.test",
        receivedDateTime: "2026-06-29T14:00:00.000Z",
        importance: "high",
        hasAttachments: true,
        sourceType: OUTLOOK_EMAIL_SOURCE_TYPE
      })
    );
    expect(normalized.recipients).toEqual([{ name: "Founder", email: "founder@example.test" }]);
    expect(normalized.ccRecipients).toEqual([{ name: "QA Lead", email: "qa.lead@example.test" }]);
    expect(normalized.metadata.selectedFields).toBe(OUTLOOK_MESSAGE_SELECT_FIELDS);
    expect(serialized).not.toContain("full mailbox body");
    expect(serialized).not.toContain("synthetic-access-material");
    expect(serialized).not.toContain("Authorization");
  });

  it("builds the required Microsoft Graph field selection without full message bodies", () => {
    const query = buildOutlookMessagesQuery(10, 5);
    const selectedFields = String(query["$select"]).split(",");

    expect(query["$top"]).toBe(5);
    expect(query["$orderby"]).toBe("receivedDateTime desc");
    expect(selectedFields).toEqual([...OUTLOOK_MESSAGE_SELECT_FIELDS]);
    expect(selectedFields).toContain("bodyPreview");
    expect(selectedFields).not.toContain("body");
    expect(selectedFields).not.toContain("uniqueBody");
  });

  it("validates limits and enforces maximum limit boundaries", () => {
    const valid = validateOutlookEmailRetrievalQuery(new URLSearchParams("limit=999&pageSize=999"));
    expect(valid).toEqual({
      ok: true,
      limit: OUTLOOK_EMAIL_MAX_LIMIT,
      pageSize: OUTLOOK_EMAIL_MAX_LIMIT
    });

    const invalid = validateOutlookEmailRetrievalQuery(new URLSearchParams("limit=0"));
    expect(invalid).toEqual(
      expect.objectContaining({
        ok: false,
        statusCode: 400,
        code: "invalid_outlook_email_query"
      })
    );
  });

  it("supports explicit mock retrieval without Microsoft credentials", async () => {
    const service = new OutlookEmailRetrievalService({
      mockMessages: [graphMessage],
      now: () => new Date("2026-06-29T14:30:00.000Z")
    });

    const result = await service.retrieveRecentEmails({
      userId: "user-1",
      retrievalMode: "mock",
      limit: 1,
      pageSize: 1,
      correlationId: "corr-mock"
    });

    expect(result.retrievalMode).toBe("mock");
    expect(result.count).toBe(1);
    expect(result.metadata.liveMailboxAccess).toBe("disabled");
    expect(result.emails[0].messageId).toBe("message-1");
  });

  it("uses the Microsoft Graph Client SDK boundary for future live retrieval", async () => {
    type GraphPaginateRequest = Parameters<MicrosoftGraphClient["paginate"]>[0];
    const capturedRequests: GraphPaginateRequest[] = [];
    const graphClient = {
      async paginate<TItem>(request: GraphPaginateRequest): Promise<MicrosoftGraphPaginationResult<TItem>> {
        capturedRequests.push(request);
        return {
          items: [graphMessage as TItem],
          pagesFetched: 1,
          itemCount: 1,
          correlationId: "corr-live"
        };
      }
    };
    const service = new OutlookEmailRetrievalService({ graphClient });

    const result = await service.retrieveRecentEmails({
      userId: "user-1",
      providerAccountId: "founder@example.test",
      retrievalMode: "live",
      limit: 5,
      pageSize: 2,
      correlationId: "corr-live"
    });

    expect(capturedRequests).toHaveLength(1);
    expect(capturedRequests[0]).toEqual(
      expect.objectContaining({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        path: "me/messages",
        correlationId: "corr-live",
        itemLimit: 5,
        pageLimit: 3
      })
    );
    expect(String(capturedRequests[0]?.query?.["$select"])).not.toContain(",body,");
    expect(result.retrievalMode).toBe("live");
    expect(result.metadata.liveMailboxAccess).toBe("attempted");
  });

  it("returns safe missing credential errors through the live Graph boundary", async () => {
    const repository = new InMemoryCredentialRepository(new EncryptionService(strongKey()));
    const service = new OutlookEmailRetrievalService({
      graphClient: new MicrosoftGraphClient({ credentialRepository: repository })
    });

    await expect(
      service.retrieveRecentEmails({
        userId: "user-1",
        providerAccountId: "missing@example.test",
        retrievalMode: "live",
        limit: 1,
        pageSize: 1,
        correlationId: "corr-missing"
      })
    ).rejects.toMatchObject({
      code: "microsoft_graph_configuration_error",
      correlationId: "corr-missing",
      retrievalMode: "live"
    });
  });

  it("returns safe expired token errors without calling Microsoft Graph", async () => {
    const repository = await createRepository(new Date(Date.now() - 60_000));
    const service = new OutlookEmailRetrievalService({
      graphClient: new MicrosoftGraphClient({ credentialRepository: repository })
    });

    await expect(
      service.retrieveRecentEmails({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        retrievalMode: "live",
        limit: 1,
        pageSize: 1,
        correlationId: "corr-expired"
      })
    ).rejects.toMatchObject({
      code: "microsoft_graph_token_expired_error",
      statusCode: 401,
      retrievalMode: "live"
    });
  });

  it("wraps Microsoft Graph SDK errors without exposing tokens or authorization headers", async () => {
    const service = new OutlookEmailRetrievalService({
      graphClient: {
        paginate: vi.fn(async () => {
          throw new MicrosoftGraphRateLimitError({
            message: "Microsoft Graph rate limit was reached.",
            correlationId: "corr-rate-limit",
            statusCode: 429
          });
        })
      }
    });

    try {
      await service.retrieveRecentEmails({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        retrievalMode: "live",
        limit: 1,
        pageSize: 1,
        correlationId: "corr-rate-limit"
      });
    } catch (error) {
      const serialized = JSON.stringify(error);
      expect(error).toMatchObject({
        code: "microsoft_graph_rate_limit_error",
        statusCode: 429,
        retryable: true
      });
      expect(serialized).not.toContain("synthetic-access-material");
      expect(serialized).not.toContain("Authorization");
      expect(serialized).not.toContain("Bearer");
    }
  });
});

describe("GET /api/integrations/microsoft/outlook/emails", () => {
  afterEach(() => {
    delete process.env.OUTLOOK_EMAIL_RETRIEVAL_MODE;
  });

  it("returns a safe mock email preview response shape", async () => {
    process.env.OUTLOOK_EMAIL_RETRIEVAL_MODE = "mock";
    const response = await GET(
      new NextRequest("http://localhost/api/integrations/microsoft/outlook/emails?limit=1", {
        headers: { "x-correlation-id": "corr-api" }
      })
    );
    const body = (await response.json()) as {
      success: boolean;
      source: string;
      count: number;
      emails: Array<Record<string, unknown>>;
      metadata: Record<string, unknown>;
    };
    const serialized = JSON.stringify(body);

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.source).toBe(OUTLOOK_EMAIL_SOURCE_TYPE);
    expect(body.count).toBe(1);
    expect(body.emails[0]).toEqual(
      expect.objectContaining({
        messageId: expect.any(String),
        subject: expect.any(String),
        sourceType: OUTLOOK_EMAIL_SOURCE_TYPE
      })
    );
    expect(body.metadata).toEqual(expect.objectContaining({ retrievalMode: "mock", correlationId: "corr-api" }));
    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("Bearer");
    expect(serialized).not.toContain("refreshToken");
    expect(serialized).not.toContain("accessToken");
  });

  it("returns safe validation errors for invalid query parameters", async () => {
    process.env.OUTLOOK_EMAIL_RETRIEVAL_MODE = "mock";
    const response = await GET(
      new NextRequest("http://localhost/api/integrations/microsoft/outlook/emails?limit=abc", {
        headers: { "x-correlation-id": "corr-invalid" }
      })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body).toEqual(
      expect.objectContaining({
        success: false,
        source: OUTLOOK_EMAIL_SOURCE_TYPE,
        error: expect.objectContaining({
          code: "invalid_outlook_email_query",
          correlationId: "corr-invalid"
        })
      })
    );
    expect(JSON.stringify(body)).not.toContain("Authorization");
  });
});
