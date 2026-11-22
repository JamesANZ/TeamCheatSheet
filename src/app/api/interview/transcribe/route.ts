/**
 * @title Audio Transcription Fallback API
 * @notice Transcribes recorded browser audio clips when Web Speech Recognition is unavailable.
 */
import { NextResponse } from "next/server";
import { generateText } from "ai";
import { getPrimaryChatModel } from "@/lib/ai/models";
import { getCurrentWorkUser } from "@/lib/auth/session";

export const maxDuration = 30;

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const audioFile = formData.get("audio") as File | null;
    if (!audioFile) {
      return NextResponse.json(
        { error: "No audio clip provided." },
        { status: 400 },
      );
    }

    const arrayBuffer = await audioFile.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { text } = await generateText({
      model: getPrimaryChatModel(),
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Transcribe this spoken audio accurately into plain text. Return ONLY the exact spoken words with clean punctuation and repository/tool names preserved. If silent, return empty string.",
            },
            {
              type: "file",
              data: buffer,
              mediaType: audioFile.type || "audio/webm",
            },
          ],
        },
      ],
    });

    return NextResponse.json({ text: text.trim() });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not transcribe audio clip.",
      },
      { status: 500 },
    );
  }
}
