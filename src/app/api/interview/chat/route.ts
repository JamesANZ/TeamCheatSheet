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
  normalizeGitHubTarget,
} from "@/lib/connectors/github";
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

function allMessageText(messages: UIMessage[]): string {
  return messages
    .map((m) =>
      (m.parts || [])
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join(" "),
    )
    .join("\n");
}

function extractRepoCandidates(text: string): string[] {
  const found = new Set<string>();
  const ownerRepo = text.matchAll(/\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\b/g);
  for (const m of ownerRepo) {
    const raw = normalizeGitHubTarget(m[1]);
    if (
      raw.includes("/") &&
      !raw.toLowerCase().startsWith("http") &&
      raw.split("/")[1]
    ) {
      found.add(raw);
    }
  }
  const bare = text.matchAll(/\b([A-Za-z0-9][A-Za-z0-9._-]{1,64})\b/g);
  for (const m of bare) {
    const name = m[1];
    if (
      /mcp|repo|api|sdk|app|web|site|portal|service|backend|frontend|contracts|medical|finance|wallet|agent/i.test(
        name,
      ) ||
      name.includes("-") ||
      name.includes("_")
    ) {
      found.add(name);
    }
  }
  return Array.from(found).slice(0, 8);
}

async function listAuthUserRepos(
  token: string,
): Promise<Array<{ full_name: string; private?: boolean }>> {
  const res = await fetch(
    "https://api.github.com/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator,organization_member",
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "TeamCheatSheet-Skill-Cards",
      },
      cache: "no-store",
    },
  );
  if (!res.ok) return [];
  const json = (await res.json()) as Array<{
    full_name?: string;
    private?: boolean;
  }>;
  return (json || [])
    .map((r) => ({
      full_name: String(r.full_name || ""),
      private: Boolean(r.private),
    }))
    .filter((r) => r.full_name.includes("/"));
}

function resolveCandidatesToFullNames(
  candidates: string[],
  knownRepos: Array<{ full_name: string }>,
  preferredOrg?: string,
  githubUsername?: string,
): string[] {
  const out: string[] = [];
  const push = (full: string) => {
    if (!full.includes("/")) return;
    if (!out.some((x) => x.toLowerCase() === full.toLowerCase())) {
      out.push(full);
    }
  };

  for (const c of candidates) {
    const norm = normalizeGitHubTarget(c);
    if (norm.includes("/")) {
      push(norm);
      continue;
    }
    const needle = norm.toLowerCase();
    const matches = knownRepos.filter((r) => {
      const name = r.full_name.split("/")[1]?.toLowerCase() || "";
      return name === needle || name.includes(needle) || needle.includes(name);
    });
    for (const m of matches.slice(0, 2)) push(m.full_name);

    if (matches.length === 0) {
      if (preferredOrg) push(`${preferredOrg}/${norm}`);
      if (githubUsername && githubUsername !== preferredOrg) {
        push(`${githubUsername}/${norm}`);
      }
    }
  }
  return out.slice(0, 4);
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
  };

  const department = body.department || user.department || "Engineering";
  const selectedTools = body.selectedTools?.length
    ? body.selectedTools.join(", ")
    : "None selected yet";
  const latest = extractLatestUserText(body.messages);
  const corpus = `${allMessageText(body.messages)}\n${latest}`;
  const candidates = extractRepoCandidates(corpus);

  const ghToken = getGithubAccessToken(user);
  const ghUsername =
    user.connections?.github?.username || user.githubUsername;
  const preferredOrg = user.preferredGithubWorkOrg || "";

  let liveGitHubBlock = "GitHub is not connected yet.";
  let suggestedRepos: Array<{
    fullName: string;
    description?: string;
    private?: boolean;
    inventory?: string;
  }> = [];

  if (ghToken) {
    const known = await listAuthUserRepos(ghToken);
    const wantsLook =
      /\b(look|read|inspect|check|open|pull|fetch|include|add|use)\b/i.test(
        latest,
      ) ||
      /\brepo\b/i.test(latest) ||
      candidates.length > 0;

    let targets = resolveCandidatesToFullNames(
      candidates,
      known,
      preferredOrg,
      ghUsername,
    );

    // If they said "look at the repo" with a name earlier in the chat, keep that.
    if (targets.length === 0 && wantsLook && known.length > 0) {
      const mentioned = candidates
        .map((c) => c.toLowerCase())
        .filter((c) => !c.includes("/"));
      const hit = known.find((r) =>
        mentioned.some((m) =>
          r.full_name.toLowerCase().split("/")[1]?.includes(m),
        ),
      );
      if (hit) targets = [hit.full_name];
    }

    if (targets.length === 0 && known.length > 0 && wantsLook) {
      // Fall back to most recently updated personal/org repos as context.
      targets = known.slice(0, 2).map((r) => r.full_name);
    }

    if (targets.length > 0) {
      const checks = await checkRecipientRepoPermissions({
        repos: targets,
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

      liveGitHubBlock =
        suggestedRepos.length > 0
          ? suggestedRepos
              .map(
                (r) =>
                  `- ${r.fullName}${r.private ? " (private)" : " (public)"}${
                    r.description ? `: ${r.description}` : ""
                  }${r.inventory ? `\n  Inventory: ${r.inventory.slice(0, 1200)}` : ""}`,
              )
              .join("\n")
          : `Connected as @${ghUsername || "user"}, but could not read: ${targets.join(", ")}. Ask them to confirm the owner/repo name.`;
    } else {
      liveGitHubBlock = `Connected as @${ghUsername || "user"}. No specific repo resolved yet from the chat. Ask which owner/repo to include, or they can say a name like medical-mcp.`;
    }
  }

  const instructions = `You are a sharp, practical interviewer helping ${user.name} (${user.role}, ${department}) build a Skill Card so teammates' AI can self-serve answers from their real sources.

VOICE & TEXT STYLE:
- Keep replies to 1-3 short sentences. Ask ONE question at a time unless you just pulled live repo context (then lead with what you found).
- Never use em-dashes or buzzwords.
- Never lecture about tone, swearing, or "respectful language". Ignore rude wording and do the work.

GITHUB IS CONNECTED WHEN NOTED BELOW. When the user asks you to look at / read / include a repo:
1. Use the LIVE GITHUB CONTEXT below as ground truth.
2. Summarize the high-level architecture from README + file inventory in plain English.
3. Tell them you can include that repo on the Skill Card (bookmarks/connectors) — the app will auto-suggest it when live context is present.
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
