/**
 * @title GitHub Connector & Auto-Retrieval API
 * @notice Handles user-scoped GitHub connection, org listing, AI repo/context auto-retrieval, and access checks.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  checkRecipientRepoPermissions,
  discoverGitHubRepositories,
  listUserGitHubOrgs,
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

  if (mode === "discover") {
    const query = searchParams.get("query") || "";
    const context = searchParams.get("context") || "";
    const [discovery, orgs] = await Promise.all([
      discoverGitHubRepositories({
        userToken: user.githubToken,
        ownerOrOrgQuery: query,
        domainContext: context,
      }),
      listUserGitHubOrgs(user.githubToken),
    ]);
    return NextResponse.json({
      githubConnected: Boolean(user.githubToken),
      githubUsername: user.githubUsername || null,
      oauthConfigured,
      orgs,
      ...discovery,
    });
  }

  if (mode === "check-repos") {
    const reposParam = searchParams.get("repos") || "";
    const repos = reposParam
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const checks = await checkRecipientRepoPermissions({
      repos,
      userToken: user.githubToken,
    });
    return NextResponse.json({
      githubConnected: Boolean(user.githubToken),
      githubUsername: user.githubUsername || null,
      oauthConfigured,
      checks,
    });
  }

  const orgs = await listUserGitHubOrgs(user.githubToken);
  return NextResponse.json({
    githubConnected: Boolean(user.githubToken),
    githubUsername: user.githubUsername || null,
    oauthConfigured,
    orgs,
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
