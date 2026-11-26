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
 */
export function resolveScopedGitHubRepos(options: {
  resources: string[];
  bookmarks?: Array<{ toolKey?: string; target?: string; label?: string }>;
}): string[] {
  const resources = options.resources
    .map((r) => normalizeGitHubTarget(r))
    .filter(Boolean);
  const bookmarkRepos = (options.bookmarks || [])
    .filter((b) => !b.toolKey || b.toolKey === "github")
    .map((b) => normalizeGitHubTarget(b.target))
    .filter((t) => t.includes("/"));

  const directRepos = resources.filter((r) => r.includes("/"));
  const orgNames = new Set(
    resources.filter((r) => !r.includes("/")).map((r) => r.toLowerCase()),
  );

  const out: string[] = [...directRepos];
  const pushUnique = (repo: string) => {
    if (!repo.includes("/")) return;
    if (!out.some((r) => r.toLowerCase() === repo.toLowerCase())) {
      out.push(repo);
    }
  };

  if (orgNames.size > 0) {
    for (const bm of bookmarkRepos) {
      const org = bm.split("/")[0]?.toLowerCase();
      if (org && orgNames.has(org)) pushUnique(bm);
    }
  } else if (directRepos.length === 0) {
    for (const bm of bookmarkRepos) pushUnique(bm);
  }

  return out.slice(0, 5);
}
