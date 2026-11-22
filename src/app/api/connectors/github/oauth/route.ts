/**
 * @title Account-Scoped GitHub OAuth Redirect
 * @notice Starts GitHub OAuth to link a GitHub token to the currently signed-in account without switching work email sessions.
 */
import { NextResponse } from "next/server";
import crypto from "crypto";
import { getCurrentWorkUser } from "@/lib/auth/session";

export async function GET(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const clientId = process.env.GITHUB_ID;
  const url = new URL(req.url);
  const returnTo = url.searchParams.get("returnTo") || "/onboarding?step=3";

  if (!clientId || !process.env.GITHUB_SECRET) {
    const fallback = new URL(returnTo, url.origin);
    fallback.searchParams.set("ghError", "oauth_not_configured");
    return NextResponse.redirect(fallback);
  }

  const nonce = crypto.randomBytes(12).toString("hex");
  const statePayload = Buffer.from(
    JSON.stringify({ nonce, returnTo }),
    "utf8",
  ).toString("base64url");

  const callbackUrl = `${url.origin}/api/connectors/github/callback`;
  const ghAuthUrl = new URL("https://github.com/login/oauth/authorize");
  ghAuthUrl.searchParams.set("client_id", clientId);
  ghAuthUrl.searchParams.set("redirect_uri", callbackUrl);
  ghAuthUrl.searchParams.set("scope", "read:user read:org repo");
  ghAuthUrl.searchParams.set("state", statePayload);

  const res = NextResponse.redirect(ghAuthUrl.toString());
  res.cookies.set("tcs_gh_oauth_nonce", nonce, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}
