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
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "TeamCheatSheet-Skill-Cards",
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

    const fetchAuthUserRepos = async () => {
      const res = await fetch(
        "https://api.github.com/user/repos?sort=updated&per_page=30&affiliation=owner,collaborator,organization_member",
        { headers, cache: "no-store" },
      );
      if (!res.ok) {
        return {
          resources: [] as SelectableConnectorResource[],
          status: res.status,
        };
      }
      return {
        resources: mapRepos(
          (await res.json()) as Array<{
            id: number;
            full_name: string;
            description?: string | null;
            private?: boolean;
          }>,
        ),
        status: 200,
      };
    };

    // No owner filter: list everything the connected account can see.
    if (!owner) {
      const listed = await fetchAuthUserRepos();
      return {
        resources: listed.resources,
        ownerKind: "self",
        listError:
          listed.status === 401 || listed.status === 403
            ? "GitHub token is missing or expired. Re-authorize GitHub, then Load repos again."
            : undefined,
      };
    }

    // Resolve whether this handle is the signed-in user, an org, or another user.
    const meRes = await fetch("https://api.github.com/user", {
      headers,
      cache: "no-store",
    });
    if (meRes.status === 401 || meRes.status === 403) {
      return {
        resources: [],
        ownerKind: "unknown",
        listError:
          "GitHub token is missing or expired. Re-authorize GitHub, then Load repos again.",
      };
    }
    const me = meRes.ok
      ? ((await meRes.json()) as { login?: string })
      : { login: undefined };
    const myLogin = String(me.login || "")
      .trim()
      .toLowerCase();

    // Personal account (self): /user/repos returns private + public; /users/{login}/repos often misses private.
    if (myLogin && myLogin === owner.toLowerCase()) {
      const listed = await fetchAuthUserRepos();
      const mine = listed.resources.filter((r) =>
        r.target.toLowerCase().startsWith(`${myLogin}/`),
      );
      return {
        resources: mine.length > 0 ? mine : listed.resources,
        ownerKind: "self",
        listError:
          listed.status === 401 || listed.status === 403
            ? "GitHub token is missing or expired. Re-authorize GitHub, then Load repos again."
            : undefined,
      };
    }

    const orgMeta = await fetch(
      `https://api.github.com/orgs/${encodeURIComponent(owner)}`,
      { headers, cache: "no-store" },
    );
    if (orgMeta.ok) {
      const orgRes = await fetch(
        `https://api.github.com/orgs/${encodeURIComponent(owner)}/repos?sort=updated&per_page=30&type=all`,
        { headers, cache: "no-store" },
      );
      if (orgRes.ok) {
        return {
          resources: mapRepos(
            (await orgRes.json()) as Array<{
              id: number;
              full_name: string;
              description?: string | null;
              private?: boolean;
            }>,
          ),
          ownerKind: "org",
        };
      }
      return {
        resources: [],
        ownerKind: "org",
        listError:
          orgRes.status === 403
            ? `GitHub blocked repo listing for organization "${owner}". An org owner may need to approve TeamCheatSheet under Organization access.`
            : `Could not list repos for organization "${owner}" (GitHub ${orgRes.status}).`,
      };
    }

    const userRes = await fetch(
      `https://api.github.com/users/${encodeURIComponent(owner)}/repos?sort=updated&per_page=30&type=owner`,
      { headers, cache: "no-store" },
    );
    if (userRes.ok) {
      return {
        resources: mapRepos(
          (await userRes.json()) as Array<{
            id: number;
            full_name: string;
            description?: string | null;
            private?: boolean;
          }>,
        ),
        ownerKind: "user",
      };
    }

    return {
      resources: [],
      ownerKind: "unknown",
      listError: `No GitHub user or organization named "${owner}" was found, or the token cannot list its repos.`,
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
        id: `${idx}-${b.target}`,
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
