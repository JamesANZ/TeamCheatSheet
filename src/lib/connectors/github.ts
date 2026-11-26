/**
 * @title GitHub Live Discovery, Auto-Retriever & Permission Checker
 * @notice Connects GitHub, lists user orgs, auto-retrieves repo maps + context notes, and verifies recipient Read access.
 * @dev Never uses a card owner's token on behalf of a recipient.
 */
import { generateText, Output } from "ai";
import { z } from "zod";
import { getFastStructuredModel } from "@/lib/ai/models";

export interface GitHubRepoSummary {
  fullName: string;
  description: string;
  private: boolean;
  htmlUrl: string;
  updatedAt: string;
  language: string | null;
  topics: string[];
  topLevelPaths?: string;
  readmeExcerpt?: string;
}

export interface AutoPopulatedGitHubBundle {
  whatLivesHereSummary: string;
  roleOwnershipSummary: string;
  repoBookmarks: Array<{
    fullName: string;
    label: string;
    whatItCovers: string;
    recommended: boolean;
  }>;
  contextNoteTitle: string;
  contextNoteMarkdown: string;
}

function ghHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "TeamCheatSheet-Skill-Cards",
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

export async function verifyGitHubToken(token: string): Promise<{
  valid: boolean;
  username?: string;
  name?: string;
  orgs?: string[];
  error?: string;
}> {
  try {
    const [userRes, orgsRes] = await Promise.all([
      fetch("https://api.github.com/user", {
        headers: ghHeaders(token),
        cache: "no-store",
      }),
      fetch("https://api.github.com/user/orgs?per_page=30", {
        headers: ghHeaders(token),
        cache: "no-store",
      }),
    ]);

    if (!userRes.ok) {
      return {
        valid: false,
        error: `GitHub returned ${userRes.status}. Check that your token is valid.`,
      };
    }

    const data = (await userRes.json()) as { login: string; name?: string };
    let orgs: string[] = [];
    if (orgsRes.ok) {
      const orgList = (await orgsRes.json()) as Array<{ login?: string }>;
      if (Array.isArray(orgList)) {
        orgs = orgList.map((o) => String(o.login || "")).filter(Boolean);
      }
    }

    return { valid: true, username: data.login, name: data.name, orgs };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : "Failed to reach GitHub API",
    };
  }
}

