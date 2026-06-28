import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  MICROSOFT_OAUTH_NONCE_COOKIE,
  MICROSOFT_OAUTH_STATE_COOKIE,
  exchangeMicrosoftAuthorizationCode,
  getMicrosoftConfigErrorPayload,
  getMicrosoftOAuthConfig,
  parseMicrosoftCallbackParams,
  verifyMicrosoftOAuthState
} from "@/lib/integrations/microsoft-graph";
import { storeMicrosoftTokenPlaceholder } from "@/lib/integrations/microsoft-token-store";

function integrationRedirect(request: Request, status: string) {
  return NextResponse.redirect(new URL(`/integrations?microsoft=${encodeURIComponent(status)}`, request.url));
}

export async function GET(request: Request) {
  const parsed = parseMicrosoftCallbackParams(new URL(request.url).searchParams);
  const cookieStore = await cookies();

  cookieStore.delete(MICROSOFT_OAUTH_NONCE_COOKIE);

  if (!parsed.ok) {
    cookieStore.delete(MICROSOFT_OAUTH_STATE_COOKIE);
    return NextResponse.json(
      {
        error: parsed.errorCode,
        message: parsed.message
      },
      { status: parsed.status }
    );
  }

  const expectedState = cookieStore.get(MICROSOFT_OAUTH_STATE_COOKIE)?.value;
  cookieStore.delete(MICROSOFT_OAUTH_STATE_COOKIE);

  if (!verifyMicrosoftOAuthState(parsed.state, expectedState)) {
    return NextResponse.json(
      {
        error: "invalid_oauth_state",
        message: "Microsoft callback state did not match the PharmDIQ OAuth session."
      },
      { status: 400 }
    );
  }

  try {
    const config = getMicrosoftOAuthConfig();
    const exchangeResult = await exchangeMicrosoftAuthorizationCode(config, parsed.code);

    if (!exchangeResult.ok) {
      return NextResponse.json(
        {
          error: exchangeResult.errorCode,
          message: "Microsoft token exchange failed. No tokens were stored."
        },
        { status: exchangeResult.status }
      );
    }

    await storeMicrosoftTokenPlaceholder(exchangeResult.tokenResponse);
    return integrationRedirect(request, "oauth_callback_completed_token_storage_pending");
  } catch (error) {
    return NextResponse.json(getMicrosoftConfigErrorPayload(error), { status: 500 });
  }
}
