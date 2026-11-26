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
  listUserGitHubOrgs,
  probeGitHubOrgAccess,
  verifyGitHubToken,
} from "@/lib/connectors/github";
import { upsertWorkUser } from "@/lib/neo4j/graph-repository";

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

  if (mode === "discover") {
    const query = searchParams.get("query") || "";
    const context = searchParams.get("context") || "";
    const [discovery, orgs, accessGate] = await Promise.all([
      discoverGitHubRepositories({
        userToken: user.githubToken,
        ownerOrOrgQuery: query,
        domainContext: context,
      }),
      listUserGitHubOrgs(user.githubToken),
      probeGitHubOrgAccess({
        userToken: user.githubToken,
        orgOrRepos: query ? [query] : [],
      }),
    ]);
    return NextResponse.json({
      githubConnected: Boolean(user.githubToken),
      githubUsername: user.githubUsername || null,
      oauthConfigured,
      oauthAppUrls,
      orgs,
      accessGate,
      ...discovery,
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
        userToken: user.githubToken,
      }),
      probeGitHubOrgAccess({
        userToken: user.githubToken,
        orgOrRepos: repos,
      }),
    ]);
    return NextResponse.json({
      githubConnected: Boolean(user.githubToken),
      githubUsername: user.githubUsername || null,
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
    listUserGitHubOrgs(user.githubToken),
    probeGitHubOrgAccess({
      userToken: user.githubToken,
      orgOrRepos: probeTargets,
    }),
  ]);

  // Suggest work orgs from GitHub memberships + TeamCheatSheet org settings.
  const suggestedWorkOrgs = new Set<string>();
  for (const org of orgs) suggestedWorkOrgs.add(org);
  for (const org of user.githubOrgs || []) suggestedWorkOrgs.add(org);
  for (const org of user.connections?.github?.orgs || []) {
    suggestedWorkOrgs.add(org);
  }
  try {
    const {
      discoverOrganizationsForUser,
      getWorkspaceOverviewForUser,
      listOrganizationsForUser,
    } = await import("@/lib/neo4j/graph-repository");
    const overview = getWorkspaceOverviewForUser(user.email, user.id);
    if (overview.activeOrg?.allowedGithubOrg) {
      suggestedWorkOrgs.add(overview.activeOrg.allowedGithubOrg);
    }
    for (const org of listOrganizationsForUser(user.id, user.email)) {
      if (org.allowedGithubOrg) suggestedWorkOrgs.add(org.allowedGithubOrg);
    }
    const discovery = discoverOrganizationsForUser(user);
    for (const matched of discovery.domainMatchedOrgs || []) {
      if (matched.allowedGithubOrg) {
        suggestedWorkOrgs.add(matched.allowedGithubOrg);
      }
    }
  } catch {
    // Non-fatal suggestions
  }
  for (const target of probeTargets) {
    const clean = target.replace(/^@/, "").trim();
    if (!clean) continue;
    suggestedWorkOrgs.add(clean.includes("/") ? clean.split("/")[0] : clean);
  }

  return NextResponse.json({
    githubConnected: Boolean(user.githubToken),
    githubUsername: user.githubUsername || null,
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
    action: "connect" | "disconnect";
    token?: string;
  };

  if (body.action === "disconnect") {
    await upsertWorkUser({
      email: user.email,
      githubToken: "",
      githubUsername: "",
    });
    return NextResponse.json({
      githubConnected: false,
      githubUsername: null,
      orgs: [],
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
