/**
 * @title Invitation Token & Setup Checklist API
 * @notice Verifies recipient identity against private invite tokens and saves checklist progress.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  getInvitationByToken,
  updateInvitationProgress,
} from "@/lib/neo4j/graph-repository";
import { WorkAIPlatform } from "@/lib/types";

/**
 * @notice Fetches invitation metadata, withholding sensitive connector details until email identity matches.
 * @param _req Incoming GET request.
 * @param context Route params containing invitation `token`.
 * @return Invitation state and identity-scoped card preview.
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> },
) {
  const user = await getCurrentWorkUser();
  const { token } = await context.params;
  const { invitation, card } = getInvitationByToken(token);

  if (!invitation || !card) {
    return NextResponse.json(
      { error: "Private invitation not found or expired." },
      { status: 404 },
    );
  }

  if (invitation.status === "revoked") {
    return NextResponse.json(
      {
        error: "Access to this invitation was revoked by the card maintainer.",
        revoked: true,
      },
      { status: 403 },
    );
  }

  const emailMatches =
    Boolean(user) &&
    user!.email.toLowerCase() === invitation.invitedEmail.toLowerCase();

  return NextResponse.json({
    invitation: {
      id: invitation.id,
      token: invitation.token,
      cardId: invitation.cardId,
      cardTitle: card.title,
      cardDepartment: card.department,
      invitedEmail: invitation.invitedEmail,
      invitedName: invitation.invitedName,
      invitedByName: invitation.invitedByName,
      status: invitation.status,
      selectedPlatform: invitation.selectedPlatform,
      completedConnectorIds: invitation.completedConnectorIds,
      missingAccessConnectorIds: invitation.missingAccessConnectorIds,
      activated: invitation.activated,
    },
    signedInEmail: user?.email || null,
    emailMatches,
    personalMcpToken: emailMatches ? user?.personalMcpToken : null,
    githubConnected: emailMatches ? Boolean(user?.githubToken) : false,
    githubUsername: emailMatches ? user?.githubUsername || null : null,
    cardPreview: {
      id: card.id,
      title: card.title,
      department: card.department,
      tagline: card.tagline,
      summary: emailMatches ? card.summary : card.tagline,
      ownerName: card.ownerName,
      ownerEmail: card.ownerEmail,
      ownerRole: card.ownerRole,
      toolConnectors: emailMatches ? card.toolConnectors : [],
      exampleQuestions: emailMatches
        ? card.exampleQuestions
        : card.exampleQuestions.slice(0, 2).map((q) => ({
            id: q.id,
            question: q.question,
            whyItMatters: q.whyItMatters,
            investigationHint: "",
            conceptNames: [],
          })),
    },
  });
}

/**
 * @notice Accepts an invitation or updates recipient tool-connector checklist progress.
 * @param req Incoming PATCH request with checklist fields.
 * @param context Route params containing invitation `token`.
 * @return Updated `CardInvitation` JSON response.
 */
export async function PATCH(
  req: Request,
  context: { params: Promise<{ token: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json(
      {
        error: "Sign in with your work email to accept this invitation.",
      },
      { status: 401 },
    );
  }

  const { token } = await context.params;
  const body = (await req.json()) as {
    accept?: boolean;
    selectedPlatform?: WorkAIPlatform;
    completedConnectorIds?: string[];
    missingAccessConnectorIds?: string[];
    activated?: boolean;
  };

  try {
    const updated = await updateInvitationProgress({
      tokenOrId: token,
      userEmail: user.email,
      ...body,
    });
    return NextResponse.json({ invitation: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update setup" },
      { status: 403 },
    );
  }
}
