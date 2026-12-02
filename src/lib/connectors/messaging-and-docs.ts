/**
 * @title Messaging (Slack) & Docs (Notion / Pasted Threads) Question Miner
 * @notice Connects to Slack or Notion APIs (or analyzes pasted Slack/Teams/Doc threads) to surface what coworkers typically ask you.
 */
import { generateText, Output } from "ai";
import { z } from "zod";
import { getFastStructuredModel } from "@/lib/ai/models";

export interface DiscoveredQuestionsResult {
  sourceLabel: string;
  typicalQuestions: Array<{
    question: string;
    askedByOrWhere: string;
    whatContextToProvide: string;
    suggestedNoteTitle: string;
    starterNoteTemplate: string;
  }>;
  extractedDocBookmarks: Array<{
    label: string;
    target: string;
    note: string;
    pageId?: string;
  }>;
}

/**
 * @notice Lists recent Slack public/private channels accessible to a Slack user or bot token.
 */
export async function listSlackChannels(token: string): Promise<{
  valid: boolean;
  teamName?: string;
  channels: Array<{ id: string; name: string }>;
  error?: string;
}> {
  const clean = token.trim();
  try {
    const authRes = await fetch("https://slack.com/api/auth.test", {
      headers: { Authorization: `Bearer ${clean}` },
      cache: "no-store",
    });
    const authJson = (await authRes.json()) as {
      ok?: boolean;
      team?: string;
      error?: string;
    };
    if (!authJson.ok) {
      return {
        valid: false,
        channels: [],
        error: `Slack returned "${authJson.error || "invalid_auth"}". Use a Slack token with channels:read & channels:history.`,
      };
    }

    const listRes = await fetch(
      "https://slack.com/api/conversations.list?types=public_channel,private_channel&exclude_archived=true&limit=40",
      {
        headers: { Authorization: `Bearer ${clean}` },
        cache: "no-store",
      },
    );
    const listJson = (await listRes.json()) as {
      ok?: boolean;
      channels?: Array<{ id?: string; name?: string }>;
    };

    const channels = (listJson.channels || [])
      .filter((c) => c.id && c.name)
      .map((c) => ({ id: String(c.id), name: `#${c.name}` }));

    return {
      valid: true,
      teamName: authJson.team,
      channels,
    };
  } catch (err) {
    return {
      valid: false,
      channels: [],
      error: err instanceof Error ? err.message : "Could not reach Slack API.",
    };
  }
}

/**
 * @notice Fetches recent messages from selected Slack channels to spot recurring coworker questions.
 */
export async function fetchSlackChannelMessages(
  token: string,
  channelIds: string[],
): Promise<string> {
  const clean = token.trim();
  const blocks: string[] = [];

  for (const chId of channelIds.slice(0, 4)) {
    try {
      const res = await fetch(
        `https://slack.com/api/conversations.history?channel=${encodeURIComponent(chId)}&limit=50`,
        {
          headers: { Authorization: `Bearer ${clean}` },
          cache: "no-store",
        },
      );
      const json = (await res.json()) as {
        ok?: boolean;
        messages?: Array<{ text?: string; user?: string }>;
      };
      if (json.ok && Array.isArray(json.messages)) {
        const lines = json.messages
          .map((m) => (m.text || "").trim())
          .filter((t) => t.length > 10)
          .slice(0, 35);
        if (lines.length > 0) {
          blocks.push(`Slack Channel (${chId}):\n${lines.join("\n")}`);
        }
      }
    } catch {
      // Skip unreadable channel
    }
  }

  return blocks.join("\n\n");
}

function notionHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    "Notion-Version": "2022-06-28",
    "Content-Type": "application/json",
  };
}

function notionPageTitle(
  properties?: Record<
    string,
    { type?: string; title?: Array<{ plain_text?: string }> }
  >,
): string {
  const titleProp = Object.values(properties || {}).find(
    (prop) => prop.type === "title",
  );
  return (
    titleProp?.title?.map((t) => t.plain_text || "").join("") || "Notion Page"
  );
}

