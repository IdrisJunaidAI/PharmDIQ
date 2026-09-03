import type { HealthComponent } from "@/lib/health";
import { TWILIO_MESSAGES_LIST_PATH, TWILIO_CALLS_LIST_PATH } from "@/lib/integrations/twilio-retrieval";
import { TWILIO_WEBHOOK_AUTH_TOKEN_ENV, TWILIO_WEBHOOK_PUBLIC_URL_ENV, assertSafeTwilioWebhookUrl } from "@/lib/integrations/twilio-webhook-validation";

/**
 * Safe Twilio readiness diagnostics.
 *
 * This module never contacts Twilio, never reads a credential value into its output, and never
 * reports a capability as ready when the underlying gate is still blocked.
 */
export interface TwilioHealthSnapshot {
  twilioIntegration: HealthComponent;
  twilioContracts: HealthComponent;
  twilioMessageRetrieval: HealthComponent;
  twilioCallRetrieval: HealthComponent;
  twilioWebhookSignatureValidation: HealthComponent;
  twilioWebhookReplayProtection: HealthComponent;
  twilioWebhookIngress: HealthComponent;
  twilioSourceRecordPersistence: HealthComponent;
  twilioAdvisoryExtraction: HealthComponent;
  twilioMockValidation: HealthComponent;
  twilioReadPermissions: HealthComponent;
  twilioOutboundBlocked: HealthComponent;
  twilioCredentialReadiness: HealthComponent;
  twilioWebhookUrlConfiguration: HealthComponent;
  twilioProviderValidation: HealthComponent;
  twilioMigrationDependency: HealthComponent;
  twilioProductionReadiness: HealthComponent;
}

function component(status: HealthComponent["status"], message: string): HealthComponent {
  return { status, message };
}

function configured(value: string | undefined) {
  return Boolean(value?.trim() && !/replace_with|your[_-]|example/i.test(value));
}

