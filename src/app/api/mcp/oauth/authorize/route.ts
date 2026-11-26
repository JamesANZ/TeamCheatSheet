/**
 * @title MCP OAuth 2.1 Authorization Endpoint
 * @notice Signs in the user via TeamCheatSheet if needed, then immediately redirects back to ChatGPT, Claude, or Cursor with a PKCE code.
 */
import { NextResponse } from "next/server";
import { resolvePublicOrigin, signMcpAuthCode } from "@/lib/auth/mcp-oauth";
import { getCurrentWorkUser } from "@/lib/auth/session";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const publicOrigin = resolvePublicOrigin(req);
  const redirectUri = url.searchParams.get("redirect_uri") || "";
  const state = url.searchParams.get("state") || "";
  const codeChallenge = url.searchParams.get("code_challenge") || undefined;
  const rawMethod = url.searchParams.get("code_challenge_method");
  const codeChallengeMethod: "S256" | "plain" =
    rawMethod === "plain" ? "plain" : "S256";

  if (!redirectUri) {
    return NextResponse.json(
      {
        error: "invalid_request",
        error_description: "Missing redirect_uri parameter.",
      },
      { status: 400 },
    );
  }

  let targetRedirect: URL;
  try {
    targetRedirect = new URL(redirectUri);
  } catch {
    return NextResponse.json(
      {
        error: "invalid_request",
        error_description: "Malformed redirect_uri.",
      },
      { status: 400 },
    );
  }

  const user = await getCurrentWorkUser();
  if (!user) {
    const loginUrl = new URL("/login", publicOrigin);
    loginUrl.searchParams.set("callbackUrl", `${url.pathname}${url.search}`);
    return NextResponse.redirect(loginUrl);
  }

  const code = signMcpAuthCode({
    userId: user.id,
    email: user.email,
    personalMcpToken: user.personalMcpToken,
    redirectUri,
    codeChallenge,
    codeChallengeMethod,
  });

  targetRedirect.searchParams.set("code", code);
  if (state) {
    targetRedirect.searchParams.set("state", state);
  }

  return NextResponse.redirect(targetRedirect.toString());
}
