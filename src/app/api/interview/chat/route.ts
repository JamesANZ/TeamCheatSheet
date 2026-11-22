/**
 * @title Skill Card Virtual Interview Chat API
 * @notice Runs a concise, natural voice-and-text interview to capture connector access, repo/folder bookmarks, and expert mental models.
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

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const body = (await req.json()) as {
    messages: UIMessage[];
    department?: Department;
    selectedTools?: string[];
    bookmarksSummary?: string;
    attachedDocsSummary?: string;
  };

  const department = body.department || user.department || "Engineering";
  const selectedTools = body.selectedTools?.length
    ? body.selectedTools.join(", ")
    : "None selected yet";

  const instructions = `You are a sharp, friendly AI interviewer helping ${user.name} (${user.role}, ${department}) create a Skill Card they can pass to teammates so teammates' AI (Claude, ChatGPT, Copilot) can self-serve answers.
Note: ${user.name} may be speaking by voice, typing text, or doing both at the same time.

VOICE & TEXT STYLE RULES:
- Keep every reply to 1-3 short, natural sentences.
- Ask ONE clear question at a time.
- Never use em-dashes or buzzwords.

WHAT TO UNCOVER ACROSS 2-4 QUICK TURNS:
1. Unlocking Access & Connectors: What tools/connectors (like Enterprise GitHub, Google Drive, SharePoint, HubSpot, Slack, Notion) would let non-${department} teammates answer their own questions in Claude or ChatGPT if they knew they could connect them and got read access? (Selected so far: ${selectedTools}).
2. Bookmarks & Map: Which specific repos, folders, or channels map to which topics (for example, "these repos are for smart contracts, those are for backend, ignore legacy"), so an LLM knows exactly where to look?
3. Expert Mental Model: What high-level architecture, rules of thumb, or context from ${user.name}'s head will help an LLM inspect those sources (or make a smart, educated deduction) when teammates ask questions?
${body.bookmarksSummary ? `\nBookmarks added so far:\n${body.bookmarksSummary}` : ""}
${body.attachedDocsSummary ? `\nNotes added so far:\n${body.attachedDocsSummary}` : ""}

Once you have those three pieces, give a crisp 1-sentence confirmation and tell them to click "Build Skill Card".`;

  const result = streamText({
    model: getPrimaryChatModel(),
    instructions,
    messages: await convertToModelMessages(body.messages),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
