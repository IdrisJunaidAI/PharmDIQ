import { describe, expect, it } from "vitest";
import { createAuditService } from "@/domains/audit";
import { InMemoryMetricsRecorder, operationalMetricsCatalog } from "@/domains/observability";
import { getTwilioHealth, getTwilioIntegrationStatus } from "@/lib/integrations/twilio-health";
import {
  createTwilioObservability,
  incrementTwilioMetric,
  recordTwilioAudit
} from "@/lib/integrations/twilio-observability";
import { TWILIO_WEBHOOK_AUTH_TOKEN_ENV, TWILIO_WEBHOOK_PUBLIC_URL_ENV } from "@/lib/integrations/twilio-webhook-validation";
import { getHealthSnapshot } from "@/lib/health";
import { integrations } from "@/lib/sample-data";

const PLACEHOLDER_ENV: Record<string, string | undefined> = {
  TWILIO_ACCOUNT_SID: "replace_with_twilio_account_sid",
  [TWILIO_WEBHOOK_AUTH_TOKEN_ENV]: "replace_with_twilio_auth_token",
  [TWILIO_WEBHOOK_PUBLIC_URL_ENV]: "replace_with_exact_https_webhook_url_registered_with_twilio"
};

const CONFIGURED_ENV: Record<string, string | undefined> = {
  TWILIO_ACCOUNT_SID: `AC${"a".repeat(32)}`,
  [TWILIO_WEBHOOK_AUTH_TOKEN_ENV]: "synthetic-token-value-not-real",
  TWILIO_API_KEY_SID: `SK${"b".repeat(32)}`,
  TWILIO_API_KEY_SECRET: "synthetic-api-key-secret-not-real",
  [TWILIO_WEBHOOK_PUBLIC_URL_ENV]: "https://hooks.pharmdiq.internal/api/integrations/twilio/webhook"
};

describe("Twilio health readiness", () => {
  it("reports mock readiness without claiming live capability", () => {
    const health = getTwilioHealth(PLACEHOLDER_ENV);
    expect(health.twilioIntegration.status).toBe("mock_ready");
    expect(health.twilioMessageRetrieval.status).toBe("mock_ready");
    expect(health.twilioCallRetrieval.status).toBe("mock_ready");
    expect(health.twilioWebhookSignatureValidation.status).toBe("mock_ready");
    expect(health.twilioAdvisoryExtraction.status).toBe("mock_ready");
    expect(health.twilioMockValidation.status).toBe("ready_for_mock_validation");
  });

  it("keeps every blocked gate visibly blocked", () => {
    const health = getTwilioHealth(CONFIGURED_ENV);
    expect(health.twilioWebhookIngress.status).toBe("production_blocked");
    expect(health.twilioProductionReadiness.status).toBe("production_blocked");
    expect(health.twilioMigrationDependency.status).toBe("migration_dependency");
    expect(health.twilioSourceRecordPersistence.status).toBe("migration_dependency");
    expect(health.twilioProviderValidation.status).toBe("provider_unvalidated");
    expect(health.twilioMigrationDependency.message).toContain("NOT EXECUTED");
  });

  it("does not overstate replay protection", () => {
    const health = getTwilioHealth(CONFIGURED_ENV);
    expect(health.twilioWebhookReplayProtection.status).toBe("placeholder");
    expect(health.twilioWebhookReplayProtection.message).toContain("not sufficient for production ingress");
  });

  it("distinguishes an unconfigured, placeholder, and valid webhook URL", () => {
    expect(getTwilioHealth({}).twilioWebhookUrlConfiguration.status).toBe("credential_unavailable");
    expect(getTwilioHealth(PLACEHOLDER_ENV).twilioWebhookUrlConfiguration.status).toBe("credential_unavailable");
    expect(getTwilioHealth({ [TWILIO_WEBHOOK_PUBLIC_URL_ENV]: "http://hooks.pharmdiq.test/hook" }).twilioWebhookUrlConfiguration.status).toBe("placeholder");
    expect(getTwilioHealth(CONFIGURED_ENV).twilioWebhookUrlConfiguration.status).toBe("configured");
  });

  it("treats an example-domain webhook URL as an unconfigured placeholder", () => {
    const health = getTwilioHealth({ [TWILIO_WEBHOOK_PUBLIC_URL_ENV]: "https://hooks.pharmdiq.example.com/hook" });
    expect(health.twilioWebhookUrlConfiguration.status).toBe("credential_unavailable");
  });

  it("states that an API Key Secret cannot replace the Auth Token for webhooks", () => {
    expect(getTwilioHealth({}).twilioCredentialReadiness.message).toContain("API Key Secret cannot replace");
  });

  it("reports outbound capability as blocked", () => {
    const health = getTwilioHealth(CONFIGURED_ENV);
    expect(health.twilioOutboundBlocked.message).toContain("No message send");
    expect(health.twilioOutboundBlocked.message).toContain("remains disabled");
  });

  it("never leaks a credential value into health output", () => {
    const serialized = JSON.stringify(getTwilioHealth(CONFIGURED_ENV));
    expect(serialized).not.toContain(CONFIGURED_ENV[TWILIO_WEBHOOK_AUTH_TOKEN_ENV] as string);
    expect(serialized).not.toContain(CONFIGURED_ENV.TWILIO_API_KEY_SECRET as string);
    expect(serialized).not.toContain(CONFIGURED_ENV.TWILIO_ACCOUNT_SID as string);
    expect(serialized).not.toContain(CONFIGURED_ENV.TWILIO_API_KEY_SID as string);
  });
});