export async function listUserGitHubOrgs(token?: string): Promise<string[]> {
  if (!token?.trim()) return [];
  try {
    const res = await fetch("https://api.github.com/user/orgs?per_page=50", {
      headers: ghHeaders(token),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{ login?: string }>;
    return Array.isArray(data)
      ? data.map((o) => String(o.login || "")).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export async function fetchVerifiedGitHubEmails(token?: string): Promise<{
  primaryEmail?: string;
  verifiedEmails: string[];
}> {
  if (!token?.trim()) return { verifiedEmails: [] };
  try {
    const res = await fetch("https://api.github.com/user/emails", {
      headers: ghHeaders(token),
      cache: "no-store",
    });
    if (!res.ok) return { verifiedEmails: [] };
    const data = (await res.json()) as Array<{
      email?: string;
      verified?: boolean;
      primary?: boolean;
    }>;
    if (!Array.isArray(data)) return { verifiedEmails: [] };

    const verifiedRows = data.filter(
      (row) => Boolean(row?.email) && row.verified === true,
    );
    const verifiedEmails = Array.from(
      new Set(
        verifiedRows.map((row) => String(row.email).trim().toLowerCase()),
      ),
    );
    const primaryRow =
      verifiedRows.find((row) => row.primary) ||
      verifiedRows.find(
        (row) => !String(row.email).endsWith("@users.noreply.github.com"),
      ) ||
      verifiedRows[0];

    return {
      primaryEmail: primaryRow?.email
        ? String(primaryRow.email).trim().toLowerCase()
        : undefined,
      verifiedEmails,
    };
  } catch {
    return { verifiedEmails: [] };
  }
}

function normalizeGitHubTarget(raw?: string): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^@/, "")
    .replace(/\/+$/, "");
}

function buildDeterministicFallbackBundle(
  repos: GitHubRepoSummary[],
  targetLabel: string,
): AutoPopulatedGitHubBundle {
  const repoBookmarks = repos.map((r, idx) => ({
    fullName: r.fullName,
    label: r.fullName.split("/").pop() || r.fullName,
    whatItCovers:
      r.description && r.description !== "No description provided"
        ? r.description
        : `${r.language || "Code"} repository${r.topLevelPaths ? ` (${r.topLevelPaths.slice(0, 80)})` : ""}`,
    recommended: idx < 6,
  }));

  const topNames = repoBookmarks
    .slice(0, 4)
    .map((b) => b.fullName)
    .join(", ");

  const markdownLines = [
    `Repository map retrieved from GitHub${targetLabel ? ` (${targetLabel})` : ""}:`,
    "",
    ...repoBookmarks.map((b) => `- ${b.fullName}: ${b.whatItCovers}`),
    "",
    "Guidance for teammates: Connect your company GitHub account in Claude, ChatGPT, or Copilot and inspect the repositories above based on the topic of your question.",
  ];

  return {
    whatLivesHereSummary: `Source code, configs, and READMEs across ${topNames}`,
    roleOwnershipSummary: `Maintains and works across ${topNames}.`,
    repoBookmarks,
    contextNoteTitle: `GitHub Repository Map${targetLabel ? ` (${targetLabel})` : ""}`,
    contextNoteMarkdown: markdownLines.join("\n"),
  };
}

/**
 * @notice Discovers GitHub repositories (org, user, single repo, or authenticated user's repos) and auto-generates bookmarks & context notes.
 */
export async function discoverGitHubRepositories(options: {
  userToken?: string;
  ownerOrOrgQuery?: string;
  domainContext?: string;
}) {
  const headers = ghHeaders(options.userToken);
  let reposRaw: Array<Record<string, unknown>> = [];
  const target = normalizeGitHubTarget(options.ownerOrOrgQuery);

  if (target) {
    // Allow comma-separated targets if user typed e.g. "APlusFinance, other-org/repo"
    const targets = target
      .split(",")
      .map((s) => normalizeGitHubTarget(s))
      .filter(Boolean)
      .slice(0, 4);

    for (const item of targets) {
      if (item.includes("/")) {
        const r = await fetch(`https://api.github.com/repos/${item}`, {
          headers,
          cache: "no-store",
        });
        if (r.ok) {
          reposRaw.push((await r.json()) as Record<string, unknown>);
        }
      } else {
        // Try /orgs/{org}/repos first so private org repos are included when token is present
        const orgRes = await fetch(
          `https://api.github.com/orgs/${encodeURIComponent(item)}/repos?sort=updated&per_page=12&type=all`,
          { headers, cache: "no-store" },
        );
        if (orgRes.ok) {
          const list = (await orgRes.json()) as Array<Record<string, unknown>>;
          if (Array.isArray(list)) reposRaw.push(...list);
        } else {
          const userRes = await fetch(
            `https://api.github.com/users/${encodeURIComponent(item)}/repos?sort=updated&per_page=12`,
            { headers, cache: "no-store" },
          );
          if (userRes.ok) {
            const list = (await userRes.json()) as Array<
              Record<string, unknown>
            >;
            if (Array.isArray(list)) reposRaw.push(...list);
          }
        }
      }
    }
  } else if (options.userToken) {
    const userRes = await fetch(
      "https://api.github.com/user/repos?sort=updated&per_page=12&affiliation=owner,collaborator,organization_member",
      { headers, cache: "no-store" },
    );
    if (userRes.ok) {
      reposRaw = (await userRes.json()) as Array<Record<string, unknown>>;
    }
  }

  // Deduplicate by full_name
  const seen = new Set<string>();
  const uniqueRaw = reposRaw.filter((r) => {
    const fn = String(r.full_name || "");
    if (!fn || seen.has(fn)) return false;
    seen.add(fn);
    return true;
  });

  const repos: GitHubRepoSummary[] = await Promise.all(
    uniqueRaw.slice(0, 10).map(async (r) => {
      const fullName = String(r.full_name || "");
      let readmeExcerpt = "";
      let topLevelPaths = "";

      try {
        const [readmeRes, contentsRes] = await Promise.all([
          fetch(`https://api.github.com/repos/${fullName}/readme`, {
            headers,
            cache: "no-store",
          }),
          fetch(`https://api.github.com/repos/${fullName}/contents`, {
            headers,
            cache: "no-store",
          }),
        ]);

        if (readmeRes.ok) {
          const readmeJson = (await readmeRes.json()) as { content?: string };
          if (readmeJson.content) {
            readmeExcerpt = Buffer.from(readmeJson.content, "base64")
              .toString("utf8")
              .slice(0, 750);
          }
        }

        if (contentsRes.ok) {
          const items = (await contentsRes.json()) as Array<{
            name?: string;
            type?: string;
          }>;
          if (Array.isArray(items)) {
            topLevelPaths = items
              .slice(0, 18)
              .map((i) => `${i.name}${i.type === "dir" ? "/" : ""}`)
              .join(", ");
          }
        }
      } catch {
        // Optional metadata
      }

      return {
        fullName,
        description: String(r.description || "No description provided"),
        private: Boolean(r.private),
        htmlUrl: String(r.html_url || `https://github.com/${fullName}`),
        updatedAt: String(r.updated_at || ""),
        language: r.language ? String(r.language) : null,
        topics: Array.isArray(r.topics) ? r.topics.map(String) : [],
        topLevelPaths,
        readmeExcerpt,
      };
    }),
  );

  if (repos.length === 0) {
    return {
      repos: [],
      aiSuggestions: null,
      autoPopulated: null,
    };
  }

  const fallbackBundle = buildDeterministicFallbackBundle(repos, target);

  try {
    const { output } = await generateText({
      model: getFastStructuredModel(),
      output: Output.object({
        schema: z.object({
          whatLivesHereSummary: z
            .string()
            .describe(
              "1 concise sentence summarizing what lives across these GitHub repos",
            ),
          roleOwnershipSummary: z
            .string()
            .describe(
              "1-2 plain-English sentences describing the systems/code owned based on these repos",
            ),
          repoBookmarks: z.array(
            z.object({
              fullName: z.string(),
              label: z
                .string()
                .describe(
                  "Short human label, e.g. 'Smart Contracts' or 'Backend API'",
                ),
              whatItCovers: z
                .string()
                .describe(
                  "Plain-English explanation of what questions or part of the system this repo covers",
                ),
              recommended: z.boolean(),
            }),
          ),
          contextNoteTitle: z.string(),
          contextNoteMarkdown: z
            .string()
            .describe(
              "Concise plain-English repository map and architecture note telling teammates and their AI which repo covers what and how things fit together",
            ),
          suggestedQuestions: z.array(z.string()),
        }),
      }),
      prompt: `Analyze these GitHub repositories to auto-fill an employee's Skill Card profile, repository bookmarks, and context notes so non-technical teammates (and their Claude/ChatGPT) know what each repo is for.
User context: ${options.domainContext || "Engineering & technical systems"}

Discovered GitHub repositories:
${repos
  .map(
    (r) =>
      `- ${r.fullName} (${r.language || "mixed"}, ${r.private ? "private" : "public"}): ${r.description}\n  Top-level files: ${r.topLevelPaths || "n/a"}\n  README excerpt: ${r.readmeExcerpt || "n/a"}`,
  )
  .join("\n\n")}

Rules:
- Use clear, plain English without em-dashes.
- Clearly distinguish which repo is for smart contracts, backend, frontend, SDKs, docs, or infra based on the files and READMEs.`,
    });

    return {
      repos,
      aiSuggestions: {
        summaryNote: output.whatLivesHereSummary,
        recommendedRepos: output.repoBookmarks
          .filter((b) => b.recommended)
          .map((b) => ({
            fullName: b.fullName,
            whyItMatters: b.whatItCovers,
            suggestedQuestions: output.suggestedQuestions.slice(0, 2),
          })),
      },
      autoPopulated: {
        whatLivesHereSummary: output.whatLivesHereSummary,
        roleOwnershipSummary: output.roleOwnershipSummary,
        repoBookmarks: output.repoBookmarks,
        contextNoteTitle: output.contextNoteTitle,
        contextNoteMarkdown: output.contextNoteMarkdown,
      } satisfies AutoPopulatedGitHubBundle,
    };
  } catch {
    return {
      repos,
      aiSuggestions: {
        summaryNote: fallbackBundle.whatLivesHereSummary,
        recommendedRepos: fallbackBundle.repoBookmarks.map((b) => ({
          fullName: b.fullName,
          whyItMatters: b.whatItCovers,
          suggestedQuestions: [],
        })),
      },
      autoPopulated: fallbackBundle,
    };
  }
}

/**
 * @notice Verifies whether the signed-in recipient has Read access to each listed GitHub repo.
 */
export async function checkRecipientRepoPermissions(options: {
  repos: string[];
  userToken?: string;
}): Promise<
  Array<{
    repo: string;
    accessible: boolean;
    visibility?: "public" | "private";
    reason: string;
    description?: string;
    readmeSnippet?: string;
    htmlUrl?: string;
  }>
> {
  const headers = ghHeaders(options.userToken);

  return Promise.all(
    options.repos.slice(0, 5).map(async (rawRepo) => {
      const repo = normalizeGitHubTarget(rawRepo);
      if (!repo.includes("/")) {
        return {
          repo,
          accessible: false,
          reason: "Repository reference format should be owner/repo.",
        };
      }

      try {
        const res = await fetch(`https://api.github.com/repos/${repo}`, {
          headers,
          cache: "no-store",
        });

        if (res.status === 404 || res.status === 403 || res.status === 401) {
          return {
            repo,
            accessible: false,
            reason: options.userToken
              ? `Your connected GitHub account does not have Read access to ${repo}.`
              : `Private repository (${repo}). Connect your work GitHub account or request Read access to inspect live code.`,
          };
        }

        if (!res.ok) {
          return {
            repo,
            accessible: false,
            reason: `GitHub returned status ${res.status} for ${repo}.`,
          };
        }

        const repoData = (await res.json()) as {
          private?: boolean;
          description?: string;
          html_url?: string;
        };

        let readmeSnippet = "";
        let topLevelPaths = "";
        try {
          const [readmeRes, contentsRes] = await Promise.all([
            fetch(`https://api.github.com/repos/${repo}/readme`, {
              headers,
              cache: "no-store",
            }),
            fetch(`https://api.github.com/repos/${repo}/contents`, {
              headers,
              cache: "no-store",
            }),
          ]);
          if (readmeRes.ok) {
            const rJson = (await readmeRes.json()) as { content?: string };
            if (rJson.content) {
              readmeSnippet = Buffer.from(rJson.content, "base64")
                .toString("utf8")
                .slice(0, 600);
            }
          }
          if (contentsRes.ok) {
            const items = (await contentsRes.json()) as Array<{
              name?: string;
              type?: string;
            }>;
            if (Array.isArray(items)) {
              topLevelPaths = items
                .slice(0, 20)
                .map((i) => `${i.name}${i.type === "dir" ? "/" : ""}`)
                .join(", ");
            }
          }
        } catch {
          // Optional README & contents
        }

        const combinedSnippet = [
          topLevelPaths ? `Top-level files/folders: ${topLevelPaths}` : "",
          readmeSnippet ? `README: ${readmeSnippet}` : "",
        ]
          .filter(Boolean)
          .join(" | ");

        return {
          repo,
          accessible: true,
          visibility: repoData.private ? "private" : "public",
          reason: "Verified Read access.",
          description: repoData.description || undefined,
          readmeSnippet: combinedSnippet || undefined,
          htmlUrl: repoData.html_url || `https://github.com/${repo}`,
        };
      } catch {
        return {
          repo,
          accessible: false,
          reason: `Could not reach GitHub to verify ${repo}.`,
        };
      }
    }),
  );
}
