/**
 * @title Attachment text extraction API
 * @notice Turns uploaded files (PDF, Office, images, text, and more) into grounded Skill Card notes.
 */
import { NextResponse } from "next/server";
import {
  extractFileContent,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_CHARS,
} from "@/lib/attachments/extract-file-content";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Upload a file under the form field named file." },
        { status: 400 },
      );
    }
    if (file.size <= 0) {
      return NextResponse.json({ error: "File was empty." }, { status: 400 });
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      return NextResponse.json(
        { error: "File is larger than 12MB." },
        { status: 413 },
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const content = await extractFileContent({
      filename: file.name || "upload",
      mimeType: file.type || "",
      bytes,
    });

    return NextResponse.json({
      title: file.name || "Uploaded document",
      content: content.slice(0, MAX_ATTACHMENT_CHARS),
      docType: "notes",
      chars: Math.min(content.length, MAX_ATTACHMENT_CHARS),
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Could not extract text from that file.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
