/**
 * @title Skill Card gap review
 * @notice Owner-only. Teammates see counts on the card, not source excerpts.
 */
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  performGapAction,
  runGapReview,
  runLivingCheck,
  type GapActionInput,
} from "@/lib/cards/gap-runner";
import {
  ensureGraphHydrated,
  getGapState,
  resolveCardAccessForUser,
} from "@/lib/neo4j/graph-repository";

async function ownerCard(cardId: string) {
  const user = await getCurrentWorkUser();
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  await ensureGraphHydrated();
  const access = await resolveCardAccessForUser(cardId, user.email, user.id);
  if (!access.card) {
    return { error: NextResponse.json({ error: "Card not found" }, { status: 404 }) };
  }
  if (!access.isOwner) {
    return {
      error: NextResponse.json(
        { error: "Only the card owner can open the gap review." },
        { status: 403 },
      ),
    };
  }
  return { user, card: access.card };
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const access = await ownerCard(id);
  if ("error" in access && access.error) return access.error;
  const state = getGapState(access.card!.id);
  return NextResponse.json({
    state,
    quality: access.card!.quality || null,
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const access = await ownerCard(id);
  if ("error" in access && access.error) return access.error;

  const body = (await req.json().catch(() => ({}))) as {
    action?: GapActionInput["action"] | "review" | "check";
    force?: boolean;
    questionId?: string;
    conflictId?: string;
    sideId?: string;
    updateId?: string;
    text?: string;
    note?: string;
    flagOther?: boolean;
    apply?: boolean;
    autoApplyLowRisk?: boolean;
    patch?: GapActionInput["patch"];
  };

  try {
    if (!body.action || body.action === "review") {
      const state = await runGapReview(access.card!.id, { force: body.force });
      return NextResponse.json({ state });
    }
    if (body.action === "check") {
      const state = await runLivingCheck(access.card!.id);
      return NextResponse.json({ state });
    }
    const state = await performGapAction(access.card!.id, {
      editor: access.user!,
      action: body.action,
      questionId: body.questionId,
      conflictId: body.conflictId,
      sideId: body.sideId,
      updateId: body.updateId,
      text: body.text,
      note: body.note,
      flagOther: body.flagOther,
      apply: body.apply,
      autoApplyLowRisk: body.autoApplyLowRisk,
      patch: body.patch,
    });
    return NextResponse.json({ state });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update the review." },
      { status: 400 },
    );
  }
}
