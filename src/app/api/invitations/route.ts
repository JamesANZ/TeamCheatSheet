import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  createCardInvitation,
  revokeCardInvitation,
} from "@/lib/neo4j/graph-repository";

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    cardId: string;
    invitedEmail: string;
    invitedName?: string;
  };

  if (!body.cardId || !body.invitedEmail?.includes("@")) {
    return NextResponse.json(
      { error: "Valid cardId and coworker work email are required." },
      { status: 400 },
    );
  }

  try {
    const invitation = await createCardInvitation({
      cardId: body.cardId,
      invitedEmail: body.invitedEmail,
      invitedName: body.invitedName,
      inviter: user,
    });
    return NextResponse.json({ invitation }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create invite" },
      { status: 403 },
    );
  }
}

export async function DELETE(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const invitationId = searchParams.get("id");
  if (!invitationId) {
    return NextResponse.json(
      { error: "Invitation ID is required." },
      { status: 400 },
    );
  }

  try {
    const revoked = await revokeCardInvitation({
      invitationId,
      owner: user,
    });
    return NextResponse.json({ invitation: revoked });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to revoke invite" },
      { status: 403 },
    );
  }
}
