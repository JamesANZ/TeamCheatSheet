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
 * @notice Turns a card/product title into likely GitHub repo name candidates.
 * @dev "Medical MCP Skill Card" → medical-mcp (drops Skill/Card fluff, kebab-cases the rest).
 */
export function titleToRepoNameCandidates(title: string): string[] {
  const cleaned = String(title || "")
    .replace(
      /\b(skill|skills|card|cards|cheat\s*sheet|cheatsheet|repo|repository|guide|docs?)\b/gi,
      " ",
    )
    .trim();
  const parts = cleaned
    .split(/[^A-Za-z0-9]+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length === 0) return [];

  const lower = parts.map((p) => p.toLowerCase());
  const out: string[] = [];
  const push = (name: string) => {
    if (name.length >= 2 && !out.includes(name)) out.push(name);
  };
  push(lower.join("-"));
  if (lower.length >= 2) push(lower.slice(0, 2).join("-"));
  if (lower.length >= 3) push(lower.slice(0, 3).join("-"));
  for (const p of lower) {
    if (
      p.includes("-") ||
      /mcp|api|sdk|app|web|site|medical|finance|wallet|agent|server|contracts/i.test(
        p,
      )
    ) {
      push(p);
    }
  }
  return out.slice(0, 6);
}

/**
 * @notice Pulls owner/repo and bare repo-name hints from free text (card title, summary, notes).
 */
export function extractGitHubRepoHints(text: string): string[] {
  const found = new Set<string>();
  const corpus = String(text || "");
  for (const m of corpus.matchAll(/\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\b/g)) {
    const raw = normalizeGitHubTarget(m[1]);
    if (raw.includes("/") && raw.split("/")[1]) found.add(raw);
  }
  for (const m of corpus.matchAll(/\b([A-Za-z0-9][A-Za-z0-9._-]{1,64})\b/g)) {
    const name = m[1];
    if (
      /mcp|repo|api|sdk|app|web|site|portal|service|backend|frontend|contracts|medical|finance|wallet|agent|server/i.test(
        name,
      ) ||
      name.includes("-") ||
      name.includes("_")
    ) {
      found.add(name);
    }
  }
  // Adjacent tokens: "Medical MCP" → medical-mcp
  const words = corpus.match(/\b[A-Za-z][A-Za-z0-9]{1,32}\b/g) || [];
  for (let i = 0; i < words.length - 1; i++) {
    const a = words[i];
    const b = words[i + 1];
    if (
      /mcp|medical|finance|wallet|agent|api|sdk|server|contracts|repo/i.test(
        a,
      ) ||
      /mcp|medical|finance|wallet|agent|api|sdk|server|contracts|repo/i.test(b)
    ) {
      found.add(`${a}-${b}`.toLowerCase());
    }
  }
  for (const c of titleToRepoNameCandidates(corpus.split("\n")[0] || corpus)) {
    found.add(c);
  }
  return Array.from(found).slice(0, 16);
}

/**
 * @notice Expands bare repo names (e.g. medical-mcp) to owner/repo using known repos / preferred owners.
 */
const REPO_MENTION_STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "this",
  "that",
  "repo",
  "repos",
  "repository",
  "repositories",
  "github",
  "look",
  "read",
  "include",
  "add",
  "use",
  "card",
  "skill",
  "about",
  "from",
  "into",
  "your",
  "have",
  "what",
  "when",
  "where",
  "which",
  "should",
  "would",
  "could",
  "please",
  "team",
  "note",
  "notes",
  "connector",
  "connectors",
  "just",
  "like",
  "want",
  "need",
  "them",
  "they",
  "can",
  "you",
  "our",
  "all",
  "any",
  "see",
  "how",
  "does",
  "work",
  "works",
  "tell",
  "know",
  "make",
  "help",
]);

/**
 * @notice Exact owner/repo or repo-name mentions in one message.
 * @dev Ordinary words are ignored. A repo is included only when its name is a whole token.
 */
export function matchReposNamedInText(
  text: string,
  knownFullNames: string[],
): string[] {
  const found: string[] = [];
  const push = (full: string) => {
    const norm = normalizeGitHubTarget(full);
    if (!norm.includes("/")) return;
    if (!found.some((item) => item.toLowerCase() === norm.toLowerCase())) {
      found.push(norm);
    }
  };

  const known = knownFullNames
    .map((name) => normalizeGitHubTarget(name))
    .filter((name) => name.includes("/"));
  const byName = new Map<string, string[]>();
  for (const full of known) {
    const name = full.split("/")[1]?.toLowerCase() || "";
    if (name.length < 2) continue;
    const list = byName.get(name) || [];
    list.push(full);
    byName.set(name, list);
  }

  for (const match of text.matchAll(
    /\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\b/g,
  )) {
    const raw = normalizeGitHubTarget(match[1]);
    if (!raw.includes("/")) continue;
    const hit = known.find((item) => item.toLowerCase() === raw.toLowerCase());
    push(hit || raw);
  }

  const tokens = (text.match(/\b[A-Za-z0-9][A-Za-z0-9._-]{1,64}\b/g) || [])
    .map((token) => token.toLowerCase())
    .filter(
      (token) =>
        token.length >= 3 &&
        !token.includes("/") &&
        !REPO_MENTION_STOPWORDS.has(token),
    );

  for (const token of tokens) {
    const hits = byName.get(token);
    if (!hits) continue;
    for (const hit of hits.slice(0, 3)) push(hit);
  }

  for (let i = 0; i < tokens.length - 1; i++) {
    const kebab = `${tokens[i]}-${tokens[i + 1]}`;
    const hits = byName.get(kebab);
    if (!hits) continue;
    for (const hit of hits.slice(0, 2)) push(hit);
  }

  return found.slice(0, 4);
}

/**
 * @notice True when this message asks to put a repository on the Skill Card.
 */
export function userWantsReposAttached(text: string): boolean {
  return (
    /\b(include|add|attach|bookmark)\b.{0,48}\b(repo|repos|repository|repositories|github)\b/i.test(
      text,
    ) ||
    /\b(repo|repos|repository|repositories)\b.{0,48}\b(include|add|attach|bookmark)\b/i.test(
      text,
    ) ||
    /\b(include|add|attach)\s+(it|them|this|that)\b/i.test(text)
  );
}

export function expandBareGitHubNames(options: {
  hints: string[];
  knownFullNames?: string[];
  preferredOwners?: string[];
}): string[] {
  const out: string[] = [];
  const push = (full: string) => {
    const n = normalizeGitHubTarget(full);
    if (!n.includes("/")) return;
    if (!out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n);
  };

  const known = (options.knownFullNames || []).map((r) =>
    normalizeGitHubTarget(r),
  );
  const owners = (options.preferredOwners || [])
    .map((o) => o.trim().replace(/^@/, ""))
    .filter(Boolean);

  for (const hint of options.hints) {
    const norm = normalizeGitHubTarget(hint);
    if (!norm) continue;
    if (norm.includes("/")) {
      push(norm);
      continue;
    }
    const needle = norm.toLowerCase();
    const matches = known.filter((full) => {
      const name = full.split("/")[1]?.toLowerCase() || "";
      return name === needle || name.includes(needle) || needle.includes(name);
    });
    for (const m of matches.slice(0, 2)) push(m);
    if (matches.length === 0) {
      for (const owner of owners.slice(0, 2)) push(`${owner}/${norm}`);
    }
  }
  return out.slice(0, 6);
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
