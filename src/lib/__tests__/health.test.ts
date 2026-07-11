import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { getHealthSnapshot } from "@/lib/health";

const configuredEnv = {
  NODE_ENV: "test",
  DATABASE_URL: "configured-database-url",
  OPENAI_API_KEY: "configured-openai-test-value",
  TOKEN_ENCRYPTION_KEY: "base64-32-byte-test-key-value",
  MICROSOFT_TOKEN_ENCRYPTION_KEY: "YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY=",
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
    expect(health.credentialStorage.status).toBe("configured");
    expect(health.encryption.status).toBe("configured");
    expect(health.tokenRepository.status).toBe("configured");
    expect(health.microsoftGraphClient.status).toBe("configured");
    expect(health.retryPolicy.status).toBe("configured");
    expect(health.paginationHelper.status).toBe("configured");
    expect(health.tokenRefresh.status).toBe("placeholder");
    expect(health.outlookEmailRetrieval.status).toBe("configured");
    expect(health.retrievalMode.status).toBe("mocked");
    expect(health.liveMailboxAccess.status).toBe("placeholder");
    expect(health.sourceRecordRepository.status).toBe("configured");
    expect(health.sourceRecordPersistence.status).toBe("configured");
    expect(health.duplicateDetection.status).toBe("healthy");
    expect(health.aiGateway.status).toBe("healthy");
    expect(health.mockAIProvider.status).toBe("mock");
    expect(health.providerRegistry.status).toBe("configured");
    expect(health.aiConfiguration.status).toBe("mock");
    expect(health.taskCandidateExtractor.status).toBe("healthy");
    expect(health.taskExtractionPromptBuilder.status).toBe("configured");
    expect(health.taskCandidateValidator.status).toBe("healthy");
    expect(health.confidenceEngine.status).toBe("healthy");
    expect(health.explainabilityEngine.status).toBe("healthy");
    expect(health.businessRuleValidator.status).toBe("healthy");
    expect(health.aiDecisionTrace.status).toBe("configured");
    expect(health.taskDeduplicationEngine.status).toBe("healthy");
    expect(health.similarityEngine.status).toBe("healthy");
    expect(health.batchDeduplication.status).toBe("configured");
    expect(health.humanReviewRules.status).toBe("healthy");
    expect(health.auditFramework.status).toBe("healthy");
    expect(health.auditBuilder.status).toBe("configured");
    expect(health.auditValidator.status).toBe("healthy");
    expect(health.auditService.status).toBe("placeholder");
    expect(health.auditReadiness.status).toBe("configured");
    expect(health.integrationTestReadiness.status).toBe("healthy");
    expect(health.integrationFixtures.status).toBe("configured");
    expect(health.domainIntegrationCoverage.status).toBe("configured");
    expect(health.securityBoundaryCoverage.status).toBe("configured");
    expect(health.endToEndWorkflowTesting.status).toBe("healthy");
    expect(health.workflowTraceability.status).toBe("configured");
    expect(health.advisoryPipelineSafety.status).toBe("healthy");
    expect(health.humanReviewRouting.status).toBe("configured");
    expect(health.externalMutationProtection.status).toBe("healthy");
    expect(health.structuredLogging.status).toBe("healthy");
    expect(health.redactionUtility.status).toBe("healthy");
    expect(health.metricsCatalog.status).toBe("configured");
    expect(health.traceContext.status).toBe("configured");
    expect(health.operationsRunbooks.status).toBe("configured");
    expect(health.incidentResponseReadiness.status).toBe("placeholder");
    expect(health.observabilityReadiness.status).toBe("configured");
    expect(health.scheduler.status).toBe("placeholder");
    expect(health.overallHealth).toBe("degraded");
    expect(serialized).not.toContain("client-secret");
    expect(serialized).not.toContain("configured-openai-test-value");
    expect(serialized).not.toContain("configured-database-url");
  });

  it("reports placeholder and missing configuration safely", () => {
    const health = getHealthSnapshot(
      {
        NODE_ENV: "test",
        DATABASE_URL: "user:password@placeholder-db",
        MICROSOFT_CLIENT_ID: "replace_with_microsoft_client_id",
        MICROSOFT_SCOPES: configuredEnv.MICROSOFT_SCOPES
      },
      new Date("2026-06-28T12:00:00.000Z")
    );

    expect(health.microsoftGraph.status).toBe("placeholder");
    expect(health.database.status).toBe("placeholder");
    expect(health.openAI.status).toBe("missing");
    expect(health.credentialStorage.status).toBe("missing");
    expect(health.encryption.status).toBe("missing");
    expect(health.tokenRepository.status).toBe("placeholder");
    expect(health.microsoftGraphClient.status).toBe("configured");
    expect(health.retryPolicy.status).toBe("configured");
    expect(health.paginationHelper.status).toBe("configured");
    expect(health.tokenRefresh.status).toBe("placeholder");
    expect(health.outlookEmailRetrieval.status).toBe("configured");
    expect(health.retrievalMode.status).toBe("mocked");
    expect(health.liveMailboxAccess.status).toBe("placeholder");
    expect(health.sourceRecordRepository.status).toBe("placeholder");
    expect(health.sourceRecordPersistence.status).toBe("placeholder");
    expect(health.duplicateDetection.status).toBe("healthy");
    expect(health.aiGateway.status).toBe("healthy");
    expect(health.mockAIProvider.status).toBe("mock");
    expect(health.providerRegistry.status).toBe("configured");
    expect(health.aiConfiguration.status).toBe("mock");
    expect(health.taskCandidateExtractor.status).toBe("healthy");
    expect(health.taskExtractionPromptBuilder.status).toBe("configured");
    expect(health.taskCandidateValidator.status).toBe("healthy");
    expect(health.confidenceEngine.status).toBe("healthy");
    expect(health.explainabilityEngine.status).toBe("healthy");
    expect(health.businessRuleValidator.status).toBe("healthy");
    expect(health.aiDecisionTrace.status).toBe("configured");
    expect(health.taskDeduplicationEngine.status).toBe("healthy");
    expect(health.similarityEngine.status).toBe("healthy");
    expect(health.batchDeduplication.status).toBe("configured");
    expect(health.humanReviewRules.status).toBe("healthy");
    expect(health.auditFramework.status).toBe("healthy");
    expect(health.auditBuilder.status).toBe("configured");
    expect(health.auditValidator.status).toBe("healthy");
    expect(health.auditService.status).toBe("placeholder");
    expect(health.auditReadiness.status).toBe("configured");
    expect(health.integrationTestReadiness.status).toBe("healthy");
    expect(health.integrationFixtures.status).toBe("configured");
    expect(health.domainIntegrationCoverage.status).toBe("configured");
    expect(health.securityBoundaryCoverage.status).toBe("configured");
    expect(health.endToEndWorkflowTesting.status).toBe("healthy");
    expect(health.workflowTraceability.status).toBe("configured");
    expect(health.advisoryPipelineSafety.status).toBe("healthy");
    expect(health.humanReviewRouting.status).toBe("configured");
    expect(health.externalMutationProtection.status).toBe("healthy");
    expect(health.structuredLogging.status).toBe("healthy");
    expect(health.redactionUtility.status).toBe("healthy");
    expect(health.metricsCatalog.status).toBe("configured");
    expect(health.traceContext.status).toBe("configured");
    expect(health.operationsRunbooks.status).toBe("configured");
    expect(health.incidentResponseReadiness.status).toBe("placeholder");
    expect(health.observabilityReadiness.status).toBe("configured");
    expect(health.overallHealth).toBe("degraded");
  });

  it("reports live Outlook retrieval readiness safely when explicitly configured", () => {
    const health = getHealthSnapshot(
      {
        ...configuredEnv,
        OUTLOOK_EMAIL_RETRIEVAL_MODE: "live",
        MICROSOFT_GRAPH_PROVIDER_ACCOUNT_ID: "founder@pharmdiq.test"
      },
      new Date("2026-06-28T12:00:00.000Z")
    );

    expect(health.outlookEmailRetrieval.status).toBe("configured");
    expect(health.retrievalMode.status).toBe("configured");
    expect(health.liveMailboxAccess.status).toBe("configured");
    expect(JSON.stringify(health)).not.toContain("client-secret");
  });

  it("reports weak encryption keys as placeholder safely", () => {
    const health = getHealthSnapshot(
      {
        NODE_ENV: "test",
        MICROSOFT_TOKEN_ENCRYPTION_KEY: "replace_with_base64_32_byte_key"
      },
      new Date("2026-06-28T12:00:00.000Z")
    );

    expect(health.encryption.status).toBe("placeholder");
    expect(JSON.stringify(health)).not.toContain("replace_with_base64_32_byte_key");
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
        credentialStorage: expect.objectContaining({ status: expect.any(String) }),
        encryption: expect.objectContaining({ status: expect.any(String) }),
        tokenRepository: expect.objectContaining({ status: expect.any(String) }),
        microsoftGraphClient: expect.objectContaining({ status: expect.any(String) }),
        retryPolicy: expect.objectContaining({ status: expect.any(String) }),
        paginationHelper: expect.objectContaining({ status: expect.any(String) }),
        tokenRefresh: expect.objectContaining({ status: expect.any(String) }),
        outlookEmailRetrieval: expect.objectContaining({ status: expect.any(String) }),
        retrievalMode: expect.objectContaining({ status: expect.any(String) }),
        liveMailboxAccess: expect.objectContaining({ status: expect.any(String) }),
        sourceRecordRepository: expect.objectContaining({ status: expect.any(String) }),
        sourceRecordPersistence: expect.objectContaining({ status: expect.any(String) }),
        duplicateDetection: expect.objectContaining({ status: expect.any(String) }),
        aiGateway: expect.objectContaining({ status: expect.any(String) }),
        mockAIProvider: expect.objectContaining({ status: expect.any(String) }),
        providerRegistry: expect.objectContaining({ status: expect.any(String) }),
        aiConfiguration: expect.objectContaining({ status: expect.any(String) }),
        taskCandidateExtractor: expect.objectContaining({ status: expect.any(String) }),
        taskExtractionPromptBuilder: expect.objectContaining({ status: expect.any(String) }),
        taskCandidateValidator: expect.objectContaining({ status: expect.any(String) }),
        confidenceEngine: expect.objectContaining({ status: expect.any(String) }),
        explainabilityEngine: expect.objectContaining({ status: expect.any(String) }),
        businessRuleValidator: expect.objectContaining({ status: expect.any(String) }),
        aiDecisionTrace: expect.objectContaining({ status: expect.any(String) }),
        taskDeduplicationEngine: expect.objectContaining({ status: expect.any(String) }),
        similarityEngine: expect.objectContaining({ status: expect.any(String) }),
        batchDeduplication: expect.objectContaining({ status: expect.any(String) }),
        humanReviewRules: expect.objectContaining({ status: expect.any(String) }),
        auditFramework: expect.objectContaining({ status: expect.any(String) }),
        auditBuilder: expect.objectContaining({ status: expect.any(String) }),
        auditValidator: expect.objectContaining({ status: expect.any(String) }),
        auditService: expect.objectContaining({ status: expect.any(String) }),
        auditReadiness: expect.objectContaining({ status: expect.any(String) }),
        integrationTestReadiness: expect.objectContaining({ status: expect.any(String) }),
        integrationFixtures: expect.objectContaining({ status: expect.any(String) }),
        domainIntegrationCoverage: expect.objectContaining({ status: expect.any(String) }),
        securityBoundaryCoverage: expect.objectContaining({ status: expect.any(String) }),
        endToEndWorkflowTesting: expect.objectContaining({ status: expect.any(String) }),
        workflowTraceability: expect.objectContaining({ status: expect.any(String) }),
        advisoryPipelineSafety: expect.objectContaining({ status: expect.any(String) }),
        humanReviewRouting: expect.objectContaining({ status: expect.any(String) }),
        externalMutationProtection: expect.objectContaining({ status: expect.any(String) }),
        structuredLogging: expect.objectContaining({ status: expect.any(String) }),
        redactionUtility: expect.objectContaining({ status: expect.any(String) }),
        metricsCatalog: expect.objectContaining({ status: expect.any(String) }),
        traceContext: expect.objectContaining({ status: expect.any(String) }),
        operationsRunbooks: expect.objectContaining({ status: expect.any(String) }),
        incidentResponseReadiness: expect.objectContaining({ status: expect.any(String) }),
        observabilityReadiness: expect.objectContaining({ status: expect.any(String) }),
        scheduler: expect.objectContaining({ status: expect.any(String) }),
        buildMetadata: expect.objectContaining({ packageVersion: "0.1.0" }),
        overallHealth: expect.any(String)
      })
    );
  });
});
