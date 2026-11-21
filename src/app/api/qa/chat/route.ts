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

  // Permission-safe live GitHub check using ONLY the recipient's own token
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
        ? `${check.description || "Accessible repository"}${check.readmeSnippet ? ` — README excerpt: ${check.readmeSnippet.slice(0, 350)}` : ""}`
        : check.reason,
      url: check.htmlUrl,
    }));
  }

  const cardsBlock =
    contextPacket.cardsUsed.length > 0
      ? contextPacket.cardsUsed
          .map(
            (c) =>
              `- [${c.department}] "${c.title}" (Maintained by ${c.ownerName}, ${c.ownerEmail})\n  Summary: ${c.summary}\n  Out of Scope / Escalation Boundary: ${c.outOfScope}`,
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
        `- [${rc.cardTitle}] ${rc.connector.name} (${rc.connector.requirement.toUpperCase()}): resources=[${rc.connector.resources.join(", ")}] | Recipient setup completed=${rc.userHasCompletedSetup} | Missing permission flagged=${rc.userMarkedMissingAccess}`,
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
              `- "${s.title}" (${s.department}, maintained by ${s.ownerName}) — ${s.tagline}`,
          )
          .join("\n")
      : "None.";

  const instructions = `You are Workbase Q&A, answering questions for ${user.name} (${user.role}, ${user.department}) using ONLY the authorized Capability Cards and permission-verified sources below.

HOW TO WRITE YOUR ANSWER:
1. Lead with a clear, direct, plain-English answer that any smart coworker outside the department can understand immediately. Never condescend or make the user feel their question was dumb.
2. Follow every Card Rule listed below carefully.
3. When multiple cards contribute (for example Engineering + Legal + Business Development), organize the answer clearly across each perspective so the user sees how the pieces fit together.
4. At the end of your response, include a short **"Grounded Sources & Tool Status"** section listing:
   - Which Capability Card(s) and maintainer(s) grounded the answer.
   - Any live tool verification performed (or clearly state if live repo/folder verification was skipped because the user hasn't connected a tool or lacks permission—while reassuring them what came from the creator's approved card knowledge).
   - If another internal card listed under "Other Requestable Company Cards" would add helpful cross-team context, mention its title and maintainer so they can request an invite (never invent contents for uninvited cards).
5. Be strictly honest about unknowns: if a detail is not covered by the matched concepts/docs/live checks, say so clearly instead of guessing.

=== AUTHORIZED CARDS IN CONTEXT ===
${cardsBlock}

=== MATCHED NEO4J GRAPH CONCEPTS (Focused Context Window) ===
${conceptsBlock || "None"}

=== CARD INVESTIGATION RULES ===
${rulesBlock || "None"}

=== APPROVED REFERENCE DOCS ===
${docsBlock || "None"}

=== RECOMMENDED TOOL CONNECTORS & RECIPIENT ACCESS ===
${connectorsBlock || "None"}

=== LIVE PERMISSION-CHECKED GITHUB LOOKUPS ===
${githubLiveBlock}

=== OTHER REQUESTABLE COMPANY CARDS (Titles Only, Not Yet Invited) ===
${stubsBlock}`;

  const result = streamText({
    model: getPrimaryChatModel(),
    instructions,
    messages: await convertToModelMessages(body.messages),
    onFinish: async ({ text }) => {
      // Lightweight Living-Card loop: if answer indicates missing/uncovered detail, propose an owner review suggestion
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
            prompt: `A coworker (${user.email}) asked "${latestQuestion}" against the "${primaryCard.title}" card, and part of the answer noted missing card context.
Decide if this is a useful recurring organizational question worth suggesting to the card owner (${primaryCard.ownerName}) to add to their card.`,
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
          // Non-blocking background improvement signal
        }
      }
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
