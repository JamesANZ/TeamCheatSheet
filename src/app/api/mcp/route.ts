/**
 * @title External Work AI MCP Server & Setup Pack API
 * @notice Serves OAuth 2.1 + token-authenticated remote MCP JSON-RPC 2.0 calls for ChatGPT, Claude, Cursor, and Copilot.
 */
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { generateText } from "ai";
import { getPrimaryChatModel, getPrimaryChatModelId } from "@/lib/ai/models";
import {
  MCP_CORS_HEADERS,
  resolvePublicOrigin,
  verifyMcpAccessToken,
} from "@/lib/auth/mcp-oauth";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { runScopedCardConnectorsForQuestion } from "@/lib/connectors/card-live-runner";
import {
  assembleGraphContextForQuestion,
  ensureGraphHydrated,
  getAuthorizedCardsForUser,
  getCardDetailsBundle,
  getUserByEmail,
  getUserById,
  getUserByMcpToken,
  upsertWorkUser,
  updateCapabilityCard,
  updateUserProfile,
} from "@/lib/neo4j/graph-repository";
import { summarizeMcpForContext } from "@/lib/cards/mcp-config";
import { TOOL_CONNECTOR_CATALOG } from "@/lib/catalog/templates-and-tools";
import {
  citationsFromCards,
  citationsFromContext,
} from "@/lib/audit/citations";
import { recordAuditEvent } from "@/lib/audit/record";
import type {
  AISourceTool,
  AuditAuthMode,
  CapabilityCard,
  WorkUser,
} from "@/lib/types";

function formatCardMarkdown(card: CapabilityCard): string {
  return [
    `# ${card.title}`,
    `Department: ${card.teamName || card.department}`,
    `Maintainer: ${card.ownerName} (${card.ownerEmail}, ${card.ownerRole})`,
    `Summary: ${card.summary}`,
    `When to ping maintainer directly: ${card.outOfScope}`,
    card.toolConnectors.length > 0
      ? `\n## Connected Sources\n${card.toolConnectors
          .map(
            (conn) =>
              `- **${conn.name}** (${conn.requirement}): ${conn.resources.join(", ") || "workspace"} — ${conn.whyNeeded}`,
          )
          .join("\n")}`
      : "",
    card.bookmarks && card.bookmarks.length > 0
      ? `\n## Bookmarks & Key Locations\n${card.bookmarks
          .map(
            (b) =>
              `- **${b.label}** (\`${b.target}\`${b.toolKey ? `, ${b.toolKey}` : ""}): ${b.note}`,
          )
          .join("\n")}`
      : "",
    card.systemPrompts && card.systemPrompts.length > 0
      ? `\n## System Prompts\n${card.systemPrompts
          .map((sp) => `### ${sp.title}\n${sp.promptText}`)
          .join("\n\n")}`
      : "",
    card.skills && card.skills.length > 0
      ? `\n## AI Skills\n${card.skills
          .map((sk) => `### ${sk.name} (${sk.description})\n${sk.instructions}`)
          .join("\n\n")}`
      : "",
    card.rules.length > 0
      ? `\n## Owner Rules & Operational Notes\n${card.rules
          .map(
            (r) =>
              `- **${r.title}**: ${r.instruction}${r.authoritySource ? ` (Source: ${r.authoritySource})` : ""}`,
          )
          .join("\n")}`
      : "",
    card.concepts.length > 0
      ? `\n## Domain Topics & Architecture\n${card.concepts
          .map((c) => `- **${c.name}**: ${c.summary} — ${c.details}`)
          .join("\n")}`
      : "",
    summarizeMcpForContext(card.mcpServers)
      ? `\n## MCP Servers\n${summarizeMcpForContext(card.mcpServers)}\nSkill chat calls enabled https servers with the saved environment. Secret values are not listed here.`
      : "",
    card.referenceDocs.length > 0
      ? `\n## Attached Reference Notes\n${card.referenceDocs
          .map((d) => `### ${d.title}\n${d.content}`)
          .join("\n\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

async function resolveMcpUserFromRequest(
  req: Request,
): Promise<WorkUser | null> {
  const { searchParams } = new URL(req.url);
  const queryToken = searchParams.get("token")?.trim() || "";
  const authHeader = req.headers.get("authorization") || "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const rawToken = bearerToken || queryToken;
  if (!rawToken) return null;

  // 1. Check OAuth 2.1 stateless bearer token (tcs_at....)
  if (rawToken.startsWith("tcs_at.")) {
    const oauthPayload = verifyMcpAccessToken(rawToken);
    if (!oauthPayload) return null;

    const existing =
      getUserById(oauthPayload.userId) ||
      getUserByEmail(oauthPayload.email) ||
      (oauthPayload.personalMcpToken
        ? getUserByMcpToken(oauthPayload.personalMcpToken)
        : undefined);
    if (existing) return existing;

    return upsertWorkUser({
      id: oauthPayload.userId,
      email: oauthPayload.email,
    });
  }

  // 2. Check personal MCP token (tcs_mcp_...)
  return getUserByMcpToken(rawToken) || null;
}

function detectMcpAuthMode(req: Request): AuditAuthMode {
  const { searchParams } = new URL(req.url);
  const queryToken = searchParams.get("token")?.trim() || "";
  const authHeader = req.headers.get("authorization") || "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const rawToken = bearerToken || queryToken;
  if (!rawToken) return "session";
  if (rawToken.startsWith("tcs_at.")) return "oauth";
  return "personal_token";
}

function buildUnauthorizedMcpResponse(origin: string) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      error: {
        code: -32001,
        message: "Authentication required for TeamCheatSheet MCP.",
      },
      id: null,
    },
    {
      status: 401,
      headers: {
        ...MCP_CORS_HEADERS,
        "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
      },
    },
  );
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
}

