/**
 * @title GitHub Live Discovery & Permission Checker
 * @notice Scans repositories during Card creation and verifies recipient-scoped Read access.
 * @dev Never uses a card owner's token on behalf of a recipient.
 */
import { generateText, Output } from "ai";
import { z } from "zod";
import { getFastStructuredModel } from "@/lib/ai/models";

interface GitHubRepoSummary {
  fullName: string;
  description: string;
  private: boolean;
  htmlUrl: string;
  updatedAt: string;
  language: string | null;
  topics: string[];
  readmeExcerpt?: string;
}

/**
 * @notice Builds standard GitHub REST API headers with an optional user token.
 * @param token Optional user-scoped GitHub OAuth or personal access token.
 * @return HTTP header map.
 */
function ghHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "TeamCheatSheet-Capability-Cards",
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

/**
 * @notice Validates a GitHub personal access token or OAuth token against `/user`.
 * @param token User-provided GitHub token.
 * @return Validation status and GitHub login handle when valid.
 */
export async function verifyGitHubToken(token: string): Promise<{
  valid: boolean;
  username?: string;
  name?: string;
  error?: string;
}> {
  try {
    const res = await fetch("https://api.github.com/user", {
      headers: ghHeaders(token),
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        valid: false,
        error: `GitHub returned ${res.status}. Check that your token is valid.`,
      };
    }
    const data = (await res.json()) as { login: string; name?: string };
    return { valid: true, username: data.login, name: data.name };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : "Failed to reach GitHub API",
    };
  }
}

/**
 * @notice Discovers candidate GitHub repositories and generates plain-English card suggestions.
 * @param options User token, optional org/repo filter, and interview context.
 * @return Discovered repository metadata plus AI recommendations.
 */
export async function discoverGitHubRepositories(options: {
  userToken?: string;
  ownerOrOrgQuery?: string;
  domainContext?: string;
}) {
  const headers = ghHeaders(options.userToken);
  let reposRaw: Array<Record<string, unknown>> = [];

  if (options.ownerOrOrgQuery?.trim()) {
    const target = options.ownerOrOrgQuery.trim();
    if (target.includes("/")) {
      const r = await fetch(`https://api.github.com/repos/${target}`, {
        headers,
        cache: "no-store",
      });
      if (r.ok) {
        reposRaw = [(await r.json()) as Record<string, unknown>];
      }
    } else {
      const orgRes = await fetch(
        `https://api.github.com/users/${encodeURIComponent(target)}/repos?sort=updated&per_page=8`,
        { headers, cache: "no-store" },
      );
      if (orgRes.ok) {
        reposRaw = (await orgRes.json()) as Array<Record<string, unknown>>;
      }
    }
  } else if (options.userToken) {
    const userRes = await fetch(
      "https://api.github.com/user/repos?sort=updated&per_page=8&affiliation=owner,collaborator,organization_member",
      { headers, cache: "no-store" },
    );
    if (userRes.ok) {
      reposRaw = (await userRes.json()) as Array<Record<string, unknown>>;
    }
  }

  const repos: GitHubRepoSummary[] = await Promise.all(
    reposRaw.slice(0, 6).map(async (r) => {
      const fullName = String(r.full_name || "");
      let readmeExcerpt = "";
      try {
        const readmeRes = await fetch(
          `https://api.github.com/repos/${fullName}/readme`,
          { headers, cache: "no-store" },
        );
        if (readmeRes.ok) {
          const readmeJson = (await readmeRes.json()) as { content?: string };
          if (readmeJson.content) {
            readmeExcerpt = Buffer.from(readmeJson.content, "base64")
              .toString("utf8")
              .slice(0, 700);
          }
        }
      } catch {
        // Ignore missing README
      }

      return {
        fullName,
        description: String(r.description || "No description provided"),
        private: Boolean(r.private),
        htmlUrl: String(r.html_url || `https://github.com/${fullName}`),
        updatedAt: String(r.updated_at || ""),
        language: r.language ? String(r.language) : null,
        topics: Array.isArray(r.topics) ? r.topics.map(String) : [],
        readmeExcerpt,
      };
    }),
  );

  if (repos.length === 0) {
    return {
      repos: [],
      aiSuggestions: null,
    };
  }

  try {
    const { output } = await generateText({
      model: getFastStructuredModel(),
      output: Output.object({
        schema: z.object({
          recommendedRepos: z.array(
            z.object({
              fullName: z.string(),
              whyItMatters: z.string(),
              suggestedQuestions: z.array(z.string()),
            }),
          ),
          summaryNote: z.string(),
        }),
      }),
      prompt: `You are helping an employee build an AI Capability Card so coworkers know which GitHub repos matter and what questions they can ask.
Context shared so far: ${options.domainContext || "General engineering and architecture context"}

Discovered GitHub repositories:
${repos
  .map(
    (r) =>
      `- ${r.fullName} (${r.language || "mixed"}, ${r.private ? "private" : "public"}): ${r.description}\n  README excerpt: ${r.readmeExcerpt || "n/a"}`,
  )
  .join("\n\n")}

Pick the most useful repos for the Capability Card, explain briefly why each matters, and suggest 1-2 questions a coworker might ask.`,
    });

    return {
      repos,
      aiSuggestions: output,
    };
  } catch {
    return {
      repos,
      aiSuggestions: null,
    };
  }
}

/**
 * @notice Verifies whether the signed-in recipient has Read access to each listed GitHub repo.
 * @param options Repository `owner/repo` list and optional recipient GitHub token.
 * @return Per-repository access check results and optional README snippets.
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
      const repo = rawRepo.trim().replace(/^https?:\/\/github\.com\//i, "");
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
