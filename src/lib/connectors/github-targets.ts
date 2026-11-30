/**
 * @title GitHub Target Normalization & Live Scope Resolver
 * @notice Pure helpers that turn connector resources + bookmarks into owner/repo live-read targets.
 */

export function normalizeGitHubTarget(raw?: string): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^@/, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
}

/**
 * @notice Turns card connector resources + bookmarks into concrete owner/repo targets for live reads.
 * @dev Org-only resources (e.g. "aplusfinance") expand via matching GitHub bookmarks like "aplusfinance/contracts".
 * When `question` is set, repos that match words in the question (e.g. "website repo") are ranked first.
 */
export function resolveScopedGitHubRepos(options: {
  resources: string[];
  bookmarks?: Array<{ toolKey?: string; target?: string; label?: string }>;
  question?: string;
}): string[] {
  const resources = options.resources
    .map((r) => normalizeGitHubTarget(r))
    .filter(Boolean);
  const bookmarkRepos = (options.bookmarks || [])
    .filter((b) => !b.toolKey || b.toolKey === "github")
    .map((b) => normalizeGitHubTarget(b.target || b.label))
    .filter((t) => t.includes("/"));

  const directRepos = resources.filter((r) => r.includes("/"));
  const orgNames = new Set(
    resources.filter((r) => !r.includes("/")).map((r) => r.toLowerCase()),
  );

  const out: string[] = [];
  const pushUnique = (repo: string) => {
    if (!repo.includes("/")) return;
    if (!out.some((r) => r.toLowerCase() === repo.toLowerCase())) {
      out.push(repo);
    }
  };

  for (const repo of directRepos) pushUnique(repo);

  // Always pull matching bookmarks: org-scoped when an org was listed, otherwise all
  // github bookmarks when the connector has no concrete owner/repo yet.
  if (orgNames.size > 0) {
    for (const bm of bookmarkRepos) {
      const org = bm.split("/")[0]?.toLowerCase();
      if (org && orgNames.has(org)) pushUnique(bm);
    }
  } else {
    for (const bm of bookmarkRepos) pushUnique(bm);
  }

  const question = (options.question || "").toLowerCase();
  if (!question || out.length <= 1) {
    return out.slice(0, 5);
  }

  const tokens = question
    .split(/[^a-z0-9._-]+/i)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length >= 3 && t !== "repo" && t !== "github");

  const scored = out.map((repo) => {
    const lower = repo.toLowerCase();
    const name = lower.split("/")[1] || lower;
    let score = 0;
    for (const token of tokens) {
      if (name === token) score += 5;
      else if (name.includes(token) || token.includes(name)) score += 3;
      else if (lower.includes(token)) score += 1;
    }
    return { repo, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.repo).slice(0, 5);
}
