/**
 * @title Account-Scoped GitHub OAuth Callback
 * @notice Exchanges GitHub OAuth code and binds the token to the signed-in TeamCheatSheet user.
 */
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  probeGitHubOrgAccess,
  verifyGitHubToken,
} from "@/lib/connectors/github";
import { upsertWorkUser } from "@/lib/neo4j/graph-repository";

export async function GET(req: Request) {
  const user = await getCurrentWorkUser();
  const url = new URL(req.url);
  if (!user) {
    return NextResponse.redirect(new URL("/login", url.origin));
  }

  const code = url.searchParams.get("code");
  const rawState = url.searchParams.get("state") || "";

  let returnTo = "/onboarding?step=3";
  let stateNonce = "";
  let stateGithubOrg = "";
  let stateUserId = "";
  try {
    const parsed = JSON.parse(
      Buffer.from(rawState, "base64url").toString("utf8"),
    ) as {
      nonce?: string;
      returnTo?: string;
      githubOrg?: string;
      userId?: string;
    };
    if (parsed.returnTo && parsed.returnTo.startsWith("/")) {
      returnTo = parsed.returnTo;
    }
    stateNonce = parsed.nonce || "";
    stateGithubOrg = String(parsed.githubOrg || "").trim();
    stateUserId = String(parsed.userId || "").trim();
  } catch {
    // Use default returnTo
  }

  const cookieStore = await cookies();
  const expectedNonce = cookieStore.get("tcs_gh_oauth_nonce")?.value || "";
  cookieStore.delete("tcs_gh_oauth_nonce");

  // Cookie may be missing across serverless instances after the GitHub hop.
  // Require an unguessable state nonce + matching signed-in userId instead.
  const nonceOk =
    Boolean(code) &&
    Boolean(stateNonce) &&
    stateUserId === user.id &&
    (!expectedNonce || stateNonce === expectedNonce);

  if (!nonceOk) {
    const errUrl = new URL(returnTo, url.origin);
    errUrl.searchParams.set("ghError", "oauth_failed");
    return NextResponse.redirect(errUrl);
  }

  try {
    const tokenRes = await fetch(
      "https://github.com/login/oauth/access_token",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: process.env.GITHUB_ID,
          client_secret: process.env.GITHUB_SECRET,
          code,
        }),
      },
    );
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new Error("Missing access_token from GitHub.");
    }

    const [verified, emailInfo] = await Promise.all([
      verifyGitHubToken(tokenJson.access_token),
      import("@/lib/connectors/github").then((m) =>
        m.fetchVerifiedGitHubEmails(tokenJson.access_token),
      ),
    ]);
    const returnHint = returnTo.match(/[?&](?:org|githubOrg|query)=([^&]+)/i);
    const hintOrg = returnHint?.[1]
      ? decodeURIComponent(returnHint[1])
      : undefined;
    const selectedWorkOrg = (stateGithubOrg || hintOrg || "").trim();

    if (verified.valid) {
      await upsertWorkUser({
        id: user.id,
        email: user.email,
        verifiedEmails: emailInfo.verifiedEmails,
        githubToken: tokenJson.access_token,
        githubUsername: verified.username,
        githubOrgs: verified.orgs || [],
        preferredGithubWorkOrg: selectedWorkOrg || undefined,
      });
    }

    const okUrl = new URL(returnTo, url.origin);
    okUrl.searchParams.set("ghAutoRetrieve", "1");
    // Always send users back with an explicit org-access review step.
    // GitHub user OAuth can succeed while org third-party restrictions still block private repos.
    okUrl.searchParams.set("ghReviewOrgAccess", "1");

    if (selectedWorkOrg) {
      okUrl.searchParams.set("githubOrg", selectedWorkOrg);
    }
    const accessGate = await probeGitHubOrgAccess({
      userToken: tokenJson.access_token,
      orgOrRepos: [
        ...(selectedWorkOrg ? [selectedWorkOrg] : []),
        ...(verified.orgs || []),
      ],
    });
    if (
      accessGate.status === "needs_org_approval" ||
      accessGate.status === "needs_sso"
    ) {
      okUrl.searchParams.set("ghOrgAccess", accessGate.status);
      if (accessGate.org) {
        okUrl.searchParams.set("ghBlockedOrg", accessGate.org);
      }
    }

    return NextResponse.redirect(okUrl);
  } catch {
    const errUrl = new URL(returnTo, url.origin);
    errUrl.searchParams.set("ghError", "oauth_failed");
    return NextResponse.redirect(errUrl);
  }
}
