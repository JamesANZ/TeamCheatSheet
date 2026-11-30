/**
 * @title Single Capability Card API
 * @notice Enforces graph-level read permissions and handles versioned owner edits.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  ensureGraphHydrated,
  getCardCreatorConnectionsSummary,
  getCardDetailsBundle,
  resolveCardAccessForUser,
  updateCapabilityCard,
} from "@/lib/neo4j/graph-repository";
import { CapabilityCard } from "@/lib/types";

/**
 * @notice Loads a single Capability Card if the signed-in user is the owner or an accepted invitee.
 * @param _req Incoming request.
 * @param context Route params containing card `id` or `slug`.
 * @return Authorized card bundle or 403/404 response.
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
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
    return NextResponse.json(
      {
        error:
          "This Capability Card is private. Request an invitation from the card owner to view it.",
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

  return NextResponse.json({
    card: bundle.card,
    creatorConnections: getCardCreatorConnectionsSummary(bundle.card),
    isOwner: access.isOwner,
    canContribute: access.canContribute,
    myInvitation: access.invitation || null,
    invitations: access.isOwner ? bundle.invitations : [],
    versions: bundle.versions,
    suggestions: access.isOwner ? bundle.suggestions : [],
    accessRequests: access.isOwner ? bundle.accessRequests : [],
  });
}

/**
 * @notice Applies owner edits to a Capability Card and records a new version snapshot.
 * @param req Incoming JSON request with `changeSummary` and `patch`.
 * @param context Route params containing card `id`.
 * @return Updated `CapabilityCard` JSON response.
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
        | "bookmarks"
        | "skills"
        | "systemPrompts"
        | "referenceDocs"
      >
    >;
  };

  try {
    // Ensure this instance has the card before patching (post-create race).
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
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 403 },
    );
  }
}
