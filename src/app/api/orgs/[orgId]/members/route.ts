/**
 * @title Organization Members & Invitations API
 * @notice Invites coworkers to an Organization + Teams, updates member roles, and removes members or invites.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  createOrgInvitation,
  removeOrgMember,
  reviewOrgJoinRequest,
  revokeOrgInvitation,
  updateOrgMemberRole,
} from "@/lib/neo4j/graph-repository";
import { OrgRole } from "@/lib/types";

export async function POST(
  req: Request,
  context: { params: Promise<{ orgId: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;
  try {
    const body = (await req.json()) as {
      invitedEmail: string;
      invitedName?: string;
      orgRole?: OrgRole;
      teamIds?: string[];
    };

    const invitation = await createOrgInvitation({
      orgId,
      actor: user,
      invitedEmail: body.invitedEmail,
      invitedName: body.invitedName,
      orgRole: body.orgRole,
      teamIds: body.teamIds,
    });

    return NextResponse.json({ invitation }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not create invitation.",
      },
      { status: 400 },
    );
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ orgId: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;
  try {
    const body = (await req.json()) as {
      action?: "update-role" | "review-join-request";
      userId?: string;
      orgRole?: OrgRole;
      requestId?: string;
      decision?: "approve" | "decline";
    };

    if (
      body.action === "review-join-request" &&
      body.requestId &&
      body.decision
    ) {
      const reviewed = await reviewOrgJoinRequest({
        orgId,
        requestId: body.requestId,
        action: body.decision,
        actor: user,
      });
      return NextResponse.json(reviewed);
    }

    if (!body.userId || !body.orgRole) {
      return NextResponse.json(
        { error: "userId and orgRole are required." },
        { status: 400 },
      );
    }

    const organization = await updateOrgMemberRole({
      orgId,
      targetUserId: body.userId,
      newRole: body.orgRole,
      actor: user,
    });

    return NextResponse.json({ organization });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update role." },
      { status: 403 },
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ orgId: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;
  const { searchParams } = new URL(req.url);
  const invitationId = searchParams.get("invitationId");
  const memberUserId = searchParams.get("userId");

  try {
    if (invitationId) {
      const invitation = await revokeOrgInvitation({
        orgId,
        invitationId,
        actor: user,
      });
      return NextResponse.json({ invitation });
    }

    if (memberUserId) {
      const organization = await removeOrgMember({
        orgId,
        targetUserId: memberUserId,
        actor: user,
      });
      return NextResponse.json({ organization });
    }

    return NextResponse.json(
      { error: "Provide invitationId or userId to remove." },
      { status: 400 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Remove failed." },
      { status: 403 },
    );
  }
}
