/**
 * @title Capability Card Interview Chat API
 * @notice Streams a concise, plain-English interview to capture team context and tool connectors.
 */
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  UIMessage,
} from "ai";
import { getPrimaryChatModel } from "@/lib/ai/models";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { Department } from "@/lib/types";

export const maxDuration = 45;

/**
 * @notice Streams the next conversational turn from the Capability Card Interviewer.
 * @param req Incoming request containing chat `messages`, `department`, and selected tools.
 * @return Streaming UIMessage response.
 */
export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const body = (await req.json()) as {
    messages: UIMessage[];
    department?: Department;
    selectedTools?: string[];
    attachedDocsSummary?: string;
  };

  const department = body.department || user.department || "Custom";
  const selectedTools = body.selectedTools?.length
    ? body.selectedTools.join(", ")
    : "None selected yet";

  const instructions = `You are the TeamCheatSheet Card Interviewer helping ${user.name} (${user.role}, ${department}) package how their team works into a shareable AI Capability Card.

STYLE RULES:
- Use concise, plain everyday language. Avoid AI jargon like "RAG", "embeddings", or "vector graph".
- Never use em-dashes in your replies. Use commas, periods, or colons instead.
- Ask at most 1 or 2 short follow-up questions per turn.
- Keep replies under 3 short paragraphs.

GOAL ACROSS 2-3 TURNS:
Uncover four practical details for their ${department} Card:
1. Core systems or processes they own and common misconceptions outside ${department}.
2. Questions coworkers in other teams ask them repeatedly on Slack.
3. Unwritten rules, approval thresholds, or caveats not obvious from raw files.
4. Which tool connectors coworkers should enable in Claude, ChatGPT, or Copilot (selected so far: ${selectedTools}) and which repos, folders, or channels hold the current truth.
${body.attachedDocsSummary ? `\nAttached notes or repos:\n${body.attachedDocsSummary}` : ""}

Once they share solid context, summarize the key points briefly and tell them they can click **"Generate Card Preview"** anytime.`;

  const result = streamText({
    model: getPrimaryChatModel(),
    instructions,
    messages: await convertToModelMessages(body.messages),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
