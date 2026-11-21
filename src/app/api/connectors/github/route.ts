/**
 * @title GitHub Connector API
 * @notice Handles user-scoped GitHub token binding, AI repo discovery, and recipient access checks.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  checkRecipientRepoPermissions,
  discoverGitHubRepositories,
  verifyGitHubToken,
} from "@/lib/connectors/github";
import { upsertWorkUser } from "@/lib/neo4j/graph-repository";

/**
 * @notice Inspects connection status, discovers repos (`mode=discover`), or verifies repo access (`mode=check-repos`).
 * @param req Incoming GET request with query parameters.
 * @return Connection status, discovery results, or access verification payload.
 */
export async function GET(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("mode") || "status";

  if (mode === "discover") {
    const query = searchParams.get("query") || "";
    const context = searchParams.get("context") || "";
    const discovery = await discoverGitHubRepositories({
      userToken: user.githubToken,
      ownerOrOrgQuery: query,
      domainContext: context,
    });
    return NextResponse.json({
      githubConnected: Boolean(user.githubToken),
      githubUsername: user.githubUsername || null,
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
      checks,
    });
  }

  return NextResponse.json({
    githubConnected: Boolean(user.githubToken),
    githubUsername: user.githubUsername || null,
  });
}

/**
 * @notice Connects or disconnects a user-scoped GitHub Personal Access Token.
 * @param req Incoming POST request containing `action` and optional `token`.
 * @return Updated GitHub connection state.
 */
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
    return NextResponse.json({ githubConnected: false, githubUsername: null });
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
    email: user.email,
    githubToken: body.token.trim(),
    githubUsername: check.username,
  });

  return NextResponse.json({
    githubConnected: true,
    githubUsername: check.username,
  });
}
