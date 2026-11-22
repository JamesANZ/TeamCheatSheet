/**
 * @title External Work AI MCP Server & Setup Pack API
 * @notice Serves personal remote MCP JSON-RPC 2.0 calls and setup packs for Claude, ChatGPT, and Copilot.
 */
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

/**
 * @notice Authenticates a remote MCP client from `?token=` or `Authorization: Bearer`.
 * @param req Incoming HTTP request.
 * @return Matching `WorkUser` or `null`.
 */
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
 * @notice Returns the signed-in user's personal MCP URL, JSON config, and portable instructions pack.
 * @param req Incoming GET request.
 * @return Setup pack payload for Claude Enterprise, ChatGPT, and Copilot.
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

  const portableInstructionsPack = `# Skill Card Pack for ${user.name}
Generated for: ${user.email} (${user.role})
Active Skill Cards (${cards.length}): ${cards.map((c) => `${c.title} (${c.teamName || c.department})`).join(", ")}

## How Your AI Should Use This Pack
1. Check the **Recommended Tool Connectors** and **Bookmarks** below first using your connected tools (e.g. GitHub, Google Drive, SharePoint, Slack).
2. Apply the card owner's **Mental Model & Notes** to navigate the right repos/folders, skip outdated paths, and translate technical details into plain English.
3. If a question is not answered verbatim in the notes, inspect the bookmarked sources via your connectors OR make a smart, educated deduction grounded in the owner's context (clearly noting what was verified live vs. inferred).

## 1. Recommended Tool Connectors & Access
${
  consolidatedConnectors.length > 0
    ? consolidatedConnectors
        .map(
          ({ cardTitle, connector }) =>
            `- **${connector.name}** (${connector.requirement.toUpperCase()} for *${cardTitle}*): ${connector.resources.length > 0 ? `Sources: ${connector.resources.join(", ")} — ` : ""}${connector.whyNeeded}`,
        )
        .join("\n")
    : "- No external tool connectors required; all context is embedded below."
}

## 2. Bookmarks & Owner Notes
${cards
  .map(
    (
      card,
    ) => `### ${card.title} (${card.teamName || card.department}, Owner: ${card.ownerName})
Summary: ${card.summary}
${
  card.bookmarks && card.bookmarks.length > 0
    ? `\nBookmarks:\n${card.bookmarks.map((b) => `- **${b.label}** (\`${b.target}\`): ${b.note}`).join("\n")}\n`
    : ""
}
Owner Notes:
${card.rules.map((r) => `- **${r.title}**: ${r.instruction}`).join("\n")}

Topics:
${card.concepts.map((c) => `- **${c.name}**: ${c.summary} ${c.details}`).join("\n")}`,
  )
  .join("\n\n")}
`;

  return NextResponse.json({
    mcpEndpointUrl,
    claudeDesktopConfigJson: JSON.stringify(
      {
        mcpServers: {
          "teamcheatsheet-capability-cards": {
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
 * @notice Handles JSON-RPC 2.0 MCP methods (`initialize`, `tools/list`, `tools/call`).
 * @param req Incoming MCP JSON-RPC POST request.
 * @return JSON-RPC 2.0 response scoped strictly to the authenticated user's cards.
 */
export async function POST(req: Request) {
  const mcpUser =
    resolveMcpUserFromRequest(req) || (await getCurrentWorkUser());
  if (!mcpUser) {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message: "Unauthorized TeamCheatSheet MCP token.",
        },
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
          name: "teamcheatsheet-capability-cards",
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
              "List private Capability Cards this user is authorized to query, including recommended tool connectors.",
            inputSchema: {
              type: "object",
              properties: {},
            },
          },
          {
            name: "investigate_with_capability_cards",
            description:
              "Query linked concepts and rules across authorized Capability Cards to answer a workplace question.",
            inputSchema: {
              type: "object",
              properties: {
                question: {
                  type: "string",
                  description: "Workplace question to investigate.",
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
                  bookmarks: c.bookmarks || [],
                  ownerNotes: c.rules,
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
        prompt: `Answer "${question}" concisely in plain English for ${mcpUser.name} using these Skill Cards. Do not use em-dashes.
Use the bookmarked repos/folders, owner notes, and domain mental model below. If a detail is not stated verbatim, make an educated, reasoned deduction from the creator's context and point out which bookmarked repo/connector (${JSON.stringify(packet.relevantConnectors.map((r) => r.connector.name))}) to inspect live to confirm.
Cards: ${JSON.stringify(packet.cardsUsed)}
Matched Concepts: ${JSON.stringify(packet.matchedConcepts)}
Bookmarks & Docs: ${JSON.stringify(packet.matchedDocs)}
Owner Notes & Rules: ${JSON.stringify(packet.matchedRules)}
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
