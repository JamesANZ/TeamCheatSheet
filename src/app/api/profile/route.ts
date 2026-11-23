/**
 * @title User Profile & Onboarding API
 * @notice Reads and updates the signed-in user's role, tools, context, and domain-matched organisation discovery.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  discoverOrganizationsForUser,
  getWorkspaceOverviewForUser,
  toPublicUserProfile,
  updateUserProfile,
} from "@/lib/neo4j/graph-repository";
import { Department, ReferenceDoc, UserToolPreference } from "@/lib/types";

export async function GET() {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
