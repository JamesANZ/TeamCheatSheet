/**
 * @title GitHub Live Discovery, Auto-Retriever & Permission Checker
 * @notice Connects GitHub, lists user orgs, auto-retrieves repo maps + context notes, and verifies recipient Read access.
 * @dev Never uses a card owner's token on behalf of a recipient.
 */
import { generateText, Output } from "ai";
import { z } from "zod";
import { getFastStructuredModel } from "@/lib/ai/models";
import {
  normalizeGitHubTarget,
  resolveScopedGitHubRepos,
} from "@/lib/connectors/github-targets";

export { normalizeGitHubTarget, resolveScopedGitHubRepos };

export type GitHubOrgAccessGate = {
  status: "ok" | "needs_org_approval" | "needs_sso" | "no_token";
  org?: string;
  message: string;
  actionUrl?: string;
  actionLabel?: string;
  secondaryActionUrl?: string;
  secondaryActionLabel?: string;
};

export function getGitHubOAuthAppUrls(org?: string): {
  userApplicationSettingsUrl: string;
  orgPolicyUrl?: string;
} {
  const clientId = process.env.GITHUB_ID?.trim() || "";
  return {
    userApplicationSettingsUrl: clientId
      ? `https://github.com/settings/connections/applications/${clientId}`
      : "https://github.com/settings/applications",
    orgPolicyUrl: org
      ? `https://github.com/organizations/${encodeURIComponent(org)}/settings/oauth_application_policy`
      : undefined,
  };
}

/**
 * @notice Revokes the user's OAuth app grant so the next authorize redirect shows
 * the full consent screen (scopes + Organization access) instead of silently
 * reissuing a token. GitHub skips consent when the same scopes are already granted.
 */
export async function revokeGitHubOAuthUserGrant(
  accessToken?: string,
): Promise<{ revoked: boolean; error?: string }> {
  const clientId = process.env.GITHUB_ID?.trim();
  const clientSecret = process.env.GITHUB_SECRET?.trim();
  const token = accessToken?.trim();
  if (!clientId || !clientSecret || !token) {
    return { revoked: false, error: "missing_credentials_or_token" };
  }

  try {
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const res = await fetch(
      `https://api.github.com/applications/${encodeURIComponent(clientId)}/grant`,
      {
        method: "DELETE",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "TeamCheatSheet-Skill-Cards",
        },
        body: JSON.stringify({ access_token: token }),
        cache: "no-store",
      },
    );
    // 204 = revoked; 404 = already gone — both are fine for re-consent.
    if (res.status === 204 || res.status === 404) {
      return { revoked: true };
    }
    const body = await res.text().catch(() => "");
    return {
      revoked: false,
      error: `github_revoke_${res.status}${body ? `: ${body.slice(0, 180)}` : ""}`,
    };
  } catch (err) {
    return {
      revoked: false,
      error: err instanceof Error ? err.message : "revoke_failed",
    };
  }
}

/**
 * @notice Detects when GitHub account OAuth succeeded but org third-party restrictions still block private repos.
 */
