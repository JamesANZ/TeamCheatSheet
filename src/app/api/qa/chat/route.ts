/**
 * @title Grounded Multi-Card Q&A Chat API
 * @notice Assembles card context, creator-attached AI Skills & System Prompts, and live creator-scoped tool lookups to stream answers.
 */
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  generateText,
  Output,
  streamText,
  toUIMessageStream,
  UIMessage,
} from "ai";
import { z } from "zod";
import { getFastStructuredModel, getPrimaryChatModel } from "@/lib/ai/models";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { runScopedCardConnectorsForQuestion } from "@/lib/connectors/card-live-runner";
import {
  assembleGraphContextForQuestion,
  createCardSuggestion,
  getAuthorizedCardsForUser,
} from "@/lib/neo4j/graph-repository";

export const maxDuration = 60;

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

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const body = (await req.json()) as {
    messages: UIMessage[];
    selectedCardIds?: string[];
  };

  const latestQuestion = extractLatestUserText(body.messages);
  const contextPacket = await assembleGraphContextForQuestion({
    question: latestQuestion || "Overview of active capability cards",
    userEmail: user.email,
    userId: user.id,
    selectedCardIds: body.selectedCardIds,
  });

  const authorizedCards = getAuthorizedCardsForUser(user.email, user.id);
  // Always live-query the cards the user selected in Ask — not only cards that
  // happened to match a concept embedding. Otherwise "what's in the website repo?"
  // returns Sources: None even when the active card lists that repo.
  const selectedIds = (body.selectedCardIds || []).filter(Boolean);
  const cardsToQueryLive =
    selectedIds.length > 0
      ? authorizedCards.filter((c) => selectedIds.includes(c.id))
      : authorizedCards.filter((c) =>
          contextPacket.cardsUsed.some((u) => u.id === c.id),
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
    contextPacket.cardsUsed.length > 0
      ? contextPacket.cardsUsed
          .map(
            (c) =>
              `- [${c.department}] "${c.title}" (Maintained by ${c.ownerName}, ${c.ownerEmail})\n  Summary: ${c.summary}\n  Out of Scope: ${c.outOfScope}`,
          )
          .join("\n")
      : "No authorized Capability Cards matched or active.";

  const systemPromptsBlock =
    (contextPacket.matchedSystemPrompts || []).length > 0
      ? (contextPacket.matchedSystemPrompts || [])
          .map(
            (sp) =>
              `--- [${sp.cardTitle} | ${sp.sourceTool}] ${sp.title} ---\n${sp.promptText}`,
          )
          .join("\n\n")
      : "None";

  const skillsBlock =
    (contextPacket.matchedSkills || []).length > 0
      ? (contextPacket.matchedSkills || [])
          .map(
            (sk) =>
              `### Skill: ${sk.name} (${sk.cardTitle}, source: ${sk.sourceTool})\nWhen to use: ${sk.description}\nInstructions:\n${sk.instructions}`,
          )
          .join("\n\n")
      : "None";

  const conceptsBlock = contextPacket.matchedConcepts
    .map(
      (c) =>
        `- [${c.cardTitle} | ${c.hop === 0 ? "Direct Match" : `Connected via ${c.viaConcept}`}] ${c.name}:\n  Summary: ${c.summary}\n  Details: ${c.details}`,
    )
    .join("\n\n");

  const rulesBlock = contextPacket.matchedRules
    .map(
      (r) =>
        `- [${r.cardTitle}] ${r.title}: ${r.instruction}${r.authoritySource ? ` (Source: ${r.authoritySource})` : ""}`,
    )
    .join("\n");

  const docsBlock = contextPacket.matchedDocs
    .map((d) => `- [${d.cardTitle}] ${d.title}: ${d.excerpt}`)
    .join("\n");

  const connectorsBlock = contextPacket.relevantConnectors
    .map(
      (rc) =>
        `- [${rc.cardTitle}] ${rc.connector.name} (${rc.connector.requirement.toUpperCase()}): resources=[${rc.connector.resources.join(", ")}] | Connected by card creator=${rc.userHasCompletedSetup}`,
    )
    .join("\n");

  const liveFindingsBlock =
    (contextPacket.liveConnectorFindings || []).length > 0
      ? (contextPacket.liveConnectorFindings || [])
          .map(
            (f) =>
              `- [${f.cardTitle} | ${f.toolKey}] ${f.target} [${f.status}]: ${f.summary}`,
          )
          .join("\n")
      : "No live tool lookups needed or triggered.";

  const stubsBlock =
    contextPacket.discoverableCardStubs.length > 0
      ? contextPacket.discoverableCardStubs
          .map(
            (s) =>
              `- "${s.title}" (${s.department}, maintained by ${s.ownerName}): ${s.tagline}`,
          )
          .join("\n")
      : "None.";

  const instructions = `You are TeamCheatSheet Q&A, answering questions for ${user.name} (${user.role}, ${user.department}) using the authorized Skill Cards, creator-attached AI Skills & System Prompts, and live creator-connected sources below.

STYLE & REASONING RULES:
1. Lead with a concise, direct, plain-English answer. Never use em-dashes.
2. Follow every Card Rule / Owner Note AND honor any Creator System Prompts or relevant AI Skills attached to the card.
3. Combine live creator-connected tool findings AND the card creator's expert context:
   - Card recipients DO NOT need to set up connectors themselves: everything connected by the card creator runs automatically here.
   - When live GitHub findings include file inventories (for example Solidity .sol counts or paths), treat those as verified and answer with the concrete numbers/paths.
   - When a live lookup status is unavailable, quote the concrete blocker from the live findings (for example OAuth App org restrictions) instead of inventing a vague "live lookup unavailable" phrase.
   - When the LIVE CREATOR-CONNECTED LOOKUPS section has verified GitHub findings for a repo the user asked about, answer from that inventory. Do not claim you lack access.
   - When a fact is confirmed by card notes, skills, bookmarks, or live repo/Slack/Notion/Drive lookups, state it directly.
   - When the exact question is not answered verbatim, make a smart, grounded deduction from the card owner's domain rules and skills, clearly labeling what is verified vs. inferred.
4. End with a short **"Sources & Skills Used"** footer listing the Skill Card owner, any Skills/System Prompts applied, and live sources checked. Never write "Sources & Skills Used: None" when AUTHORIZED CARDS or LIVE LOOKUPS above are non-empty.

=== AUTHORIZED CARDS IN CONTEXT ===
${cardsBlock}

=== CREATOR SYSTEM PROMPTS ===
${systemPromptsBlock}

=== CREATOR AI SKILLS (SKILL.MD) ===
${skillsBlock}

=== MATCHED TEAM CONCEPTS ===
${conceptsBlock || "None"}

=== CARD RULES ===
${rulesBlock || "None"}

=== APPROVED REFERENCE DOCS & BOOKMARKS ===
${docsBlock || "None"}

=== SCOPED CARD CONNECTORS ===
${connectorsBlock || "None"}

=== LIVE CREATOR-CONNECTED LOOKUPS (GITHUB / SLACK / NOTION / DRIVE) ===
${liveFindingsBlock}

=== OTHER REQUESTABLE COMPANY CARDS (Titles Only) ===
${stubsBlock}`;

  const result = streamText({
    model: getPrimaryChatModel(),
    instructions,
    messages: await convertToModelMessages(body.messages),
    onFinish: async ({ text }) => {
      if (
        latestQuestion.length > 20 &&
        contextPacket.cardsUsed.length > 0 &&
        /not explicitly covered|not mentioned in the card|don't have exact details|reach out to|uncertain/i.test(
          text,
        )
      ) {
        try {
          const primaryCard = contextPacket.cardsUsed[0];
          const { output } = await generateText({
            model: getFastStructuredModel(),
            output: Output.object({
              schema: z.object({
                shouldSuggest: z.boolean(),
                title: z.string(),
                reason: z.string(),
                questionToInclude: z.string(),
                whyItMatters: z.string(),
              }),
            }),
            prompt: `A coworker (${user.email}) asked "${latestQuestion}" against "${primaryCard.title}", and part of the answer noted missing card context.
Decide if this is a useful recurring question to suggest to the card owner (${primaryCard.ownerName}). Do not use em-dashes.`,
          });

          if (output.shouldSuggest) {
            createCardSuggestion({
              cardId: primaryCard.id,
              title: output.title,
              reason: output.reason,
              sourceQuestion: latestQuestion,
              suggestedByEmail: user.email,
              suggestedQuestion: {
                question: output.questionToInclude,
                whyItMatters: output.whyItMatters,
                investigationHint:
                  "Add approved explanation from card maintainer.",
                conceptNames: [],
              },
            });
          }
        } catch {
          // Non-blocking improvement signal
        }
      }
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
