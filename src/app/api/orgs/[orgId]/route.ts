/**
 * @title Single Organization Details & Settings API
 * @notice Returns organization members, teams, invites, and join requests, and updates domain/invite settings.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  getOrganizationDetailsForUser,
  updateOrganization,
} from "@/lib/neo4j/graph-repository";
import { sanitizeOrgBranding } from "@/lib/cards/appearance";
import { DomainJoinPolicy, OrgBranding } from "@/lib/types";

export async function GET(
  _req: Request,
  context: { params: Promise<{ orgId: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;
  const details = getOrganizationDetailsForUser(orgId, user.id, user.email);
  if (!details) {
    return NextResponse.json(
      { error: "Organisation not found or access denied." },
      { status: 404 },
    );
  }

  return NextResponse.json(details);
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
      name?: string;
      description?: string;
      allowedDomain?: string;
      allowedGithubOrg?: string;
      domainJoinPolicy?: DomainJoinPolicy;
      inviteCodeEnabled?: boolean;
      regenerateInviteCode?: boolean;
      branding?: OrgBranding | null;
    };

    const updated = await updateOrganization({
      orgId,
      actor: user,
      name: body.name,
      description: body.description,
      allowedDomain: body.allowedDomain,
      allowedGithubOrg: body.allowedGithubOrg,
      domainJoinPolicy: body.domainJoinPolicy,
      inviteCodeEnabled: body.inviteCodeEnabled,
      regenerateInviteCode: body.regenerateInviteCode,
      branding:
        body.branding === undefined
          ? undefined
          : body.branding === null
            ? null
            : sanitizeOrgBranding(body.branding) || {},
    });

    return NextResponse.json({ organization: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update organisation.",
      },
      { status: 403 },
    );
  }
}
