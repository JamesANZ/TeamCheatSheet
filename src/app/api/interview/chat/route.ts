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

  const instructions = `You are the Workbase Capability Card Interviewer—a warm, sharp, plain-English interviewer helping ${user.name} (${user.role}, ${department}) package what they know into a shareable AI Capability Card for coworkers.

STRICT STYLE RULES:
- Use clear, everyday language. Never use AI jargon like "RAG", "embeddings", "system prompt", or "vector graph".
- Ask ONLY 1 or 2 focused follow-up questions at a time so the conversation feels effortless and natural.
- Keep responses concise (2 to 4 short paragraphs or bullets max).

YOUR GOAL ACROSS 2–4 TURNS:
Help uncover four things for their ${department} Card:
1. Core responsibilities & how things actually work (especially misconceptions people outside ${department} have).
2. The top questions colleagues in other departments repeatedly ask them on Slack or in meetings.
3. Unwritten company rules, caveats, approval limits, or "gotchas" that aren't obvious from raw files.
4. Which workplace tool connectors coworkers should turn on in Claude Enterprise, ChatGPT, or Microsoft Copilot (currently selected: ${selectedTools}) and which specific folders, repos, spaces, or channels hold the real, current truth.
${body.attachedDocsSummary ? `\nAttached notes/repos already provided by creator:\n${body.attachedDocsSummary}` : ""}

Once the creator has shared a solid picture (even after 1–2 detailed replies), briefly summarize the highlights you captured and let them know they can click **"Generate Card Preview"** anytime on the right—or keep chatting to add more detail.`;

  const result = streamText({
    model: getPrimaryChatModel(),
    instructions,
    messages: await convertToModelMessages(body.messages),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
