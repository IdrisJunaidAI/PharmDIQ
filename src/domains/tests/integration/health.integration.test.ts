import { describe, expect, it } from "vitest";
import AdminHealthPage from "@/app/admin/health/page";
import { GET } from "@/app/api/health/route";
import { getHealthSnapshot, type ConfigurationStatus } from "@/lib/health";
import { collectReactText, expectNoUnsafeIntegrationLeak } from "@/domains/tests/integration/integration-test-helpers";

const configuredEnv = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://pharmdiq:secret@db.internal:5432/pharmdiq",
  OPENAI_API_KEY: "configured-openai-test-value",
  MICROSOFT_TOKEN_ENCRYPTION_KEY: "YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY=",
  MICROSOFT_CLIENT_ID: "client-id",
  MICROSOFT_CLIENT_SECRET: "client-secret",
  MICROSOFT_TENANT_ID: "tenant-id",
  MICROSOFT_REDIRECT_URI: "http://localhost:3000/api/auth/microsoft/callback",
  MICROSOFT_SCOPES: "offline_access openid profile email User.Read Mail.Read Calendars.Read",
  VERCEL_GIT_COMMIT_SHA: "abc123",
  VERCEL_GIT_COMMIT_REF: "feature/phase-2-microsoft-graph"
};

const approvedIntegrationStatuses: ConfigurationStatus[] = ["healthy", "configured", "placeholder", "unavailable"];

describe("Health API and dashboard integration", () => {
  it("returns safe complete Phase 2 health output with integration readiness statuses", () => {
    const health = getHealthSnapshot(configuredEnv, new Date("2026-06-30T15:00:00.000Z"));
    const phaseTwoComponents = [
      health.microsoftGraph,
      health.microsoftGraphClient,
      health.outlookEmailRetrieval,
      health.sourceRecordRepository,
      health.aiGateway,
      health.mockAIProvider,
      health.taskCandidateExtractor,
      health.confidenceEngine,
      health.explainabilityEngine,
      health.taskDeduplicationEngine,
      health.auditFramework,
      health.integrationTestReadiness,
      health.integrationFixtures,
      health.domainIntegrationCoverage,
      health.securityBoundaryCoverage
    ];

    expect(phaseTwoComponents.every((component) => component.status)).toBe(true);
    expect(approvedIntegrationStatuses).toContain(health.integrationTestReadiness.status);
    expect(approvedIntegrationStatuses).toContain(health.integrationFixtures.status);
    expect(approvedIntegrationStatuses).toContain(health.domainIntegrationCoverage.status);
    expect(approvedIntegrationStatuses).toContain(health.securityBoundaryCoverage.status);
    expect(health.integrationTestReadiness.message).toContain("Mock-first integration tests");
    expect(health.integrationFixtures.message).toContain("Deterministic integration fixtures");
    expect(health.domainIntegrationCoverage.message).toContain("Source Record");
    expect(health.securityBoundaryCoverage.message).toContain("Security boundary tests");
    expectNoUnsafeIntegrationLeak(health);
    expect(JSON.stringify(health)).not.toContain(configuredEnv.MICROSOFT_CLIENT_SECRET);
    expect(JSON.stringify(health)).not.toContain(configuredEnv.OPENAI_API_KEY);
    expect(JSON.stringify(health)).not.toContain(configuredEnv.DATABASE_URL);
  });

  it("returns the integration readiness fields from GET /api/health", async () => {
    const response = await GET();
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        integrationTestReadiness: expect.objectContaining({ status: expect.any(String) }),
        integrationFixtures: expect.objectContaining({ status: expect.any(String) }),
        domainIntegrationCoverage: expect.objectContaining({ status: expect.any(String) }),
        securityBoundaryCoverage: expect.objectContaining({ status: expect.any(String) }),
        overallHealth: expect.any(String)
      })
    );
    expectNoUnsafeIntegrationLeak(body);
  });

  it("renders admin health dashboard cards for integration readiness without exposing secrets", () => {
    const text = collectReactText(AdminHealthPage()).join(" ");

    expect(text).toContain("Integration Test Readiness");
    expect(text).toContain("Integration Fixtures");
    expect(text).toContain("Domain Integration Coverage");
    expect(text).toContain("Security Boundary Coverage");
    expect(text).toContain("/api/health");
    expect(text).not.toContain("client-secret");
    expect(text).not.toContain("configured-openai-test-value");
  });
});
