/**
 * @title Interview source scan
 * @notice Reads the repos, Drive files, Slack channels, and Notion pages the creator picked, then drafts a brief for the skill-card interview.
 */
import { generateText, Output } from "ai";
import { z } from "zod";
import { getFastStructuredModel } from "@/lib/ai/models";
import { readGitHubReposForInterview } from "@/lib/connectors/github";
import { readSelectedGoogleDriveFiles } from "@/lib/connectors/google-drive";
import {
  fetchNotionPagesByIds,
  fetchSlackChannelMessages,
} from "@/lib/connectors/messaging-and-docs";
import { ToolKey } from "@/lib/types";

const toolKeySchema = z.enum(["github", "google_drive", "slack", "notion"]);

const prepareSchema = z.object({
  summary: z
    .string()
    .describe(
      "Two to four plain-English sentences on what the selected files show",
    ),
  questions: z
    .array(z.string())
    .min(2)
    .max(3)
    .describe(
      "General questions a teammate needs answered: what this is for, who should use it, and what it should not be used for. No file trivia.",
    ),
  bookmarks: z
    .array(
      z.object({
        label: z.string(),
        target: z.string(),
        toolKey: toolKeySchema,
        note: z.string(),
      }),
    )
    .max(10),
  notes: z
    .array(
      z.object({
        title: z.string(),
        content: z.string(),
        docType: z.enum(["notes", "repo_summary", "playbook"]),
      }),
    )
    .max(4),
  rules: z
    .array(
      z.object({
        title: z.string(),
        instruction: z
          .string()
          .describe(
            "What the file claims. The creator still has to confirm it.",
          ),
        authoritySource: z.string(),
      }),
    )
    .min(1)
    .max(4),
});

export type InterviewPrepareInput = {
  githubRepos: string[];
  driveFiles: Array<{ id: string; name: string }>;
  slackChannels: Array<{ id: string; name: string }>;
  notionPages: Array<{ id: string; title: string }>;
  githubToken?: string;
  driveToken?: string;
  slackToken?: string;
  notionToken?: string;
  creatorName: string;
  role: string;
  department: string;
};

export type PreparedBookmark = {
  label: string;
  target: string;
  toolKey: ToolKey;
  note: string;
};

export type PreparedNote = {
  title: string;
  content: string;
  docType: "notes" | "repo_summary" | "playbook";
};

export type PreparedRule = {
  title: string;
  instruction: string;
  authoritySource: string;
};

export type InterviewPrepareResult = {
  summary: string;
  questions: string[];
  bookmarks: PreparedBookmark[];
  notes: PreparedNote[];
  rules: PreparedRule[];
  failures: string[];
  excerpt: string;
};

function capJoin(parts: string[], total = 12000): string {
  const chunks: string[] = [];
  let used = 0;
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed || used >= total) continue;
    const slice = trimmed.slice(0, total - used);
    chunks.push(slice);
    used += slice.length + 2;
  }
  return chunks.join("\n\n");
}

function selectionBookmarks(input: InterviewPrepareInput): PreparedBookmark[] {
  const rows: PreparedBookmark[] = [];
  for (const repo of input.githubRepos.slice(0, 5)) {
    rows.push({
      label: repo.split("/").pop() || repo,
      target: repo,
      toolKey: "github",
      note: "Repository selected for this skill card.",
    });
  }
  for (const file of input.driveFiles.slice(0, 8)) {
    const name = file.name.trim() || "Google Drive file";
    rows.push({
      label: name,
      target: name,
      toolKey: "google_drive",
      note: "Google Drive item selected for this skill card.",
    });
  }
  for (const channel of input.slackChannels.slice(0, 4)) {
    const name = channel.name.startsWith("#")
      ? channel.name
      : `#${channel.name}`;
    rows.push({
      label: name,
      target: name,
      toolKey: "slack",
      note: "Slack channel selected for this skill card.",
    });
  }
  for (const page of input.notionPages.slice(0, 6)) {
    const title = page.title.trim() || "Notion page";
    rows.push({
      label: title,
      target: title,
      toolKey: "notion",
      note: "Notion page selected for this skill card.",
    });
  }
  return rows;
}

function mergeBookmarks(
  drafted: PreparedBookmark[],
  selected: PreparedBookmark[],
): PreparedBookmark[] {
  const merged = [...drafted];
  for (const row of selected) {
    const exists = merged.some(
      (item) => item.target.toLowerCase() === row.target.toLowerCase(),
    );
    if (!exists) merged.push(row);
  }
  return merged.slice(0, 10);
}

function fallbackResult(options: {
  input: InterviewPrepareInput;
  failures: string[];
  excerpt: string;
}): InterviewPrepareResult {
  const selected = selectionBookmarks(options.input);
  const names = selected.map((row) => row.label).join(", ");
  const summary = options.excerpt
    ? `I read the sources you picked (${names}). The notes below are a first pass. Tell me what teammates still need to know.`
    : `I could not read the contents of ${names || "the selected sources"}. The bookmarks are saved. Tell me what teammates should know about them.`;
  return {
    summary,
    questions: [
      options.excerpt
        ? "Which part of what I read should teammates treat as the rule, and what is out of date?"
        : "What should a teammate know about these sources that I could not read?",
    ],
    bookmarks: selected,
    notes: options.excerpt
      ? [
          {
            title: "What the selected files say",
            content: options.excerpt.slice(0, 2000),
            docType: "notes",
          },
        ]
      : [],
    rules: [],
    failures: options.failures,
    excerpt: options.excerpt,
  };
}

