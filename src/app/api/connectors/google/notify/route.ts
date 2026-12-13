/**
 * @title Google Drive change notification
 * @notice Drive calls this when a watched file changes. The scheduled check covers missed pings.
 */
import { NextResponse } from "next/server";
import { runLivingCheckForDrive } from "@/lib/cards/gap-runner";
import { ensureGraphHydrated } from "@/lib/neo4j/graph-repository";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const token = request.headers.get("x-goog-channel-token");
  if (!secret || token !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const resourceState = request.headers.get("x-goog-resource-state") || "";
  if (resourceState === "sync") {
    return NextResponse.json({ ok: true, ignored: "sync" });
  }
  await ensureGraphHydrated(true);
  const cards = await runLivingCheckForDrive();
  return NextResponse.json({ ok: true, cards });
}
