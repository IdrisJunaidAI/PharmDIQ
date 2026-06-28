import { validateMicrosoftOAuthEnv } from "@/lib/integrations/microsoft-graph";

export function getMicrosoftIntegrationStatus(env: Record<string, string | undefined> = process.env) {
  const validation = validateMicrosoftOAuthEnv(env);

  return {
    provider: "Microsoft Outlook",
    phase: "2.1 Microsoft OAuth Setup",
    configured: validation.ok,
    status: validation.ok ? "Ready to Connect" : "Configuration Required",
    missingEnv: validation.missingEnv,
    missingScopes: validation.missingScopes,
    forbiddenScopes: validation.forbiddenScopes,
    tokenPersistence: "Encrypted token persistence is pending; Subfeature 2.1 stores no Microsoft tokens.",
    allowedCapabilities: ["OAuth sign-in", "Mail.Read consent", "Calendars.Read consent"],
    blockedCapabilities: ["Mail.Send", "Mail.ReadWrite", "Calendars.ReadWrite"]
  };
}
