import { describe, expect, it } from "vitest";
import {
  buildMicrosoftOAuthUrl,
  getMicrosoftOAuthConfig,
  parseMicrosoftCallbackParams,
  validateMicrosoftOAuthEnv,
  verifyMicrosoftOAuthState
} from "@/lib/integrations/microsoft-graph";
import { getMicrosoftIntegrationStatus } from "@/lib/integrations/microsoft-status";

const validEnv = {
  MICROSOFT_CLIENT_ID: "client-id",
  MICROSOFT_CLIENT_SECRET: "client-secret",
  MICROSOFT_TENANT_ID: "tenant-id",
  MICROSOFT_REDIRECT_URI: "http://localhost:3000/api/auth/microsoft/callback",
  MICROSOFT_SCOPES: "offline_access openid profile email User.Read Mail.Read Calendars.Read"
};

describe("Microsoft OAuth configuration", () => {
  it("loads the required Microsoft environment variables", () => {
    const config = getMicrosoftOAuthConfig(validEnv);

    expect(config.clientId).toBe("client-id");
    expect(config.clientSecret).toBe("client-secret");
    expect(config.scopes).toContain("Mail.Read");
    expect(config.scopes).toContain("Calendars.Read");
  });

  it("reports missing Microsoft credentials without exposing secrets", () => {
    const validation = validateMicrosoftOAuthEnv({
      MICROSOFT_CLIENT_ID: "replace_with_microsoft_client_id",
      MICROSOFT_SCOPES: validEnv.MICROSOFT_SCOPES
    });

    expect(validation.ok).toBe(false);
    expect(validation.missingEnv).toContain("MICROSOFT_CLIENT_ID");
    expect(validation.missingEnv).toContain("MICROSOFT_CLIENT_SECRET");
    expect(validation.missingEnv).toContain("MICROSOFT_TENANT_ID");
    expect(validation.missingEnv).toContain("MICROSOFT_REDIRECT_URI");
  });

  it("rejects Microsoft write permissions for Phase 2.1", () => {
    const validation = validateMicrosoftOAuthEnv({
      ...validEnv,
      MICROSOFT_SCOPES: `${validEnv.MICROSOFT_SCOPES} Mail.Send Calendars.ReadWrite`
    });

    expect(validation.ok).toBe(false);
    expect(validation.forbiddenScopes).toEqual(["Mail.Send", "Calendars.ReadWrite"]);
  });

  it("rejects every Microsoft scope outside the approved read-only allowlist", () => {
    const validation = validateMicrosoftOAuthEnv({
      ...validEnv,
      MICROSOFT_SCOPES: `${validEnv.MICROSOFT_SCOPES} Mail.Send.Shared User.ReadWrite .default`
    });

    expect(validation.ok).toBe(false);
    expect(validation.forbiddenScopes).toEqual(["Mail.Send.Shared", "User.ReadWrite", ".default"]);
  });

  it("builds a least-privilege Microsoft authorization URL", () => {
    const url = new URL(
      buildMicrosoftOAuthUrl(getMicrosoftOAuthConfig(validEnv), {
        state: "state-token",
        nonce: "nonce-token"
      })
    );

    expect(url.origin).toBe("https://login.microsoftonline.com");
    expect(url.pathname).toBe("/tenant-id/oauth2/v2.0/authorize");
    expect(url.searchParams.get("client_id")).toBe("client-id");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("redirect_uri")).toBe(validEnv.MICROSOFT_REDIRECT_URI);
    expect(url.searchParams.get("scope")).toBe(validEnv.MICROSOFT_SCOPES);
    expect(url.searchParams.has("client_secret")).toBe(false);
    expect(url.searchParams.get("scope")).not.toContain("Mail.Send");
  });

  it("parses Microsoft callback provider errors safely", () => {
    const parsed = parseMicrosoftCallbackParams(
      new URLSearchParams("error=access_denied&error_description=User%20cancelled")
    );

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.status).toBe(400);
      expect(parsed.errorCode).toBe("access_denied");
      expect(parsed.message).not.toContain("User cancelled");
    }
  });

  it("validates OAuth state using constant-time comparison", () => {
    expect(verifyMicrosoftOAuthState("state-token", "state-token")).toBe(true);
    expect(verifyMicrosoftOAuthState("state-token", "other-token")).toBe(false);
    expect(verifyMicrosoftOAuthState(undefined, "state-token")).toBe(false);
  });

  it("loads safe Microsoft integration status from environment variables", () => {
    const status = getMicrosoftIntegrationStatus(validEnv);

    expect(status.configured).toBe(true);
    expect(status.phase).toBe("Phase 2 Microsoft Outlook Integration");
    expect(status.status).toBe("Mock Ready; Live Validation Pending");
    expect(status.tokenPersistence).toContain("stores no Microsoft tokens");
    expect(status.ingestion.outlookEmail).toEqual({ implemented: true, validation: "mock", access: "read-only" });
    expect(status.ingestion.outlookCalendar).toEqual({ implemented: true, validation: "mock", access: "read-only" });
    expect(status.providerValidation).toBe("not_live_validated");
    expect(status.productionReadiness).toBe("not_ready");
    expect(status.automaticTaskCreation).toBe(false);
    expect(status.writeAccess).toBe(false);
    expect(status.blockedCapabilities).toContain("Calendars.ReadWrite");
    expect(status.blockedCapabilities).toContain("Automatic Task creation");

    const unsafeStatus = getMicrosoftIntegrationStatus({
      ...validEnv,
      MICROSOFT_SCOPES: `${validEnv.MICROSOFT_SCOPES} Calendars.ReadWrite`
    });
    expect(unsafeStatus.configured).toBe(false);
    expect(unsafeStatus.status).toBe("Mock Ready; Configuration Required");
    expect(unsafeStatus.forbiddenScopes).toContain("Calendars.ReadWrite");
  });
});
