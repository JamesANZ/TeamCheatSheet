/**
 * @title RFC 8414 OAuth 2.1 Authorization Server Metadata
 * @notice Publishes OAuth authorization, token, and dynamic client registration endpoints for MCP clients.
 */
import { NextResponse } from "next/server";
import { MCP_CORS_HEADERS, resolvePublicOrigin } from "@/lib/auth/mcp-oauth";

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
}

export async function GET(req: Request) {
  const origin = resolvePublicOrigin(req);
  return NextResponse.json(
    {
      issuer: origin,
      authorization_endpoint: `${origin}/api/mcp/oauth/authorize`,
      token_endpoint: `${origin}/api/mcp/oauth/token`,
      registration_endpoint: `${origin}/api/mcp/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: [
        "none",
        "client_secret_post",
        "client_secret_basic",
      ],
      code_challenge_methods_supported: ["S256", "plain"],
      scopes_supported: ["mcp:tools"],
    },
    { headers: MCP_CORS_HEADERS },
  );
}
