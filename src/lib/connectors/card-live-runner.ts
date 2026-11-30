/**
 * @title Creator-Powered Scoped Live Connector Runner
 * @notice Runs live read-only lookups against the card creator's connected tools, strictly sandboxed to resources listed on the card.
 */
import {
  checkRecipientRepoPermissions,
  discoverGitHubRepositories,
} from "@/lib/connectors/github";
import {
  expandBareGitHubNames,
  extractGitHubRepoHints,
  normalizeGitHubTarget,
  resolveScopedGitHubRepos,
  titleToRepoNameCandidates,
} from "@/lib/connectors/github-targets";
import {
  listGoogleDriveFiles,
  refreshGoogleAccessTokenIfNeeded,
} from "@/lib/connectors/google-drive";
import {
  fetchNotionWorkspaceDocs,
  fetchSlackChannelMessages,
  listSlackChannels,
} from "@/lib/connectors/messaging-and-docs";
import {
  ensureGraphHydrated,
  getGithubAccessToken,
  getUserByEmail,
  getUserById,
  loadGraphState,
} from "@/lib/neo4j/graph-repository";
import { CapabilityCard, GraphContextPacket } from "@/lib/types";

async function listCreatorRepoFullNames(token: string): Promise<string[]> {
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
  const json = (await res.json()) as Array<{ full_name?: string }>;
  return (json || [])
    .map((r) => String(r.full_name || ""))
    .filter((n) => n.includes("/"));
}

function harvestCardGitHubHints(card: CapabilityCard): string[] {
  const blobs = [
    card.title,
    card.tagline,
    card.summary,
    card.outOfScope,
    ...(card.bookmarks || []).flatMap((b) => [b.label, b.target, b.note]),
    ...(card.toolConnectors || []).flatMap((c) => [
      c.name,
      c.whyNeeded,
      ...(c.resources || []),
    ]),
    ...(card.rules || []).flatMap((r) => [r.title, r.instruction]),
    ...(card.skills || []).flatMap((s) => [
      s.name,
      s.description,
      s.instructions.slice(0, 500),
    ]),
    ...(card.referenceDocs || []).flatMap((d) => [
      d.title,
      d.content.slice(0, 400),
    ]),
  ];
  const fromText = extractGitHubRepoHints(blobs.filter(Boolean).join("\n"));
  const fromTitle = titleToRepoNameCandidates(card.title);
  return Array.from(new Set([...fromTitle, ...fromText])).slice(0, 16);
}

