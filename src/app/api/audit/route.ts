/**
 * @title Activity log list
 * @notice Returns audit events the signed-in user is allowed to see.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { listVisibleAuditEvents } from "@/lib/audit/query";
import type { AuditKind } from "@/lib/types";

export async function GET(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const kindParam = searchParams.get("kind");
  const kind =
    kindParam === "ask" || kindParam === "public_ask" || kindParam === "mcp"
      ? (kindParam as AuditKind)
      : undefined;
  const cardId = searchParams.get("cardId")?.trim() || undefined;

  const events = await listVisibleAuditEvents(user, {
    kind,
    cardId,
    limit: 80,
  });
  return NextResponse.json({ events });
}
