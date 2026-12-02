/**
 * @title GitHub Connector & Auto-Retrieval API
 * @notice Handles user-scoped GitHub connection, org listing, AI repo/context auto-retrieval, and access checks.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  checkRecipientRepoPermissions,
  discoverGitHubRepositories,
  getGitHubOAuthAppUrls,
  listAccessibleGitHubRepos,
  listUserGitHubOrgs,
  probeGitHubOrgAccess,
  readGitHubOAuthScopes,
  verifyGitHubToken,
  type GitHubOrgAccessGate,
} from "@/lib/connectors/github";
import {
  getGithubAccessToken,
  isGithubConnected,
  upsertWorkUser,
} from "@/lib/neo4j/graph-repository";

export async function GET(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("mode") || "status";
  const oauthConfigured = Boolean(
    process.env.GITHUB_ID && process.env.GITHUB_SECRET,
  );
  const oauthAppUrls = getGitHubOAuthAppUrls();
  const userToken = getGithubAccessToken(user);
  const githubUsername =
    user.connections?.github?.username || user.githubUsername || null;

  if (mode === "discover") {
    const query = searchParams.get("query") || "";
    const context = searchParams.get("context") || "";
    const [discovery, orgs, accessGate] = await Promise.all([
      discoverGitHubRepositories({
        userToken,
        ownerOrOrgQuery: query,
        domainContext: context,
      }),
      listUserGitHubOrgs(userToken),
      probeGitHubOrgAccess({
        userToken,
        orgOrRepos: query ? [query] : [],
      }),
    ]);
    return NextResponse.json({
      githubConnected: isGithubConnected(user),
      githubUsername,
      oauthConfigured,
      oauthAppUrls,
      orgs,
      accessGate,
      ...discovery,
    });
  }

  if (mode === "catalog") {
    if (!userToken) {
      return NextResponse.json({
        githubConnected: false,
        githubUsername,
        oauthConfigured,
        oauthAppUrls,
        repos: [],
        gates: [],
        hasRepoScope: false,
        scopes: [],
      });
    }

    const [listed, orgs, scopes] = await Promise.all([
      listAccessibleGitHubRepos(userToken),
      listUserGitHubOrgs(userToken),
      readGitHubOAuthScopes(userToken),
    ]);
    const privateOwners = new Set(
      listed.repos
        .filter((repo) => repo.private)
        .map((repo) => repo.fullName.split("/")[0]?.toLowerCase() || ""),
    );
    const orgsToProbe = orgs
      .filter((org) => !privateOwners.has(org.toLowerCase()))
      .slice(0, 8);
    const gates: GitHubOrgAccessGate[] = [];
    await Promise.all(
      orgsToProbe.map(async (org) => {
        const gate = await probeGitHubOrgAccess({
          userToken,
          orgOrRepos: [org],
        });
        if (
          gate.status === "needs_org_approval" ||
          gate.status === "needs_sso"
        ) {
          gates.push(gate);
        }
      }),
    );

    return NextResponse.json({
      githubConnected: true,
      githubUsername,
      oauthConfigured,
      oauthAppUrls,
      repos: listed.repos.map((repo) => ({
        fullName: repo.fullName,
        description: repo.description,
        private: repo.private,
      })),
      gates,
      scopes,
      hasRepoScope: scopes.length === 0 || scopes.includes("repo"),
    });
  }

  if (mode === "check-repos") {
    const reposParam = searchParams.get("repos") || "";
    const repos = reposParam
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const [checks, accessGate] = await Promise.all([
      checkRecipientRepoPermissions({
        repos,
        userToken,
      }),
      probeGitHubOrgAccess({
        userToken,
        orgOrRepos: repos,
      }),
    ]);
    return NextResponse.json({
      githubConnected: isGithubConnected(user),
      githubUsername,
      oauthConfigured,
      oauthAppUrls,
      checks,
      accessGate,
    });
  }

  const probeTargets = (searchParams.get("orgs") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const [orgs, accessGate] = await Promise.all([
    listUserGitHubOrgs(userToken),
    probeGitHubOrgAccess({
      userToken,
      orgOrRepos: probeTargets,
    }),
  ]);

  // Suggest GitHub orgs/usernames equally (personal account and company orgs).
  const suggestedWorkOrgs = new Set<string>();
  const pushOrg = (raw?: string) => {
    const org = String(raw || "")
      .trim()
      .replace(/^@/, "");
    if (!org) return;
    suggestedWorkOrgs.add(org);
  };
  pushOrg(user.preferredGithubWorkOrg);
  pushOrg(githubUsername || undefined);
  for (const org of orgs) pushOrg(org);
  for (const org of user.connections?.github?.orgs || user.githubOrgs || []) {
    pushOrg(org);
  }
  try {
    const {
      discoverOrganizationsForUser,
      getWorkspaceOverviewForUser,
      listOrganizationsForUser,
    } = await import("@/lib/neo4j/graph-repository");
    const overview = getWorkspaceOverviewForUser(user.email, user.id);
    pushOrg(overview.activeOrg?.allowedGithubOrg);
    for (const org of listOrganizationsForUser(user.id, user.email)) {
      pushOrg(org.allowedGithubOrg);
    }
    const discovery = discoverOrganizationsForUser(user);
    for (const matched of discovery.domainMatchedOrgs || []) {
      pushOrg(matched.allowedGithubOrg);
    }
  } catch {
    // Non-fatal suggestions
  }
  for (const target of probeTargets) {
    const clean = target.replace(/^@/, "").trim();
    if (!clean) continue;
    pushOrg(clean.includes("/") ? clean.split("/")[0] : clean);
  }

  return NextResponse.json({
    githubConnected: isGithubConnected(user),
    githubUsername,
    preferredGithubWorkOrg: user.preferredGithubWorkOrg || null,
    oauthConfigured,
    oauthAppUrls,
    orgs,
    suggestedWorkOrgs: Array.from(suggestedWorkOrgs)
      .filter(Boolean)
      .slice(0, 12),
    accessGate,
  });
}

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    action: "connect" | "disconnect" | "set-work-org";
    token?: string;
    githubOrg?: string;
  };

  if (body.action === "disconnect") {
    await upsertWorkUser({
      email: user.email,
      githubToken: "",
      githubUsername: "",
      preferredGithubWorkOrg: "",
    });
    return NextResponse.json({
      githubConnected: false,
      githubUsername: null,
      orgs: [],
    });
  }

  if (body.action === "set-work-org") {
    const org = String(body.githubOrg || "")
      .trim()
      .replace(/^@/, "")
      .replace(/\/.*$/, "");
    if (!org) {
      return NextResponse.json(
        { error: "Enter a GitHub organization or username." },
        { status: 400 },
      );
    }
    const updated = await upsertWorkUser({
      id: user.id,
      email: user.email,
      preferredGithubWorkOrg: org,
    });
    return NextResponse.json({
      githubConnected: isGithubConnected(updated),
      githubUsername:
        updated.connections?.github?.username || updated.githubUsername || null,
      preferredGithubWorkOrg: updated.preferredGithubWorkOrg || org,
    });
  }

  if (!body.token?.trim()) {
    return NextResponse.json(
      { error: "Enter a valid GitHub Personal Access Token." },
      { status: 400 },
    );
  }

  const check = await verifyGitHubToken(body.token.trim());
  if (!check.valid) {
    return NextResponse.json(
      { error: check.error || "Invalid GitHub token." },
      { status: 400 },
    );
  }

  await upsertWorkUser({
    id: user.id,
    email: user.email,
    githubToken: body.token.trim(),
    githubUsername: check.username,
    githubOrgs: check.orgs || [],
  });

  return NextResponse.json({
    githubConnected: true,
    githubUsername: check.username,
    orgs: check.orgs || [],
  });
}
