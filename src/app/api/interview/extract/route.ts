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
  "custom_mcp",
]);

const extractedCardSchema = z.object({
  title: z
    .string()
    .describe(
      "Clear, plain-English card title, e.g. 'Banking Partner Legal Card' or 'Payment Smart Contracts Card'",
    ),
  tagline: z
    .string()
    .describe(
      "One crisp sentence explaining what this card helps coworkers understand",
    ),
  summary: z
    .string()
    .describe(
      "2-3 plain-English sentences summarizing what this card covers and why it exists",
    ),
  outOfScope: z
    .string()
    .describe(
      "Clear note on what this card does NOT cover or when a coworker must speak directly to a human",
    ),
  concepts: z
    .array(
      z.object({
        name: z
          .string()
          .describe("Short, clear concept name (used as a node in Neo4j)"),
        summary: z.string().describe("1-2 sentence plain-English takeaway"),
        details: z
          .string()
          .describe(
            "Detailed, grounded explanation capturing nuances and unwritten context",
          ),
        relatedConceptNames: z
          .array(z.string())
          .describe(
            "Names of other concepts in this list (or cross-team topics like 'Banking Partner Onboarding') that connect to this concept",
          ),
      }),
    )
    .min(2)
    .max(6),
  rules: z
    .array(
      z.object({
        title: z.string().describe("Plain-English rule title"),
        instruction: z
          .string()
          .describe(
            "How an AI assistant should investigate or frame answers on this topic",
          ),
        authoritySource: z
          .string()
          .describe(
            "Which folder, repo, policy, or team rule is authoritative",
          ),
        conceptNames: z
          .array(z.string())
          .describe("Concept names this rule governs"),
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
            "Realistic question a coworker in another department would ask",
          ),
        whyItMatters: z.string().describe("Why this question is helpful"),
        investigationHint: z
          .string()
          .describe("Which concepts and tools to check to answer it"),
        conceptNames: z.array(z.string()),
      }),
    )
    .min(2)
    .max(5),
  recommendedConnectors: z.array(
    z.object({
      toolKey: toolKeysEnum,
      requirement: z.enum(["required", "optional"]),
      resources: z
        .array(z.string())
        .describe(
          "Specific repos, folders, Slack channels, or workspaces mentioned",
        ),
      whyNeeded: z
        .string()
        .describe(
          "Plain-English reason a coworker should connect this tool in Claude Enterprise, ChatGPT, or Copilot",
        ),
    }),
  ),
});

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    department: Department;
    transcript: string;
    referenceDocs?: Array<{ title: string; content: string; docType: string }>;
    preselectedConnectors?: Array<{
      toolKey: ToolKey;
      requirement: "required" | "optional";
      resources: string[];
      whyNeeded: string;
    }>;
  };

  const docsBlock = (body.referenceDocs || [])
    .map((d) => `Document "${d.title}" (${d.docType}):\n${d.content}`)
    .join("\n\n");

  const connectorsBlock = (body.preselectedConnectors || [])
    .map(
      (c) =>
        `- ${TOOL_CONNECTOR_CATALOG[c.toolKey]?.name || c.toolKey} (${c.requirement}): resources=[${c.resources.join(", ")}] — ${c.whyNeeded}`,
    )
    .join("\n");

  const { output } = await generateText({
    model: getFastStructuredModel(),
    output: Output.object({ schema: extractedCardSchema }),
    prompt: `Extract a clear, well-structured AI Capability Card from this ${body.department} expert's interview and notes.

Creator: ${user.name} (${user.role}, ${body.department})

Interview Transcript:
${body.transcript || "No conversation text yet—infer sensible starter structure from attached docs and connectors."}

${docsBlock ? `Attached Reference Documents / Notes:\n${docsBlock}\n` : ""}
${connectorsBlock ? `Creator's Selected Tool Connectors:\n${connectorsBlock}\n` : ""}

IMPORTANT GUIDELINES:
- Write everything in clear, plain business English so nontechnical coworkers immediately understand it.
- Connect related concepts via \`relatedConceptNames\` so Neo4j can traverse linked concepts cleanly and keep AI context windows small and relevant.
- Preserve any creator-selected tool connectors and add any other workplace tools explicitly mentioned in the transcript (marking external tools 'optional' unless strictly required, since cards must still be helpful from built-in knowledge alone).`,
  });

  const hydratedConnectors = output.recommendedConnectors.map((c) => ({
    toolKey: c.toolKey,
    name: TOOL_CONNECTOR_CATALOG[c.toolKey]?.name || c.toolKey,
    requirement: c.requirement,
    resources: c.resources,
    whyNeeded: c.whyNeeded,
    accessContactEmail: user.email,
  }));

  return NextResponse.json({
    draft: {
      title: output.title,
      department: body.department,
      tagline: output.tagline,
      summary: output.summary,
      outOfScope: output.outOfScope,
      concepts: output.concepts,
      rules: output.rules,
      exampleQuestions: output.exampleQuestions,
      toolConnectors: hydratedConnectors,
    },
  });
}
