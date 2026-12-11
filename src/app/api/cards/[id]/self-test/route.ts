/**
 * @title Skill Card self-test API
 * @notice Generates, reviews, and reruns the owner's grounded Q&A test set.
 */
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  applyReview,
  type ReviewAction,
} from "@/lib/cards/self-test";
import {
  rerunApprovedSet,
  rerunSingleQuestion,
  startSelfTest,
  syncSelfTestAlert,
} from "@/lib/cards/self-test-runner";
import {
  ensureGraphHydrated,
  listSelfTestQuestions,
  listSelfTestRuns,
  loadGraphState,
  patchCardSelfTest,
  resolveCardAccessForUser,
  saveSelfTestQuestions,
  updateCapabilityCard,
} from "@/lib/neo4j/graph-repository";
import type {
  SelfTestFlagReason,
  SelfTestKind,
  SelfTestQuestion,
} from "@/lib/types";

export const maxDuration = 300;

const FLAG_REASONS: SelfTestFlagReason[] = [
  "wrong",
  "incomplete",
  "outdated",
  "should_decline",
  "should_not_decline",
];

function bundle(cardId: string) {
  const card = loadGraphState().cards.find((item) => item.id === cardId);
  return {
    offer: card?.selfTest?.offer || "pending",
    changedCount: card?.selfTest?.changedCount || 0,
    baselineVersion: card?.selfTest?.baselineVersion,
    questions: listSelfTestQuestions(cardId),
    runs: listSelfTestRuns(cardId).slice(0, 20),
  };
}

async function ownerCard(id: string, email: string, userId: string) {
  await ensureGraphHydrated(true);
  const access = await resolveCardAccessForUser(id, email, userId);
  if (!access.card) return { error: "Card not found", status: 404 as const };
  if (!access.isOwner) {
    return { error: "Only the card owner can run self-test.", status: 403 as const };
  }
  return { card: access.card };
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const access = await ownerCard(id, user.email, user.id);
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  return NextResponse.json(bundle(access.card.id));
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentWorkUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const access = await ownerCard(id, user.email, user.id);
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const card = access.card;

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    count?: number;
    questionId?: string;
    question?: string;
    decision?: "approve" | "flag" | "edit" | "remove";
    kind?: SelfTestKind;
    flagReason?: SelfTestFlagReason;
    correctedAnswer?: string;
    acknowledgedRunId?: string;
    text?: string;
  };

  try {
    if (body.action === "skip") {
      await patchCardSelfTest(card.id, {
        offer: "skipped",
        changedCount: card.selfTest?.changedCount || 0,
        baselineVersion: card.selfTest?.baselineVersion,
        latestRunId: card.selfTest?.latestRunId,
      });
      return NextResponse.json(bundle(card.id));
    }

    if (body.action === "start") {
      const started = await startSelfTest({
        cardId: card.id,
        count: body.count,
        actor: user,
      });
      return NextResponse.json({
        ...bundle(card.id),
        run: started.run,
      });
    }

    if (body.action === "rerun") {
      const run = await rerunApprovedSet(card.id, user);
      return NextResponse.json({ ...bundle(card.id), run });
    }

    if (body.action === "add_question") {
      const text = (body.question || "").replace(/\s+/g, " ").trim();
      const kind = body.kind === "trap" ? "trap" : "answerable";
      if (text.length < 8) {
        return NextResponse.json(
          { error: "Write a question teammates might ask." },
          { status: 400 },
        );
      }
      const now = new Date().toISOString();
      const question: SelfTestQuestion = {
        id: `stq-${crypto.randomUUID().slice(0, 8)}`,
        cardId: card.id,
        question: text,
        kind,
        source: "creator_added",
        status: "pending",
        createdAt: now,
        updatedAt: now,
      };
      await saveSelfTestQuestions([question]);
      const answered = await rerunSingleQuestion({
        cardId: card.id,
        questionId: question.id,
        actor: user,
      });
      return NextResponse.json({
        ...bundle(card.id),
        question: answered?.question || question,
        result: answered?.result,
      });
    }

    const question = listSelfTestQuestions(card.id).find(
      (item) => item.id === body.questionId,
    );
    if (!question) {
      return NextResponse.json({ error: "Question not found." }, { status: 404 });
    }

    if (body.action === "review") {
      const action = reviewAction(body);
      if (!action) {
        return NextResponse.json({ error: "Unknown review action." }, { status: 400 });
      }
      const updated = applyReview(question, action, new Date().toISOString());
      await saveSelfTestQuestions([updated]);
      if (action.type === "edit") {
        await rerunSingleQuestion({
          cardId: card.id,
          questionId: question.id,
          actor: user,
        });
      } else {
        await syncSelfTestAlert(card.id);
      }
      return NextResponse.json({
        ...bundle(card.id),
        question: listSelfTestQuestions(card.id).find((item) => item.id === question.id),
      });
    }

    if (body.action === "quick_add") {
      const text = (body.text || "").trim();
      if (!text) {
        return NextResponse.json(
          { error: "Add the missing or corrected info first." },
          { status: 400 },
        );
      }
      const flag = reviewAction({ ...body, decision: "flag" });
      if (flag?.type === "flag") {
        await saveSelfTestQuestions([
          applyReview(question, flag, new Date().toISOString()),
        ]);
      }
      const current = loadGraphState().cards.find((item) => item.id === card.id);
      if (!current) {
        return NextResponse.json({ error: "Card not found" }, { status: 404 });
      }
      await updateCapabilityCard({
        cardId: current.id,
        editor: user,
        changeSummary: "Added missing context from self-test.",
        patch: {
          referenceDocs: [
            ...(current.referenceDocs || []),
            {
              id: `doc-${crypto.randomUUID().slice(0, 8)}`,
              title: "Added from self-test",
              content: text,
              docType: "notes",
              addedAt: new Date().toISOString(),
            },
          ],
        },
      });
      const savedQuestion = listSelfTestQuestions(current.id).find(
        (item) => item.id === question.id,
      );
      const inSet = Boolean(savedQuestion?.approvedAnswer);
      if (inSet) {
        const run = await rerunApprovedSet(current.id, user);
        const result = run?.results.find((item) => item.questionId === question.id);
        return NextResponse.json({
          ...bundle(current.id),
          question: listSelfTestQuestions(current.id).find(
            (item) => item.id === question.id,
          ),
          result,
        });
      }
      const answered = await rerunSingleQuestion({
        cardId: current.id,
        questionId: question.id,
        actor: user,
      });
      return NextResponse.json({
        ...bundle(current.id),
        question: answered?.question,
        result: answered?.result,
      });
    }

    return NextResponse.json({ error: "Unknown self-test action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Self-test failed." },
      { status: 400 },
    );
  }
}

function reviewAction(body: {
  question?: string;
  flagReason?: SelfTestFlagReason;
  correctedAnswer?: string;
  acknowledgedRunId?: string;
  decision?: string;
}): ReviewAction | null {
  const decision = body.decision;
  if (decision === "approve") {
    return { type: "approve", acknowledgedRunId: body.acknowledgedRunId };
  }
  if (decision === "remove") return { type: "remove" };
  if (decision === "edit") {
    return { type: "edit", question: body.question || "" };
  }
  if (decision === "flag" || body.flagReason) {
    if (!body.flagReason || !FLAG_REASONS.includes(body.flagReason)) return null;
    return {
      type: "flag",
      flagReason: body.flagReason,
      correctedAnswer: body.correctedAnswer,
      acknowledgedRunId: body.acknowledgedRunId,
    };
  }
  return null;
}
