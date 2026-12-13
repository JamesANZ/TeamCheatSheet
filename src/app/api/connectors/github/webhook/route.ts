/**
 * @title GitHub change webhook
 * @notice Re-reviews cards linked to a repository that was pushed or renamed.
 */
import { NextResponse } from "next/server";
import {
  runLivingCheckForRepo,
  verifyGitHubSignature,
} from "@/lib/cards/gap-runner";
import { ensureGraphHydrated } from "@/lib/neo4j/graph-repository";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET?.trim();
  const body = await request.text();
  if (
    !secret ||
    !verifyGitHubSignature(
      body,
      request.headers.get("x-hub-signature-256"),
      secret,
    )
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const event = request.headers.get("x-github-event") || "";
  let fullName = "";
  try {
    const payload = JSON.parse(body) as {
      repository?: { full_name?: string };
    };
    fullName = payload.repository?.full_name || "";
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  if (!fullName || (event !== "push" && event !== "repository" && event !== "ping")) {
    return NextResponse.json({ ok: true, ignored: event || "unknown" });
  }
  if (event === "ping") return NextResponse.json({ ok: true, ignored: "ping" });

  await ensureGraphHydrated(true);
  const cards = await runLivingCheckForRepo(fullName);
  return NextResponse.json({ ok: true, repo: fullName, cards });
}
