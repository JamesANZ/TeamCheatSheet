/**
 * @title Grounded Multi-Card Q&A Chat API
 * @notice Streams teammate Ask through the shared grounded Q&A turn.
 */
import {
  createUIMessageStreamResponse,
  generateText,
  Output,
  stepCountIs,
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
import { createCardSuggestion } from "@/lib/neo4j/graph-repository";
import { prepareGroundedTurn } from "@/lib/qa/grounded-turn";

export const maxDuration = 60;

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

  const prepared = await prepareGroundedTurn({
    user,
    messages: body.messages,
    selectedCardIds: body.selectedCardIds,
    guestAttachments: body.guestAttachments,
  });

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
      question: prepared.latestQuestion,
      answer: input.answer,
      modelId,
      status: input.status,
      finishReason: mapFinishReason(input.finishReason),
      durationMs: Date.now() - auditStarted,
      errorMessage: input.errorMessage,
      cards: prepared.cardsToQueryLive.map((card) => ({
        id: card.id,
        title: card.title,
        orgId: card.orgId,
        ownerId: card.ownerId,
      })),
      citations: [
        ...citationsFromContext({
          packet: prepared.contextPacket,
          cards: prepared.cardsToQueryLive.map((card) => ({
            id: card.id,
            title: card.title,
            orgId: card.orgId,
            ownerId: card.ownerId,
          })),
          attachmentTitles: prepared.guestAttachments.map((doc) => doc.title),
        }),
        ...prepared.mcpCalls.map((call) => ({
          kind: "mcp" as const,
          label: `${call.serverName}: ${call.toolName}`,
          why: call.ok
            ? "Live MCP tool called with the environment saved on this Skill Card."
            : "Live MCP tool failed.",
          summary: call.summary,
        })),
      ],
    });
  };

  const hasMcpTools = Object.keys(prepared.mcpTools).length > 0;
  const result = streamText({
    model: getPrimaryChatModel(),
    instructions: prepared.instructions,
    messages: prepared.modelMessages,
    ...(hasMcpTools
      ? { tools: prepared.mcpTools, stopWhen: stepCountIs(5) }
      : {}),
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
        prepared.latestQuestion.length > 20 &&
        (prepared.cardsToQueryLive.length > 0 ||
          prepared.contextPacket.cardsUsed.length > 0) &&
        /not explicitly covered|not mentioned in the card|don't have exact details|reach out to|uncertain|i do not know|ping the owner/i.test(
          text,
        )
      ) {
        try {
          const primaryCard =
            prepared.cardsToQueryLive[0] ||
            prepared.contextPacket.cardsUsed[0] ||
            null;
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
            prompt: `A coworker (${user.email}) asked "${prepared.latestQuestion}" against "${primaryCard.title}", and part of the answer noted missing card context.
Decide if this is a useful recurring question to suggest to the card owner (${"ownerName" in primaryCard ? primaryCard.ownerName : "owner"}). Do not use em-dashes.`,
          });

          if (output.shouldSuggest) {
            createCardSuggestion({
              cardId: primaryCard.id,
              title: output.title,
              reason: output.reason,
              sourceQuestion: prepared.latestQuestion,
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
