/**
 * @title Organizations Collection, Domain Discovery & Join API
 * @notice Lists organizations, discovers @domain.com matches, joins via domain/code/request, and creates new organizations.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  fetchVerifiedGitHubEmails,
  listUserGitHubOrgs,
} from "@/lib/connectors/github";
import {
  createOrganization,
  discoverOrganizationsForUser,
  getGithubAccessToken,
  joinOrganizationByCodeOrInvite,
  joinOrganizationByDomain,
  listOrganizationsForUser,
  listPendingOrgInvitationsForEmail,
  requestToJoinOrganization,
  setActiveOrganizationForUser,
  upsertWorkUser,
} from "@/lib/neo4j/graph-repository";
import { DomainJoinPolicy, ToolKey } from "@/lib/types";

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

  const organizations = listOrganizationsForUser(user.id, user.email);
  const pendingInvitations = listPendingOrgInvitationsForEmail(
    user.email,
    user.verifiedEmails,
  );
  const discovery = discoverOrganizationsForUser(user);

  return NextResponse.json({
    activeOrgId: user.activeOrgId || organizations[0]?.id || null,
    organizations,
    pendingInvitations,
    workDomain: discovery.workDomain,
    githubOrgs: discovery.githubOrgs,
    domainMatchedOrgs: discovery.domainMatchedOrgs,
    myPendingJoinRequests: discovery.myPendingJoinRequests,
  });
}

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action?:
        "create" | "switch" | "join-domain" | "join-code" | "request-join";
      orgId?: string;
      teamId?: string;
      codeOrUrl?: string;
      orgQuery?: string;
      name?: string;
      description?: string;
      allowedDomain?: string;
      allowedGithubOrg?: string;
      domainJoinPolicy?: DomainJoinPolicy;
      starterTeams?: Array<{
        name: string;
        description?: string;
        defaultTools?: ToolKey[];
        includeOwner?: boolean;
      }>;
    };

    if (body.action === "switch") {
      if (!body.orgId) {
        return NextResponse.json(
          { error: "orgId is required." },
          { status: 400 },
        );
      }
      const updatedUser = await setActiveOrganizationForUser(
        user.id,
        body.orgId,
      );
      return NextResponse.json({ activeOrgId: updatedUser.activeOrgId });
    }

    if (body.action === "join-domain") {
      if (!body.orgId) {
        return NextResponse.json(
          { error: "orgId is required." },
          { status: 400 },
        );
      }
      const organization = await joinOrganizationByDomain({
        orgId: body.orgId,
        user,
        teamId: body.teamId,
      });
      return NextResponse.json({ organization });
    }

    if (body.action === "join-code") {
      const organization = await joinOrganizationByCodeOrInvite({
        codeOrUrl: body.codeOrUrl || "",
        user,
      });
      return NextResponse.json({ organization });
    }

    if (body.action === "request-join") {
      const joinRequest = requestToJoinOrganization({
        orgQuery: body.orgQuery || body.orgId || "",
        user,
      });
      return NextResponse.json({ joinRequest }, { status: 201 });
    }

    if (!body.name?.trim()) {
      return NextResponse.json(
        { error: "Organisation name is required." },
        { status: 400 },
      );
    }

    const created = await createOrganization({
      owner: user,
      name: body.name.trim(),
      description: body.description,
      allowedDomain: body.allowedDomain,
      allowedGithubOrg: body.allowedGithubOrg,
      domainJoinPolicy: body.domainJoinPolicy,
      starterTeams: body.starterTeams,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not complete organisation action.",
      },
      { status: 400 },
    );
  }
}
