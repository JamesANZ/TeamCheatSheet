/**
 * @title Creator Connections Management API
 * @notice Connects, verifies, lists scoped resources, and disconnects server-side creator tool accounts.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  getGitHubOAuthAppUrls,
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
  getUserConnectionsStatus,
  updateUserConnection,
} from "@/lib/neo4j/graph-repository";
import { ConnectionProviderKey } from "@/lib/types";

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
): Promise<SelectableConnectorResource[]> {
  if (provider === "github") {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    };
    const owner = (githubOrg || "")
      .trim()
      .replace(/^@/, "")
      .replace(/\/.*$/, "");

    const mapRepos = (
      repos: Array<{
        id: number;
        full_name: string;
        description?: string | null;
        private?: boolean;
      }>,
    ) => {
      const filtered = query?.trim()
        ? repos.filter((r) =>
            r.full_name.toLowerCase().includes(query.trim().toLowerCase()),
          )
        : repos;
      return filtered.slice(0, 30).map((r) => {
        const isPrivate = Boolean(r.private);
        const visibility = isPrivate ? "Private repo" : "Public repo";
        return {
          id: String(r.id),
          label: r.full_name,
          target: r.full_name,
          private: isPrivate,
          hint: r.description?.trim()
            ? `${visibility} · ${r.description.trim()}`
            : visibility,
        };
      });
    };

    // Owner can be an org or a personal username — try both equally.
    if (owner) {
      const orgRes = await fetch(
        `https://api.github.com/orgs/${encodeURIComponent(owner)}/repos?sort=updated&per_page=30&type=all`,
        { headers, cache: "no-store" },
      );
      if (orgRes.ok) {
        return mapRepos(
          (await orgRes.json()) as Array<{
            id: number;
            full_name: string;
            description?: string | null;
            private?: boolean;
          }>,
        );
      }

      const userRes = await fetch(
        `https://api.github.com/users/${encodeURIComponent(owner)}/repos?sort=updated&per_page=30&type=all`,
        { headers, cache: "no-store" },
      );
      if (userRes.ok) {
        return mapRepos(
          (await userRes.json()) as Array<{
            id: number;
            full_name: string;
            description?: string | null;
            private?: boolean;
          }>,
        );
      }
      return [];
    }

    const res = await fetch(
      "https://api.github.com/user/repos?sort=updated&per_page=30&affiliation=owner,collaborator,organization_member",
      { headers, cache: "no-store" },
    );
    if (!res.ok) return [];
    return mapRepos(
      (await res.json()) as Array<{
        id: number;
        full_name: string;
        description?: string | null;
        private?: boolean;
      }>,
    );
  }

  if (provider === "slack") {
    const res = await listSlackChannels(token);
    if (!res.valid) return [];
    const filtered = query?.trim()
      ? res.channels.filter((c) =>
          c.name.toLowerCase().includes(query.trim().toLowerCase()),
        )
      : res.channels;
    return filtered.slice(0, 25).map((c) => ({
      id: c.id,
      label: c.name.startsWith("#") ? c.name : `#${c.name}`,
      target: c.name.startsWith("#") ? c.name : `#${c.name}`,
      hint: "Slack channel",
    }));
  }

  if (provider === "notion") {
    const res = await fetchNotionWorkspaceDocs(token, query);
    if (res.error) return [];
    return res.bookmarks.slice(0, 20).map((b, idx) => ({
      id: `${idx}-${b.target}`,
      label: b.label,
      target: b.label,
      hint: b.note || b.target || "Notion page",
    }));
  }

  if (provider === "google_drive") {
    const files = await listGoogleDriveFiles(token, query);
    return files.map((f) => ({
      id: f.id,
      label: f.name,
      target: f.name,
      hint: f.mimeType.includes("folder")
        ? "Shared Folder"
        : "Google Drive Doc",
    }));
  }

  return [];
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

  if (provider && listResources) {
    try {
      const c = user.connections || {};
      if (provider === "github") {
        const tok = c.github?.accessToken || user.githubToken;
        if (tok) {
          resources = await listResourcesForProvider(
            "github",
            tok,
            q,
            githubOrg,
          );
          githubHasPrivateRepos = resources.some((r) => r.private === true);
          githubAccessGate = await probeGitHubOrgAccess({
            userToken: tok,
            orgOrRepos: githubOrg ? [githubOrg] : [],
          });
          if (githubOrg && resources.length === 0) {
            githubResourcesError = `No accessible repos found for "${githubOrg}". Re-authorize GitHub and grant Organization access for this org, then reload.`;
          } else if (
            githubOrg &&
            resources.length > 0 &&
            !githubHasPrivateRepos &&
            (githubAccessGate.status === "needs_org_approval" ||
              githubAccessGate.status === "needs_sso")
          ) {
            githubResourcesError =
              githubAccessGate.message ||
              `Only public repos are visible for "${githubOrg}". Re-authorize GitHub and approve Organization access to unlock private repos.`;
          }
        }
      } else if (provider === "slack" && c.slack?.accessToken) {
        resources = await listResourcesForProvider(
          "slack",
          c.slack.accessToken,
          q,
        );
      } else if (provider === "notion" && c.notion?.accessToken) {
        resources = await listResourcesForProvider(
          "notion",
          c.notion.accessToken,
          q,
        );
      } else if (provider === "google_drive" && c.google_drive?.accessToken) {
        const fresh = await refreshGoogleAccessTokenIfNeeded(c.google_drive);
        resources = await listResourcesForProvider("google_drive", fresh, q);
      }
    } catch {
      resources = [];
    }
  }

  return NextResponse.json({
    connections: getUserConnectionsStatus(user),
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
          id: `${idx}-${b.target}`,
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
