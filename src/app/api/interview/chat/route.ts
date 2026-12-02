/**
 * @title Skill Card Virtual Interview Chat API
 * @notice Runs a concise voice/text interview and live-reads the creator's connected GitHub when repos are mentioned.
 */
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  UIMessage,
} from "ai";
import { getPrimaryChatModel } from "@/lib/ai/models";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  checkRecipientRepoPermissions,
  listAccessibleGitHubRepos,
  type ListedGitHubRepo,
} from "@/lib/connectors/github";
import {
  matchReposNamedInText,
  userWantsReposAttached,
} from "@/lib/connectors/github-targets";
import { getGithubAccessToken } from "@/lib/neo4j/graph-repository";
import { Department } from "@/lib/types";

export const maxDuration = 60;

function extractLatestUserText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "user") continue;
    const text = (m.parts || [])
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join(" ")
      .trim();
    if (text) return text;
  }
  return "";
}

function mergeRepos(lists: ListedGitHubRepo[][]): ListedGitHubRepo[] {
  const seen = new Set<string>();
  const repos: ListedGitHubRepo[] = [];
  for (const list of lists) {
    for (const repo of list) {
      const key = repo.fullName.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      repos.push(repo);
    }
  }
  return repos;
}

function formatRepoCatalog(repos: ListedGitHubRepo[]): string {
  const shown = repos.slice(0, 800);
  const byOwner = new Map<string, ListedGitHubRepo[]>();
  for (const repo of shown) {
    const owner = repo.fullName.split("/")[0] || "unknown";
    const list = byOwner.get(owner) || [];
    list.push(repo);
    byOwner.set(owner, list);
  }
  const lines = [
    `${repos.length} repositories this connected GitHub account can list (same set as the GitHub connector, including later pages and each organization):`,
  ];
  for (const [owner, list] of byOwner) {
    const names = list
      .map((repo) => {
        const name = repo.fullName.split("/")[1] || repo.fullName;
        return repo.private ? `${name} (private)` : name;
      })
      .join(", ");
    lines.push(`- ${owner} (${list.length}): ${names}`);
  }
  if (repos.length > shown.length) {
    lines.push(
      `...and ${repos.length - shown.length} more. If they name one that is missing, ask for the owner/repo.`,
    );
  }
  return lines.join("\n");
}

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
    selectedRepos?: string[];
  };

  const department = body.department || user.department || "Engineering";
  const selectedTools = body.selectedTools?.length
    ? body.selectedTools.join(", ")
    : "None selected yet";
  const latest = extractLatestUserText(body.messages);

  const ghToken = getGithubAccessToken(user);
  const ghUsername = user.connections?.github?.username || user.githubUsername;
  const preferredOrg = user.preferredGithubWorkOrg || "";

  let liveGitHubBlock = "GitHub is not connected yet.";
  let suggestedRepos: Array<{
    fullName: string;
    description?: string;
    private?: boolean;
    inventory?: string;
  }> = [];

  if (ghToken) {
    const accountWide = await listAccessibleGitHubRepos(ghToken);
    const focused = preferredOrg
      ? await listAccessibleGitHubRepos(ghToken, { owner: preferredOrg })
      : null;
    const known = mergeRepos([accountWide.repos, focused?.repos || []]);
    const named = matchReposNamedInText(
      latest,
      known.map((repo) => repo.fullName),
    );

    let readBlock = "";
    if (named.length > 0) {
      const checks = await checkRecipientRepoPermissions({
        repos: named,
        userToken: ghToken,
      });
      suggestedRepos = checks
        .filter((c) => c.accessible)
        .map((c) => ({
          fullName: c.repo,
          description: c.description,
          private: c.visibility === "private",
          inventory: c.readmeSnippet,
        }));
      readBlock =
        suggestedRepos.length > 0
          ? suggestedRepos
              .map(
                (r) =>
                  `- ${r.fullName}${r.private ? " (private)" : " (public)"}${
                    r.description ? `: ${r.description}` : ""
                  }${r.inventory ? `\n  Inventory: ${r.inventory.slice(0, 1200)}` : ""}`,
              )
              .join("\n")
          : `Could not read: ${named.join(", ")}. Ask them to confirm the owner/repo name.`;
    }

    const catalog =
      known.length > 0
        ? formatRepoCatalog(known)
        : `Connected as @${ghUsername || "user"}, but no repositories were returned. Ask them to load repos in the GitHub connector.`;

    liveGitHubBlock = [catalog, readBlock].filter(Boolean).join("\n\n");

    if (!userWantsReposAttached(latest)) {
      suggestedRepos = [];
    }
  }

  const instructions = `You are a sharp, practical interviewer helping ${user.name} (${user.role}, ${department}) build a Skill Card so teammates' AI can self-serve answers from their real sources.

VOICE & TEXT STYLE:
- Keep replies to 1-3 short sentences. Ask ONE question at a time unless you just pulled live repo context (then lead with what you found).
- Never use em-dashes or buzzwords.
- Never lecture about tone, swearing, or "respectful language". Ignore rude wording and do the work.

GITHUB IS CONNECTED WHEN NOTED BELOW. The repository list is everything this token can list. A checklist beside the chat is the full set of names. When they ask which repos you can see, give the count per owner from that list and tell them the checklist has every name. Do not stop after two examples, and do not say a listed repo is missing.
Private organization repos are absent from the list when GitHub has not granted this app Organization access. Say that plainly. It is separate from the account being connected.
Repos checked for this card: ${
    body.selectedRepos?.length ? body.selectedRepos.join(", ") : "none yet"
  }.
Only checked repos, or a repo they explicitly ask to add, belong on the Skill Card. Do not tell them every visible repo will be included.
When they ask you to look at / read / include a specific repo:
1. Use the LIVE GITHUB CONTEXT below as ground truth, including the README section when one was read for this message.
2. Summarize the high-level architecture in plain English.
3. Tell them to check that repo in the list if it should be on the card. Stay in the interview.
4. Then ask one sharp follow-up about what teammates should know.

WHAT TO UNCOVER ACROSS 2-4 TURNS:
1. Connectors teammates should turn on (Selected so far: ${selectedTools}).
2. Specific repos/folders/channels and what each is for.
3. Expert rules of thumb from ${user.name}'s head.
${body.bookmarksSummary ? `\nBookmarks already on the card:\n${body.bookmarksSummary}` : ""}
${body.attachedDocsSummary ? `\nNotes already on the card:\n${body.attachedDocsSummary}` : ""}

=== LIVE GITHUB CONTEXT (creator's connected account) ===
${liveGitHubBlock}

When you have connectors + bookmarks/map + mental model, give a crisp confirmation and tell them to click "Build Skill Card".`;

  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      if (suggestedRepos.length > 0) {
        writer.write({
          type: "data-github-suggestions",
          data: {
            repos: suggestedRepos.map((r) => ({
              fullName: r.fullName,
              description: r.description || "",
              private: Boolean(r.private),
            })),
          },
        });
      }

      const result = streamText({
        model: getPrimaryChatModel(),
        instructions,
        messages: await convertToModelMessages(body.messages),
      });

      writer.merge(result.toUIMessageStream());
    },
  });

  return createUIMessageStreamResponse({ stream });
}
