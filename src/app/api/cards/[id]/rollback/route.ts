/**
 * @title Restore a Skill Card version
 * @notice Owner-only. The chosen snapshot becomes the live card, and the restore is saved as a new version.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  resolveCardAccessForUser,
  rollbackCapabilityCard,
} from "@/lib/neo4j/graph-repository";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  let body: { version?: unknown };
  try {
    body = (await req.json()) as { version?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (
    typeof body.version !== "number" ||
    !Number.isInteger(body.version) ||
    body.version < 1
  ) {
    return NextResponse.json(
      { error: "Choose a version to restore." },
      { status: 400 },
    );
  }

  try {
    const access = await resolveCardAccessForUser(id, user.email, user.id);
    if (!access.card) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }
    const card = await rollbackCapabilityCard({
      cardId: access.card.id,
      editor: user,
      version: body.version,
    });
    return NextResponse.json({ card });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Rollback failed";
    const status = /already what the card uses/i.test(message)
      ? 400
      : /not found/i.test(message)
        ? 404
        : 403;
    return NextResponse.json({ error: message }, { status });
  }
}