export async function probeGitHubOrgAccess(options: {
  userToken?: string;
  orgOrRepos?: string[];
}): Promise<GitHubOrgAccessGate> {
  if (!options.userToken?.trim()) {
    return {
      status: "no_token",
      message: "Connect GitHub before live repository reads can run.",
    };
  }

  const headers = ghHeaders(options.userToken);
  const orgs = new Set<string>();
  for (const raw of options.orgOrRepos || []) {
    const target = normalizeGitHubTarget(raw);
    if (!target) continue;
    const org = target.includes("/") ? target.split("/")[0] : target;
    if (org) orgs.add(org);
  }

  if (orgs.size === 0) {
    return {
      status: "ok",
      message:
        "GitHub connected. Pick an organization or repository to verify private access.",
      actionUrl: getGitHubOAuthAppUrls().userApplicationSettingsUrl,
      actionLabel: "Review organization access on GitHub",
    };
  }

  for (const org of orgs) {
    const urls = getGitHubOAuthAppUrls(org);
    try {
      // Personal usernames are not orgs — skip the org-restriction probe.
      const orgMeta = await fetch(
        `https://api.github.com/orgs/${encodeURIComponent(org)}`,
        { headers, cache: "no-store" },
      );
      if (orgMeta.status === 404) {
        continue;
      }

      const privateRes = await fetch(
        `https://api.github.com/orgs/${encodeURIComponent(org)}/repos?type=private&per_page=5&sort=updated`,
        { headers, cache: "no-store" },
      );
      const bodyText = await privateRes.text().catch(() => "");
      const lower = bodyText.toLowerCase();

      if (
        privateRes.status === 403 &&
        (lower.includes("saml") ||
          lower.includes("sso") ||
          lower.includes("single sign-on"))
      ) {
        return {
          status: "needs_sso",
          org,
          message: `GitHub connected, but ${org} requires SSO authorization for this token before private repos can be read.`,
          actionUrl: urls.userApplicationSettingsUrl,
          actionLabel: "Authorize SSO on GitHub",
        };
      }

      // Any other 403 on private org repos means GitHub is withholding them.
      // Public repos still list. The missing piece is Organization access for this app.
      if (privateRes.status === 403) {
        return {
          status: "needs_org_approval",
          org,
          message: `GitHub connected as your user, but ${org} still blocks TeamCheatSheet from private repos. On GitHub, open Organization access for this app and click Grant or Request (or ask an org owner to approve it).`,
          actionUrl: urls.userApplicationSettingsUrl,
          actionLabel: "Grant organization access on GitHub",
          secondaryActionUrl: urls.orgPolicyUrl,
          secondaryActionLabel: "Org owner: open OAuth app policy",
        };
      }

      // Also probe an explicit private-looking repo target when provided
      const repoTargets = (options.orgOrRepos || [])
        .map((r) => normalizeGitHubTarget(r))
        .filter(
          (r) =>
            r.includes("/") &&
            r.split("/")[0]?.toLowerCase() === org.toLowerCase(),
        );
      for (const repo of repoTargets.slice(0, 2)) {
        const repoRes = await fetch(`https://api.github.com/repos/${repo}`, {
          headers,
          cache: "no-store",
        });
        if (repoRes.ok) continue;
        const repoBody = await repoRes.text().catch(() => "");
        const repoLower = repoBody.toLowerCase();
        if (
          repoRes.status === 403 &&
          (repoLower.includes("oauth app access restrictions") ||
            repoLower.includes("third-party") ||
            repoLower.includes("organization has enabled"))
        ) {
          return {
            status: "needs_org_approval",
            org,
            message: `GitHub connected as your user, but ${org} still blocks TeamCheatSheet from ${repo}. Request organization access for this app on GitHub (or ask an org owner to approve it).`,
            actionUrl: urls.userApplicationSettingsUrl,
            actionLabel: "Request org access on GitHub",
            secondaryActionUrl: urls.orgPolicyUrl,
            secondaryActionLabel: "Org owner: open OAuth app policy",
          };
        }
      }
    } catch {
      // Network blip: don't block the connect UX
    }
  }

  return {
    status: "ok",
    message:
      "GitHub organization access looks ready for live repository reads.",
  };
}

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