async function readNotionBlockText(
  token: string,
  pageId: string,
): Promise<string> {
  const blocksRes = await fetch(
    `https://api.notion.com/v1/blocks/${pageId}/children?page_size=25`,
    { headers: notionHeaders(token), cache: "no-store" },
  );
  if (!blocksRes.ok) return "";
  const blocksJson = (await blocksRes.json()) as {
    results?: Array<Record<string, unknown>>;
  };
  const lines: string[] = [];
  for (const block of blocksJson.results || []) {
    const blockType = String(block.type || "");
    const contentObj = block[blockType] as
      { rich_text?: Array<{ plain_text?: string }> } | undefined;
    const txt = contentObj?.rich_text
      ?.map((rt) => rt.plain_text || "")
      .join("");
    if (txt) lines.push(txt);
  }
  return lines.join("\n").slice(0, 700);
}

/**
 * @notice Reads the Notion pages the creator picked, up to 6.
 */
export async function fetchNotionPagesByIds(
  token: string,
  pageIds: string[],
): Promise<{
  excerpts: string[];
  failures: string[];
  pages: Array<{ id: string; title: string; url: string; text: string }>;
}> {
  const excerpts: string[] = [];
  const failures: string[] = [];
  const pages: Array<{ id: string; title: string; url: string; text: string }> =
    [];

  for (const rawId of pageIds.slice(0, 6)) {
    const pageId = rawId.trim();
    if (!pageId) continue;
    try {
      const pageRes = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
        headers: notionHeaders(token),
        cache: "no-store",
      });
      if (!pageRes.ok) {
        failures.push(`Could not open a Notion page (${pageRes.status}).`);
        continue;
      }
      const page = (await pageRes.json()) as {
        id?: string;
        url?: string;
        properties?: Record<
          string,
          { type?: string; title?: Array<{ plain_text?: string }> }
        >;
      };
      const title = notionPageTitle(page.properties);
      const text = await readNotionBlockText(token, page.id || pageId);
      const url = page.url || title;
      pages.push({ id: page.id || pageId, title, url, text });
      excerpts.push(`Notion Doc "${title}":\n${text}`);
    } catch {
      failures.push("Could not read one of the selected Notion pages.");
    }
  }

  return { excerpts, failures, pages };
}

/**
 * @notice Searches accessible Notion pages and extracts headings/paragraphs + page bookmarks.
 */
export async function fetchNotionWorkspaceDocs(
  token: string,
  searchQuery?: string,
): Promise<{
  rawText: string;
  bookmarks: Array<{
    label: string;
    target: string;
    note: string;
    pageId?: string;
  }>;
  error?: string;
}> {
  const clean = token.trim();
  const headers = {
    Authorization: `Bearer ${clean}`,
    "Notion-Version": "2022-06-28",
    "Content-Type": "application/json",
  };

  try {
    const searchRes = await fetch("https://api.notion.com/v1/search", {
      method: "POST",
      headers,
      body: JSON.stringify({
        query: searchQuery?.trim() || "",
        page_size: 8,
        filter: { value: "page", property: "object" },
      }),
      cache: "no-store",
    });

    if (!searchRes.ok) {
      return {
        rawText: "",
        bookmarks: [],
        error: `Notion returned ${searchRes.status}. Check your Notion integration token and shared pages.`,
      };
    }

    const searchJson = (await searchRes.json()) as {
      results?: Array<{
        id: string;
        url?: string;
        properties?: Record<
          string,
          {
            type?: string;
            title?: Array<{ plain_text?: string }>;
          }
        >;
      }>;
    };

    const pages = searchJson.results || [];
    const snippets: string[] = [];
    const bookmarks: Array<{
      label: string;
      target: string;
      note: string;
      pageId?: string;
    }> = [];

    for (const p of pages.slice(0, 6)) {
      const title = notionPageTitle(p.properties);
      let bodyText = "";
      try {
        bodyText = await readNotionBlockText(clean, p.id);
      } catch {
        // Optional block fetch
      }

      snippets.push(`Notion Doc "${title}":\n${bodyText}`);
      bookmarks.push({
        label: title,
        target: p.url || title,
        note: bodyText.slice(0, 140) || `Reference doc: ${title}`,
        pageId: p.id,
      });
    }

    return { rawText: snippets.join("\n\n"), bookmarks };
  } catch (err) {
    return {
      rawText: "",
      bookmarks: [],
      error: err instanceof Error ? err.message : "Failed to reach Notion API.",
    };
  }
}

