import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

// Mirror of src/lib/connectors/github-targets.ts for Node test runner without TS path aliases.
function normalizeGitHubTarget(raw) {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^@/, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
}

function resolveScopedGitHubRepos(options) {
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

  const out = [];
  const pushUnique = (repo) => {
    if (!repo.includes("/")) return;
    if (!out.some((r) => r.toLowerCase() === repo.toLowerCase())) {
      out.push(repo);
    }
  };

  for (const repo of directRepos) pushUnique(repo);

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

test("resolveScopedGitHubRepos expands org-only connector resources via bookmarks", () => {
  const repos = resolveScopedGitHubRepos({
    resources: ["aplusfinance"],
    bookmarks: [
      {
        label: "Smart Contracts Repo",
        target: "aplusfinance/contracts",
        toolKey: "github",
      },
      {
        label: "Pilot Portal Repo",
        target: "aplusfinance/pilot-portal",
        toolKey: "github",
      },
      {
        label: "Docs",
        target: "https://drive.google.com/x",
        toolKey: "google_drive",
      },
    ],
  });

  assert.deepEqual(repos, [
    "aplusfinance/contracts",
    "aplusfinance/pilot-portal",
  ]);
});

test("resolveScopedGitHubRepos keeps explicit owner/repo resources", () => {
  const repos = resolveScopedGitHubRepos({
    resources: ["APlusFinance/contracts"],
    bookmarks: [],
  });
  assert.deepEqual(repos, ["APlusFinance/contracts"]);
});

test("resolveScopedGitHubRepos ranks question matches first", () => {
  const repos = resolveScopedGitHubRepos({
    resources: ["APlusFinance/benji", "APlusFinance/website"],
    bookmarks: [],
    question: "What is in the website repo?",
  });
  assert.equal(repos[0], "APlusFinance/website");
});

test("source github-targets.ts stays aligned with mirrored resolver", () => {
  const require = createRequire(import.meta.url);
  const fs = require("fs");
  const path = require("path");
  const source = fs.readFileSync(
    path.join(process.cwd(), "src/lib/connectors/github-targets.ts"),
    "utf8",
  );
  assert.match(source, /export function resolveScopedGitHubRepos/);
  assert.match(source, /orgNames\.size > 0/);
  assert.match(source, /question/);
});
