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
import {
  getFastStructuredModel,
  getPrimaryChatModel,
  getPrimaryChatModelId,
} from "@/lib/ai/models";
import { citationsFromContext } from "@/lib/audit/citations";
import { mapFinishReason, recordAuditEvent } from "@/lib/audit/record";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { runScopedCardConnectorsForQuestion } from "@/lib/connectors/card-live-runner";
import {
  assembleGraphContextForQuestion,
  createCardSuggestion,
  ensureGraphHydrated,
  getAuthorizedCardsForUser,
  getCardAccessForUser,
  isPublishedPublicCard,
  loadGraphState,
} from "@/lib/neo4j/graph-repository";
import { CapabilityCard } from "@/lib/types";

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

  const byId = new Map(authorized.map((c) => [c.id, c]));
  const state = loadGraphState();
  const out: CapabilityCard[] = [];

  for (const id of options.selectedIds) {
    const fromAuth = byId.get(id);
    if (fromAuth) {
      out.push(fromAuth);
      continue;
    }
    // Org-filter or hydration race can drop an owned card from the overview while
    // Ask still has it selected. Fall back to the raw card record when the
    // requester is the owner (or it is public).
    const access = getCardAccessForUser(id, options.userEmail, options.userId);
    if (access.card && (access.allowed || access.isOwner)) {
      out.push(access.card);
      continue;
    }
    const raw = state.cards.find((c) => c.id === id || c.slug === id);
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
      (b) =>
        `  - Bookmark [${b.toolKey || "link"}] ${b.label}: ${b.target}${b.note ? ` (${b.note})` : ""}`,
    )
    .join("\n");
  const connectors = (card.toolConnectors || [])
    .map(
      (c) =>
        `  - Connector ${c.name} (${c.toolKey}, ${c.requirement}): resources=[${(c.resources || []).join(", ")}] — ${c.whyNeeded}`,
    )
    .join("\n");
  const skills = (card.skills || [])
    .map(
      (s) =>
        `  - Skill "${s.name}": ${s.description}\n    Instructions: ${s.instructions.slice(0, 1200)}`,
    )
    .join("\n");
  const prompts = (card.systemPrompts || [])
    .map((p) => `  - System Prompt "${p.title}": ${p.promptText.slice(0, 800)}`)
    .join("\n");
  const rules = (card.rules || [])
    .map((r) => `  - Rule "${r.title}": ${r.instruction}`)
    .join("\n");
  const docs = (card.referenceDocs || [])
    .map((d) => `  - Doc "${d.title}": ${d.content.slice(0, 600)}`)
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
  ].join("\n");
}

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const body = (await req.json()) as {
    messages: UIMessage[];
    selectedCardIds?: string[];
    guestAttachments?: Array<{ title: string; content: string }>;
  };

  // Force hydrate so Ask on a cold serverless instance still sees the selected card
  // and the card creator's GitHub connection.
  await ensureGraphHydrated(true);

  const latestQuestion = extractLatestUserText(body.messages);
  const selectedIds = (body.selectedCardIds || []).filter(Boolean);
  const cardsForAsk = resolveCardsForAsk({
    userEmail: user.email,
    userId: user.id,
    selectedIds,
  });

  const contextPacket = await assembleGraphContextForQuestion({
    question: latestQuestion || "Overview of active capability cards",
    userEmail: user.email,
    userId: user.id,
    selectedCardIds:
      selectedIds.length > 0 ? selectedIds : cardsForAsk.map((c) => c.id),
  });

  // Prefer the explicitly resolved Ask cards for live lookups (handles org-filter races).
  const cardsToQueryLive =
    selectedIds.length > 0
      ? cardsForAsk
      : cardsForAsk.filter((c) =>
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

  // Always dump the full selected cards into the prompt — concept matching alone
  // is not enough when the answer lives in bookmarks, skills, or the linked repo.
  const cardsBlock =
    cardsToQueryLive.length > 0
      ? cardsToQueryLive.map(formatCardDump).join("\n\n")
      : contextPacket.cardsUsed.length > 0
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

  const guestAttachments = (body.guestAttachments || [])
    .filter((d) => d?.title && d?.content)
    .slice(0, 8)
    .map((d) => ({
      title: String(d.title).slice(0, 200),
      content: String(d.content).slice(0, 12000),
    }));

  const docsBlock = [
    ...contextPacket.matchedDocs.map(
      (d) => `- [${d.cardTitle}] ${d.title}: ${d.excerpt}`,
    ),
    ...guestAttachments.map(
      (d) => `- [Chat attachment] ${d.title}:\n${d.content.slice(0, 4000)}`,
    ),
  ].join("\n");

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

  const liveGitHubBlock =
    (contextPacket.liveGitHubFindings || []).length > 0
      ? (contextPacket.liveGitHubFindings || [])
          .map(
            (f) =>
              `- ${f.repo} [${f.status}]${f.url ? ` ${f.url}` : ""}: ${f.summary}`,
          )
          .join("\n")
      : "No live GitHub findings.";

  const stubsBlock =
    contextPacket.discoverableCardStubs.length > 0
      ? contextPacket.discoverableCardStubs
          .map(
            (s) =>
              `- "${s.title}" (${s.department}, maintained by ${s.ownerName}): ${s.tagline}`,
          )
          .join("\n")
      : "None.";

  const hasAnyCardContext =
    cardsToQueryLive.length > 0 || contextPacket.cardsUsed.length > 0;
  const hasLiveLookups =
    (contextPacket.liveConnectorFindings || []).length > 0 ||
    (contextPacket.liveGitHubFindings || []).length > 0;

  const instructions = `You are TeamCheatSheet Q&A, answering questions for ${user.name} (${user.role}, ${user.department}) using the authorized Skill Cards, creator-attached AI Skills & System Prompts, and live creator-connected sources below.

STYLE & REASONING RULES:
1. Lead with a concise, direct, plain-English answer. Never use em-dashes.
2. Follow every Card Rule / Owner Note AND honor any Creator System Prompts or relevant AI Skills attached to the card.
3. The AUTHORIZED CARDS IN CONTEXT section lists Skill Cards the user explicitly activated. Treat them as authorized sources even when concept matching is thin.
4. Combine live creator-connected tool findings AND the card creator's expert context:
   - Card recipients DO NOT need to set up connectors themselves: everything connected by the card creator runs automatically here.
   - When live GitHub findings include a README, file inventory, or description for a repo named in the card or question, answer from that content. That IS the Skill Card's provided repo.
   - When live lookup status is unavailable, quote the concrete blocker from the live findings instead of inventing a vague "live lookup unavailable" phrase.
   - When LIVE GITHUB FINDINGS has verified results, never claim you cannot see or access the repository.
   - When a fact is confirmed by card notes, skills, bookmarks, or live repo/Slack/Notion/Drive lookups, state it directly.
   - When the exact question is not answered verbatim, make a smart, grounded deduction from the card owner's domain rules, skills, and live repo content, clearly labeling what is verified vs. inferred.
5. End with a short **"Sources & Skills Used"** footer listing the Skill Card title + owner, any Skills/System Prompts applied, and live sources checked (repo names). ${
    hasAnyCardContext || hasLiveLookups
      ? 'You MUST NOT write "Sources & Skills Used: None" — at least one Skill Card and/or live lookup is in context above.'
      : 'Only write "Sources & Skills Used: None" when both AUTHORIZED CARDS and LIVE LOOKUPS above are empty.'
  }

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

=== LIVE GITHUB FINDINGS ===
${liveGitHubBlock}

=== LIVE CREATOR-CONNECTED LOOKUPS (GITHUB / SLACK / NOTION / DRIVE) ===
${liveFindingsBlock}

=== OTHER REQUESTABLE COMPANY CARDS (Titles Only) ===
${stubsBlock}`;

  const auditStarted = Date.now();
  const modelId = getPrimaryChatModelId();
  let audited = false;
  const writeAskAudit = async (input: {
    answer?: string;
    status: "ok" | "error";
    finishReason?: string;
    errorMessage?: string;
  }) => {
    if (audited) return;
    audited = true;
    await recordAuditEvent({
      kind: "ask",
      actor: user,
      authMode: "session",
      userAgent: req.headers.get("user-agent"),
      method: "POST",
      toolName: "qa.chat",
      question: latestQuestion,
      answer: input.answer,
      modelId,
      status: input.status,
      finishReason: mapFinishReason(input.finishReason),
      durationMs: Date.now() - auditStarted,
      errorMessage: input.errorMessage,
      cards: cardsToQueryLive.map((card) => ({
        id: card.id,
        title: card.title,
        orgId: card.orgId,
        ownerId: card.ownerId,
      })),
      citations: citationsFromContext({
        packet: contextPacket,
        cards: cardsToQueryLive.map((card) => ({
          id: card.id,
          title: card.title,
          orgId: card.orgId,
          ownerId: card.ownerId,
        })),
        attachmentTitles: guestAttachments.map((doc) => doc.title),
      }),
    });
  };

  const result = streamText({
    model: getPrimaryChatModel(),
    instructions,
    messages: await convertToModelMessages(body.messages),
    onError: async ({ error }) => {
      await writeAskAudit({
        status: "error",
        finishReason: "error",
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    },
    onFinish: async ({ text, finishReason }) => {
      await writeAskAudit({
        answer: text,
        status: "ok",
        finishReason,
      });
      if (
        latestQuestion.length > 20 &&
        (cardsToQueryLive.length > 0 || contextPacket.cardsUsed.length > 0) &&
        /not explicitly covered|not mentioned in the card|don't have exact details|reach out to|uncertain/i.test(
          text,
        )
      ) {
        try {
          const primaryCard =
            cardsToQueryLive[0] || contextPacket.cardsUsed[0] || null;
          if (!primaryCard) return;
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
Decide if this is a useful recurring question to suggest to the card owner (${"ownerName" in primaryCard ? primaryCard.ownerName : "owner"}). Do not use em-dashes.`,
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
