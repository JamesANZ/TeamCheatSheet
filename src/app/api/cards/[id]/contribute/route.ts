/**
 * @title Teammate context on a capability card
 * @notice Lets someone in the same function connect their own source and append a note.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { withoutMcpSecrets } from "@/lib/cards/mcp-config";
import { appendContributorContext } from "@/lib/neo4j/graph-repository";
import { ToolKey } from "@/lib/types";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await req.json()) as {
    title?: string;
    content?: string;
    toolKey?: ToolKey;
  };

  try {
    const card = await appendContributorContext({
      cardId: id,
      contributor: user,
      title: body.title || "",
      content: body.content || "",
      toolKey: body.toolKey,
    });
    const owner =
      card.ownerId === user.id ||
      card.ownerEmail.toLowerCase() === user.email.toLowerCase();
    return NextResponse.json({
      card: owner ? card : withoutMcpSecrets(card),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Could not add context.",
      },
      { status: 403 },
    );
  }
}
