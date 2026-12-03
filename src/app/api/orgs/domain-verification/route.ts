/**
 * @title Work Domain Email Proof API
 * @notice Emails a 6-digit code and confirms it before an organisation can claim that domain.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import { provenWorkEmails } from "@/lib/auth/domain-verification";
import {
  confirmWorkDomainCode,
  ensureGraphHydrated,
  sendWorkDomainCode,
} from "@/lib/neo4j/graph-repository";

export async function GET() {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await ensureGraphHydrated(true);
  return NextResponse.json({ provenEmails: provenWorkEmails(user) });
}

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureGraphHydrated(true);
    const body = (await req.json()) as {
      action?: "send" | "confirm";
      email?: string;
      domain?: string;
      code?: string;
    };

    if (body.action === "confirm") {
      const confirmed = await confirmWorkDomainCode({
        user,
        email: body.email || "",
        code: body.code || "",
      });
      return NextResponse.json(confirmed);
    }

    const sent = await sendWorkDomainCode({
      user,
      email: body.email || "",
      domain: body.domain || "",
    });
    return NextResponse.json(sent);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not verify that work email.",
      },
      { status: 400 },
    );
  }
}
