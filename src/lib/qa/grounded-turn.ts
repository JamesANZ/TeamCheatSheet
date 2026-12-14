/**
 * @title Grounded Q&A turn
 * @notice Assembles the same card context teammates get in Ask, then either streams or returns one answer.
 */
import {
  convertToModelMessages,
  generateText,
  stepCountIs,
  type Tool,
  type UIMessage,
} from "ai";
import { getPrimaryChatModel } from "@/lib/ai/models";
import {
  citationsFromContext,
  type AuditCitationDraft,
} from "@/lib/audit/citations";
import { runScopedCardConnectorsForQuestion } from "@/lib/connectors/card-live-runner";
import {
  assembleGraphContextForQuestion,
  ensureGraphHydrated,
  getAuthorizedCardsForUser,
  getCardAccessForUser,
  isPublishedPublicCard,
  loadGraphState,
} from "@/lib/neo4j/graph-repository";
import type {
  CapabilityCard,
  GraphContextPacket,
  WorkUser,
} from "@/lib/types";
import { prepareMcpChat, type McpToolCallRecord } from "@/lib/cards/mcp-chat";
import { summarizeMcpForContext } from "@/lib/cards/mcp-config";
import { answerDeclines } from "@/lib/cards/self-test";
import { buildGroundedInstructions } from "@/lib/qa/grounded-instructions";

export interface GroundedSource {
  label: string;
  why: string;
  kind: string;
}

export interface PreparedGroundedTurn {
  instructions: string;
  modelMessages: Awaited<ReturnType<typeof convertToModelMessages>>;
  latestQuestion: string;
  contextPacket: GraphContextPacket;
  cardsToQueryLive: CapabilityCard[];
  guestAttachments: Array<{ title: string; content: string }>;
  sources: GroundedSource[];
  mcpTools: Record<string, Tool>;
  mcpCalls: McpToolCallRecord[];
}

function extractLatestUserText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role !== "user") continue;
    const text = (message.parts || [])
      .filter((part): part is { type: "text"; text: string } => part.type === "text")
      .map((part) => part.text)
      .join(" ")
      .trim();
    if (text) return text;
  }
  return "";
}

function resolveCardsForAsk(options: {
  userEmail: string;
  userId: string;
  selectedIds: string[];
}): CapabilityCard[] {
  const authorized = getAuthorizedCardsForUser(
    options.userEmail,
    options.userId,
  );
  if (options.selectedIds.length === 0) return authorized;

  const byId = new Map(authorized.map((card) => [card.id, card]));
  const state = loadGraphState();
  const out: CapabilityCard[] = [];

  for (const id of options.selectedIds) {
    const fromAuth = byId.get(id);
    if (fromAuth) {
      out.push(fromAuth);
      continue;
    }
    const access = getCardAccessForUser(id, options.userEmail, options.userId);
    if (access.card && (access.allowed || access.isOwner)) {
      out.push(access.card);
      continue;
    }
    const raw = state.cards.find((card) => card.id === id || card.slug === id);
    if (!raw) continue;
    const isOwner =
      raw.ownerId === options.userId ||
      raw.ownerEmail.toLowerCase() === options.userEmail.toLowerCase();
    if (isOwner || isPublishedPublicCard(raw)) out.push(raw);
  }
  return out;
}

function formatCardDump(card: CapabilityCard): string {
  const bookmarks = (card.bookmarks || [])
    .map(
      (bookmark) =>
        `  - Bookmark [${bookmark.toolKey || "link"}] ${bookmark.label}: ${bookmark.target}${bookmark.note ? ` (${bookmark.note})` : ""}`,
    )
    .join("\n");
  const connectors = (card.toolConnectors || [])
    .map(
      (connector) =>
        `  - Connector ${connector.name} (${connector.toolKey}, ${connector.requirement}): resources=[${(connector.resources || []).join(", ")}] — ${connector.whyNeeded}`,
    )
    .join("\n");
  const skills = (card.skills || [])
    .map(
      (skill) =>
        `  - Skill "${skill.name}": ${skill.description}\n    Instructions: ${skill.instructions.slice(0, 1200)}`,
    )
    .join("\n");
  const prompts = (card.systemPrompts || [])
    .map(
      (prompt) =>
        `  - System Prompt "${prompt.title}": ${prompt.promptText.slice(0, 800)}`,
    )
    .join("\n");
  const rules = (card.rules || [])
    .map((rule) => `  - Rule "${rule.title}": ${rule.instruction}`)
    .join("\n");
  const docs = (card.referenceDocs || [])
    .map((doc) => `  - Doc "${doc.title}": ${doc.content.slice(0, 600)}`)
    .join("\n");

  return [
    `- [${card.teamName || card.department}] "${card.title}" (id=${card.id}, Maintained by ${card.ownerName}, ${card.ownerEmail})`,
    `  Tagline: ${card.tagline || "(none)"}`,
    `  Summary: ${card.summary || "(none)"}`,
    `  Out of Scope: ${card.outOfScope || "(none)"}`,
    bookmarks ? `  Bookmarks:\n${bookmarks}` : "  Bookmarks: (none)",
    connectors
      ? `  Tool Connectors:\n${connectors}`
      : "  Tool Connectors: (none)",
    skills ? `  Attached Skills:\n${skills}` : "  Attached Skills: (none)",
    prompts ? `  System Prompts:\n${prompts}` : "  System Prompts: (none)",
    rules ? `  Rules:\n${rules}` : "  Rules: (none)",
    docs ? `  Reference Docs:\n${docs}` : "  Reference Docs: (none)",
    summarizeMcpForContext(card.mcpServers)
      ? `  MCP servers:\n${summarizeMcpForContext(card.mcpServers)}`
      : "  MCP servers: (none)",
  ].join("\n");
}

