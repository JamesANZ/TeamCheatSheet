/**
 * @title RFC 9728 OAuth Protected Resource Metadata
 * @notice Enables ChatGPT Connectors, Claude Integrations, and Cursor to discover TeamCheatSheet's OAuth 2.1 flow from `https://teamcheatsheet.com/mcp`.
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
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
      bearer_methods_supported: ["header"],
      scopes_supported: ["mcp:tools"],
      resource_name: "TeamCheatSheet Skill Cards",
    },
    { headers: MCP_CORS_HEADERS },
  );
}
