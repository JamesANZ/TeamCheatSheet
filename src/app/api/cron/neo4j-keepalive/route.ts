/**
 * @title Neo4j Aura Keepalive Cron
 * @notice Pings Aura with a lightweight query so Free instances do not auto-pause
 * after 72 hours of inactivity. Secured with Vercel's CRON_SECRET bearer token.
 */
import { NextResponse } from "next/server";
import { checkNeo4jHealth } from "@/lib/neo4j/driver";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const health = await checkNeo4jHealth(true);

  if (!health.online) {
    return NextResponse.json(
      {
        ok: false,
        neo4j: "offline",
        database: health.database,
        error: health.lastError || "Neo4j unreachable",
        hint: "If Aura Free is paused, resume it in the Neo4j console; this cron only prevents future pauses.",
      },
      { status: 503 },
    );
  }

  return NextResponse.json({
    ok: true,
    neo4j: "online",
    database: health.database,
    pingedAt: new Date().toISOString(),
  });
}
