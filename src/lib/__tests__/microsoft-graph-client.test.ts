import { randomBytes } from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryCredentialRepository } from "@/lib/credentials/credential-repository";
import { EncryptionService } from "@/lib/credentials/encryption-service";
import {
  MicrosoftGraphAuthError,
  MicrosoftGraphClient,
  MicrosoftGraphConfigurationError,
  MicrosoftGraphRateLimitError,
  MicrosoftGraphRequestError,
  MicrosoftGraphTokenExpiredError,
  type MicrosoftGraphSafeLogEvent
} from "@/lib/integrations/microsoft-graph-client";

function strongKey() {
  return randomBytes(32).toString("base64");
}

async function createRepository(expiresAt = new Date(Date.now() + 60_000)) {
  const repository = new InMemoryCredentialRepository(new EncryptionService(strongKey()));
  await repository.saveCredential({
    userId: "user-1",
    provider: "MICROSOFT_GRAPH",
    providerAccountId: "founder@example.test",
    accessToken: "graph-access-token-secret",
    refreshToken: "graph-refresh-token-secret",
    expiresAt,
    scope: ["User.Read"],
    tenantId: "tenant-1",
    correlationId: "corr-save"
  });

  return repository;
}

function jsonResponse(body: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    }
  });
}

describe("MicrosoftGraphClient", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it("sends authenticated requests only to safe relative Microsoft Graph paths", async () => {
    const repository = await createRepository();
    const calls: Array<{ url: string; authorization?: string | null; correlation?: string | null }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(input),
        authorization: headers.get("Authorization"),
        correlation: headers.get("client-request-id")
      });
      return jsonResponse({ id: "profile" });
    }) as typeof fetch;
    const client = new MicrosoftGraphClient({ credentialRepository: repository, fetchImpl });

    const response = await client.request<{ id: string }>({
      userId: "user-1",
      providerAccountId: "founder@example.test",
      method: "GET",
      path: "/me",
      query: { "$select": "id" },
      correlationId: "corr-request"
    });

    expect(response.data.id).toBe("profile");
    expect(calls[0].url).toBe("https://graph.microsoft.com/v1.0/me?%24select=id");
    expect(calls[0].authorization).toBe("Bearer graph-access-token-secret");
    expect(calls[0].correlation).toBe("corr-request");
  });

  it("supports bounded read-only transcript content negotiation", async () => {
    const repository = await createRepository();
    const accepts: Array<string | null> = [];
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      accepts.push(new Headers(init?.headers).get("Accept"));
      return new Response("00:00:00.000 --> 00:00:01.000\n\nSynthetic transcript.\n", {
        status: 200,
        headers: { "Content-Type": "text/vtt" }
      });
    }) as typeof fetch;
    const client = new MicrosoftGraphClient({ credentialRepository: repository, fetchImpl });

    const response = await client.request<string>({
      userId: "user-1",
      providerAccountId: "founder@example.test",
      method: "GET",
      path: "me/onlineMeetings/meeting-1/transcripts/transcript-1/content",
      accept: "text/vtt",
      responseType: "text",
      maxResponseBytes: 1024,
      correlationId: "corr-transcript-content"
    });

    expect(accepts).toEqual(["text/vtt"]);
    expect(response.data).toContain("Synthetic transcript");
    expect(response.contentType).toBe("text/vtt");
    expect(response.contentBytes).toBeGreaterThan(0);

    await expect(
      client.request({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        method: "GET",
        path: "me/onlineMeetings/meeting-1/transcripts/transcript-1/content",
        accept: "text/vtt",
        responseType: "text",
        maxResponseBytes: 3,
        correlationId: "corr-transcript-too-large"
      })
    ).rejects.toMatchObject({ name: "MicrosoftGraphResponseTooLargeError", statusCode: 413 });
  });

  it("rejects full external URLs and unsafe paths", async () => {
    const repository = await createRepository();
    const client = new MicrosoftGraphClient({ credentialRepository: repository });

    await expect(
      client.request({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        method: "GET",
        path: "https://evil.example.test/me",
        correlationId: "corr-url"
      })
    ).rejects.toBeInstanceOf(MicrosoftGraphConfigurationError);

    await expect(
      client.request({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        method: "GET",
        path: "../me",
        correlationId: "corr-path"
      })
    ).rejects.toBeInstanceOf(MicrosoftGraphConfigurationError);

    await expect(
      client.request({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        method: "GET",
        path: "%2e%2e/me",
        correlationId: "corr-encoded-path"
      })
    ).rejects.toBeInstanceOf(MicrosoftGraphConfigurationError);
  });

  it("returns safe missing credential errors", async () => {
    const repository = new InMemoryCredentialRepository(new EncryptionService(strongKey()));
    const client = new MicrosoftGraphClient({ credentialRepository: repository });

    await expect(
      client.request({
        userId: "user-1",
        providerAccountId: "missing@example.test",
        method: "GET",
        path: "me",
        correlationId: "corr-missing"
      })
    ).rejects.toMatchObject({
      name: "MicrosoftGraphConfigurationError",
      correlationId: "corr-missing",
      retryable: false
    });
  });

  it("handles expired tokens through the refresh placeholder boundary", async () => {
    const repository = await createRepository(new Date(Date.now() - 60_000));
    const client = new MicrosoftGraphClient({ credentialRepository: repository });

    await expect(
      client.request({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        method: "GET",
        path: "me",
        correlationId: "corr-expired"
      })
    ).rejects.toBeInstanceOf(MicrosoftGraphTokenExpiredError);

    const [credential] = await repository.listCredentials("user-1");
    expect(credential.status).toBe("Pending Refresh");
  });

  it("retries idempotent retryable errors and propagates correlation IDs", async () => {
    const repository = await createRepository();
    const logs: MicrosoftGraphSafeLogEvent[] = [];
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "temporary" }, { status: 503 }))
      .mockResolvedValueOnce(jsonResponse({ ok: true })) as unknown as typeof fetch;
    const client = new MicrosoftGraphClient({
      credentialRepository: repository,
      fetchImpl,
      logger: { warn: (event) => logs.push(event), info: (event) => logs.push(event) },
      retry: { sleep: async () => undefined, maxRetries: 2, baseDelayMs: 1 }
    });

    const response = await client.request<{ ok: boolean }>({
      userId: "user-1",
      providerAccountId: "founder@example.test",
      method: "GET",
      path: "me",
      correlationId: "corr-retry"
    });

    expect(response.data.ok).toBe(true);
    expect(response.retry.attempts).toBe(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(logs.every((event) => event.correlationId === "corr-retry")).toBe(true);
    expect(JSON.stringify(logs)).not.toContain("graph-access-token-secret");
    expect(JSON.stringify(logs)).not.toContain("Authorization");
  });

  it("uses a real asynchronous timer for the default retry sleeper", async () => {
    const repository = await createRepository();
    vi.useFakeTimers();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "throttled" }, { status: 429, headers: { "Retry-After": "1" } }))
      .mockResolvedValueOnce(jsonResponse({ ok: true })) as unknown as typeof fetch;
    const client = new MicrosoftGraphClient({
      credentialRepository: repository,
      fetchImpl,
      retry: { maxRetries: 1 }
    });

    const request = client.request<{ ok: boolean }>({
      userId: "user-1",
      providerAccountId: "founder@example.test",
      method: "GET",
      path: "me",
      correlationId: "corr-default-sleep"
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    await expect(request).resolves.toMatchObject({ data: { ok: true }, retry: { attempts: 1, throttled: true } });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("keeps exponential retry delays bounded and exhausts retries deterministically", async () => {
    const repository = await createRepository();
    const delays: number[] = [];
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: "temporary" }, { status: 503 })) as unknown as typeof fetch;
    const client = new MicrosoftGraphClient({
      credentialRepository: repository,
      fetchImpl,
      retry: {
        maxRetries: 3,
        baseDelayMs: 1000,
        maxDelayMs: 1500,
        sleep: async (ms) => {
          delays.push(ms);
        }
      }
    });

    await expect(
      client.request({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        method: "GET",
        path: "me",
        correlationId: "corr-bounded-retry"
      })
    ).rejects.toMatchObject({ statusCode: 503, retryable: true });

    expect(delays).toEqual([1000, 1500, 1500]);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("does not retry unsafe methods unless explicitly configured", async () => {
    const repository = await createRepository();
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: "temporary" }, { status: 500 })) as unknown as typeof fetch;
    const client = new MicrosoftGraphClient({
      credentialRepository: repository,
      fetchImpl,
      retry: { sleep: async () => undefined, maxRetries: 2 }
    });

    await expect(
      client.request({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        method: "POST",
        path: "users",
        body: { displayName: "Not sent to real Graph" },
        correlationId: "corr-post"
      })
    ).rejects.toBeInstanceOf(MicrosoftGraphRequestError);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("does not retry non-retryable Microsoft Graph errors", async () => {
    const repository = await createRepository();
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: "bad request" }, { status: 400 })) as unknown as typeof fetch;
    const client = new MicrosoftGraphClient({
      credentialRepository: repository,
      fetchImpl,
      retry: { sleep: async () => undefined, maxRetries: 2 }
    });

    await expect(
      client.request({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        method: "GET",
        path: "me",
        correlationId: "corr-bad-request"
      })
    ).rejects.toMatchObject({
      name: "MicrosoftGraphRequestError",
      statusCode: 400,
      retryable: false,
      correlationId: "corr-bad-request"
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("honors Retry-After for throttling and returns rate limit errors safely", async () => {
    const repository = await createRepository();
    const delays: number[] = [];
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ error: "throttled" }, { status: 429, headers: { "Retry-After": "2" } })
    ) as unknown as typeof fetch;
    const client = new MicrosoftGraphClient({
      credentialRepository: repository,
      fetchImpl,
      retry: {
        sleep: async (ms) => {
          delays.push(ms);
        },
        maxRetries: 1,
        baseDelayMs: 1
      }
    });

    await expect(
      client.request({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        method: "GET",
        path: "me",
        correlationId: "corr-throttle"
      })
    ).rejects.toBeInstanceOf(MicrosoftGraphRateLimitError);

    expect(delays).toEqual([2000]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("supports Microsoft Graph pagination and rejects unsafe nextLink domains", async () => {
    const repository = await createRepository();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          value: [{ id: "1" }],
          "@odata.nextLink": "https://graph.microsoft.com/v1.0/users?$skiptoken=abc"
        })
      )
      .mockResolvedValueOnce(jsonResponse({ value: [{ id: "2" }] })) as unknown as typeof fetch;
    const client = new MicrosoftGraphClient({ credentialRepository: repository, fetchImpl });

    const result = await client.paginate<{ id: string }>({
      userId: "user-1",
      providerAccountId: "founder@example.test",
      path: "users",
      correlationId: "corr-pages",
      pageLimit: 3,
      itemLimit: 5
    });

    expect(result.items).toEqual([{ id: "1" }, { id: "2" }]);
    expect(result.pagesFetched).toBe(2);
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    const unsafeFetch = vi.fn().mockResolvedValue(
      jsonResponse({
        value: [{ id: "1" }],
        "@odata.nextLink": "https://evil.example.test/v1.0/users?$skiptoken=abc"
      })
    ) as unknown as typeof fetch;
    const unsafeClient = new MicrosoftGraphClient({ credentialRepository: repository, fetchImpl: unsafeFetch });

    await expect(
      unsafeClient.paginate({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        path: "users",
        correlationId: "corr-unsafe-page"
      })
    ).rejects.toMatchObject({
      message: "Microsoft Graph pagination returned an unsafe nextLink."
    });
  });

  it("keeps error JSON free of secrets and raw authorization data", async () => {
    const repository = await createRepository();
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: "unauthorized" }, { status: 401 })) as unknown as typeof fetch;
    const client = new MicrosoftGraphClient({ credentialRepository: repository, fetchImpl });

    try {
      await client.request({
        userId: "user-1",
        providerAccountId: "founder@example.test",
        method: "GET",
        path: "me",
        correlationId: "corr-auth"
      });
    } catch (error) {
      expect(error).toBeInstanceOf(MicrosoftGraphAuthError);
      const serialized = JSON.stringify(error);
      expect(serialized).toContain("corr-auth");
      expect(serialized).not.toContain("graph-access-token-secret");
      expect(serialized).not.toContain("graph-refresh-token-secret");
      expect(serialized).not.toContain("Authorization");
      expect(serialized).not.toContain("Bearer");
    }
  });
});
