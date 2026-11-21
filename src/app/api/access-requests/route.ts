/**
 * @title Access Request API
 * @notice Creates card invitation or underlying tool-permission requests for card owners.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { createAccessRequest } from "@/lib/neo4j/graph-repository";

/**
 * @notice Submits a card invite request or missing tool permission request.
 * @param req Incoming JSON request containing `cardId`, `requestType`, and optional resource details.
 * @return Created `AccessRequestItem` JSON response.
 */
export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    cardId: string;
    requestType: "card_invite" | "tool_permission";
    connectorName?: string;
    resourceName?: string;
    note?: string;
  };

  if (!body.cardId) {
    return NextResponse.json({ error: "cardId is required." }, { status: 400 });
  }

  try {
    const created = createAccessRequest({
      cardId: body.cardId,
      requesterEmail: user.email,
      requesterName: user.name,
      requestType: body.requestType || "card_invite",
      connectorName: body.connectorName,
      resourceName: body.resourceName,
      note:
        body.note?.trim() ||
        (body.requestType === "tool_permission"
          ? `Requesting Read access to ${body.resourceName || body.connectorName || "tool"} for this Capability Card.`
          : `Requesting an invitation to use this Capability Card.`),
    });
    return NextResponse.json({ accessRequest: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to submit request",
      },
      { status: 400 },
    );
  }
}
