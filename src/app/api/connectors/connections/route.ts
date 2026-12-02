/**
 * @title Creator Connections Management API
 * @notice Connects, verifies, lists scoped resources, and disconnects server-side creator tool accounts.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  getGitHubOAuthAppUrls,
  listAccessibleGitHubRepos,
  probeGitHubOrgAccess,
  verifyGitHubToken,
  type GitHubOrgAccessGate,
} from "@/lib/connectors/github";
import {
  listGoogleDriveFiles,
  refreshGoogleAccessTokenIfNeeded,
  verifyGoogleDriveToken,
} from "@/lib/connectors/google-drive";
import {
  fetchNotionWorkspaceDocs,
  listSlackChannels,
} from "@/lib/connectors/messaging-and-docs";
import {
  getGithubAccessToken,
  getUserConnectionsStatus,
  updateUserConnection,
  upsertWorkUser,
} from "@/lib/neo4j/graph-repository";
import { ConnectionProviderKey } from "@/lib/types";

async function clearDeadGitHubToken(userId: string, email: string) {
  return upsertWorkUser({
    id: userId,
    email,
    githubToken: "",
    githubUsername: "",
  });
}

export interface SelectableConnectorResource {
  id: string;
  label: string;
  target: string;
  hint?: string;
  private?: boolean;
}

async function listResourcesForProvider(
  provider: ConnectionProviderKey,
  token: string,
  query?: string,
  githubOrg?: string,
): Promise<{
  resources: SelectableConnectorResource[];
  ownerKind?: "org" | "user" | "self" | "unknown";
  listError?: string;
}> {
  if (provider === "github") {
    const owner = (githubOrg || "")
      .trim()
      .replace(/^@/, "")
      .replace(/\/.*$/, "");
    const listed = await listAccessibleGitHubRepos(token, { owner });
    const needle = query?.trim().toLowerCase() || "";
    const matched = needle
      ? listed.repos.filter((repo) =>
          repo.fullName.toLowerCase().includes(needle),
        )
      : listed.repos;
    const resources = matched.slice(0, 100).map((repo) => {
      const visibility = repo.private ? "Private repo" : "Public repo";
      return {
        id: String(repo.id || repo.fullName),
        label: repo.fullName,
        target: repo.fullName,
        private: repo.private,
        hint: repo.description
          ? `${visibility} · ${repo.description}`
          : visibility,
      };
    });

    if (listed.status === 401 || listed.status === 403) {
      return {
        resources,
        ownerKind: listed.ownerKind,
        listError:
          listed.ownerKind === "org"
            ? `GitHub blocked repo listing for organization "${owner}". An org owner may need to approve TeamCheatSheet under Organization access.`
            : "GitHub token is missing or expired. Re-authorize GitHub, then Load repos again.",
      };
    }

    if (resources.length === 0 && owner && listed.ownerKind === "unknown") {
      return {
        resources,
        ownerKind: "unknown",
        listError: `No GitHub user or organization named "${owner}" was found, or the token cannot list its repos.`,
      };
    }

    return {
      resources,
      ownerKind: listed.ownerKind === "unknown" ? "self" : listed.ownerKind,
    };
  }

  if (provider === "slack") {
    const res = await listSlackChannels(token);
    if (!res.valid) return { resources: [] };
    const filtered = query?.trim()
      ? res.channels.filter((c) =>
          c.name.toLowerCase().includes(query.trim().toLowerCase()),
        )
      : res.channels;
    return {
      resources: filtered.slice(0, 25).map((c) => ({
        id: c.id,
        label: c.name.startsWith("#") ? c.name : `#${c.name}`,
        target: c.name.startsWith("#") ? c.name : `#${c.name}`,
        hint: "Slack channel",
      })),
    };
  }

  if (provider === "notion") {
    const res = await fetchNotionWorkspaceDocs(token, query);
    if (res.error) return { resources: [] };
    return {
      resources: res.bookmarks.slice(0, 20).map((b, idx) => ({
        id: b.pageId || `${idx}-${b.label}`,
        label: b.label,
        target: b.label,
        hint: b.note || b.target || "Notion page",
      })),
    };
  }

  if (provider === "google_drive") {
    const files = await listGoogleDriveFiles(token, query);
    return {
      resources: files.map((f) => ({
        id: f.id,
        label: f.name,
        target: f.name,
        hint: f.mimeType.includes("folder")
          ? "Shared Folder"
          : "Google Drive Doc",
      })),
    };
  }

  return { resources: [] };
}

export async function GET(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const provider = searchParams.get("provider") as ConnectionProviderKey | null;
  const listResources = searchParams.get("listResources") === "1";
  const q = searchParams.get("q") || undefined;
  const githubOrg =
    searchParams.get("githubOrg") ||
    searchParams.get("org") ||
    user.preferredGithubWorkOrg ||
    undefined;

  let resources: SelectableConnectorResource[] = [];
  let githubResourcesError: string | null = null;
  let githubAccessGate: GitHubOrgAccessGate | null = null;
  let githubHasPrivateRepos = false;
  let connectionUser = user;

  if (provider && listResources) {
    try {
      const c = user.connections || {};
      if (provider === "github") {
        const tok = getGithubAccessToken(user);
        if (tok) {
          const listed = await listResourcesForProvider(
            "github",
            tok,
            q,
            githubOrg,
          );
          resources = listed.resources;
          githubHasPrivateRepos = resources.some((r) => r.private === true);

          const tokenDead = Boolean(
            listed.listError?.toLowerCase().includes("missing or expired") ||
            listed.listError?.toLowerCase().includes("re-authorize"),
          );

          if (tokenDead && resources.length === 0) {
            connectionUser = await clearDeadGitHubToken(user.id, user.email);
            githubResourcesError =
              "GitHub connection expired. Click Connect GitHub to authorize again, then Load repos.";
            githubAccessGate = {
              status: "no_token",
              message: "Connect GitHub before repository reads can run.",
            };
          } else if (listed.ownerKind === "org" && githubOrg) {
            // Only probe org third-party restrictions for real organizations.
            githubAccessGate = await probeGitHubOrgAccess({
              userToken: tok,
              orgOrRepos: [githubOrg],
            });
            if (resources.length === 0) {
              githubResourcesError =
                listed.listError ||
                `No accessible repos found for organization "${githubOrg}". If this org restricts third-party apps, approve TeamCheatSheet under Organization access, then Load repos again.`;
            } else if (
              !githubHasPrivateRepos &&
              (githubAccessGate.status === "needs_org_approval" ||
                githubAccessGate.status === "needs_sso")
            ) {
              githubResourcesError =
                githubAccessGate.message ||
                `Only public repos are visible for "${githubOrg}". Approve Organization access to unlock private repos.`;
            }
          } else {
            githubAccessGate = {
              status: "ok",
              message:
                listed.ownerKind === "self" || listed.ownerKind === "user"
                  ? "Personal GitHub account ready for repository reads."
                  : "GitHub connected.",
            };
            if (resources.length === 0) {
              githubResourcesError =
                listed.listError ||
                (githubOrg
                  ? `No repos found for "${githubOrg}". Try Load repos again, or Connect GitHub if the connection dropped.`
                  : "No repos found for this GitHub account.");
            }
          }
        } else {
          githubResourcesError =
            "GitHub is not connected. Click Connect GitHub, then Load repos.";
          githubAccessGate = {
            status: "no_token",
            message: "Connect GitHub before repository reads can run.",
          };
        }
      } else if (provider === "slack" && c.slack?.accessToken) {
        resources = (
          await listResourcesForProvider("slack", c.slack.accessToken, q)
        ).resources;
      } else if (provider === "notion" && c.notion?.accessToken) {
        resources = (
          await listResourcesForProvider("notion", c.notion.accessToken, q)
        ).resources;
      } else if (provider === "google_drive" && c.google_drive?.accessToken) {
        const fresh = await refreshGoogleAccessTokenIfNeeded(c.google_drive);
        resources = (await listResourcesForProvider("google_drive", fresh, q))
          .resources;
      }
    } catch {
      resources = [];
    }
  }

  return NextResponse.json({
    connections: getUserConnectionsStatus(connectionUser),
    oauthAvailable: {
      github: Boolean(process.env.GITHUB_ID && process.env.GITHUB_SECRET),
      google_drive: Boolean(
        process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
      ),
    },
    resources,
    githubOrg: githubOrg || null,
    githubResourcesError,
    githubAccessGate,
    githubHasPrivateRepos,
    githubOAuthAppUrls: getGitHubOAuthAppUrls(githubOrg || undefined),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action: "connect" | "disconnect";
      provider: ConnectionProviderKey;
      token?: string;
    };

    if (body.action === "disconnect") {
      const updated = await updateUserConnection(user.id, body.provider, null);
      return NextResponse.json({
        connections: getUserConnectionsStatus(updated),
      });
    }

    const rawToken = (body.token || "").trim();
    if (!rawToken) {
      return NextResponse.json(
        { error: "Provide an access token or API key to connect." },
        { status: 400 },
      );
    }

    const now = new Date().toISOString();

    if (body.provider === "github") {
      const verified = await verifyGitHubToken(rawToken);
      if (!verified.valid) {
        return NextResponse.json(
          { error: verified.error || "Invalid GitHub token." },
          { status: 400 },
        );
      }
      const updated = await updateUserConnection(user.id, "github", {
        accessToken: rawToken,
        username: verified.username,
        connectedAt: now,
      });
      const resources = await listResourcesForProvider("github", rawToken);
      return NextResponse.json({
        connections: getUserConnectionsStatus(updated),
        resources,
      });
    }

    if (body.provider === "slack") {
      const slackRes = await listSlackChannels(rawToken);
      if (!slackRes.valid) {
        return NextResponse.json(
          { error: slackRes.error || "Invalid Slack token." },
          { status: 400 },
        );
      }
      const updated = await updateUserConnection(user.id, "slack", {
        accessToken: rawToken,
        teamName: slackRes.teamName || "Slack Workspace",
        connectedAt: now,
      });
      return NextResponse.json({
        connections: getUserConnectionsStatus(updated),
        resources: slackRes.channels.slice(0, 25).map((c) => ({
          id: c.id,
          label: c.name.startsWith("#") ? c.name : `#${c.name}`,
          target: c.name.startsWith("#") ? c.name : `#${c.name}`,
          hint: "Slack channel",
        })),
      });
    }

    if (body.provider === "notion") {
      const notionRes = await fetchNotionWorkspaceDocs(rawToken);
      if (notionRes.error) {
        return NextResponse.json({ error: notionRes.error }, { status: 400 });
      }
      const updated = await updateUserConnection(user.id, "notion", {
        accessToken: rawToken,
        workspaceName: `Notion (${notionRes.bookmarks.length} accessible pages)`,
        connectedAt: now,
      });
      return NextResponse.json({
        connections: getUserConnectionsStatus(updated),
        resources: notionRes.bookmarks.slice(0, 20).map((b, idx) => ({
          id: b.pageId || `${idx}-${b.label}`,
          label: b.label,
          target: b.label,
          hint: b.note || b.target || "Notion page",
        })),
      });
    }

    if (body.provider === "google_drive") {
      const { email } = await verifyGoogleDriveToken(rawToken);
      const files = await listGoogleDriveFiles(rawToken);
      const updated = await updateUserConnection(user.id, "google_drive", {
        accessToken: rawToken,
        email,
        connectedAt: now,
      });
      return NextResponse.json({
        connections: getUserConnectionsStatus(updated),
        resources: files.map((f) => ({
          id: f.id,
          label: f.name,
          target: f.name,
          hint: f.mimeType.includes("folder")
            ? "Shared Folder"
            : "Google Drive Doc",
        })),
      });
    }

    return NextResponse.json(
      { error: "Unsupported connection provider." },
      { status: 400 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Could not connect tool.",
      },
      { status: 400 },
    );
  }
}
