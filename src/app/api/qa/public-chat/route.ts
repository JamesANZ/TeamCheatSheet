/**
 * @title Public Card Q&A Chat API
 * @notice Lets outsiders ask questions against a published public Skill Card
 *         using card notes/docs only (no creator private connector live lookups).
 */
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  UIMessage,
} from "ai";
import { getPrimaryChatModel } from "@/lib/ai/models";
import {
  ensureGraphHydrated,
  isPublishedPublicCard,
  resolvePublicCardById,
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
  const card = await resolvePublicCardById(cardId);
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

  const instructions = `You are the public Q&A agent for the Skill Card "${card.title}" from TeamCheatSheet.
You are answering an outsider who was given a share link. They do not have workplace logins.

STYLE:
1. Lead with a concise, direct, plain-English answer. Never use em-dashes.
2. Answer only from the card context and guest attachments below.
3. If the answer is not in those sources, say what is missing and stay inside the card's out-of-scope boundary.
4. End with a short "Sources used" footer naming the card title and any document titles you relied on.

=== PUBLIC CARD CONTEXT ===
${cardContext}

=== LATEST QUESTION ===
${latestQuestion || "(new conversation)"}`;

  const result = streamText({
    model: getPrimaryChatModel(),
    instructions,
    messages: await convertToModelMessages(body.messages),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
