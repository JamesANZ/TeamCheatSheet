import { NextResponse } from "next/server";
import { generateText } from "ai";
import { getPrimaryChatModel } from "@/lib/ai/models";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  assembleGraphContextForQuestion,
  getAuthorizedCardsForUser,
  getUserByMcpToken,
} from "@/lib/neo4j/graph-repository";
import { TOOL_CONNECTOR_CATALOG } from "@/lib/catalog/templates-and-tools";

function resolveMcpUserFromRequest(req: Request) {
  const { searchParams } = new URL(req.url);
  const queryToken = searchParams.get("token");
  const authHeader = req.headers.get("authorization") || "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const token = bearerToken || queryToken || "";
  if (!token) return null;
  return getUserByMcpToken(token) || null;
}

/**
 * GET /api/mcp
 * Returns the signed-in user's personal Workbase connection config + platform-specific
 * setup packs for Claude Enterprise, ChatGPT Enterprise, and Microsoft 365 Copilot.
 */
export async function GET(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const origin = new URL(req.url).origin;
  const cards = getAuthorizedCardsForUser(user.email, user.id);
  const mcpEndpointUrl = `${origin}/api/mcp?token=${user.personalMcpToken}`;

  const consolidatedConnectors = Array.from(
    new Map(
      cards
        .flatMap((c) =>
          c.toolConnectors.map((conn) => ({
            key: `${conn.toolKey}:${conn.resources.join(",")}`,
            cardTitle: c.title,
            connector: conn,
          })),
        )
        .map((item) => [item.key, item]),
    ).values(),
  );

  const portableInstructionsPack = `# Workbase Capability Cards — Personal AI Pack for ${user.name}
Generated for: ${user.email} (${user.role})
Active Cards (${cards.length}): ${cards.map((c) => `${c.title} (${c.department})`).join(", ")}

## 1. Recommended Tool Connectors to Enable First
${
  consolidatedConnectors.length > 0
    ? consolidatedConnectors
        .map(
          ({ cardTitle, connector }) =>
            `- **${connector.name}** (${connector.requirement.toUpperCase()} for *${cardTitle}*): Connect ${connector.resources.join(", ")} — ${connector.whyNeeded}`,
        )
        .join("\n")
    : "- No external tool connectors required; all knowledge is embedded."
}

## 2. Approved Organizational Knowledge & Investigation Rules
${cards
  .map(
    (
      card,
    ) => `### ${card.title} (${card.department} — Maintained by ${card.ownerName})
Summary: ${card.summary}
Out of Scope: ${card.outOfScope}

Key Concepts:
${card.concepts.map((c) => `- **${c.name}**: ${c.summary} ${c.details}`).join("\n")}

Investigation Rules:
${card.rules.map((r) => `- **${r.title}**: ${r.instruction}`).join("\n")}`,
  )
  .join("\n\n")}
`;

  return NextResponse.json({
    mcpEndpointUrl,
    claudeDesktopConfigJson: JSON.stringify(
      {
        mcpServers: {
          "workbase-capability-cards": {
            url: mcpEndpointUrl,
          },
        },
      },
      null,
      2,
    ),
    activeCardsCount: cards.length,
    recommendedConnectors: consolidatedConnectors.map(
      ({ cardTitle, connector }) => ({
        cardTitle,
        name: connector.name,
        toolKey: connector.toolKey,
        requirement: connector.requirement,
        resources: connector.resources,
        whyNeeded: connector.whyNeeded,
        guides: TOOL_CONNECTOR_CATALOG[connector.toolKey]?.platformGuides,
      }),
    ),
    portableInstructionsPack,
  });
}

/**
 * POST /api/mcp
 * Authentic JSON-RPC 2.0 MCP Server endpoint so Claude Enterprise / ChatGPT / Cursor
 * can query the user's active Neo4j-backed Capability Cards live.
 */
export async function POST(req: Request) {
  const mcpUser =
    resolveMcpUserFromRequest(req) || (await getCurrentWorkUser());
  if (!mcpUser) {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        error: { code: -32001, message: "Unauthorized Workbase MCP token." },
        id: null,
      },
      { status: 401 },
    );
  }

  const rpc = (await req.json()) as {
    jsonrpc?: string;
    id?: string | number | null;
    method: string;
    params?: Record<string, unknown>;
  };

  if (rpc.method === "initialize") {
    return NextResponse.json({
      jsonrpc: "2.0",
      id: rpc.id ?? 1,
      result: {
        protocolVersion: "2025-03-26",
        serverInfo: {
          name: "workbase-capability-cards",
          version: "1.0.0",
        },
        capabilities: {
          tools: {},
        },
      },
    });
  }

  if (rpc.method === "tools/list") {
    return NextResponse.json({
      jsonrpc: "2.0",
      id: rpc.id ?? 1,
      result: {
        tools: [
          {
            name: "list_active_capability_cards",
            description:
              "List all private organizational Capability Cards this employee is authorized to use, including which tool connectors (GitHub, Drive, SharePoint, Slack, HubSpot, etc.) are recommended.",
            inputSchema: {
              type: "object",
              properties: {},
            },
          },
          {
            name: "investigate_with_capability_cards",
            description:
              "Query Neo4j-connected concepts, unwritten departmental rules, and grounded context across the employee's authorized Capability Cards to answer an organizational question accurately.",
            inputSchema: {
              type: "object",
              properties: {
                question: {
                  type: "string",
                  description: "The question the employee is asking.",
                },
              },
              required: ["question"],
            },
          },
        ],
      },
    });
  }

  if (rpc.method === "tools/call") {
    const toolName = String(rpc.params?.name || "");
    const args = (rpc.params?.arguments || {}) as Record<string, unknown>;

    if (toolName === "list_active_capability_cards") {
      const cards = getAuthorizedCardsForUser(mcpUser.email, mcpUser.id);
      return NextResponse.json({
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                cards.map((c) => ({
                  id: c.id,
                  title: c.title,
                  department: c.department,
                  maintainer: `${c.ownerName} (${c.ownerEmail})`,
                  summary: c.summary,
                  recommendedToolConnectors: c.toolConnectors,
                  starterQuestions: c.exampleQuestions.map((q) => q.question),
                })),
                null,
                2,
              ),
            },
          ],
        },
      });
    }

    if (toolName === "investigate_with_capability_cards") {
      const question = String(args.question || "");
      const packet = await assembleGraphContextForQuestion({
        question,
        userEmail: mcpUser.email,
        userId: mcpUser.id,
      });

      const { text } = await generateText({
        model: getPrimaryChatModel(),
        prompt: `Answer "${question}" in clear, plain English for ${mcpUser.name} using ONLY these authorized Capability Cards:
Cards: ${JSON.stringify(packet.cardsUsed)}
Matched Neo4j Concepts: ${JSON.stringify(packet.matchedConcepts)}
Rules: ${JSON.stringify(packet.matchedRules)}
Recommended Connectors: ${JSON.stringify(packet.relevantConnectors)}`,
      });

      return NextResponse.json({
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        result: {
          content: [{ type: "text", text }],
        },
      });
    }
  }

  return NextResponse.json({
    jsonrpc: "2.0",
    id: rpc.id ?? null,
    error: { code: -32601, message: `Unsupported MCP method: ${rpc.method}` },
  });
}