function sourcesFromCitations(citations: AuditCitationDraft[]): GroundedSource[] {
  return citations.slice(0, 12).map((citation) => ({
    label: citation.label,
    why: citation.why,
    kind: citation.kind,
  }));
}

export async function prepareGroundedTurn(input: {
  user: WorkUser;
  messages: UIMessage[];
  selectedCardIds?: string[];
  guestAttachments?: Array<{ title: string; content: string }>;
}): Promise<PreparedGroundedTurn> {
  await ensureGraphHydrated(true);

  const latestQuestion = extractLatestUserText(input.messages);
  const selectedIds = (input.selectedCardIds || []).filter(Boolean);
  const cardsForAsk = resolveCardsForAsk({
    userEmail: input.user.email,
    userId: input.user.id,
    selectedIds,
  });

  const contextPacket = await assembleGraphContextForQuestion({
    question: latestQuestion || "Overview of active capability cards",
    userEmail: input.user.email,
    userId: input.user.id,
    selectedCardIds:
      selectedIds.length > 0 ? selectedIds : cardsForAsk.map((card) => card.id),
  });

  const cardsToQueryLive =
    selectedIds.length > 0
      ? cardsForAsk
      : cardsForAsk.filter((card) =>
          contextPacket.cardsUsed.some((used) => used.id === card.id),
        );

  if (cardsToQueryLive.length > 0 && latestQuestion) {
    const live = await runScopedCardConnectorsForQuestion({
      cards: cardsToQueryLive,
      question: latestQuestion,
    });
    contextPacket.liveGitHubFindings = live.liveGitHubFindings;
    contextPacket.liveConnectorFindings = live.liveConnectorFindings;
  }

  const cardsBlock =
    cardsToQueryLive.length > 0
      ? cardsToQueryLive.map(formatCardDump).join("\n\n")
      : contextPacket.cardsUsed.length > 0
        ? contextPacket.cardsUsed
            .map(
              (card) =>
                `- [${card.department}] "${card.title}" (Maintained by ${card.ownerName}, ${card.ownerEmail})\n  Summary: ${card.summary}\n  Out of Scope: ${card.outOfScope}`,
            )
            .join("\n")
        : "No authorized Capability Cards matched or active.";

  const systemPromptsBlock =
    (contextPacket.matchedSystemPrompts || []).length > 0
      ? (contextPacket.matchedSystemPrompts || [])
          .map(
            (prompt) =>
              `--- [${prompt.cardTitle} | ${prompt.sourceTool}] ${prompt.title} ---\n${prompt.promptText}`,
          )
          .join("\n\n")
      : "None";

  const skillsBlock =
    (contextPacket.matchedSkills || []).length > 0
      ? (contextPacket.matchedSkills || [])
          .map(
            (skill) =>
              `### Skill: ${skill.name} (${skill.cardTitle}, source: ${skill.sourceTool})\nWhen to use: ${skill.description}\nInstructions:\n${skill.instructions}`,
          )
          .join("\n\n")
      : "None";

  const conceptsBlock = contextPacket.matchedConcepts
    .map(
      (concept) =>
        `- [${concept.cardTitle} | ${concept.hop === 0 ? "Direct Match" : `Connected via ${concept.viaConcept}`}] ${concept.name}:\n  Summary: ${concept.summary}\n  Details: ${concept.details}`,
    )
    .join("\n\n");

  const rulesBlock = contextPacket.matchedRules
    .map(
      (rule) =>
        `- [${rule.cardTitle}] ${rule.title}: ${rule.instruction}${rule.authoritySource ? ` (Source: ${rule.authoritySource})` : ""}`,
    )
    .join("\n");

  const guestAttachments = (input.guestAttachments || [])
    .filter((doc) => doc?.title && doc?.content)
    .slice(0, 8)
    .map((doc) => ({
      title: String(doc.title).slice(0, 200),
      content: String(doc.content).slice(0, 12000),
    }));

  const docsBlock = [
    ...contextPacket.matchedDocs.map(
      (doc) => `- [${doc.cardTitle}] ${doc.title}: ${doc.excerpt}`,
    ),
    ...guestAttachments.map(
      (doc) => `- [Chat attachment] ${doc.title}:\n${doc.content.slice(0, 4000)}`,
    ),
  ].join("\n");

  const connectorsBlock = contextPacket.relevantConnectors
    .map(
      (item) =>
        `- [${item.cardTitle}] ${item.connector.name} (${item.connector.requirement.toUpperCase()}): resources=[${item.connector.resources.join(", ")}] | Connected by card creator=${item.userHasCompletedSetup}`,
    )
    .join("\n");

  const liveFindingsBlock =
    (contextPacket.liveConnectorFindings || []).length > 0
      ? (contextPacket.liveConnectorFindings || [])
          .map(
            (finding) =>
              `- [${finding.cardTitle} | ${finding.toolKey}] ${finding.target} [${finding.status}]: ${finding.summary}`,
          )
          .join("\n")
      : "No live tool lookups needed or triggered.";

  const liveGitHubBlock =
    (contextPacket.liveGitHubFindings || []).length > 0
      ? (contextPacket.liveGitHubFindings || [])
          .map(
            (finding) =>
              `- ${finding.repo} [${finding.status}]${finding.url ? ` ${finding.url}` : ""}: ${finding.summary}`,
          )
          .join("\n")
      : "No live GitHub findings.";

  const stubsBlock =
    contextPacket.discoverableCardStubs.length > 0
      ? contextPacket.discoverableCardStubs
          .map(
            (stub) =>
              `- "${stub.title}" (${stub.department}, maintained by ${stub.ownerName}): ${stub.tagline}`,
          )
          .join("\n")
      : "None.";

  const hasAnyCardContext =
    cardsToQueryLive.length > 0 || contextPacket.cardsUsed.length > 0;
  const hasLiveLookups =
    (contextPacket.liveConnectorFindings || []).length > 0 ||
    (contextPacket.liveGitHubFindings || []).length > 0;

  const instructions = buildGroundedInstructions({
    userName: input.user.name,
    userRole: input.user.role,
    userDepartment: input.user.department,
    cardsBlock,
    systemPromptsBlock,
    skillsBlock,
    conceptsBlock,
    rulesBlock,
    docsBlock,
    connectorsBlock,
    liveGitHubBlock,
    liveFindingsBlock,
    stubsBlock,
    hasAnyCardContext,
    hasLiveLookups,
  });

  const sources = sourcesFromCitations(
    citationsFromContext({
      packet: contextPacket,
      cards: cardsToQueryLive.map((card) => ({
        id: card.id,
        title: card.title,
        orgId: card.orgId,
        ownerId: card.ownerId,
      })),
      attachmentTitles: guestAttachments.map((doc) => doc.title),
    }),
  );

  const mcp = await prepareMcpChat(cardsToQueryLive);

  return {
    instructions: `${instructions}${mcp.prompt}`,
    modelMessages: await convertToModelMessages(input.messages),
    latestQuestion,
    contextPacket,
    cardsToQueryLive,
    guestAttachments,
    sources,
    mcpTools: mcp.tools,
    mcpCalls: mcp.calls,
  };
}

export function questionMessage(question: string): UIMessage {
  return {
    id: "grounded-question",
    role: "user",
    parts: [{ type: "text", text: question }],
  };
}

/**
 * @notice One non-streaming answer from the same grounded instructions Ask uses.
 */
export async function answerGroundedQuestion(input: {
  user: WorkUser;
  question: string;
  cardId: string;
}): Promise<{ answer: string; sources: GroundedSource[]; declined: boolean }> {
  const prepared = await prepareGroundedTurn({
    user: input.user,
    messages: [questionMessage(input.question)],
    selectedCardIds: [input.cardId],
  });
  try {
    const hasMcpTools = Object.keys(prepared.mcpTools).length > 0;
    const { text } = await generateText({
      model: getPrimaryChatModel(),
      instructions: prepared.instructions,
      messages: prepared.modelMessages,
      ...(hasMcpTools
        ? { tools: prepared.mcpTools, stopWhen: stepCountIs(5) }
        : {}),
    });
    const answer = text.trim();
    return {
      answer,
      sources: prepared.sources,
      declined: answerDeclines(answer),
    };
  } catch (error) {
    if (error && typeof error === "object") {
      Object.assign(error, { groundedSources: prepared.sources });
    }
    throw error;
  }
}
