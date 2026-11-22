/**
 * @title Grounded Multi-Card Q&A Chat API
 * @notice Assembles a focused context window across active cards, checks recipient GitHub access, and streams answers.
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
import { checkRecipientRepoPermissions } from "@/lib/connectors/github";
import {
  assembleGraphContextForQuestion,
  createCardSuggestion,
} from "@/lib/neo4j/graph-repository";

export const maxDuration = 60;

/**
 * @notice Extracts the text content of the most recent user message.
 * @param messages UI chat history array.
 * @return Latest user message text, or empty string.
 */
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

/**
 * @notice Streams a grounded plain-English answer across selected authorized Capability Cards.
 * @param req Incoming POST request containing `messages` and optional `selectedCardIds`.
 * @return Streaming UIMessage response with source citations and background suggestion capture.
 */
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

  const githubConnectors = contextPacket.relevantConnectors.filter(
    (rc) => rc.connector.toolKey === "github",
  );
  if (githubConnectors.length > 0 && latestQuestion) {
    const repos = Array.from(
      new Set(githubConnectors.flatMap((rc) => rc.connector.resources)),
    ).slice(0, 3);
    const ghChecks = await checkRecipientRepoPermissions({
      repos,
      userToken: user.githubToken,
    });
    contextPacket.liveGitHubFindings = ghChecks.map((check) => ({
      repo: check.repo,
      status: check.accessible
        ? "verified"
        : user.githubToken
          ? "forbidden_or_not_found"
          : "no_token",
      summary: check.accessible
        ? `${check.description || "Accessible repository"}${check.readmeSnippet ? ` | README excerpt: ${check.readmeSnippet.slice(0, 350)}` : ""}`
        : check.reason,
      url: check.htmlUrl,
    }));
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
        `- [${rc.cardTitle}] ${rc.connector.name} (${rc.connector.requirement.toUpperCase()}): resources=[${rc.connector.resources.join(", ")}] | Setup done=${rc.userHasCompletedSetup} | Missing access=${rc.userMarkedMissingAccess}`,
    )
    .join("\n");

  const githubLiveBlock =
    contextPacket.liveGitHubFindings.length > 0
      ? contextPacket.liveGitHubFindings
          .map((g) => `- Repo ${g.repo} [${g.status}]: ${g.summary}`)
          .join("\n")
      : "No live GitHub checks triggered.";

  const stubsBlock =
    contextPacket.discoverableCardStubs.length > 0
      ? contextPacket.discoverableCardStubs
          .map(
            (s) =>
              `- "${s.title}" (${s.department}, maintained by ${s.ownerName}): ${s.tagline}`,
          )
          .join("\n")
      : "None.";

  const instructions = `You are TeamCheatSheet Q&A, answering questions for ${user.name} (${user.role}, ${user.department}) using ONLY the authorized Capability Cards and permission-verified sources below.

STYLE & REASONING RULES:
1. Lead with a concise, direct, plain-English answer. Never use em-dashes.
2. Follow every Card Rule / Owner Note listed below.
3. Combine live tool findings AND the card creator's expert context:
   - When a fact is directly confirmed by the card notes, bookmarks, or live repo/tool checks, state it directly.
   - When the exact question is not answered word-for-word, DO NOT just punt: make a smart, educated deduction grounded in the live access available + the card owner's architectural/domain mental model, and briefly label what is confirmed vs. inferred.
   - If the user has not connected a recommended connector yet (for example GitHub read access), tell them clearly that connecting it in Claude, ChatGPT, Copilot, or here will let AI inspect the bookmarked repos/folders directly.
4. End with a short **"Sources & Access Used"** footer listing the Skill Card owner, bookmarks/repos checked, and any connector access that would unlock deeper live inspection.

=== AUTHORIZED CARDS IN CONTEXT ===
${cardsBlock}

=== MATCHED TEAM CONCEPTS ===
${conceptsBlock || "None"}

=== CARD RULES ===
${rulesBlock || "None"}

=== APPROVED REFERENCE DOCS ===
${docsBlock || "None"}

=== RECOMMENDED TOOL CONNECTORS ===
${connectorsBlock || "None"}

=== LIVE PERMISSION-CHECKED GITHUB LOOKUPS ===
${githubLiveBlock}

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
