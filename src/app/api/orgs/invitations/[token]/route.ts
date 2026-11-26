/**
 * @title Organization Invitation & Shareable Invite Code API
 * @notice Inspects and accepts either a personal email-bound OrgInvitation token or a workspace shareable invite code.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  acceptOrgInvitation,
  getOrganizationByShareCode,
  getOrgInvitationByToken,
  getVerifiedEmailsForUser,
  joinOrganizationByCodeOrInvite,
  listOrganizationsForUser,
} from "@/lib/neo4j/graph-repository";

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> },
) {
  const user = await getCurrentWorkUser();
  const { token } = await context.params;
  const { invitation, organization, teams } = getOrgInvitationByToken(token);

  if (invitation && organization) {
    if (invitation.status === "revoked") {
      return NextResponse.json(
        { error: "This organisation invitation was revoked.", revoked: true },
        { status: 403 },
      );
    }

    const emailMatches =
      Boolean(user) &&
      getVerifiedEmailsForUser(user!).includes(
        invitation.invitedEmail.toLowerCase(),
      );

    return NextResponse.json({
      invitation,
      organization: {
        id: organization.id,
        name: organization.name,
        description: organization.description,
        memberCount: organization.members.length,
      },
      teams: teams.map((t) => ({ id: t.id, name: t.name })),
      signedInEmail: user?.email || null,
      emailMatches,
      isWorkspaceCode: false,
    });
  }

  // Also check workspace-level shareable invite codes (join_...)
  const codeMatch = getOrganizationByShareCode(token);
  if (codeMatch.organization) {
    return NextResponse.json({
      invitation: {
        id: token,
        token,
        orgId: codeMatch.organization.id,
        orgName: codeMatch.organization.name,
        invitedEmail: user?.email || "your work email",
        orgRole: "member",
        invitedByName: "Organisation Admin",
        status: "pending",
      },
      organization: {
        id: codeMatch.organization.id,
        name: codeMatch.organization.name,
        description: codeMatch.organization.description,
        memberCount: codeMatch.organization.members.length,
      },
      teams: codeMatch.teams.map((t) => ({ id: t.id, name: t.name })),
      signedInEmail: user?.email || null,
      emailMatches: Boolean(user),
      isWorkspaceCode: true,
    });
  }

  return NextResponse.json(
    { error: "Organisation invitation not found or expired." },
    { status: 404 },
  );
}

export async function POST(
  _req: Request,
  context: { params: Promise<{ token: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in or create an account to accept this invitation." },
      { status: 401 },
    );
  }

  const { token } = await context.params;
  try {
    const { invitation } = getOrgInvitationByToken(token);
    if (invitation) {
      const accepted = await acceptOrgInvitation({
        tokenOrId: token,
        user,
      });
      return NextResponse.json(accepted);
    }

    const organization = await joinOrganizationByCodeOrInvite({
      codeOrUrl: token,
      user,
    });
    return NextResponse.json({
      organization,
      organizations: listOrganizationsForUser(user.id, user.email),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not accept invitation.",
      },
      { status: 403 },
    );
  }
}
