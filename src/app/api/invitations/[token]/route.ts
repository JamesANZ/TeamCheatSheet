/**
 * @title Invitation Token & Instant Card Activation API
 * @notice Verifies recipient identity against private invite tokens and activates creator-configured cards in one click.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  getCardCreatorConnectionsSummary,
  getInvitationByToken,
  getVerifiedEmailsForUser,
  updateInvitationProgress,
} from "@/lib/neo4j/graph-repository";
import { WorkAIPlatform } from "@/lib/types";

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
    getVerifiedEmailsForUser(user!).includes(
      invitation.invitedEmail.toLowerCase(),
    );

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
    },
    signedInEmail: user?.email || null,
    emailMatches,
    personalMcpToken: emailMatches ? user?.personalMcpToken : null,
    creatorConnections: emailMatches
      ? getCardCreatorConnectionsSummary(card)
      : {},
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
      skillsCount: (card.skills || []).length,
      systemPromptsCount: (card.systemPrompts || []).length,
      skills: emailMatches ? card.skills || [] : [],
      systemPrompts: emailMatches ? card.systemPrompts || [] : [],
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
  };

  try {
    const updated = await updateInvitationProgress({
      tokenOrId: token,
      userEmail: user.email,
      verifiedEmails: user.verifiedEmails,
      accept: body.accept,
      selectedPlatform: body.selectedPlatform,
      completedConnectorIds: body.completedConnectorIds,
      missingAccessConnectorIds: body.missingAccessConnectorIds,
    });
    return NextResponse.json({ invitation: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update setup" },
      { status: 403 },
    );
  }
}
