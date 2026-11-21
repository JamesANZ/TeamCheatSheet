/**
 * @title Capability Card Graph Extractor API
 * @notice Converts an interview transcript and attached notes into structured Concepts, Rules, and Questions.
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
  "custom_mcp",
]);

const extractedCardSchema = z.object({
  title: z
    .string()
    .describe("Concise plain-English card title, e.g. 'Banking Partner Legal Card'"),
  tagline: z
    .string()
    .describe("One short sentence explaining what this card helps coworkers do"),
  summary: z
    .string()
    .describe("2 concise plain-English sentences summarizing what this card covers"),
  outOfScope: z
    .string()
    .describe("Brief note on what requires direct human sign-off"),
  concepts: z
    .array(
      z.object({
        name: z.string().describe("Short concept name stored as a Neo4j node"),
        summary: z.string().describe("1 sentence plain-English takeaway"),
        details: z
          .string()
          .describe("Clear explanation capturing practical nuances and rules"),
        relatedConceptNames: z
          .array(z.string())
          .describe("Names of related concepts in this card or across teams"),
      }),
    )
    .min(2)
    .max(6),
  rules: z
    .array(
      z.object({
        title: z.string().describe("Short rule title"),
        instruction: z
          .string()
          .describe("How an AI assistant should check or frame answers"),
        authoritySource: z
          .string()
          .describe("Authoritative folder, repo, or policy"),
        conceptNames: z.array(z.string()),
      }),
    )
    .min(1)
    .max(5),
  exampleQuestions: z
    .array(
      z.object({
        question: z
          .string()
          .describe("Realistic question a coworker in another team would ask"),
        whyItMatters: z.string().describe("Short reason this question matters"),
        investigationHint: z
          .string()
          .describe("Which concepts and tools answer it"),
        conceptNames: z.array(z.string()),
      }),
    )
    .min(2)
    .max(5),
  recommendedConnectors: z.array(
    z.object({
      toolKey: toolKeysEnum,
      requirement: z.enum(["required", "optional"]),
      resources: z.array(z.string()),
      whyNeeded: z
        .string()
        .describe("Short reason to connect this tool in Claude, ChatGPT, or Copilot"),
    }),
  ),
});

/**
 * @notice Extracts a draft Capability Card from interview messages, notes, and selected connectors.
 * @param req Incoming JSON payload with `department`, `transcript`, `referenceDocs`, and `preselectedConnectors`.
 * @return Structured draft card ready for human review.
 */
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
        `- ${TOOL_CONNECTOR_CATALOG[c.toolKey]?.name || c.toolKey} (${c.requirement}): resources=[${c.resources.join(", ")}] - ${c.whyNeeded}`,
    )
    .join("\n");

  const { output } = await generateText({
    model: getFastStructuredModel(),
    output: Output.object({ schema: extractedCardSchema }),
    prompt: `Extract a concise, plain-English AI Capability Card from this ${body.department} interview and notes.

Creator: ${user.name} (${user.role}, ${body.department})

Interview Transcript:
${body.transcript || "No conversation text yet. Infer sensible starter structure from attached docs and connectors."}

${docsBlock ? `Attached Notes:\n${docsBlock}\n` : ""}
${connectorsBlock ? `Selected Tool Connectors:\n${connectorsBlock}\n` : ""}

GUIDELINES:
- Write concisely in plain business English. Never use em-dashes.
- Link related concepts via \`relatedConceptNames\` for Neo4j traversal.
- Keep creator-selected tool connectors and mark external tools 'optional' unless strictly required.`,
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
