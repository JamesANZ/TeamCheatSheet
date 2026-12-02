/**
 * @title Skill Card Extractor API
 * @notice Converts a voice/text interview, bookmarks, and notes into a clean Skill Card (Connectors, Bookmarks, Notes, Starter Questions).
 */
import { NextResponse } from "next/server";
import { generateText, Output } from "ai";
import { z } from "zod";
import { getFastStructuredModel } from "@/lib/ai/models";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { Department, ToolKey } from "@/lib/types";
import { TOOL_CONNECTOR_CATALOG } from "@/lib/catalog/templates-and-tools";

export const maxDuration = 60;

const toolKeysEnum = z.enum([
  "github",
  "google_drive",
  "sharepoint",
  "slack",
  "microsoft_teams",
  "notion",
  "confluence",
  "hubspot",
  "salesforce",
  "linear_jira",
  "accounting_erp",
  "claude_ai",
  "chatgpt_ai",
  "custom_mcp",
  "other",
]);

const extractedCardSchema = z.object({
  title: z
    .string()
    .describe(
      "Short plain-English Skill Card title, e.g. 'Engineering Skill Card' or 'Smart Contracts & Backend Skill Card'",
    ),
  tagline: z
    .string()
    .describe(
      "One short sentence explaining what this Skill Card helps teammates answer",
    ),
  summary: z
    .string()
    .describe("1-2 plain-English sentences summarizing how to use this card"),
  outOfScope: z
    .string()
    .describe("Short note on when to ping the card owner directly"),
  recommendedConnectors: z.array(
    z.object({
      toolKey: toolKeysEnum,
      requirement: z.enum(["required", "optional"]),
      resources: z.array(z.string()),
      whyNeeded: z
        .string()
        .describe(
          "Clear instruction for connecting this in Claude, ChatGPT, or Copilot",
        ),
    }),
  ),
  bookmarks: z
    .array(
      z.object({
        label: z
          .string()
          .describe(
            "Short human label, e.g. 'Smart Contracts Repo' or 'Backend API Repo'",
          ),
        target: z
          .string()
          .describe(
            "Exact repo (owner/repo), Drive/SharePoint folder, Slack channel, or URL",
          ),
        toolKey: toolKeysEnum,
        note: z
          .string()
          .describe(
            "Plain-English note on what questions or topics this specific bookmark is relevant for",
          ),
      }),
    )
    .max(10),
  rules: z
    .array(
      z.object({
        title: z.string().describe("Short owner note headline"),
        instruction: z
          .string()
          .describe("Plain-English note or rule for teammates and their AI"),
        authoritySource: z
          .string()
          .describe("Relevant repo, folder, or owner note"),
        conceptNames: z.array(z.string()),
      }),
    )
    .min(1)
    .max(6),
  concepts: z
    .array(
      z.object({
        name: z.string().describe("Short topic name"),
        summary: z.string().describe("1 sentence plain-English explanation"),
        details: z.string().describe("Key practical details from the owner"),
        relatedConceptNames: z.array(z.string()),
      }),
    )
    .min(1)
    .max(5),
  exampleQuestions: z
    .array(
      z.object({
        question: z
          .string()
          .describe(
            "Realistic question a teammate can ask once they add this card",
          ),
        whyItMatters: z.string().describe("Short reason"),
        investigationHint: z
          .string()
          .describe("Which bookmark or connector to check"),
        conceptNames: z.array(z.string()),
      }),
    )
    .min(2)
    .max(4),
});

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    department: Department;
    transcript: string;
    bookmarks?: Array<{
      label: string;
      target: string;
      toolKey?: ToolKey;
      note: string;
    }>;
    referenceDocs?: Array<{ title: string; content: string; docType: string }>;
    preselectedConnectors?: Array<{
      toolKey: ToolKey;
      name?: string;
      requirement: "required" | "optional";
      resources: string[];
      whyNeeded: string;
    }>;
    scanBrief?: string;
  };

  const docsBlock = (body.referenceDocs || [])
    .map((d) => `Note "${d.title}":\n${d.content}`)
    .join("\n\n");

  const bookmarksBlock = (body.bookmarks || [])
    .map(
      (b) =>
        `- ${b.label} (${b.target}${b.toolKey ? `, tool=${b.toolKey}` : ""}): ${b.note}`,
    )
    .join("\n");

  const connectorsBlock = (body.preselectedConnectors || [])
    .map(
      (c) =>
        `- ${c.name || TOOL_CONNECTOR_CATALOG[c.toolKey]?.name || c.toolKey} (${c.requirement}): resources=[${c.resources.join(", ")}] - ${c.whyNeeded}`,
    )
    .join("\n");

  const { output } = await generateText({
    model: getFastStructuredModel(),
    output: Output.object({ schema: extractedCardSchema }),
    prompt: `Build a clean, concise Skill Card from this ${body.department} virtual interview, bookmarks, and notes.

Creator: ${user.name} (${user.role}, ${body.department})

Interview Transcript (Voice & Text):
${body.transcript || "Infer directly from the creator's bookmarks, connectors, and notes below."}

${bookmarksBlock ? `Explicit Bookmarks Provided:\n${bookmarksBlock}\n` : ""}
${connectorsBlock ? `Selected Connectors:\n${connectorsBlock}\n` : ""}
${docsBlock ? `Attached Owner Notes:\n${docsBlock}\n` : ""}
${
  body.scanBrief?.trim()
    ? `File scan (already read). Merge it with the creator's answers. Cite the repo, file, channel, or page. A rule the creator did not confirm stays attributed to the file, not to them as a settled rule:\n${body.scanBrief.trim().slice(0, 14000)}\n`
    : ""
}

GUIDELINES:
- Keep everything crisp, practical, and easy to scan. Never use em-dashes.
- Make \`bookmarks\` super clear about what lives where (for example, which repo covers smart contracts vs. which repo covers backend services).
- Preserve any explicit bookmarks and connectors the creator provided.
- Put practical instructions (like "Connect our enterprise GitHub in Claude's GitHub connector for smart contract questions") into \`recommendedConnectors\` and \`rules\` (Owner Notes).
- When a scan is present, example questions and rules should name the files it read and the answers the creator gave.`,
  });

  const preselectedMap = new Map(
    (body.preselectedConnectors || []).map((c) => [c.toolKey, c]),
  );

  const hydratedConnectors = output.recommendedConnectors.map((c) => {
    const pre = preselectedMap.get(c.toolKey);
    return {
      toolKey: c.toolKey,
      name:
        (pre?.name && pre.name.trim()) ||
        TOOL_CONNECTOR_CATALOG[c.toolKey]?.name ||
        c.toolKey,
      requirement: c.requirement,
      resources: c.resources,
      whyNeeded: c.whyNeeded,
      accessContactEmail: user.email,
    };
  });

  return NextResponse.json({
    draft: {
      title: output.title,
      department: body.department,
      tagline: output.tagline,
      summary: output.summary,
      outOfScope: output.outOfScope,
      toolConnectors: hydratedConnectors,
      bookmarks: output.bookmarks,
      rules: output.rules,
      concepts: output.concepts,
      exampleQuestions: output.exampleQuestions,
    },
  });
}
