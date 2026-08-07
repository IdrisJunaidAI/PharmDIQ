import { validateMicrosoftOAuthEnv } from "@/lib/integrations/microsoft-graph";

export function getMicrosoftIntegrationStatus(env: Record<string, string | undefined> = process.env) {
  const validation = validateMicrosoftOAuthEnv(env);

  return {
    provider: "Microsoft Outlook",
    phase: "Phase 2 Microsoft Outlook Integration",
    configured: validation.ok,
    status: validation.ok ? "Mock Ready; Live Validation Pending" : "Mock Ready; Configuration Required",
    missingEnv: validation.missingEnv,
    missingScopes: validation.missingScopes,
    forbiddenScopes: validation.forbiddenScopes,
    tokenPersistence:
      "Encrypted credential storage is implemented; the OAuth callback remains a no-persistence placeholder and stores no Microsoft tokens.",
    ingestion: {
      outlookEmail: { implemented: true, validation: "mock", access: "read-only" },
      outlookCalendar: { implemented: true, validation: "mock", access: "read-only" }
    },
    providerValidation: "not_live_validated",
    productionReadiness: "not_ready",
    automaticTaskCreation: false,
    writeAccess: false,
    allowedCapabilities: [
      "OAuth sign-in",
      "Mail.Read consent",
      "Calendars.Read consent",
      "Mock Outlook email previews",
      "Mock Outlook calendar previews"
    ],
    blockedCapabilities: [
      "Mail.Send",
      "Mail.ReadWrite",
      "Calendars.ReadWrite",
      "Automatic Task creation",
      "Production use"
    ]
  };
}
