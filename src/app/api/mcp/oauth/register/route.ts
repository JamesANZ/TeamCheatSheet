/**
 * @title RFC 7591 Dynamic Client Registration Endpoint for MCP
 * @notice Registers MCP clients (ChatGPT, Claude, Cursor, Claude Code) statelessly with zero manual client ID setup.
 */
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { MCP_CORS_HEADERS } from "@/lib/auth/mcp-oauth";

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
}

export async function POST(req: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    // Allow empty registration payload
  }

  const redirectUris = Array.isArray(body.redirect_uris)
    ? body.redirect_uris.map(String)
    : [];
  const clientId = `tcs_mcp_client_${crypto.randomBytes(8).toString("hex")}`;

  return NextResponse.json(
    {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: String(body.client_name || "MCP Client"),
      redirect_uris: redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: "mcp:tools",
    },
    { status: 201, headers: MCP_CORS_HEADERS },
  );
}
