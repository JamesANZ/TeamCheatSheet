/**
 * @title AI Skills & System Prompts Import API
 * @notice Handles file drops (ZIP exports, SKILL.md, CLAUDE.md), Anthropic/OpenAI API key syncs, and prompt extraction.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  distillTextIntoSkillsAndPrompts,
  parseUploadedAIFiles,
  syncFromClaudeApi,
  syncFromOpenAIApi,
} from "@/lib/connectors/ai-imports";
import { updateUserConnection } from "@/lib/neo4j/graph-repository";
import { AISourceTool } from "@/lib/types";

export const maxDuration = 60;

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentType = req.headers.get("content-type") || "";

  try {
    // Multipart file upload (ZIP exports, SKILL.md, CLAUDE.md, .mdc, JSON)
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const rawSource = String(formData.get("sourceTool") || "claude");
      const sourceTool: AISourceTool =
        rawSource === "chatgpt" ||
        rawSource === "cursor" ||
        rawSource === "custom"
          ? rawSource
          : "claude";

      const uploadedFiles: Array<{ name: string; buffer: Buffer }> = [];
      for (const [, val] of formData.entries()) {
        if (val instanceof File && val.size > 0) {
          const arrBuf = await val.arrayBuffer();
          uploadedFiles.push({
            name: val.name,
            buffer: Buffer.from(arrBuf),
          });
        }
      }

      if (uploadedFiles.length === 0) {
        return NextResponse.json(
          { error: "Select at least one export ZIP, JSON, or Markdown file." },
          { status: 400 },
        );
      }

      const bundle = await parseUploadedAIFiles({
        files: uploadedFiles,
        defaultSource: sourceTool,
        department: user.department,
      });

      const now = new Date().toISOString();
      const totalFound = bundle.skills.length + bundle.systemPrompts.length;
      if (sourceTool === "claude" && totalFound > 0) {
        const prev = user.connections?.claude;
        await updateUserConnection(user.id, "claude", {
          apiKey: prev?.apiKey,
          workspaceLabel: prev?.workspaceLabel || "Claude Export / Skills",
          importedSkillsCount: (prev?.importedSkillsCount || 0) + totalFound,
          connectedAt: now,
        });
      } else if (sourceTool === "chatgpt" && totalFound > 0) {
        const prev = user.connections?.chatgpt;
        await updateUserConnection(user.id, "chatgpt", {
          apiKey: prev?.apiKey,
          workspaceLabel: prev?.workspaceLabel || "ChatGPT Export / Prompts",
          importedItemsCount: (prev?.importedItemsCount || 0) + totalFound,
          connectedAt: now,
        });
      }

      return NextResponse.json({ bundle });
    }

    // JSON actions: API key sync or Quick Extractor paste
    const body = (await req.json()) as {
      action: "sync-claude-api" | "sync-openai-api" | "extract-text";
      apiKey?: string;
      text?: string;
      sourceTool?: AISourceTool;
    };

    if (body.action === "sync-claude-api") {
      const { workspaceLabel, bundle } = await syncFromClaudeApi(
        body.apiKey || "",
      );
      await updateUserConnection(user.id, "claude", {
        apiKey: (body.apiKey || "").trim(),
        workspaceLabel,
        importedSkillsCount: bundle.skills.length + bundle.systemPrompts.length,
        connectedAt: new Date().toISOString(),
      });
      return NextResponse.json({ workspaceLabel, bundle });
    }

    if (body.action === "sync-openai-api") {
      const { workspaceLabel, bundle } = await syncFromOpenAIApi(
        body.apiKey || "",
      );
      await updateUserConnection(user.id, "chatgpt", {
        apiKey: (body.apiKey || "").trim(),
        workspaceLabel,
        importedItemsCount: bundle.skills.length + bundle.systemPrompts.length,
        connectedAt: new Date().toISOString(),
      });
      return NextResponse.json({ workspaceLabel, bundle });
    }

    if (body.action === "extract-text") {
      const sourceTool: AISourceTool = body.sourceTool || "claude";
      const bundle = await distillTextIntoSkillsAndPrompts({
        rawText: body.text || "",
        sourceTool,
        department: user.department,
      });

      const now = new Date().toISOString();
      const count = bundle.skills.length + bundle.systemPrompts.length;
      if (sourceTool === "claude" && count > 0) {
        const prev = user.connections?.claude;
        await updateUserConnection(user.id, "claude", {
          apiKey: prev?.apiKey,
          workspaceLabel: prev?.workspaceLabel || "Claude Imported Prompts",
          importedSkillsCount: (prev?.importedSkillsCount || 0) + count,
          connectedAt: now,
        });
      } else if (sourceTool === "chatgpt" && count > 0) {
        const prev = user.connections?.chatgpt;
        await updateUserConnection(user.id, "chatgpt", {
          apiKey: prev?.apiKey,
          workspaceLabel: prev?.workspaceLabel || "ChatGPT Imported Prompts",
          importedItemsCount: (prev?.importedItemsCount || 0) + count,
          connectedAt: now,
        });
      }

      return NextResponse.json({ bundle });
    }

    return NextResponse.json(
      { error: "Unsupported AI import action." },
      { status: 400 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not import from AI tool.",
      },
      { status: 400 },
    );
  }
}