/** Returns safe Twilio readiness components. It never contacts Twilio. */
export function getTwilioHealth(env: Record<string, string | undefined> = process.env): TwilioHealthSnapshot {
  const authTokenPresent = configured(env[TWILIO_WEBHOOK_AUTH_TOKEN_ENV]);
  const apiKeyPresent = configured(env.TWILIO_API_KEY_SID) && configured(env.TWILIO_API_KEY_SECRET);
  const accountPresent = configured(env.TWILIO_ACCOUNT_SID);

  const rawWebhookUrl = env[TWILIO_WEBHOOK_PUBLIC_URL_ENV];
  let webhookUrlStatus: HealthComponent;
  if (!configured(rawWebhookUrl)) {
    webhookUrlStatus = component(
      "credential_unavailable",
      `${TWILIO_WEBHOOK_PUBLIC_URL_ENV} is unset or a placeholder. Signature validation cannot run against a configured URL, and request headers are never used as a substitute.`
    );
  } else {
    try {
      assertSafeTwilioWebhookUrl(rawWebhookUrl as string);
      webhookUrlStatus = component(
        "configured",
        "A safe absolute HTTPS webhook URL is configured. It must match the URL registered with Twilio byte-for-byte, including encoding and query string."
      );
    } catch {
      webhookUrlStatus = component(
        "placeholder",
        `${TWILIO_WEBHOOK_PUBLIC_URL_ENV} is present but is not a safe absolute HTTPS URL without credentials, fragment, or a preset body-hash parameter.`
      );
    }
  }

  return {
    twilioIntegration: component(
      "mock_ready",
      "Twilio SMS and call-log retrieval, signed webhook validation, Source Record persistence, and advisory extraction are implemented and mock validated; live credentials, live ingress, and provider validation remain pending."
    ),
    twilioContracts: component("mock_ready", "Provider-neutral SMS, call, and webhook contracts with bounded synthetic fixtures are implemented and mock validated."),
    twilioMessageRetrieval: component("mock_ready", `Bounded read-only message retrieval against ${TWILIO_MESSAGES_LIST_PATH} is mock validated; the default transport is synthetic and live retrieval is disabled.`),
    twilioCallRetrieval: component("mock_ready", `Bounded read-only call-log retrieval against ${TWILIO_CALLS_LIST_PATH} is mock validated; the default transport is synthetic and live retrieval is disabled.`),
    twilioWebhookSignatureValidation: component(
      "mock_ready",
      "Signature validation uses the official Twilio helpers with a server-configured exact URL; request headers are never used to derive the signed URL. It is verified against independent known-answer vectors, not live provider traffic."
    ),
    twilioWebhookReplayProtection: component(
      "placeholder",
      "Replay protection is bounded and process-local. It does not survive a restart or span instances, so it is not sufficient for production ingress on its own."
    ),
    twilioWebhookIngress: component(
      "production_blocked",
      "No webhook route is exposed. Live ingress, TLS termination, and registration of the externally visible URL with Twilio remain separate engineering gates."
    ),
    twilioSourceRecordPersistence: component(
      "migration_dependency",
      "Owner-scoped immutable Twilio Source Record persistence is mock validated; the reviewed tenant-isolation migration remains NOT EXECUTED."
    ),
    twilioAdvisoryExtraction: component(
      "mock_ready",
      "Advisory SMS and missed-call candidates are mock validated, in-memory only, grounded in normalized evidence, and require human review."
    ),
    twilioMockValidation: component(
      "ready_for_mock_validation",
      "The complete Twilio workflow is ready for continued mock-first validation without live Twilio or AI calls."
    ),
    twilioReadPermissions: component(
      "scope_required",
      "Twilio has no OAuth scope model for this boundary. A future restricted API key must grant only read access to the Messages and Calls resources; the exact permission identifiers must be verified against the live account."
    ),
    twilioOutboundBlocked: component(
      "configured",
      "No message send, call creation, call control, recording mutation, or delete path is reachable from ingestion. The existing send placeholder remains disabled behind the approval guardrail."
    ),
    twilioCredentialReadiness: component(
      authTokenPresent || apiKeyPresent || accountPresent ? "configured" : "credential_unavailable",
      authTokenPresent || apiKeyPresent || accountPresent
        ? "Twilio credential configuration is present; mock validation did not read or use a credential value. The Auth Token validates webhooks and the read-only API Key is proposed for retrieval."
        : "Twilio credentials are unavailable or placeholders; mock validation does not access credentials. Webhook authenticity will require the Account Auth Token, which an API Key Secret cannot replace."
    ),
    twilioWebhookUrlConfiguration: webhookUrlStatus,
    twilioProviderValidation: component(
      "provider_unvalidated",
      "Twilio API behavior, account retention limits, live signature traffic, Auth Token rotation, and secondary-token support have not been validated against a live account."
    ),
    twilioMigrationDependency: component("migration_dependency", "The reviewed tenant-isolation migration artifact remains NOT EXECUTED."),
    twilioProductionReadiness: component(
      "production_blocked",
      "Production readiness is blocked pending live credentials, webhook ingress, durable replay storage, provider validation, migration, staging, and release gates."
    )
  };
}

/** Provider-neutral Twilio status payload for integration surfaces. */
export function getTwilioIntegrationStatus(env: Record<string, string | undefined> = process.env) {
  const health = getTwilioHealth(env);
  return {
    provider: "Twilio",
    status: health.twilioIntegration.status,
    readiness: {
      messageRetrieval: health.twilioMessageRetrieval,
      callRetrieval: health.twilioCallRetrieval,
      webhookSignatureValidation: health.twilioWebhookSignatureValidation,
      webhookReplayProtection: health.twilioWebhookReplayProtection,
      webhookIngress: health.twilioWebhookIngress,
      sourceRecordPersistence: health.twilioSourceRecordPersistence,
      advisoryExtraction: health.twilioAdvisoryExtraction
    },
    permissions: {
      read: health.twilioReadPermissions,
      writePermissions: "none",
      accountAdministration: "none"
    },
    credentials: health.twilioCredentialReadiness,
    webhookUrl: health.twilioWebhookUrlConfiguration,
    outboundMessaging: health.twilioOutboundBlocked,
    liveValidation: health.twilioProviderValidation,
    migration: health.twilioMigrationDependency,
    production: health.twilioProductionReadiness,
    mockValidation: health.twilioMockValidation,
    automaticTaskCreation: false,
    externalMutation: false
  };
}
