export function buildZoomOAuthUrl(clientId: string, redirectUri: string) {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri
  });

  return `https://zoom.us/oauth/authorize?${params.toString()}`;
}

export function assertZoomSecretsConfigured() {
  const missing = ["ZOOM_CLIENT_ID", "ZOOM_CLIENT_SECRET"].filter((key) => !process.env[key]);

  if (missing.length) {
    throw new Error(`Zoom integration is not configured. Missing: ${missing.join(", ")}`);
  }
}
