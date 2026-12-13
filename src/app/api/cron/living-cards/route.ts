/**
 * @title Living card source check
 * @notice Scheduled fallback when a Drive or GitHub webhook does not arrive.
 */
import { NextResponse } from "next/server";
import { runLivingCheckAll } from "@/lib/cards/gap-runner";
import { ensureGraphHydrated } from "@/lib/neo4j/graph-repository";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await ensureGraphHydrated(true);
  const cards = await runLivingCheckAll();
  return NextResponse.json({
    ok: true,
    cards,
    checkedAt: new Date().toISOString(),
  });
}