/**
 * @notice Scans only the creator's selection and returns a brief, drafted notes, and gap questions.
 */
export async function prepareInterviewFromSources(
  input: InterviewPrepareInput,
): Promise<InterviewPrepareResult> {
  const failures: string[] = [];
  if (input.githubRepos.length > 5) {
    failures.push("Only the first 5 GitHub repositories were read.");
  }
  if (input.driveFiles.length > 8) {
    failures.push("Only the first 8 Google Drive items were read.");
  }
  if (input.slackChannels.length > 4) {
    failures.push("Only the first 4 Slack channels were read.");
  }
  if (input.notionPages.length > 6) {
    failures.push("Only the first 6 Notion pages were read.");
  }

  const githubRepos = input.githubRepos.slice(0, 5);
  const driveFiles = input.driveFiles.slice(0, 8);
  const slackChannels = input.slackChannels.slice(0, 4);
  const notionPages = input.notionPages.slice(0, 6);

  const slackRead = async () => {
    if (slackChannels.length === 0)
      return { excerpt: "", failures: [] as string[] };
    if (!input.slackToken) {
      return {
        excerpt: "",
        failures: ["Slack is not connected, so those channels were not read."],
      };
    }
    try {
      const excerpt = await fetchSlackChannelMessages(
        input.slackToken,
        slackChannels.map((channel) => channel.id),
      );
      if (!excerpt.trim()) {
        return {
          excerpt: "",
          failures: [
            "Slack did not return messages for the selected channels.",
          ],
        };
      }
      return { excerpt, failures: [] as string[] };
    } catch {
      return {
        excerpt: "",
        failures: ["Could not read the selected Slack channels."],
      };
    }
  };

  const [github, drive, notion, slack] = await Promise.all([
    githubRepos.length === 0
      ? Promise.resolve({ excerpts: [] as string[], failures: [] as string[] })
      : input.githubToken
        ? readGitHubReposForInterview({
            repos: githubRepos,
            userToken: input.githubToken,
          })
        : Promise.resolve({
            excerpts: [] as string[],
            failures: [
              "GitHub is not connected, so those repositories were not read.",
            ],
          }),
    driveFiles.length === 0
      ? Promise.resolve({
          excerpts: [] as string[],
          failures: [] as string[],
          skipped: [] as string[],
        })
      : input.driveToken
        ? readSelectedGoogleDriveFiles(
            input.driveToken,
            driveFiles.map((file) => file.id),
          )
        : Promise.resolve({
            excerpts: [] as string[],
            failures: [
              "Google Drive is not connected, so those files were not read.",
            ],
            skipped: [] as string[],
          }),
    notionPages.length === 0
      ? Promise.resolve({
          excerpts: [] as string[],
          failures: [] as string[],
          pages: [],
        })
      : input.notionToken
        ? fetchNotionPagesByIds(
            input.notionToken,
            notionPages.map((page) => page.id),
          )
        : Promise.resolve({
            excerpts: [] as string[],
            failures: [
              "Notion is not connected, so those pages were not read.",
            ],
            pages: [],
          }),
    slackRead(),
  ]);

  failures.push(
    ...github.failures,
    ...drive.failures,
    ...notion.failures,
    ...slack.failures,
  );

  const skipped =
    drive.skipped.length > 0
      ? `Skipped non-text Drive files: ${drive.skipped.slice(0, 8).join(", ")}`
      : "";
  const excerpt = capJoin([
    ...github.excerpts,
    ...drive.excerpts,
    slack.excerpt,
    ...notion.excerpts,
    skipped,
  ]);

  const scopedInput: InterviewPrepareInput = {
    ...input,
    githubRepos,
    driveFiles,
    slackChannels,
    notionPages,
  };

  if (!excerpt.trim()) {
    return fallbackResult({ input: scopedInput, failures, excerpt: "" });
  }

  const selected = selectionBookmarks(scopedInput);
  const targetList = selected
    .map((row) => `- ${row.toolKey}: ${row.target}`)
    .join("\n");

  try {
    const { output } = await generateText({
      model: getFastStructuredModel(),
      output: Output.object({ schema: prepareSchema }),
      prompt: `You are helping ${input.creatorName} (${input.role}, ${input.department}) build a Skill Card.
They already picked the sources below. Read the excerpts and draft the context the card needs.
Do not ask them which tools to connect. Ask only what the files cannot decide.

Selected targets (use these exact bookmark targets):
${targetList}

Excerpts:
${excerpt}

Rules:
- Plain everyday English. Never use em dashes.
- Summary is two to four sentences about what these sources are for, written for a teammate who has not opened the files.
- Questions are general. Ask what a teammate should use this for, who it is for, and when not to use it.
- Do not ask who owns a paragraph, how a version or score is chosen, or any other detail that only appears inside one file.
- Rules describe what the files claim. They are inferred, not confirmed.
- Notes are short enough for the creator to edit. Do not paste the raw excerpts back in full.
- Every selected target should appear as a bookmark unless two targets are the same item.
- A huge repository is a map, not a full index. Say what it is for, not how each file works.`,
    });

    return {
      summary: output.summary,
      questions: output.questions,
      bookmarks: mergeBookmarks(output.bookmarks, selected),
      notes: output.notes,
      rules: output.rules,
      failures,
      excerpt,
    };
  } catch {
    return fallbackResult({ input: scopedInput, failures, excerpt });
  }
}