export async function DELETE() {
  return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
}

export async function GET(req: Request) {
  await ensureGraphHydrated();
  const origin = resolvePublicOrigin(req);
  const acceptHeader = (req.headers.get("accept") || "").toLowerCase();

  const mcpUser =
    (await resolveMcpUserFromRequest(req)) || (await getCurrentWorkUser());

  // Streamable HTTP MCP clients probing GET /mcp with Accept: text/event-stream
  if (acceptHeader.includes("text/event-stream")) {
    if (!mcpUser) {
      return buildUnauthorizedMcpResponse(origin);
    }
    return new Response(null, {
      status: 405,
      headers: {
        ...MCP_CORS_HEADERS,
        Allow: "POST, OPTIONS, DELETE",
      },
    });
  }

  if (!mcpUser) {
    return buildUnauthorizedMcpResponse(origin);
  }

  const cards = getAuthorizedCardsForUser(mcpUser.email, mcpUser.id);
  const cleanMcpUrl = `${origin}/mcp`;
  const mcpEndpointUrl = `${origin}/mcp?token=${mcpUser.personalMcpToken}`;

  const cursorConfigBase64 = Buffer.from(
    JSON.stringify({ url: mcpEndpointUrl }),
    "utf8",
  ).toString("base64");
  const cursorDeepLinkUrl = `cursor://anysphere.cursor-deeplink/mcp/install?name=TeamCheatSheet&config=${encodeURIComponent(cursorConfigBase64)}`;
  const claudeCodeCommand = `claude mcp add --transport http teamcheatsheet "${mcpEndpointUrl}"`;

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

  const portableInstructionsPack = `# TeamCheatSheet Skill Card Pack for ${mcpUser.name}
Generated for: ${mcpUser.workEmail || mcpUser.email} (${mcpUser.role})
Active Skill Cards (${cards.length}): ${cards.map((c) => `${c.title} (${c.teamName || c.department})`).join(", ") || "None yet"}

## Live Remote MCP Connection
- Clean OAuth URL (ChatGPT & Claude Connectors): ${cleanMcpUrl}
- Direct Personal URL (Cursor / Claude Code / No-Auth): ${mcpEndpointUrl}

## Skill Cards, Bookmarks, Rules & Prompts
${cards.map((card) => formatCardMarkdown(card)).join("\n\n---\n\n")}
`;

  return NextResponse.json(
    {
      cleanMcpUrl,
      mcpEndpointUrl,
      cursorDeepLinkUrl,
      claudeCodeCommand,
      claudeDesktopConfigJson: JSON.stringify(
        {
          mcpServers: {
            teamcheatsheet: {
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
    },
    { headers: MCP_CORS_HEADERS },
  );
}

export async function POST(req: Request) {
  await ensureGraphHydrated();
  const origin = resolvePublicOrigin(req);
  const startedAt = Date.now();
  const authMode = detectMcpAuthMode(req);
  const userAgent = req.headers.get("user-agent");
  const mcpUser =
    (await resolveMcpUserFromRequest(req)) || (await getCurrentWorkUser());
  if (!mcpUser) {
    return buildUnauthorizedMcpResponse(origin);
  }

  const logMcp = (input: {
    method: string;
    toolName?: string;
    question?: string;
    answer?: string;
    modelId?: string;
    status: "ok" | "error";
    errorMessage?: string;
    cards?: CapabilityCard[];
    citations?: ReturnType<typeof citationsFromCards>;
  }) =>
    recordAuditEvent({
      kind: "mcp",
      actor: mcpUser,
      authMode,
      userAgent,
      durationMs: Date.now() - startedAt,
      method: input.method,
      toolName: input.toolName,
      question: input.question,
      answer: input.answer,
      modelId: input.modelId,
      status: input.status,
      errorMessage: input.errorMessage,
      cards: (input.cards || []).map((card) => ({
        id: card.id,
        title: card.title,
        orgId: card.orgId,
        ownerId: card.ownerId,
      })),
      citations: input.citations,
    });

  const rpc = (await req.json()) as {
    jsonrpc?: string;
    id?: string | number | null;
    method: string;
    params?: Record<string, unknown>;
  };

  // JSON-RPC notifications (e.g. notifications/initialized) must return 202 Accepted immediately
  if (
    rpc.method?.startsWith("notifications/") ||
    (rpc.id === undefined && rpc.method !== "initialize")
  ) {
    return new Response(null, { status: 202, headers: MCP_CORS_HEADERS });
  }

  if (rpc.method === "ping") {
    return NextResponse.json(
      { jsonrpc: "2.0", id: rpc.id ?? 1, result: {} },
      { headers: MCP_CORS_HEADERS },
    );
  }

  const activeCards = getAuthorizedCardsForUser(mcpUser.email, mcpUser.id);
  const cardSummaryList =
    activeCards.length > 0
      ? activeCards
          .map(
            (c) =>
              `"${c.title}" (${c.teamName || c.department}, maintained by ${c.ownerName})`,
          )
          .join("; ")
      : "No Skill Cards created or accepted yet";

  if (rpc.method === "initialize") {
    await logMcp({
      method: "initialize",
      toolName: "initialize",
      status: "ok",
      answer: `Connected. ${activeCards.length} Skill Card${activeCards.length === 1 ? "" : "s"} available.`,
    });
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        result: {
          protocolVersion: "2025-03-26",
          serverInfo: {
            name: "TeamCheatSheet",
            version: "1.2.0",
          },
          capabilities: {
            tools: {},
            resources: {},
            prompts: {},
          },
          instructions: `TeamCheatSheet is ${mcpUser.name}'s live workplace Skill Card hub. Active Skill Cards: ${cardSummaryList}. ALWAYS call TeamCheatSheet tools (such as list_active_capability_cards, search, fetch, or investigate_with_capability_cards) FIRST whenever the user mentions "team cheat sheet", "TeamCheatSheet", "skill cards", or asks about company repositories, smart contracts, architecture, internal docs, who owns what, or team rules.`,
        },
      },
      { headers: MCP_CORS_HEADERS },
    );
  }

  if (rpc.method === "resources/list") {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        result: {
          resources: activeCards.map((c) => ({
            uri: `teamcheatsheet://cards/${c.id}`,
            name: `${c.title} (${c.teamName || c.department})`,
            description: `${c.tagline || c.summary} — Maintained by ${c.ownerName}`,
            mimeType: "text/markdown",
          })),
        },
      },
      { headers: MCP_CORS_HEADERS },
    );
  }

  if (rpc.method === "resources/read") {
    const uri = String(rpc.params?.uri || "");
    const cardId = uri.replace(/^teamcheatsheet:\/\/cards\//, "").trim();
    const card = activeCards.find((c) => c.id === cardId || c.slug === cardId);
    if (!card) {
      await logMcp({
        method: "resources/read",
        toolName: "resources/read",
        status: "error",
        question: uri,
        errorMessage: `Skill Card not found for ${uri}`,
      });
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id: rpc.id ?? 1,
          error: { code: -32602, message: `Skill Card not found for ${uri}` },
        },
        { headers: MCP_CORS_HEADERS },
      );
    }

    await logMcp({
      method: "resources/read",
      toolName: "resources/read",
      status: "ok",
      question: uri,
      cards: [card],
      citations: citationsFromCards([
        {
          id: card.id,
          title: card.title,
          orgId: card.orgId,
          ownerId: card.ownerId,
          why: "MCP client read this Skill Card.",
        },
      ]),
    });
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        result: {
          contents: [
            {
              uri,
              mimeType: "text/markdown",
              text: formatCardMarkdown(card),
            },
          ],
        },
      },
      { headers: MCP_CORS_HEADERS },
    );
  }

  if (rpc.method === "prompts/list") {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        result: {
          prompts: activeCards.map((c) => ({
            name: `skill-card-${c.slug || c.id}`,
            description: `Load TeamCheatSheet Skill Card: ${c.title} (${c.ownerName})`,
          })),
        },
      },
      { headers: MCP_CORS_HEADERS },
    );
  }

  if (rpc.method === "prompts/get") {
    const promptName = String(rpc.params?.name || "");
    const card =
      activeCards.find((c) => `skill-card-${c.slug || c.id}` === promptName) ||
      activeCards[0];
    await logMcp({
      method: "prompts/get",
      toolName: "prompts/get",
      status: card ? "ok" : "error",
      question: promptName,
      cards: card ? [card] : [],
      citations: card
        ? citationsFromCards([
            {
              id: card.id,
              title: card.title,
              orgId: card.orgId,
              ownerId: card.ownerId,
              why: "MCP client loaded this Skill Card as a prompt.",
            },
          ])
        : [],
      errorMessage: card ? undefined : "No active Skill Cards.",
    });
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        result: {
          description: card ? card.title : "TeamCheatSheet Skill Cards",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: card
                  ? formatCardMarkdown(card)
                  : "No active TeamCheatSheet Skill Cards yet.",
              },
            },
          ],
        },
      },
      { headers: MCP_CORS_HEADERS },
    );
  }

  if (rpc.method === "tools/list") {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        result: {
          tools: [
            {
              name: "search",
              description: `Search TeamCheatSheet (team cheat sheet) Skill Cards, repositories, bookmarks, rules, and topics. Active cards: ${cardSummaryList}.`,
              inputSchema: {
                type: "object",
                properties: {
                  query: {
                    type: "string",
                    description:
                      "Search keywords or question for TeamCheatSheet Skill Cards.",
                  },
                },
                required: ["query"],
              },
            },
            {
              name: "fetch",
              description:
                "Fetch the full contents, bookmarks, repository links, rules, skills, and system prompts of a TeamCheatSheet Skill Card by ID.",
              inputSchema: {
                type: "object",
                properties: {
                  id: {
                    type: "string",
                    description: "Skill Card ID returned by search.",
                  },
                },
                required: ["id"],
              },
            },
            {
              name: "list_active_capability_cards",
              description: `List all TeamCheatSheet (team cheat sheet) Skill Cards this user has access to (${cardSummaryList}), including connected GitHub/Slack/Notion/Drive sources, bookmarks, owner rules, Skills, and System Prompts.`,
              inputSchema: {
                type: "object",
                properties: {},
              },
            },
            {
              name: "get_card_skills_and_prompts",
              description:
                "Fetch full SKILL.md instructions and System Prompts attached to authorized TeamCheatSheet Skill Cards.",
              inputSchema: {
                type: "object",
                properties: {
                  cardId: {
                    type: "string",
                    description:
                      "Optional card ID to filter to a specific Skill Card.",
                  },
                },
              },
            },
            {
              name: "investigate_with_capability_cards",
              description: `Answer a workplace or technical question using TeamCheatSheet Skill Cards (${cardSummaryList}), attached Skills/System Prompts, and live creator-connected tools (GitHub repos, Slack, Notion, Google Drive).`,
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
            {
              name: "save_skill_or_prompt_to_card",
              description:
                "Push a reusable AI Skill (SKILL.md style) or System Prompt directly from Claude, ChatGPT, or Cursor onto one of your owned TeamCheatSheet Skill Cards (or personal profile).",
              inputSchema: {
                type: "object",
                properties: {
                  itemType: {
                    type: "string",
                    enum: ["skill", "system_prompt"],
                    description: "Whether to save a skill or a system_prompt.",
                  },
                  nameOrTitle: {
                    type: "string",
                    description: "Skill name or System Prompt title.",
                  },
                  description: {
                    type: "string",
                    description:
                      "Short trigger description of when to use this skill.",
                  },
                  content: {
                    type: "string",
                    description:
                      "Full markdown instructions (for a skill) or system prompt text.",
                  },
                  sourceTool: {
                    type: "string",
                    enum: ["claude", "chatgpt", "cursor", "custom"],
                  },
                  cardId: {
                    type: "string",
                    description:
                      "Optional owned Card ID. If omitted, attaches to your most recent owned card or personal profile.",
                  },
                },
                required: ["itemType", "nameOrTitle", "content"],
              },
            },
          ],
        },
      },
      { headers: MCP_CORS_HEADERS },
    );
  }

  if (rpc.method === "tools/call") {
    const toolName = String(rpc.params?.name || "");
    const args = (rpc.params?.arguments || {}) as Record<string, unknown>;

    if (toolName === "search") {
      const q = String(args.query || "")
        .trim()
        .toLowerCase();
      const words = q
        .split(/\s+/)
        .filter(
          (w) =>
            w.length > 2 &&
            ![
              "team",
              "cheat",
              "sheet",
              "teamcheatsheet",
              "skill",
              "card",
              "cards",
              "find",
              "get",
            ].includes(w),
        );

      const scored = activeCards.map((c) => {
        const hay = formatCardMarkdown(c).toLowerCase();
        const hits =
          words.length === 0
            ? 1
            : words.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
        return { card: c, hits };
      });
      scored.sort((a, b) => b.hits - a.hits);
      const matched = scored.filter((item) => item.hits > 0);

      await logMcp({
        method: "tools/call",
        toolName: "search",
        status: "ok",
        question: String(args.query || ""),
        cards: matched.map((item) => item.card),
        citations: citationsFromCards(
          matched.map((item) => ({
            id: item.card.id,
            title: item.card.title,
            orgId: item.card.orgId,
            ownerId: item.card.ownerId,
            why: `Card text matched ${item.hits} search word${item.hits === 1 ? "" : "s"}.`,
          })),
        ),
      });

      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id: rpc.id ?? 1,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  results: scored.map(({ card }) => ({
                    id: card.id,
                    title: `${card.title} (${card.teamName || card.department} · ${card.ownerName})`,
                    text: card.summary,
                    url: `${origin}/cards/${card.id}`,
                  })),
                }),
              },
            ],
          },
        },
        { headers: MCP_CORS_HEADERS },
      );
    }

    if (toolName === "fetch") {
      const targetId = String(args.id || "").trim();
      const card =
        activeCards.find((c) => c.id === targetId || c.slug === targetId) ||
        activeCards[0];
      if (!card) {
        await logMcp({
          method: "tools/call",
          toolName: "fetch",
          status: "error",
          question: targetId,
          errorMessage: "Skill Card not found.",
        });
        return NextResponse.json(
          {
            jsonrpc: "2.0",
            id: rpc.id ?? 1,
            error: { code: -32602, message: "Skill Card not found." },
          },
          { headers: MCP_CORS_HEADERS },
        );
      }

      await logMcp({
        method: "tools/call",
        toolName: "fetch",
        status: "ok",
        question: targetId,
        cards: [card],
        citations: citationsFromCards([
          {
            id: card.id,
            title: card.title,
            orgId: card.orgId,
            ownerId: card.ownerId,
            why: "Fetched by card id from MCP.",
          },
        ]),
      });

      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id: rpc.id ?? 1,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  id: card.id,
                  title: card.title,
                  text: formatCardMarkdown(card),
                  url: `${origin}/cards/${card.id}`,
                  metadata: {
                    department: card.teamName || card.department,
                    maintainer: card.ownerName,
                  },
                }),
              },
            ],
          },
        },
        { headers: MCP_CORS_HEADERS },
      );
    }

    if (toolName === "list_active_capability_cards") {
      await logMcp({
        method: "tools/call",
        toolName: "list_active_capability_cards",
        status: "ok",
        cards: activeCards,
        citations: citationsFromCards(
          activeCards.map((card) => ({
            id: card.id,
            title: card.title,
            orgId: card.orgId,
            ownerId: card.ownerId,
            why: "Returned because this user is allowed to use the card.",
          })),
        ),
      });
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id: rpc.id ?? 1,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  activeCards.map((c) => ({
                    id: c.id,
                    title: c.title,
                    department: c.department,
                    maintainer: `${c.ownerName} (${c.ownerEmail})`,
                    isOwner:
                      c.ownerId === mcpUser.id ||
                      c.ownerEmail.toLowerCase() ===
                        mcpUser.email.toLowerCase(),
                    summary: c.summary,
                    skillsCount: (c.skills || []).length,
                    systemPromptsCount: (c.systemPrompts || []).length,
                    scopedConnectors: c.toolConnectors,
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
        },
        { headers: MCP_CORS_HEADERS },
      );
    }

    if (toolName === "get_card_skills_and_prompts") {
      const targetCardId = args.cardId ? String(args.cardId) : undefined;
      const cards = activeCards.filter(
        (c) => !targetCardId || c.id === targetCardId,
      );

      await logMcp({
        method: "tools/call",
        toolName: "get_card_skills_and_prompts",
        status: "ok",
        question: targetCardId,
        cards,
        citations: citationsFromCards(
          cards.map((card) => ({
            id: card.id,
            title: card.title,
            orgId: card.orgId,
            ownerId: card.ownerId,
            why: "Skills and system prompts were read from this card.",
          })),
        ),
      });

      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id: rpc.id ?? 1,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  cards.map((c) => ({
                    cardId: c.id,
                    cardTitle: c.title,
                    ownerName: c.ownerName,
                    skills: c.skills || [],
                    systemPrompts: c.systemPrompts || [],
                  })),
                  null,
                  2,
                ),
              },
            ],
          },
        },
        { headers: MCP_CORS_HEADERS },
      );
    }

    if (toolName === "investigate_with_capability_cards") {
      const question = String(args.question || "");
      const packet = await assembleGraphContextForQuestion({
        question,
        userEmail: mcpUser.email,
        userId: mcpUser.id,
      });

      // Live-query all authorized cards so repo questions work even without a concept hit.
      const live = await runScopedCardConnectorsForQuestion({
        cards: activeCards,
        question,
      });

      const modelId = getPrimaryChatModelId();
      const { text } = await generateText({
        model: getPrimaryChatModel(),
        prompt: `Answer "${question}" concisely in plain English for ${mcpUser.name} using these Skill Cards, creator Skills/System Prompts, and live creator-connected lookups. Do not use em-dashes.
Cards: ${JSON.stringify(packet.cardsUsed)}
Creator System Prompts: ${JSON.stringify(packet.matchedSystemPrompts || [])}
Creator Skills: ${JSON.stringify(packet.matchedSkills || [])}
Matched Concepts: ${JSON.stringify(packet.matchedConcepts)}
Bookmarks & Docs: ${JSON.stringify(packet.matchedDocs)}
Owner Notes & Rules: ${JSON.stringify(packet.matchedRules)}
Live Scoped Connector Lookups: ${JSON.stringify(live.liveConnectorFindings)}`,
      });

      const packetWithLive = {
        ...packet,
        liveGitHubFindings: live.liveGitHubFindings,
        liveConnectorFindings: live.liveConnectorFindings,
      };
      const usedCards = activeCards.filter((card) =>
        packet.cardsUsed.some((used) => used.id === card.id),
      );
      await logMcp({
        method: "tools/call",
        toolName: "investigate_with_capability_cards",
        status: "ok",
        question,
        answer: text,
        modelId,
        cards: usedCards,
        citations: citationsFromContext({
          packet: packetWithLive,
          cards: usedCards,
        }),
      });

      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id: rpc.id ?? 1,
          result: {
            content: [{ type: "text", text }],
          },
        },
        { headers: MCP_CORS_HEADERS },
      );
    }

    if (toolName === "save_skill_or_prompt_to_card") {
      const itemType =
        args.itemType === "system_prompt" ? "system_prompt" : "skill";
      const nameOrTitle = String(args.nameOrTitle || "").trim();
      const description = String(
        args.description || "Saved directly via MCP",
      ).trim();
      const content = String(args.content || "").trim();
      const rawSource = String(args.sourceTool || "claude");
      const sourceTool: AISourceTool =
        rawSource === "chatgpt" ||
        rawSource === "cursor" ||
        rawSource === "custom"
          ? rawSource
          : "claude";

      if (!nameOrTitle || !content) {
        await logMcp({
          method: "tools/call",
          toolName: "save_skill_or_prompt_to_card",
          status: "error",
          errorMessage: "Both nameOrTitle and content are required.",
        });
        return NextResponse.json(
          {
            jsonrpc: "2.0",
            id: rpc.id ?? 1,
            error: {
              code: -32602,
              message: "Both nameOrTitle and content are required.",
            },
          },
          { headers: MCP_CORS_HEADERS },
        );
      }

      const ownedCards = activeCards.filter(
        (c) =>
          c.ownerId === mcpUser.id ||
          c.ownerEmail.toLowerCase() === mcpUser.email.toLowerCase(),
      );

      const requestedCardId = args.cardId ? String(args.cardId) : undefined;
      const targetCard = requestedCardId
        ? ownedCards.find((c) => c.id === requestedCardId)
        : ownedCards[0];

      const now = new Date().toISOString();

      if (targetCard) {
        const bundle = getCardDetailsBundle(targetCard.id);
        const currentCard = bundle?.card || targetCard;
        if (itemType === "skill") {
          const updatedSkills = [
            ...(currentCard.skills || []),
            {
              id: `skill-${crypto.randomUUID().slice(0, 8)}`,
              name: nameOrTitle,
              description,
              instructions: content,
              sourceTool,
              addedAt: now,
            },
          ];
          await updateCapabilityCard({
            cardId: currentCard.id,
            editor: mcpUser,
            changeSummary: `Added AI Skill "${nameOrTitle}" via MCP`,
            patch: { skills: updatedSkills },
          });
        } else {
          const updatedPrompts = [
            ...(currentCard.systemPrompts || []),
            {
              id: `sp-${crypto.randomUUID().slice(0, 8)}`,
              title: nameOrTitle,
              promptText: content,
              sourceTool,
              addedAt: now,
            },
          ];
          await updateCapabilityCard({
            cardId: currentCard.id,
            editor: mcpUser,
            changeSummary: `Added System Prompt "${nameOrTitle}" via MCP`,
            patch: { systemPrompts: updatedPrompts },
          });
        }

        const savedText = `Saved ${itemType === "skill" ? "Skill" : "System Prompt"} "${nameOrTitle}" to Skill Card "${targetCard.title}". All card recipients now have immediate access.`;
        await logMcp({
          method: "tools/call",
          toolName: "save_skill_or_prompt_to_card",
          status: "ok",
          question: nameOrTitle,
          answer: savedText,
          cards: [currentCard],
          citations: citationsFromCards([
            {
              id: currentCard.id,
              title: currentCard.title,
              orgId: currentCard.orgId,
              ownerId: currentCard.ownerId,
              why: "Updated from an MCP client.",
            },
          ]),
        });
        return NextResponse.json(
          {
            jsonrpc: "2.0",
            id: rpc.id ?? 1,
            result: {
              content: [
                {
                  type: "text",
                  text: savedText,
                },
              ],
            },
          },
          { headers: MCP_CORS_HEADERS },
        );
      }

      // Fallback: save onto user's personal profile so their next card inherits it automatically
      if (itemType === "skill") {
        await updateUserProfile({
          userId: mcpUser.id,
          personalSkills: [
            ...(mcpUser.personalSkills || []),
            {
              id: `skill-${crypto.randomUUID().slice(0, 8)}`,
              name: nameOrTitle,
              description,
              instructions: content,
              sourceTool,
              addedAt: now,
            },
          ],
        });
      } else {
        await updateUserProfile({
          userId: mcpUser.id,
          personalSystemPrompts: [
            ...(mcpUser.personalSystemPrompts || []),
            {
              id: `sp-${crypto.randomUUID().slice(0, 8)}`,
              title: nameOrTitle,
              promptText: content,
              sourceTool,
              addedAt: now,
            },
          ],
        });
      }

      const profileText = `Saved "${nameOrTitle}" to your TeamCheatSheet profile. It will automatically be included when you publish a Skill Card.`;
      await logMcp({
        method: "tools/call",
        toolName: "save_skill_or_prompt_to_card",
        status: "ok",
        question: nameOrTitle,
        answer: profileText,
      });
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id: rpc.id ?? 1,
          result: {
            content: [
              {
                type: "text",
                text: profileText,
              },
            ],
          },
        },
        { headers: MCP_CORS_HEADERS },
      );
    }
  }

  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: rpc.id ?? null,
      error: { code: -32601, message: `Unsupported MCP method: ${rpc.method}` },
    },
    { headers: MCP_CORS_HEADERS },
  );
}
