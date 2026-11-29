/**
 * @title Account-Scoped GitHub OAuth Redirect
 * @notice Starts GitHub OAuth to link a GitHub token to the currently signed-in account without switching work email sessions.
 */
import { NextResponse } from "next/server";
import crypto from "crypto";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { GITHUB_OAUTH_SCOPE_ALLOWLIST } from "@/lib/catalog/role-connectors";

export async function GET(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const clientId = process.env.GITHUB_ID;
  const url = new URL(req.url);
  let returnTo = url.searchParams.get("returnTo") || "/onboarding?step=3";
  const githubOrg = (url.searchParams.get("githubOrg") || "")
    .trim()
    .replace(/^@/, "")
    .replace(/\/.*$/, "");

  // Persist the work org the user selected in-app so callback/probe can target it.
  if (githubOrg) {
    try {
      const returnUrl = new URL(returnTo, url.origin);
      returnUrl.searchParams.set("githubOrg", githubOrg);
      returnTo = `${returnUrl.pathname}${returnUrl.search}`;
    } catch {
      // Keep original returnTo if it is not a parseable path
    }
  }

  if (!clientId || !process.env.GITHUB_SECRET) {
    const fallback = new URL(returnTo, url.origin);
    fallback.searchParams.set("ghError", "oauth_not_configured");
    return NextResponse.redirect(fallback);
  }

  const nonce = crypto.randomBytes(12).toString("hex");
  const statePayload = Buffer.from(
    JSON.stringify({ nonce, returnTo, githubOrg: githubOrg || undefined }),
    "utf8",
  ).toString("base64url");

  const callbackUrl = `${url.origin}/api/connectors/github/callback`;
  const ghAuthUrl = new URL("https://github.com/login/oauth/authorize");
  ghAuthUrl.searchParams.set("client_id", clientId);
  ghAuthUrl.searchParams.set("redirect_uri", callbackUrl);
  // repo + read:org are required for private org repos. GitHub still shows a separate
  // "Organization access" section on the consent screen; users must grant/request each org.
  const requestedScopes = (url.searchParams.get("scopes") || "")
    .split(/[\s,]+/)
    .map((scope) => scope.trim())
    .filter((scope) => GITHUB_OAUTH_SCOPE_ALLOWLIST.has(scope));
  const scopeList =
    requestedScopes.length > 0
      ? Array.from(new Set(requestedScopes))
      : ["read:user", "read:org", "repo", "user:email"];
  ghAuthUrl.searchParams.set("scope", scopeList.join(" "));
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
