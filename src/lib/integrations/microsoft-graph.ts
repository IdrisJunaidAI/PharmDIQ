import { randomBytes, timingSafeEqual } from "crypto";

export const MICROSOFT_OAUTH_STATE_COOKIE = "pharmdiq_ms_oauth_state";
export const MICROSOFT_OAUTH_NONCE_COOKIE = "pharmdiq_ms_oauth_nonce";

export const microsoftRequiredEnvKeys = [
  "MICROSOFT_CLIENT_ID",
  "MICROSOFT_CLIENT_SECRET",
  "MICROSOFT_TENANT_ID",
  "MICROSOFT_REDIRECT_URI",
  "MICROSOFT_SCOPES"
] as const;

export const microsoftRequiredScopes = [
  "offline_access",
  "openid",
  "profile",
  "email",
  "User.Read",
  "Mail.Read",
  "Calendars.Read"
] as const;

export const microsoftForbiddenScopes = ["Mail.Send", "Mail.ReadWrite", "Calendars.ReadWrite"] as const;

export interface MicrosoftOAuthConfig {
  clientId: string;
  clientSecret: string;
  tenantId: string;
  redirectUri: string;
  scopes: string[];
}

export interface MicrosoftOAuthValidation {
  ok: boolean;
  missingEnv: string[];
  missingScopes: string[];
  forbiddenScopes: string[];
  config?: MicrosoftOAuthConfig;
}

export class MicrosoftOAuthConfigurationError extends Error {
  missingEnv: string[];
  missingScopes: string[];
  forbiddenScopes: string[];

  constructor(validation: MicrosoftOAuthValidation) {
    super("Microsoft Graph OAuth is not configured correctly for PharmDIQ.");
    this.name = "MicrosoftOAuthConfigurationError";
    this.missingEnv = validation.missingEnv;
    this.missingScopes = validation.missingScopes;
    this.forbiddenScopes = validation.forbiddenScopes;
  }
}

function isUsableEnvValue(value: string | undefined) {
  return Boolean(value && value.trim() && !value.includes("replace_with"));
}

function parseScopes(value: string | undefined) {
  return (value ?? "")
    .split(/[,\s]+/)
    .map((scope) => scope.trim())
    .filter(Boolean);
}

export function validateMicrosoftOAuthEnv(
  env: Record<string, string | undefined> = process.env
): MicrosoftOAuthValidation {
  const missingEnv = microsoftRequiredEnvKeys.filter((key) => !isUsableEnvValue(env[key]));
  const scopes = parseScopes(env.MICROSOFT_SCOPES);
  const scopeSet = new Set(scopes);
  const missingScopes = microsoftRequiredScopes.filter((scope) => !scopeSet.has(scope));
  const forbiddenScopes = microsoftForbiddenScopes.filter((scope) => scopeSet.has(scope));

  if (missingEnv.length || missingScopes.length || forbiddenScopes.length) {
    return {
      ok: false,
      missingEnv,
      missingScopes,
      forbiddenScopes
    };
  }

  return {
    ok: true,
    missingEnv: [],
    missingScopes: [],
    forbiddenScopes: [],
    config: {
      clientId: env.MICROSOFT_CLIENT_ID as string,
      clientSecret: env.MICROSOFT_CLIENT_SECRET as string,
      tenantId: env.MICROSOFT_TENANT_ID as string,
      redirectUri: env.MICROSOFT_REDIRECT_URI as string,
      scopes
    }
  };
}

export function getMicrosoftOAuthConfig(env: Record<string, string | undefined> = process.env) {
  const validation = validateMicrosoftOAuthEnv(env);

  if (!validation.ok || !validation.config) {
    throw new MicrosoftOAuthConfigurationError(validation);
  }

  return validation.config;
}

export function buildMicrosoftOAuthUrl(
  config: MicrosoftOAuthConfig,
  options: { state: string; nonce: string; prompt?: "select_account" | "login" | "none" }
) {
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    redirect_uri: config.redirectUri,
    response_mode: "query",
    scope: config.scopes.join(" "),
    state: options.state,
    nonce: options.nonce,
    prompt: options.prompt ?? "select_account"
  });

  return `https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/authorize?${params.toString()}`;
}

export function createMicrosoftOAuthSecret() {
  return randomBytes(32).toString("base64url");
}

export function verifyMicrosoftOAuthState(receivedState: string | null | undefined, expectedState: string | undefined) {
  if (!receivedState || !expectedState) return false;

  const received = Buffer.from(receivedState);
  const expected = Buffer.from(expectedState);

  if (received.length !== expected.length) return false;
  return timingSafeEqual(received, expected);
}

export type MicrosoftCallbackParseResult =
  | {
      ok: true;
      code: string;
      state: string;
      sessionState?: string;
    }
  | {
      ok: false;
      status: number;
      errorCode: string;
      message: string;
    };

export function parseMicrosoftCallbackParams(searchParams: URLSearchParams): MicrosoftCallbackParseResult {
  const providerError = searchParams.get("error");

  if (providerError) {
    return {
      ok: false,
      status: 400,
      errorCode: providerError,
      message: "Microsoft authorization did not complete."
    };
  }

  const code = searchParams.get("code");
  const state = searchParams.get("state");

  if (!code) {
    return {
      ok: false,
      status: 400,
      errorCode: "missing_authorization_code",
      message: "Microsoft callback did not include an authorization code."
    };
  }

  if (!state) {
    return {
      ok: false,
      status: 400,
      errorCode: "missing_oauth_state",
      message: "Microsoft callback did not include OAuth state."
    };
  }

  return {
    ok: true,
    code,
    state,
    sessionState: searchParams.get("session_state") ?? undefined
  };
}

export interface MicrosoftTokenResponse {
  token_type?: string;
  expires_in?: number;
  ext_expires_in?: number;
  scope?: string;
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
}

export async function exchangeMicrosoftAuthorizationCode(config: MicrosoftOAuthConfig, code: string) {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code,
    redirect_uri: config.redirectUri,
    grant_type: "authorization_code",
    scope: config.scopes.join(" ")
  });

  const response = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body
    }
  );

  if (!response.ok) {
    return {
      ok: false as const,
      status: response.status,
      errorCode: "microsoft_token_exchange_failed"
    };
  }

  return {
    ok: true as const,
    tokenResponse: (await response.json()) as MicrosoftTokenResponse
  };
}

export function getMicrosoftConfigErrorPayload(error: unknown) {
  if (error instanceof MicrosoftOAuthConfigurationError) {
    return {
      error: "microsoft_oauth_not_configured",
      message: error.message,
      missingEnv: error.missingEnv,
      missingScopes: error.missingScopes,
      forbiddenScopes: error.forbiddenScopes
    };
  }

  return {
    error: "microsoft_oauth_error",
    message: "Microsoft OAuth could not be initialized."
  };
}
