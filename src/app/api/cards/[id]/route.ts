/**
 * @title Single Capability Card API
 * @notice Enforces graph-level read permissions and handles versioned owner edits.
 *          Published public cards are readable without a session (sanitized payload).
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  ensureCardVersionHistory,
  ensureGraphHydrated,
  appearanceForCard,
  getCardCreatorConnectionsSummary,
  getCardDetailsBundle,
  getOrganizationById,
  resolveCardAccessForUser,
  resolvePublicCardById,
  toPublicCardView,
  updateCapabilityCard,
} from "@/lib/neo4j/graph-repository";
import { sanitizeCardAppearance } from "@/lib/cards/appearance";
import { McpConfigError, withoutMcpSecrets } from "@/lib/cards/mcp-config";
import { CapabilityCard, CardVisibility } from "@/lib/types";

function appearancePayload(card: CapabilityCard) {
  const organization = card.orgId ? getOrganizationById(card.orgId) : null;
  return {
    appearance: appearanceForCard(card),
    cardAppearance: card.appearance || {},
    orgBranding: organization?.branding || null,
    orgName: organization?.name || null,
  };
}

/**
 * @notice Loads a single Capability Card if the signed-in user is authorized,
 *         or if the card is published as public (anonymous allowed).
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = await getCurrentWorkUser();

  if (!user) {
    const publicCard = await resolvePublicCardById(id);
    if (!publicCard) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({
      card: toPublicCardView(publicCard),
      ...appearancePayload(publicCard),
      creatorConnections: {},
      isOwner: false,
      canContribute: false,
      myInvitation: null,
      invitations: [],
      versions: [],
      suggestions: [],
      accessRequests: [],
      isPublicView: true,
    });
  }

  const access = await resolveCardAccessForUser(id, user.email, user.id);

  if (!access.card) {
    return NextResponse.json({ error: "Card not found" }, { status: 404 });
  }

  if (!access.allowed) {
    if (access.invitation?.status === "pending") {
      return NextResponse.json(
        {
          error: "Pending invitation",
          pendingInviteToken: access.invitation.token,
        },
        { status: 403 },
      );
    }
    const openRequest = getCardDetailsBundle(access.card.id)?.accessRequests.some(
      (request) =>
        request.status === "open" &&
        request.requestType === "card_invite" &&
        request.requesterEmail.toLowerCase() === user.email.toLowerCase(),
    );
    return NextResponse.json(
      {
        error:
          "This Capability Card is private. Request an invitation from the card owner to view it.",
        accessRequest: openRequest ? "sent" : "idle",
        stub:
          access.card.visibility === "org_stub_requestable"
            ? {
                id: access.card.id,
                title: access.card.title,
                department: access.card.department,
                tagline: access.card.tagline,
                ownerName: access.card.ownerName,
                ownerEmail: access.card.ownerEmail,
              }
            : null,
      },
      { status: 403 },
    );
  }

  let bundle = getCardDetailsBundle(access.card.id);
  if (!bundle) {
    await ensureGraphHydrated(true);
    bundle = getCardDetailsBundle(access.card.id);
  }
  if (!bundle) {
    return NextResponse.json({ error: "Card not found" }, { status: 404 });
  }

  if (access.isOwner || access.canContribute) {
    await ensureCardVersionHistory(access.card.id);
    const refreshed = getCardDetailsBundle(access.card.id);
    if (refreshed) bundle = refreshed;
  }

  const isPublicOnlyViewer =
    access.card.visibility === "public" &&
    !access.isOwner &&
    !access.canContribute;

  const visibleCard = isPublicOnlyViewer
    ? toPublicCardView(bundle.card)
    : access.isOwner
      ? bundle.card
      : { ...withoutMcpSecrets(bundle.card), selfTest: undefined };

  return NextResponse.json({
    card: visibleCard,
    ...appearancePayload(bundle.card),
    creatorConnections:
      access.isOwner || access.canContribute
        ? getCardCreatorConnectionsSummary(bundle.card)
        : {},
    isOwner: access.isOwner,
    canContribute: access.canContribute,
    myInvitation: access.invitation || null,
    invitations: access.isOwner ? bundle.invitations : [],
    versions: access.isOwner || access.canContribute ? bundle.versions : [],
    suggestions: access.isOwner ? bundle.suggestions : [],
    accessRequests: access.isOwner ? bundle.accessRequests : [],
    isPublicView:
      access.card.visibility === "public" &&
      !access.isOwner &&
      !(access.invitation?.status === "accepted"),
  });
}

/**
 * @notice Applies owner edits to a Capability Card and records a new version snapshot.
 */
export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await req.json()) as {
    changeSummary?: string;
    patch: Partial<
      Pick<
        CapabilityCard,
        | "title"
        | "department"
        | "tagline"
        | "summary"
        | "outOfScope"
        | "visibility"
        | "concepts"
        | "rules"
        | "exampleQuestions"
        | "toolConnectors"
        | "mcpServers"
        | "bookmarks"
        | "skills"
        | "systemPrompts"
        | "referenceDocs"
        | "appearance"
      >
    >;
  };

  if (body.patch?.appearance !== undefined) {
    const sanitized = sanitizeCardAppearance(body.patch.appearance);
    if (!sanitized) {
      return NextResponse.json(
        { error: "Invalid card appearance." },
        { status: 400 },
      );
    }
    body.patch.appearance = sanitized;
  }

  if (
    body.patch.visibility !== undefined &&
    !(
      ["private", "org_stub_requestable", "public"] as CardVisibility[]
    ).includes(body.patch.visibility)
  ) {
    return NextResponse.json(
      { error: "Invalid visibility value." },
      { status: 400 },
    );
  }

  try {
    const access = await resolveCardAccessForUser(id, user.email, user.id);
    if (!access.card) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }
    const updated = await updateCapabilityCard({
      cardId: access.card.id,
      editor: user,
      changeSummary: body.changeSummary || "Edited card details",
      patch: body.patch,
    });
    if (!updated) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }
    return NextResponse.json({ card: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Update failed";
    return NextResponse.json(
      { error: message },
      { status: err instanceof McpConfigError ? 400 : 403 },
    );
  }
}
