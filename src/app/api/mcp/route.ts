/**
 * @title External Work AI MCP Server & Setup Pack API
 * @notice Serves personal remote MCP JSON-RPC 2.0 calls (live creator-powered lookups + AI skill sync) for Claude, ChatGPT, Cursor, and Copilot.
 */
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { generateText } from "ai";
import { getPrimaryChatModel } from "@/lib/ai/models";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { runScopedCardConnectorsForQuestion } from "@/lib/connectors/card-live-runner";
import {
  assembleGraphContextForQuestion,
  ensureGraphHydrated,
  getAuthorizedCardsForUser,
  getCardDetailsBundle,
  getUserByMcpToken,
  updateCapabilityCard,
  updateUserProfile,
} from "@/lib/neo4j/graph-repository";
import { TOOL_CONNECTOR_CATALOG } from "@/lib/catalog/templates-and-tools";
import { AISourceTool } from "@/lib/types";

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

## Zero-Setup Creator-Powered Access
All connected repos, channels, docs, Skills, and System Prompts attached by each card creator are already active through your MCP link (${mcpEndpointUrl}).

## Cards, Skills, System Prompts & Notes
${cards
  .map(
    (
      card,
    ) => `### ${card.title} (${card.teamName || card.department}, Owner: ${card.ownerName})
Summary: ${card.summary}
${
  card.systemPrompts && card.systemPrompts.length > 0
    ? `\nSystem Prompts:\n${card.systemPrompts.map((sp) => `#### ${sp.title}\n${sp.promptText}`).join("\n\n")}\n`
    : ""
}${
      card.skills && card.skills.length > 0
        ? `\nSkills:\n${card.skills.map((sk) => `#### ${sk.name} (${sk.description})\n${sk.instructions}`).join("\n\n")}\n`
        : ""
    }${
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

export async function POST(req: Request) {
  await ensureGraphHydrated();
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
          version: "1.1.0",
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
              "List Skill Cards this user has access to, including creator-connected sources, Skills, and System Prompts.",
            inputSchema: {
              type: "object",
              properties: {},
            },
          },
          {
            name: "get_card_skills_and_prompts",
            description:
              "Fetch full SKILL.md instructions and System Prompts attached to authorized Skill Cards.",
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
            description:
              "Answer a workplace question using authorized Skill Cards, attached Skills/System Prompts, and live creator-connected tools (GitHub, Slack, Notion, Google Drive).",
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
              "Push a reusable AI Skill (SKILL.md style) or System Prompt directly from Claude, ChatGPT, or Cursor onto one of your owned Skill Cards (or personal profile).",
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
                  isOwner:
                    c.ownerId === mcpUser.id ||
                    c.ownerEmail.toLowerCase() === mcpUser.email.toLowerCase(),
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
      });
    }

    if (toolName === "get_card_skills_and_prompts") {
      const targetCardId = args.cardId ? String(args.cardId) : undefined;
      const cards = getAuthorizedCardsForUser(mcpUser.email, mcpUser.id).filter(
        (c) => !targetCardId || c.id === targetCardId,
      );

      return NextResponse.json({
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
      });
    }

    if (toolName === "investigate_with_capability_cards") {
      const question = String(args.question || "");
      const packet = await assembleGraphContextForQuestion({
        question,
        userEmail: mcpUser.email,
        userId: mcpUser.id,
      });

      const authorizedCards = getAuthorizedCardsForUser(
        mcpUser.email,
        mcpUser.id,
      );
      const usedIds = new Set(packet.cardsUsed.map((c) => c.id));
      const live = await runScopedCardConnectorsForQuestion({
        cards: authorizedCards.filter((c) => usedIds.has(c.id)),
        question,
      });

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

      return NextResponse.json({
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        result: {
          content: [{ type: "text", text }],
        },
      });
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
        return NextResponse.json({
          jsonrpc: "2.0",
          id: rpc.id ?? 1,
          error: {
            code: -32602,
            message: "Both nameOrTitle and content are required.",
          },
        });
      }

      const ownedCards = getAuthorizedCardsForUser(
        mcpUser.email,
        mcpUser.id,
      ).filter(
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

        return NextResponse.json({
          jsonrpc: "2.0",
          id: rpc.id ?? 1,
          result: {
            content: [
              {
                type: "text",
                text: `Saved ${itemType === "skill" ? "Skill" : "System Prompt"} "${nameOrTitle}" to Skill Card "${targetCard.title}". All card recipients now have immediate access.`,
              },
            ],
          },
        });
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

      return NextResponse.json({
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        result: {
          content: [
            {
              type: "text",
              text: `Saved "${nameOrTitle}" to your TeamCheatSheet profile. It will automatically be included when you publish a Skill Card.`,
            },
          ],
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
