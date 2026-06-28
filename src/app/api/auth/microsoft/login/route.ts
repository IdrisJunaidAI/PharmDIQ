import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  MICROSOFT_OAUTH_NONCE_COOKIE,
  MICROSOFT_OAUTH_STATE_COOKIE,
  buildMicrosoftOAuthUrl,
  createMicrosoftOAuthSecret,
  getMicrosoftConfigErrorPayload,
  getMicrosoftOAuthConfig
} from "@/lib/integrations/microsoft-graph";

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 10 * 60,
  path: "/api/auth/microsoft"
};

export async function GET() {
  try {
    const config = getMicrosoftOAuthConfig();
    const state = createMicrosoftOAuthSecret();
    const nonce = createMicrosoftOAuthSecret();
    const cookieStore = await cookies();

    cookieStore.set(MICROSOFT_OAUTH_STATE_COOKIE, state, cookieOptions);
    cookieStore.set(MICROSOFT_OAUTH_NONCE_COOKIE, nonce, cookieOptions);

    return NextResponse.redirect(buildMicrosoftOAuthUrl(config, { state, nonce }));
  } catch (error) {
    return NextResponse.json(getMicrosoftConfigErrorPayload(error), { status: 500 });
  }
}
