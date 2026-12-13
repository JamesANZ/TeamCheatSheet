/**
 * @title User Profile & Onboarding API
 * @notice Reads and updates the signed-in user's role, work email, tools, context, and domain/GitHub-org organisation discovery.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  fetchVerifiedGitHubEmails,
  listUserGitHubOrgs,
} from "@/lib/connectors/github";
import {
  discoverOrganizationsForUser,
  getGithubAccessToken,
  getWorkspaceOverviewForUser,
  toPublicUserProfile,
  updateUserProfile,
  upsertWorkUser,
} from "@/lib/neo4j/graph-repository";
import { Department, ReferenceDoc, UserToolPreference } from "@/lib/types";

export async function GET() {
  let user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ghToken = getGithubAccessToken(user);
  const knownGithubOrgs =
    user.connections?.github?.orgs || user.githubOrgs || [];
  if (ghToken && knownGithubOrgs.length === 0) {
    const [orgs, emailInfo] = await Promise.all([
      listUserGitHubOrgs(ghToken),
      fetchVerifiedGitHubEmails(ghToken),
    ]);
    user = await upsertWorkUser({
      id: user.id,
      email: user.email,
      verifiedEmails: emailInfo.verifiedEmails,
      githubOrgs: orgs,
    });
  }

  const overview = getWorkspaceOverviewForUser(user.email, user.id);
  const discovery = discoverOrganizationsForUser(user);

  return NextResponse.json({
    user: toPublicUserProfile(user),
    activeOrg: overview.activeOrg,
    organizations: overview.organizations,
    teams: overview.teams,
    pendingOrgInvitations: overview.pendingOrgInvitations,
    workDomain: discovery.workDomain,
    githubOrgs: discovery.githubOrgs,
    domainMatchedOrgs: discovery.domainMatchedOrgs,
    myPendingJoinRequests: discovery.myPendingJoinRequests,
  });
}

export async function PATCH(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      name?: string;
      workEmail?: string;
      role?: string;
      department?: Department;
      whatIOwn?: string;
      askMeAbout?: string[];
      preferredTools?: UserToolPreference[];
      personalContextDocs?: ReferenceDoc[];
      personalSkills?: import("@/lib/types").CardSkill[];
      personalSystemPrompts?: import("@/lib/types").CardSystemPrompt[];
      onboardingCompleted?: boolean;
      activeOrgId?: string;
    };

    const updated = await updateUserProfile({
      userId: user.id,
      name: body.name,
      workEmail: body.workEmail,
      role: body.role,
      department: body.department,
      whatIOwn: body.whatIOwn,
      askMeAbout: body.askMeAbout,
      preferredTools: body.preferredTools,
      personalContextDocs: body.personalContextDocs,
      personalSkills: body.personalSkills,
      personalSystemPrompts: body.personalSystemPrompts,
      onboardingCompleted: body.onboardingCompleted,
      activeOrgId: body.activeOrgId,
    });

    return NextResponse.json({ user: toPublicUserProfile(updated) });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to update profile.",
      },
      { status: 400 },
    );
  }
}
