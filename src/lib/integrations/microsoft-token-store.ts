import type { MicrosoftTokenResponse } from "@/lib/integrations/microsoft-graph";

export interface MicrosoftTokenStoragePlaceholder {
  provider: "MICROSOFT_GRAPH";
  status: "TOKEN_RECEIVED_NOT_PERSISTED";
  tokenPersistence: "ENCRYPTED_STORAGE_PENDING";
  hasAccessToken: boolean;
  hasRefreshToken: boolean;
  scopeCount: number;
  expiresAt?: string;
}

export function buildMicrosoftTokenStoragePlaceholder(
  tokenResponse: MicrosoftTokenResponse
): MicrosoftTokenStoragePlaceholder {
  const expiresAt =
    typeof tokenResponse.expires_in === "number"
      ? new Date(Date.now() + tokenResponse.expires_in * 1000).toISOString()
      : undefined;

  return {
    provider: "MICROSOFT_GRAPH",
    status: "TOKEN_RECEIVED_NOT_PERSISTED",
    tokenPersistence: "ENCRYPTED_STORAGE_PENDING",
    hasAccessToken: Boolean(tokenResponse.access_token),
    hasRefreshToken: Boolean(tokenResponse.refresh_token),
    scopeCount: tokenResponse.scope?.split(/\s+/).filter(Boolean).length ?? 0,
    expiresAt
  };
}

export async function storeMicrosoftTokenPlaceholder(tokenResponse: MicrosoftTokenResponse) {
  return buildMicrosoftTokenStoragePlaceholder(tokenResponse);
}
