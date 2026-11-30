/**
 * @title Creator-Powered Scoped Live Connector Runner
 * @notice Runs live read-only lookups against the card creator's connected tools, strictly sandboxed to resources listed on the card.
 */
import {
  checkRecipientRepoPermissions,
  discoverGitHubRepositories,
} from "@/lib/connectors/github";
import { resolveScopedGitHubRepos } from "@/lib/connectors/github-targets";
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
  getUserByEmail,
  getUserById,
} from "@/lib/neo4j/graph-repository";
import { CapabilityCard, GraphContextPacket } from "@/lib/types";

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

  for (const card of options.cards.slice(0, 4)) {
    const owner =
      getUserById(card.ownerId) || getUserByEmail(card.ownerEmail) || null;

    const githubConnectors = (card.toolConnectors || []).filter(
      (c) => c.toolKey === "github",
    );
    const hasGithubScope =
      githubConnectors.some((c) => (c.resources || []).some((r) => r.trim())) ||
      (card.bookmarks || []).some(
        (b) =>
          (!b.toolKey || b.toolKey === "github") &&
          Boolean(b.target?.includes("/")),
      );

    // Public GitHub repos can be read without the creator token. Never skip the
    // whole card just because the owner record is missing on this instance.
    if (hasGithubScope) {
      const creatorGhToken =
        owner?.connections?.github?.accessToken || owner?.githubToken;
      const allowedResources = [
        ...githubConnectors.flatMap((c) => c.resources || []),
        ...(card.bookmarks || [])
          .filter((b) => !b.toolKey || b.toolKey === "github")
          .map((b) => b.target),
      ]
        .map((r) => String(r || "").trim())
        .filter(Boolean);

      let repos = resolveScopedGitHubRepos({
        resources: allowedResources,
        bookmarks: card.bookmarks || [],
        question: options.question,
      });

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

      if (repos.length === 0) {
        liveConnectorFindings.push({
          cardTitle: card.title,
          toolKey: "github",
          target: allowedResources.join(", ") || "github",
          status: creatorGhToken ? "unavailable" : "no_connection",
          summary: creatorGhToken
            ? `GitHub connector is scoped to "${allowedResources.join(", ")}" but no owner/repo targets were found. Add repo bookmarks like org/website so live lookups can run.`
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
              }${check.readmeSnippet ? ` | ${check.readmeSnippet.slice(0, 900)}` : ""}`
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
      const allowedResources = (conn.resources || [])
        .map((r) => r.trim())
        .filter(Boolean);
      if (allowedResources.length === 0) continue;

      // GitHub handled above (including public, owner-missing cases).
      if (conn.toolKey === "github") continue;

      // 2. Scoped Slack Channels (strictly limited to card's listed channels)
      if (conn.toolKey === "slack") {
        const slackToken = owner.connections?.slack?.accessToken;
        if (!slackToken) continue;

        try {
          const slackRes = await listSlackChannels(slackToken);
          if (!slackRes.valid) continue;

          const normalizedAllowed = new Set(
            allowedResources.map((r) => r.replace(/^#/, "").toLowerCase()),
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
          // Non-fatal if token expired
        }
      }

      // 3. Scoped Notion Pages (strictly filtered to card's listed page/teamspace names)
      if (conn.toolKey === "notion") {
        const notionToken = owner.connections?.notion?.accessToken;
        if (!notionToken) continue;

        try {
          const notionRes = await fetchNotionWorkspaceDocs(
            notionToken,
            allowedResources[0],
          );
          if (notionRes.error) continue;

          const allowedLower = allowedResources.map((r) => r.toLowerCase());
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
              target: allowedResources[0],
              status: "verified",
              summary: notionRes.rawText.slice(0, 420),
            });
          }
        } catch {
          // Non-fatal
        }
      }

      // 4. Scoped Google Drive Files/Folders (strictly filtered to card's listed resources)
      if (conn.toolKey === "google_drive") {
        const gd = owner.connections?.google_drive;
        if (!gd?.accessToken) continue;

        try {
          const token = await refreshGoogleAccessTokenIfNeeded(gd);
          for (const resourceName of allowedResources.slice(0, 2)) {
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
