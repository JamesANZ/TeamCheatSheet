/**
 * @title Public Card Q&A Chat API
 * @notice Lets outsiders ask questions against a published public Skill Card
 *         using card notes/docs only (no creator private connector live lookups).
 */
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  toUIMessageStream,
  UIMessage,
} from "ai";
import { getPrimaryChatModel, getPrimaryChatModelId } from "@/lib/ai/models";
import type { AuditCitationDraft } from "@/lib/audit/citations";
import { mapFinishReason, recordAuditEvent } from "@/lib/audit/record";
import { prepareMcpChat } from "@/lib/cards/mcp-chat";
import { summarizeMcpForContext } from "@/lib/cards/mcp-config";
import {
  ensureGraphHydrated,
  isPublishedPublicCard,
  resolvePublishedCardRecord,
} from "@/lib/neo4j/graph-repository";
import { CapabilityCard } from "@/lib/types";

export const maxDuration = 60;

type GuestAttachment = {
  title: string;
  content: string;
};

function extractLatestUserText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "user") {
      const text = (m.parts || [])
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join(" ")
        .trim();
      if (text) return text;
    }
  }
  return "";
}

function formatPublicCardContext(
  card: CapabilityCard,
  guestDocs: GuestAttachment[],
): string {
  const docs = [
    ...(card.referenceDocs || []).map(
      (d) => `### Card Doc: ${d.title}\n${d.content.slice(0, 8000)}`,
    ),
    ...guestDocs.map(
      (d) => `### Guest Attachment: ${d.title}\n${d.content.slice(0, 8000)}`,
    ),
  ].join("\n\n");

  const rules = (card.rules || [])
    .map((r) => `- ${r.title}: ${r.instruction}`)
    .join("\n");
  const concepts = (card.concepts || [])
    .map((c) => `- ${c.name}: ${c.summary}\n  ${c.details.slice(0, 600)}`)
    .join("\n");
  const skills = (card.skills || [])
    .map(
      (s) =>
        `- Skill "${s.name}": ${s.description}\n  ${s.instructions.slice(0, 1200)}`,
    )
    .join("\n");
  const prompts = (card.systemPrompts || [])
    .map((p) => `- "${p.title}": ${p.promptText.slice(0, 800)}`)
    .join("\n");
  const bookmarks = (card.bookmarks || [])
    .map((b) => `- ${b.label}: ${b.target}${b.note ? ` (${b.note})` : ""}`)
    .join("\n");

  return [
    `Card: "${card.title}" (${card.teamName || card.department})`,
    `Maintained by: ${card.ownerName}`,
    `Summary: ${card.summary || "(none)"}`,
    `Out of scope: ${card.outOfScope || "(none)"}`,
    rules ? `Rules:\n${rules}` : "Rules: (none)",
    concepts ? `Concepts:\n${concepts}` : "Concepts: (none)",
    skills ? `Skills:\n${skills}` : "Skills: (none)",
    prompts ? `System prompts:\n${prompts}` : "System prompts: (none)",
    bookmarks ? `Bookmarks:\n${bookmarks}` : "Bookmarks: (none)",
    docs ? `Documents:\n${docs}` : "Documents: (none)",
    summarizeMcpForContext(card.mcpServers)
      ? `MCP servers:\n${summarizeMcpForContext(card.mcpServers)}`
      : "MCP servers: (none)",
  ].join("\n\n");
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    messages: UIMessage[];
    cardId?: string;
    guestAttachments?: GuestAttachment[];
  };

  const cardId = (body.cardId || "").trim();
  if (!cardId) {
    return new Response("cardId is required", { status: 400 });
  }

  await ensureGraphHydrated(true);
  const card = await resolvePublishedCardRecord(cardId);
  if (!card || !isPublishedPublicCard(card)) {
    return new Response("This card is not available for public Q&A.", {
      status: 404,
    });
  }

  const guestAttachments = (body.guestAttachments || [])
    .filter((d) => d?.title && d?.content)
    .slice(0, 8)
    .map((d) => ({
      title: String(d.title).slice(0, 200),
      content: String(d.content).slice(0, 12000),
    }));

  const latestQuestion = extractLatestUserText(body.messages);
  const cardContext = formatPublicCardContext(card, guestAttachments);
  const mcp = await prepareMcpChat([card]);

  const instructions = `You are the public Q&A agent for the Skill Card "${card.title}" from TeamCheatSheet.
You are answering an outsider who was given a share link. They do not have workplace logins.

STYLE:
1. Lead with a concise, direct, plain-English answer. Never use em-dashes.
2. Answer from the card context, guest attachments, and any MCP tool results.
3. When an MCP tool can answer, call it. The owner already saved the environment, so do not ask the visitor for keys or say that live lookup is outside your scope.
4. If the answer is not in those sources and no tool can fetch it, say what is missing and stay inside the card's out-of-scope boundary.
5. End with a short "Sources used" footer naming the card title, any document titles, and any MCP server you called.

=== PUBLIC CARD CONTEXT ===
${cardContext}

=== LATEST QUESTION ===
${latestQuestion || "(new conversation)"}
${mcp.prompt}`;

  const auditStarted = Date.now();
  const modelId = getPrimaryChatModelId();
  let audited = false;
  const writePublicAudit = async (input: {
    answer?: string;
    status: "ok" | "error";
    finishReason?: string;
    errorMessage?: string;
  }) => {
    if (audited) return;
    audited = true;
    await recordAuditEvent({
      kind: "public_ask",
      actor: null,
      authMode: "anonymous",
      userAgent: req.headers.get("user-agent"),
      method: "POST",
      toolName: "qa.public-chat",
      question: latestQuestion,
      answer: input.answer,
      modelId,
      status: input.status,
      finishReason: mapFinishReason(input.finishReason),
      durationMs: Date.now() - auditStarted,
      errorMessage: input.errorMessage,
      cards: [
        {
          id: card.id,
          title: card.title,
          orgId: card.orgId,
          ownerId: card.ownerId,
        },
      ],
      citations: [
        {
          kind: "card",
          cardId: card.id,
          label: card.title,
          why: "Public question was answered from this published Skill Card. Configured MCP servers were available to the chat.",
        },
        ...(card.rules || []).map((rule): AuditCitationDraft => ({
          kind: "rule",
          cardId: card.id,
          label: rule.title,
          summary: rule.instruction,
          why: rule.authoritySource
            ? `Owner rule on this card. Authority: ${rule.authoritySource}.`
            : "Owner rule on this card.",
        })),
        ...(card.referenceDocs || []).map((doc): AuditCitationDraft => ({
          kind: "doc",
          cardId: card.id,
          label: doc.title,
          summary: doc.content.slice(0, 2000),
          why: "Reference note published on this Skill Card.",
        })),
        ...mcp.calls.map(
          (call): AuditCitationDraft => ({
            kind: "mcp",
            cardId: card.id,
            label: `${call.serverName}: ${call.toolName}`,
            summary: call.summary,
            why: call.ok
              ? "Live MCP tool called with the environment saved on this Skill Card."
              : "Live MCP tool failed.",
          }),
        ),
      ],
    });
  };

  const hasMcpTools = Object.keys(mcp.tools).length > 0;
  const result = streamText({
    model: getPrimaryChatModel(),
    instructions,
    messages: await convertToModelMessages(body.messages),
    ...(hasMcpTools ? { tools: mcp.tools, stopWhen: stepCountIs(5) } : {}),
    onError: async ({ error }) => {
      await writePublicAudit({
        status: "error",
        finishReason: "error",
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    },
    onFinish: async ({ text, finishReason }) => {
      await writePublicAudit({
        answer: text,
        status: "ok",
        finishReason,
      });
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