describe("Twilio integration status payload", () => {
  it("exposes read-only, no-task-creation, and no-mutation boundaries", () => {
    const status = getTwilioIntegrationStatus(CONFIGURED_ENV);
    expect(status.provider).toBe("Twilio");
    expect(status.automaticTaskCreation).toBe(false);
    expect(status.externalMutation).toBe(false);
    expect(status.permissions.writePermissions).toBe("none");
    expect(status.permissions.accountAdministration).toBe("none");
    expect(status.readiness.webhookIngress.status).toBe("production_blocked");
  });
});

describe("Twilio health snapshot integration", () => {
  it("includes every Twilio component in the application health snapshot", () => {
    const snapshot = getHealthSnapshot(CONFIGURED_ENV);
    for (const key of [
      "twilioIntegration",
      "twilioContracts",
      "twilioMessageRetrieval",
      "twilioCallRetrieval",
      "twilioWebhookSignatureValidation",
      "twilioWebhookReplayProtection",
      "twilioWebhookIngress",
      "twilioSourceRecordPersistence",
      "twilioAdvisoryExtraction",
      "twilioMockValidation",
      "twilioReadPermissions",
      "twilioOutboundBlocked",
      "twilioCredentialReadiness",
      "twilioWebhookUrlConfiguration",
      "twilioProviderValidation",
      "twilioMigrationDependency",
      "twilioProductionReadiness"
    ] as const) {
      expect(snapshot[key]).toBeDefined();
      expect(typeof snapshot[key].message).toBe("string");
    }
    expect(snapshot.overallHealth).toBe("degraded");
  });
});

describe("Twilio observability primitives", () => {
  it("creates in-memory audit and metrics recorders", () => {
    const observability = createTwilioObservability();
    expect(observability.auditService.listEvents()).toEqual([]);
    expect(observability.metrics.list()).toEqual([]);
  });

  it("marks blocked outcomes as rejected audit events with a warning code", () => {
    const auditService = createAuditService();
    recordTwilioAudit({
      auditService,
      action: "twilio_webhook_validation_rejected",
      status: "blocked",
      correlationId: "corr-1",
      metadata: { rejectionCode: "signature_invalid" },
      warningCode: "signature_invalid"
    });
    const event = auditService.listEvents()[0];
    expect(event.status).toBe("Rejected");
    expect(event.eventType).toBe("ValidationFailed");
    expect(event.provider).toBe("TWILIO");
    expect(event.metadata.readOnly).toBe(true);
    expect(event.errors).toContain("signature_invalid");
  });

  it("drops sensitive metric labels through the shared recorder", () => {
    const metrics = new InMemoryMetricsRecorder();
    incrementTwilioMetric(metrics, "twilio_webhook_validation_count", {
      eventType: "sms",
      accountSid: `AC${"a".repeat(32)}`,
      userId: "user-1",
      url: "https://hooks.pharmdiq.example.com/hook"
    });
    const serialized = JSON.stringify(metrics.list());
    expect(serialized).toContain("sms");
    expect(serialized).not.toContain("AC");
    expect(serialized).not.toContain("user-1");
    expect(serialized).not.toContain("hooks.pharmdiq.example.com");
  });

  it("documents every emitted Twilio metric in the operational catalog", () => {
    for (const name of ["twilio_webhook_validation_count", "twilio_source_record_persistence_count", "twilio_advisory_extraction_count"]) {
      const metric = operationalMetricsCatalog.find((entry) => entry.name === name);
      expect(metric, name).toBeDefined();
      expect(metric?.currentStatus).toBe("available");
    }
  });
});

describe("Twilio Integration UI descriptor", () => {
  const twilio = integrations.find((integration) => integration.id === "twilio");

  it("describes read-only ingestion with no write access", () => {
    expect(twilio).toBeDefined();
    expect(twilio?.writeAccess).toBe(false);
    expect(twilio?.status).toBe("Not Connected");
    expect(twilio?.leastPrivilegeScopes.join(" ")).not.toMatch(/write|send|create/i);
  });

  it("shows each capability with an honest readiness status", () => {
    const byName = new Map(twilio?.capabilities?.map((capability) => [capability.name, capability.status]));
    expect(byName.get("SMS retrieval")).toBe("mock_ready");
    expect(byName.get("Signed webhook validation")).toBe("mock_ready");
    expect(byName.get("Webhook replay protection")).toBe("provider_unvalidated");
    expect(byName.get("Webhook ingress")).toBe("production_blocked");
    expect(byName.get("Source Record persistence")).toBe("migration_dependency");
    expect(byName.get("Advisory action extraction")).toBe("mock_ready");
  });

  it("explains the Auth Token requirement and excludes write capability", () => {
    expect(twilio?.permissionNote).toContain("cannot be replaced by an API Key Secret");
    expect(twilio?.permissionNote).toContain("No write");
    expect(twilio?.liveValidationNote).toContain("No live Twilio credential");
  });

  it("lists required secrets by name only", () => {
    expect(twilio?.requiredSecrets).toContain("TWILIO_AUTH_TOKEN");
    expect(twilio?.requiredSecrets).toContain("TWILIO_WEBHOOK_PUBLIC_URL");
    expect(JSON.stringify(twilio)).not.toMatch(/replace_with|synthetic-auth-token/);
  });
});
