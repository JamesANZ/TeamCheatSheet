/**
 * @title MCP OAuth 2.1 Token Endpoint
 * @notice Exchanges PKCE authorization codes or refresh tokens for stateless TeamCheatSheet MCP bearer tokens.
 */
import { NextResponse } from "next/server";
import {
  MCP_CORS_HEADERS,
  signMcpAccessToken,
  signMcpRefreshToken,
  verifyMcpAuthCode,
  verifyMcpRefreshToken,
  verifyPkceCodeVerifier,
} from "@/lib/auth/mcp-oauth";

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
}

async function parseTokenRequest(
  req: Request,
): Promise<Record<string, string>> {
  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/json")) {
    const json = (await req.json()) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(json)) {
      if (v !== undefined && v !== null) out[k] = String(v);
    }
    return out;
  }

  const text = await req.text();
  const params = new URLSearchParams(text);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

export async function POST(req: Request) {
  const headers = {
    ...MCP_CORS_HEADERS,
    "Cache-Control": "no-store",
  };

  try {
    const body = await parseTokenRequest(req);
    const grantType = body.grant_type || "authorization_code";

    if (grantType === "refresh_token") {
      const refreshPayload = verifyMcpRefreshToken(body.refresh_token || "");
      if (!refreshPayload) {
        return NextResponse.json(
          {
            error: "invalid_grant",
            error_description: "Invalid refresh token.",
          },
          { status: 400, headers },
        );
      }

      const accessToken = signMcpAccessToken({
        userId: refreshPayload.userId,
        email: refreshPayload.email,
        personalMcpToken: refreshPayload.personalMcpToken,
      });
      const nextRefresh = signMcpRefreshToken({
        userId: refreshPayload.userId,
        email: refreshPayload.email,
        personalMcpToken: refreshPayload.personalMcpToken,
      });

      return NextResponse.json(
        {
          access_token: accessToken,
          token_type: "Bearer",
          expires_in: 30 * 24 * 60 * 60,
          refresh_token: nextRefresh,
          scope: "mcp:tools",
        },
        { headers },
      );
    }

    if (grantType !== "authorization_code") {
      return NextResponse.json(
        { error: "unsupported_grant_type" },
        { status: 400, headers },
      );
    }

    const codePayload = verifyMcpAuthCode(body.code || "");
    if (!codePayload) {
      return NextResponse.json(
        {
          error: "invalid_grant",
          error_description: "Authorization code expired or invalid.",
        },
        { status: 400, headers },
      );
    }

    if (
      body.redirect_uri &&
      codePayload.redirectUri &&
      body.redirect_uri !== codePayload.redirectUri
    ) {
      return NextResponse.json(
        { error: "invalid_grant", error_description: "redirect_uri mismatch." },
        { status: 400, headers },
      );
    }

    const pkceOk = verifyPkceCodeVerifier(
      body.code_verifier,
      codePayload.codeChallenge,
      codePayload.codeChallengeMethod || "S256",
    );
    if (!pkceOk) {
      return NextResponse.json(
        {
          error: "invalid_grant",
          error_description: "PKCE verification failed.",
        },
        { status: 400, headers },
      );
    }

    const accessToken = signMcpAccessToken({
      userId: codePayload.userId,
      email: codePayload.email,
      personalMcpToken: codePayload.personalMcpToken,
    });
    const refreshToken = signMcpRefreshToken({
      userId: codePayload.userId,
      email: codePayload.email,
      personalMcpToken: codePayload.personalMcpToken,
    });

    return NextResponse.json(
      {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: 30 * 24 * 60 * 60,
        refresh_token: refreshToken,
        scope: "mcp:tools",
      },
      { headers },
    );
  } catch {
    return NextResponse.json(
      { error: "invalid_request" },
      { status: 400, headers },
    );
  }
}