/** Classic OAuth tokens advertise granted scopes on this header. Empty means unknown (fine-grained PAT). */
export async function readGitHubOAuthScopes(token: string): Promise<string[]> {
  try {
    const res = await fetch("https://api.github.com/user", {
      headers: ghHeaders(token),
      cache: "no-store",
    });
    const header = res.headers.get("x-oauth-scopes") || "";
    return header
      .split(",")
      .map((scope) => scope.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export type ListedGitHubRepo = {
  id: number;
  fullName: string;
  description: string;
  private: boolean;
  updatedAt: string;
};

export type GitHubRepoListResult = {
  repos: ListedGitHubRepo[];
  ownerKind: "org" | "user" | "self" | "unknown";
  status: number;
};

const repoListCache = new Map<
  string,
  { at: number; result: GitHubRepoListResult }
>();

function repoListCacheKey(token: string, owner: string): string {
  let hash = 0;
  for (let i = 0; i < token.length; i++) {
    hash = (hash * 33 + token.charCodeAt(i)) >>> 0;
  }
  return `${hash.toString(16)}:${owner.toLowerCase()}`;
}

function nextPageUrl(linkHeader: string | null): string | null {
  if (!linkHeader) return null;
  const part = linkHeader.split(",").find((p) => p.includes('rel="next"'));
  const match = part?.match(/<([^>]+)>/);
  return match?.[1] || null;
}

function mapListedRepo(raw: Record<string, unknown>): ListedGitHubRepo | null {
  const fullName = String(raw.full_name || "");
  if (!fullName.includes("/")) return null;
  return {
    id: Number(raw.id || 0),
    fullName,
    description: String(raw.description || "").trim(),
    private: Boolean(raw.private),
    updatedAt: String(raw.updated_at || ""),
  };
}

async function fetchRepoListPages(
  startUrl: string,
  token: string,
  maxPages: number,
): Promise<{ rows: Array<Record<string, unknown>>; status: number }> {
  const rows: Array<Record<string, unknown>> = [];
  let url: string | null = startUrl;
  let status = 0;
  for (let page = 0; page < maxPages && url; page++) {
    const res = await fetch(url, {
      headers: ghHeaders(token),
      cache: "no-store",
    });
    status = res.status;
    if (res.status === 401 || res.status === 403) {
      return { rows, status: res.status };
    }
    if (!res.ok) break;
    const json = (await res.json()) as unknown;
    if (!Array.isArray(json) || json.length === 0) break;
    rows.push(...(json as Array<Record<string, unknown>>));
    url = nextPageUrl(res.headers.get("link"));
  }
  return { rows, status: rows.length > 0 ? 200 : status || 200 };
}

async function mapWithLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await fn(items[index]);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

function dedupeListedRepos(
  rows: Array<Record<string, unknown>>,
): ListedGitHubRepo[] {
  const seen = new Set<string>();
  const repos: ListedGitHubRepo[] = [];
  for (const row of rows) {
    const mapped = mapListedRepo(row);
    if (!mapped) continue;
    const key = mapped.fullName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    repos.push(mapped);
  }
  repos.sort((a, b) =>
    a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0,
  );
  return repos;
}

/**
 * @notice Lists repositories the token can actually open, including later pages and each org.
 * @dev The connector picker and the interview chat both use this so they see the same set.
 * Results are cached briefly so each chat message does not re-walk GitHub.
 */
export async function listAccessibleGitHubRepos(
  token: string,
  options?: { owner?: string; maxPages?: number },
): Promise<GitHubRepoListResult> {
  const owner = (options?.owner || "")
    .trim()
    .replace(/^@/, "")
    .replace(/\/.*$/, "");
  const maxPages = options?.maxPages ?? 4;
  const cacheKey = repoListCacheKey(token, owner || "*");
  const cached = repoListCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 60_000) {
    return cached.result;
  }

  const headers = ghHeaders(token);
  let rows: Array<Record<string, unknown>> = [];
  let ownerKind: GitHubRepoListResult["ownerKind"] = "unknown";
  let status = 200;

  if (!owner) {
    ownerKind = "self";
    const userPages = await fetchRepoListPages(
      "https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member&visibility=all",
      token,
      maxPages,
    );
    status = userPages.status;
    rows = userPages.rows;
    if (status !== 401 && status !== 403) {
      const orgs = await listUserGitHubOrgs(token);
      const orgPages = await mapWithLimit(orgs.slice(0, 25), 5, (org) =>
        fetchRepoListPages(
          `https://api.github.com/orgs/${encodeURIComponent(org)}/repos?sort=updated&per_page=100&type=all`,
          token,
          maxPages,
        ),
      );
      for (const page of orgPages) {
        if (page.status === 401) {
          status = 401;
          break;
        }
        rows.push(...page.rows);
      }
    }
  } else {
    const meRes = await fetch("https://api.github.com/user", {
      headers,
      cache: "no-store",
    });
    if (meRes.status === 401 || meRes.status === 403) {
      const denied: GitHubRepoListResult = {
        repos: [],
        ownerKind: "unknown",
        status: meRes.status,
      };
      return denied;
    }
    const me = meRes.ok
      ? ((await meRes.json()) as { login?: string })
      : { login: "" };
    const myLogin = String(me.login || "").trim();

    if (myLogin && myLogin.toLowerCase() === owner.toLowerCase()) {
      ownerKind = "self";
      const userPages = await fetchRepoListPages(
        "https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member&visibility=all",
        token,
        maxPages,
      );
      status = userPages.status;
      const prefix = `${myLogin.toLowerCase()}/`;
      rows = userPages.rows.filter((row) =>
        String(row.full_name || "")
          .toLowerCase()
          .startsWith(prefix),
      );
    } else {
      const orgPages = await fetchRepoListPages(
        `https://api.github.com/orgs/${encodeURIComponent(owner)}/repos?sort=updated&per_page=100&type=all`,
        token,
        maxPages,
      );
      if (orgPages.status === 401 || orgPages.status === 403) {
        ownerKind = "org";
        status = orgPages.status;
        rows = orgPages.rows;
      } else if (orgPages.status === 200) {
        ownerKind = "org";
        status = 200;
        rows = orgPages.rows;
      } else {
        const userPages = await fetchRepoListPages(
          `https://api.github.com/users/${encodeURIComponent(owner)}/repos?sort=updated&per_page=100&type=owner`,
          token,
          maxPages,
        );
        ownerKind = userPages.rows.length > 0 ? "user" : "unknown";
        status = userPages.status === 401 ? 401 : 200;
        rows = userPages.rows;
      }
    }
  }

  const result: GitHubRepoListResult = {
    repos: dedupeListedRepos(rows),
    ownerKind,
    status: status === 401 || status === 403 ? status : 200,
  };
  if (result.status === 200) {
    repoListCache.set(cacheKey, { at: Date.now(), result });
  }
  return result;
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
    const orgs: string[] = [];
    let url: string | null = "https://api.github.com/user/orgs?per_page=100";
    for (let page = 0; page < 3 && url; page++) {
      const res = await fetch(url, {
        headers: ghHeaders(token),
        cache: "no-store",
      });
      if (!res.ok) break;
      const data = (await res.json()) as Array<{ login?: string }>;
      if (!Array.isArray(data) || data.length === 0) break;
      orgs.push(...data.map((org) => String(org.login || "")).filter(Boolean));
      url = nextPageUrl(res.headers.get("link"));
    }
    return orgs;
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

function classifyGitHubAccessFailure(
  status: number,
  bodyText: string,
  repo: string,
  hasToken: boolean,
): string {
  const lower = bodyText.toLowerCase();
  if (
    status === 403 &&
    (lower.includes("oauth app access restrictions") ||
      lower.includes("third-party") ||
      lower.includes("organization has enabled"))
  ) {
    const org = repo.split("/")[0] || "the organization";
    return `GitHub blocked live read of ${repo}: the ${org} organization restricts third-party OAuth apps. An org owner must approve the TeamCheatSheet GitHub App under Organization Settings → Third-party access (or reconnect with a PAT authorized for that org).`;
  }
  if (
    status === 403 &&
    (lower.includes("saml") ||
      lower.includes("sso") ||
      lower.includes("single sign-on"))
  ) {
    return `GitHub blocked live read of ${repo}: authorize SSO/SAML for this token against the organization, then retry.`;
  }
  if (status === 404 || status === 403 || status === 401) {
    return hasToken
      ? `Connected GitHub account cannot read ${repo} (HTTP ${status}).`
      : `Private repository (${repo}). Connect a work GitHub account with Read access to inspect live code.`;
  }
  return `GitHub returned status ${status} for ${repo}.`;
}

async function summarizeRepoTree(
  repo: string,
  defaultBranch: string,
  headers: Record<string, string>,
): Promise<{
  fileCount: number;
  solFiles: string[];
  topPaths: string[];
  snippet: string;
}> {
  const empty = {
    fileCount: 0,
    solFiles: [] as string[],
    topPaths: [] as string[],
    snippet: "",
  };
  try {
    const treeRes = await fetch(
      `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
      { headers, cache: "no-store" },
    );
    if (!treeRes.ok) return empty;
    const treeJson = (await treeRes.json()) as {
      tree?: Array<{ path?: string; type?: string }>;
      truncated?: boolean;
    };
    const blobs = (treeJson.tree || []).filter(
      (t) => t.type === "blob" && typeof t.path === "string",
    );
    const paths = blobs.map((t) => String(t.path));
    const solFiles = paths.filter((p) => /\.sol$/i.test(p));
    const topPaths = Array.from(
      new Set(
        paths
          .map((p) => p.split("/")[0])
          .filter(Boolean)
          .slice(0, 20),
      ),
    );
    const contractLike = paths.filter((p) =>
      /(token|authority|contract)/i.test(p),
    );
    const snippetParts = [
      `Tracked files: ${paths.length}${treeJson.truncated ? "+ (truncated)" : ""}`,
      solFiles.length
        ? `Solidity (.sol) files: ${solFiles.length} → ${solFiles.slice(0, 20).join(", ")}`
        : "Solidity (.sol) files: 0",
      contractLike.length && contractLike.length !== solFiles.length
        ? `Paths mentioning token/authority/contract: ${contractLike.slice(0, 12).join(", ")}`
        : "",
      topPaths.length ? `Top-level entries: ${topPaths.join(", ")}` : "",
    ].filter(Boolean);
    return {
      fileCount: paths.length,
      solFiles,
      topPaths,
      snippet: snippetParts.join(" | "),
    };
  } catch {
    return empty;
  }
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
 * @notice Live-reads listed GitHub repos (metadata, README, recursive file tree) with the creator token.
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
    solFileCount?: number;
    fileCount?: number;
  }>
> {
  const headers = ghHeaders(options.userToken);
  const hasToken = Boolean(options.userToken?.trim());

  return Promise.all(
    options.repos.slice(0, 5).map(async (rawRepo) => {
      const repo = normalizeGitHubTarget(rawRepo);
      if (!repo.includes("/")) {
        return {
          repo,
          accessible: false,
          reason:
            "Repository reference format should be owner/repo (org-only names must be expanded via bookmarks first).",
        };
      }

      try {
        const res = await fetch(`https://api.github.com/repos/${repo}`, {
          headers,
          cache: "no-store",
        });

        if (!res.ok) {
          const bodyText = await res.text().catch(() => "");
          return {
            repo,
            accessible: false,
            reason: classifyGitHubAccessFailure(
              res.status,
              bodyText,
              repo,
              hasToken,
            ),
          };
        }

        const repoData = (await res.json()) as {
          private?: boolean;
          description?: string;
          html_url?: string;
          default_branch?: string;
          full_name?: string;
        };
        const canonicalRepo = String(repoData.full_name || repo);
        const defaultBranch = String(repoData.default_branch || "HEAD");

        let readmeSnippet = "";
        let topLevelPaths = "";
        let treeSummary = {
          fileCount: 0,
          solFiles: [] as string[],
          topPaths: [] as string[],
          snippet: "",
        };
        try {
          const [readmeRes, contentsRes, tree] = await Promise.all([
            fetch(`https://api.github.com/repos/${canonicalRepo}/readme`, {
              headers,
              cache: "no-store",
            }),
            fetch(`https://api.github.com/repos/${canonicalRepo}/contents`, {
              headers,
              cache: "no-store",
            }),
            summarizeRepoTree(canonicalRepo, defaultBranch, headers),
          ]);
          treeSummary = tree;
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
          // Optional README, contents, and tree
        }

        const combinedSnippet = [
          treeSummary.snippet,
          !treeSummary.snippet && topLevelPaths
            ? `Top-level files/folders: ${topLevelPaths}`
            : "",
          readmeSnippet ? `README: ${readmeSnippet}` : "",
        ]
          .filter(Boolean)
          .join(" | ");

        return {
          repo: canonicalRepo,
          accessible: true,
          visibility: repoData.private ? "private" : "public",
          reason: "Verified Read access with live repository inventory.",
          description: repoData.description || undefined,
          readmeSnippet: combinedSnippet || undefined,
          htmlUrl: repoData.html_url || `https://github.com/${canonicalRepo}`,
          solFileCount: treeSummary.solFiles.length,
          fileCount: treeSummary.fileCount,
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

async function readGitHubFileText(
  fullName: string,
  path: string,
  headers: Record<string, string>,
): Promise<string> {
  const encoded = path
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  const res = await fetch(
    `https://api.github.com/repos/${fullName}/contents/${encoded}`,
    { headers, cache: "no-store" },
  );
  if (!res.ok) return "";
  const json = (await res.json()) as {
    content?: string;
    encoding?: string;
  };
  if (!json.content || json.encoding !== "base64") return "";
  return Buffer.from(json.content, "base64").toString("utf8").slice(0, 1500);
}

/**
 * @notice Reads a README, the top-level layout, and up to four short docs for repos the creator picked.
 */
export async function readGitHubReposForInterview(options: {
  repos: string[];
  userToken?: string;
}): Promise<{ excerpts: string[]; failures: string[] }> {
  const headers = ghHeaders(options.userToken);
  const repos = options.repos
    .map((repo) => normalizeGitHubTarget(repo))
    .filter((repo) => repo.includes("/"))
    .slice(0, 5);
  const results = await Promise.all(
    repos.map(async (fullName) => {
      const excerpts: string[] = [];
      const failures: string[] = [];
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

        if (!readmeRes.ok && !contentsRes.ok) {
          failures.push(`Could not read ${fullName}.`);
          return { excerpts, failures };
        }

        let readme = "";
        if (readmeRes.ok) {
          const readmeJson = (await readmeRes.json()) as { content?: string };
          if (readmeJson.content) {
            readme = Buffer.from(readmeJson.content, "base64")
              .toString("utf8")
              .slice(0, 1500);
          }
        }

        const items = contentsRes.ok
          ? ((await contentsRes.json()) as Array<{
              name?: string;
              type?: string;
            }>)
          : [];
        const layout = Array.isArray(items)
          ? items
              .slice(0, 18)
              .map((item) => `${item.name}${item.type === "dir" ? "/" : ""}`)
              .join(", ")
          : "";

        const rootDocs = (Array.isArray(items) ? items : [])
          .filter(
            (item) =>
              item.type === "file" &&
              item.name &&
              /\.md$/i.test(item.name) &&
              !/^readme\.md$/i.test(item.name),
          )
          .map((item) => item.name as string);
        const preferred = ["AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md"];
        const ordered = [
          ...preferred.filter((name) =>
            rootDocs.some((doc) => doc.toLowerCase() === name.toLowerCase()),
          ),
          ...rootDocs.filter(
            (name) =>
              !preferred.some(
                (doc) => doc.toLowerCase() === name.toLowerCase(),
              ),
          ),
        ];

        const docsDir = (Array.isArray(items) ? items : []).find(
          (item) => item.type === "dir" && item.name?.toLowerCase() === "docs",
        );
        if (docsDir) {
          const docsRes = await fetch(
            `https://api.github.com/repos/${fullName}/contents/docs`,
            { headers, cache: "no-store" },
          );
          if (docsRes.ok) {
            const docs = (await docsRes.json()) as Array<{
              name?: string;
              type?: string;
            }>;
            if (Array.isArray(docs)) {
              for (const doc of docs) {
                if (
                  doc.type === "file" &&
                  doc.name &&
                  /\.md$/i.test(doc.name)
                ) {
                  ordered.push(`docs/${doc.name}`);
                }
              }
            }
          }
        }

        const docBlocks: string[] = [];
        for (const path of ordered.slice(0, 4)) {
          const text = await readGitHubFileText(fullName, path, headers);
          if (text.trim()) docBlocks.push(`${path}:\n${text.trim()}`);
        }

        excerpts.push(
          [
            `GitHub ${fullName}`,
            layout ? `Top-level: ${layout}` : "",
            readme ? `README:\n${readme}` : "",
            ...docBlocks,
          ]
            .filter(Boolean)
            .join("\n"),
        );
      } catch {
        failures.push(`Could not read ${fullName}.`);
      }
      return { excerpts, failures };
    }),
  );

  return {
    excerpts: results.flatMap((result) => result.excerpts),
    failures: results.flatMap((result) => result.failures),
  };
}