/**
 * @notice Analyzes Slack/Teams messages or Docs text to surface recurring questions teammates ask and what context to add.
 */
export async function analyzeTypicalQuestionsAndContext(options: {
  rawSampleText: string;
  sourceLabel: string;
  userRoleContext?: string;
  seedBookmarks?: Array<{ label: string; target: string; note: string }>;
}): Promise<DiscoveredQuestionsResult> {
  const sample = options.rawSampleText.trim().slice(0, 10000);
  if (!sample) {
    return {
      sourceLabel: options.sourceLabel,
      typicalQuestions: [],
      extractedDocBookmarks: options.seedBookmarks || [],
    };
  }

  try {
    const { output } = await generateText({
      model: getFastStructuredModel(),
      output: Output.object({
        schema: z.object({
          typicalQuestions: z
            .array(
              z.object({
                question: z
                  .string()
                  .describe("Question coworkers are asking in plain English"),
                askedByOrWhere: z
                  .string()
                  .describe(
                    "Who or which team/channel is asking, e.g. 'Partnerships / Slack DM'",
                  ),
                whatContextToProvide: z
                  .string()
                  .describe(
                    "1 short sentence explaining what context or tool pointer the user should add to answer this",
                  ),
                suggestedNoteTitle: z
                  .string()
                  .describe(
                    "Short title for the context note, e.g. 'Smart contracts & upgrade security'",
                  ),
                starterNoteTemplate: z
                  .string()
                  .describe(
                    "2-3 sentence editable starter note prompt with placeholders or extracted facts the user can confirm",
                  ),
              }),
            )
            .min(1)
            .max(5),
          extractedDocBookmarks: z
            .array(
              z.object({
                label: z.string(),
                target: z.string(),
                note: z.string(),
              }),
            )
            .max(6),
        }),
      }),
      prompt: `Analyze these workplace messages or documents (${options.sourceLabel}) for ${options.userRoleContext || "a team member"}.
Spot the recurring or high-value questions coworkers ask them, and tell them clearly what context, rules, or repo/doc bookmarks they should add to their Skill Card so teammates' AI can answer these automatically.

Messages / Docs Sample:
${sample}

Rules:
- Plain everyday English, no em-dashes.
- Make \`starterNoteTemplate\` immediately helpful so the user only needs 15 seconds to tweak or confirm the details.`,
    });

    const mergedBookmarks = [
      ...(options.seedBookmarks || []),
      ...output.extractedDocBookmarks,
    ].slice(0, 6);

    return {
      sourceLabel: options.sourceLabel,
      typicalQuestions: output.typicalQuestions,
      extractedDocBookmarks: mergedBookmarks,
    };
  } catch {
    // Clean deterministic fallback if LLM key is offline
    const lines = sample
      .split(/\n+/)
      .map((l) => l.trim())
      .filter((l) => l.includes("?"))
      .slice(0, 4);

    return {
      sourceLabel: options.sourceLabel,
      typicalQuestions: lines.map((q, idx) => ({
        question: q,
        askedByOrWhere: options.sourceLabel,
        whatContextToProvide:
          "Add a short note explaining how this works and which repo or folder holds the source of truth.",
        suggestedNoteTitle: `Context Note ${idx + 1}`,
        starterNoteTemplate: `Question teammates ask: "${q}"\nHow it works:\nWhere to check (repo/folder): `,
      })),
      extractedDocBookmarks: options.seedBookmarks || [],
    };
  }
}
