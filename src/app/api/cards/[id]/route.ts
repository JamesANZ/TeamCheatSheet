import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  getCardAccessForUser,
  getCardDetailsBundle,
  updateCapabilityCard,
} from "@/lib/neo4j/graph-repository";
import { CapabilityCard } from "@/lib/types";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const access = getCardAccessForUser(id, user.email, user.id);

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
          "This Capability Card is private. Ask the card owner for an invitation to view its contents.",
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

  const bundle = getCardDetailsBundle(access.card.id);
  if (!bundle) {
    return NextResponse.json({ error: "Card not found" }, { status: 404 });
  }

  return NextResponse.json({
    card: bundle.card,
    isOwner: access.isOwner,
    myInvitation: access.invitation || null,
    invitations: access.isOwner ? bundle.invitations : [],
    versions: bundle.versions,
    suggestions: access.isOwner ? bundle.suggestions : [],
    accessRequests: access.isOwner ? bundle.accessRequests : [],
  });
}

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
        | "referenceDocs"
      >
    >;
  };

  try {
    const updated = await updateCapabilityCard({
      cardId: id,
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
