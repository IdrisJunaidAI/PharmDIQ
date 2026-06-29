import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { getHealthSnapshot } from "@/lib/health";

const configuredEnv = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://pharmdiq:secret@db.internal:5432/pharmdiq",
  OPENAI_API_KEY: "sk-test-value",
  TOKEN_ENCRYPTION_KEY: "base64-32-byte-test-key-value",
  MICROSOFT_CLIENT_ID: "client-id",
  MICROSOFT_CLIENT_SECRET: "client-secret",
  MICROSOFT_TENANT_ID: "tenant-id",
  MICROSOFT_REDIRECT_URI: "http://localhost:3000/api/auth/microsoft/callback",
  MICROSOFT_SCOPES: "offline_access openid profile email User.Read Mail.Read Calendars.Read",
  VERCEL_GIT_COMMIT_SHA: "abc123",
  VERCEL_GIT_COMMIT_REF: "feature/phase-2-microsoft-graph"
};

describe("getHealthSnapshot", () => {
  it("returns safe health response metadata without secret values", () => {
    const health = getHealthSnapshot(configuredEnv, new Date("2026-06-28T12:00:00.000Z"));
    const serialized = JSON.stringify(health);

    expect(health.appName).toBe("PharmDIQ");
    expect(health.appVersion).toBe("0.1.0");
    expect(health.environment).toBe("test");
    expect(health.timestamp).toBe("2026-06-28T12:00:00.000Z");
    expect(health.nodeVersion).toMatch(/^v/);
    expect(health.microsoftGraph.status).toBe("configured");
    expect(health.database.status).toBe("configured");
    expect(health.openAI.status).toBe("configured");
    expect(health.tokenStorage.status).toBe("placeholder");
    expect(health.scheduler.status).toBe("placeholder");
    expect(health.overallHealth).toBe("degraded");
    expect(serialized).not.toContain("client-secret");
    expect(serialized).not.toContain("sk-test-value");
    expect(serialized).not.toContain("postgresql://");
  });

  it("reports placeholder and missing configuration safely", () => {
    const health = getHealthSnapshot(
      {
        NODE_ENV: "test",
        DATABASE_URL: "postgresql://user:password@localhost:5432/pharmdiq",
        MICROSOFT_CLIENT_ID: "replace_with_microsoft_client_id",
        MICROSOFT_SCOPES: configuredEnv.MICROSOFT_SCOPES
      },
      new Date("2026-06-28T12:00:00.000Z")
    );

    expect(health.microsoftGraph.status).toBe("placeholder");
    expect(health.database.status).toBe("placeholder");
    expect(health.openAI.status).toBe("missing");
    expect(health.tokenStorage.status).toBe("missing");
    expect(health.overallHealth).toBe("degraded");
  });
});

describe("GET /api/health", () => {
  it("returns the public health API response shape", async () => {
    const response = await GET();
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        appName: "PharmDIQ",
        appVersion: "0.1.0",
        environment: expect.any(String),
        timestamp: expect.any(String),
        nodeVersion: expect.stringMatching(/^v/),
        microsoftGraph: expect.objectContaining({ status: expect.any(String) }),
        database: expect.objectContaining({ status: expect.any(String) }),
        openAI: expect.objectContaining({ status: expect.any(String) }),
        tokenStorage: expect.objectContaining({ status: expect.any(String) }),
        scheduler: expect.objectContaining({ status: expect.any(String) }),
        buildMetadata: expect.objectContaining({ packageVersion: "0.1.0" }),
        overallHealth: expect.any(String)
      })
    );
  });
});
