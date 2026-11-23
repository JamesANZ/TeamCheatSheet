/**
 * @title Google Drive OAuth Initiator
 * @notice Launches read-only Google Drive OAuth linking for the signed-in card creator.
 */
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";

export async function GET(req: Request) {
  const user = await getCurrentWorkUser();
  const origin = new URL(req.url).origin;

  if (!user) {
    return NextResponse.redirect(new URL("/login", origin));
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const { searchParams } = new URL(req.url);
  const returnTo = searchParams.get("returnTo") || "/settings/profile";

  if (!clientId || !clientSecret) {
    const back = new URL(returnTo, origin);
    back.searchParams.set("google_error", "oauth_not_configured");
    return NextResponse.redirect(back);
  }

  const nonce = crypto.randomBytes(16).toString("hex");
  const cookieStore = await cookies();
  cookieStore.set(
    "tcs_google_oauth_state",
    JSON.stringify({ nonce, returnTo }),
    {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    },
  );

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set(
    "redirect_uri",
    `${origin}/api/connectors/google/callback`,
  );
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set(
    "scope",
    "openid email https://www.googleapis.com/auth/drive.readonly",
  );
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("state", nonce);

  return NextResponse.redirect(authUrl);
}