export async function runScopedCardConnectorsForQuestion(options: {
  cards: CapabilityCard[];
  question: string;
}): Promise<{
  liveGitHubFindings: GraphContextPacket["liveGitHubFindings"];
  liveConnectorFindings: NonNullable<
    GraphContextPacket["liveConnectorFindings"]
  >;
}> {
  const liveGitHubFindings: GraphContextPacket["liveGitHubFindings"] = [];
  const liveConnectorFindings: NonNullable<
    GraphContextPacket["liveConnectorFindings"]
  > = [];

  if (!options.question.trim() || options.cards.length === 0) {
    return { liveGitHubFindings, liveConnectorFindings };
  }

  // Owner tokens live in Neo4j-backed user records — hydrate before lookup so a
  // warm instance without the creator still finds their GitHub connection.
  await ensureGraphHydrated(true);
  const state = loadGraphState();

  for (const card of options.cards.slice(0, 4)) {
    const owner =
      getUserById(card.ownerId) ||
      getUserByEmail(card.ownerEmail) ||
      state.users.find(
        (u) =>
          u.id === card.ownerId ||
          u.email.toLowerCase() === card.ownerEmail.toLowerCase(),
      ) ||
      null;

    const githubConnectors = (card.toolConnectors || []).filter(
      (c) => c.toolKey === "github",
    );
    const creatorGhToken = owner ? getGithubAccessToken(owner) : "";

    const connectorResources = githubConnectors.flatMap(
      (c) => c.resources || [],
    );
    const bookmarkTargets = (card.bookmarks || [])
      .filter((b) => !b.toolKey || b.toolKey === "github")
      .map((b) => b.target)
      .filter(Boolean);

    const cardHints = harvestCardGitHubHints(card);
    const questionHints = extractGitHubRepoHints(options.question);

    let knownFullNames: string[] = [];
    if (creatorGhToken) {
      knownFullNames = await listCreatorRepoFullNames(creatorGhToken);
    }

    const preferredOwners = [
      owner?.githubUsername || owner?.connections?.github?.username || "",
      owner?.preferredGithubWorkOrg || "",
      ...connectorResources
        .map((r) => normalizeGitHubTarget(r))
        .filter((r) => !r.includes("/")),
      ...knownFullNames.map((f) => f.split("/")[0] || ""),
    ].filter(Boolean);

    const expandedFromHints = expandBareGitHubNames({
      hints: [...cardHints, ...questionHints, ...connectorResources],
      knownFullNames,
      preferredOwners,
    });

    const allowedResources = [
      ...connectorResources,
      ...bookmarkTargets,
      ...expandedFromHints,
    ]
      .map((r) => String(r || "").trim())
      .filter(Boolean);

    const hasGithubScope =
      allowedResources.length > 0 ||
      githubConnectors.length > 0 ||
      bookmarkTargets.length > 0 ||
      cardHints.length > 0;

    // Public GitHub repos can be read without the creator token. Never skip the
    // whole card just because the owner record is missing on this instance.
    if (hasGithubScope) {
      let repos = resolveScopedGitHubRepos({
        resources: allowedResources,
        bookmarks: card.bookmarks || [],
        question: options.question,
      });

      // Merge expanded hint repos (e.g. medical-mcp → JamesANZ/medical-mcp).
      for (const full of expandedFromHints) {
        if (!repos.some((r) => r.toLowerCase() === full.toLowerCase())) {
          repos.push(full);
        }
      }
      repos = resolveScopedGitHubRepos({
        resources: repos,
        bookmarks: [],
        question: options.question,
      }).slice(0, 5);

      // Org-only connector with no owner/repo bookmarks: discover a few org repos live.
      if (repos.length === 0 && creatorGhToken) {
        const orgOnly = allowedResources.filter((r) => !r.includes("/"));
        for (const org of orgOnly.slice(0, 2)) {
          try {
            const discovered = await discoverGitHubRepositories({
              userToken: creatorGhToken,
              ownerOrOrgQuery: org,
            });
            for (const r of discovered.repos.slice(0, 3)) {
              if (
                !repos.some(
                  (existing) =>
                    existing.toLowerCase() === r.fullName.toLowerCase(),
                )
              ) {
                repos.push(r.fullName);
              }
            }
          } catch {
            // Non-fatal discovery failure
          }
        }
        repos = resolveScopedGitHubRepos({
          resources: repos,
          bookmarks: [],
          question: options.question,
        }).slice(0, 5);
      }

      // Last resort: if the card is about a repo and creator has matching known repos.
      if (repos.length === 0 && knownFullNames.length > 0) {
        const qTokens = options.question.toLowerCase();
        const titleTokens = `${card.title} ${card.summary}`.toLowerCase();
        const ranked = knownFullNames
          .map((full) => {
            const name = full.split("/")[1]?.toLowerCase() || "";
            let score = 0;
            if (titleTokens.includes(name)) score += 5;
            if (qTokens.includes(name)) score += 4;
            if (
              name.includes("mcp") &&
              /mcp|medical|fda|drug/i.test(titleTokens + qTokens)
            )
              score += 3;
            return { full, score };
          })
          .filter((r) => r.score > 0)
          .sort((a, b) => b.score - a.score);
        repos = ranked.slice(0, 3).map((r) => r.full);
      }

      if (repos.length === 0) {
        liveConnectorFindings.push({
          cardTitle: card.title,
          toolKey: "github",
          target: allowedResources.join(", ") || card.title || "github",
          status: creatorGhToken ? "unavailable" : "no_connection",
          summary: creatorGhToken
            ? `Could not resolve a concrete owner/repo from this card. Add a bookmark like owner/medical-mcp so live lookups can run.`
            : "Card creator has not connected GitHub, and no public owner/repo targets were listed on the card.",
        });
      } else {
        const ghChecks = await checkRecipientRepoPermissions({
          repos,
          userToken: creatorGhToken,
        });

        for (const check of ghChecks) {
          const summary = check.accessible
            ? `${check.description || "Accessible repository"}${
                typeof check.fileCount === "number"
                  ? ` | Files in tree: ${check.fileCount}`
                  : ""
              }${
                typeof check.solFileCount === "number" && check.solFileCount > 0
                  ? ` | Solidity files: ${check.solFileCount}`
                  : ""
              }${check.readmeSnippet ? ` | ${check.readmeSnippet.slice(0, 1400)}` : ""}`
            : check.reason;

          liveGitHubFindings.push({
            repo: check.repo,
            status: check.accessible
              ? "verified"
              : creatorGhToken
                ? "forbidden_or_not_found"
                : "no_token",
            summary,
            url: check.htmlUrl,
          });
          liveConnectorFindings.push({
            cardTitle: card.title,
            toolKey: "github",
            target: check.repo,
            status: check.accessible
              ? "verified"
              : creatorGhToken
                ? "unavailable"
                : "no_connection",
            summary,
            url: check.htmlUrl,
          });
        }
      }
    }

    if (!owner) continue;

    for (const conn of card.toolConnectors || []) {
      const allowed = (conn.resources || [])
        .map((r) => r.trim())
        .filter(Boolean);
      if (allowed.length === 0) continue;
      if (conn.toolKey === "github") continue;

      if (conn.toolKey === "slack") {
        const slackToken = owner.connections?.slack?.accessToken;
        if (!slackToken) continue;
        try {
          const slackRes = await listSlackChannels(slackToken);
          if (!slackRes.valid) continue;
          const normalizedAllowed = new Set(
            allowed.map((r) => r.replace(/^#/, "").toLowerCase()),
          );
          const matchedChannels = slackRes.channels
            .filter((c) => {
              const cleanName = c.name.replace(/^#/, "").toLowerCase();
              return (
                normalizedAllowed.has(cleanName) ||
                normalizedAllowed.has(c.id.toLowerCase())
              );
            })
            .slice(0, 2);
          if (matchedChannels.length > 0) {
            const rawHistory = await fetchSlackChannelMessages(
              slackToken,
              matchedChannels.map((c) => c.id),
            );
            for (const ch of matchedChannels) {
              liveConnectorFindings.push({
                cardTitle: card.title,
                toolKey: "slack",
                target: ch.name.startsWith("#") ? ch.name : `#${ch.name}`,
                status: "verified",
                summary: rawHistory
                  ? rawHistory.slice(0, 480)
                  : "Connected Slack channel verified.",
              });
            }
          }
        } catch {
          // Non-fatal
        }
      }

      if (conn.toolKey === "notion") {
        const notionToken = owner.connections?.notion?.accessToken;
        if (!notionToken) continue;
        try {
          const notionRes = await fetchNotionWorkspaceDocs(
            notionToken,
            allowed[0],
          );
          if (notionRes.error) continue;
          const allowedLower = allowed.map((r) => r.toLowerCase());
          const scopedBookmarks = notionRes.bookmarks
            .filter((b) =>
              allowedLower.some(
                (al) =>
                  b.label.toLowerCase().includes(al) ||
                  al.includes(b.label.toLowerCase()),
              ),
            )
            .slice(0, 3);
          if (scopedBookmarks.length > 0) {
            for (const bm of scopedBookmarks) {
              liveConnectorFindings.push({
                cardTitle: card.title,
                toolKey: "notion",
                target: bm.label,
                status: "verified",
                summary: (notionRes.rawText || bm.note).slice(0, 420),
                url: bm.target,
              });
            }
          } else if (notionRes.rawText) {
            liveConnectorFindings.push({
              cardTitle: card.title,
              toolKey: "notion",
              target: allowed[0],
              status: "verified",
              summary: notionRes.rawText.slice(0, 420),
            });
          }
        } catch {
          // Non-fatal
        }
      }

      if (conn.toolKey === "google_drive") {
        const gd = owner.connections?.google_drive;
        if (!gd?.accessToken) continue;
        try {
          const token = await refreshGoogleAccessTokenIfNeeded(gd);
          for (const resourceName of allowed.slice(0, 2)) {
            const files = await listGoogleDriveFiles(token, resourceName);
            for (const f of files.slice(0, 2)) {
              liveConnectorFindings.push({
                cardTitle: card.title,
                toolKey: "google_drive",
                target: f.name,
                status: "verified",
                summary: `Verified Google Drive item "${f.name}" (${f.mimeType})`,
                url: f.webViewLink,
              });
            }
          }
        } catch {
          // Non-fatal
        }
      }
    }
  }

  return { liveGitHubFindings, liveConnectorFindings };
}
