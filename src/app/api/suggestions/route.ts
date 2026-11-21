import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  createCardSuggestion,
  reviewCardSuggestion,
} from "@/lib/neo4j/graph-repository";
import { UpdateSuggestion } from "@/lib/types";

export async function POST(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    cardId: string;
    title: string;
    reason: string;
    sourceQuestion?: string;
    suggestedConcept?: UpdateSuggestion["suggestedConcept"];
    suggestedRule?: UpdateSuggestion["suggestedRule"];
    suggestedQuestion?: UpdateSuggestion["suggestedQuestion"];
  };

  if (!body.cardId || !body.title?.trim()) {
    return NextResponse.json(
      { error: "cardId and suggestion title are required." },
      { status: 400 },
    );
  }

  const created = createCardSuggestion({
    cardId: body.cardId,
    title: body.title.trim(),
    reason: body.reason?.trim() || "Suggested improvement from card usage.",
    sourceQuestion: body.sourceQuestion,
    suggestedByEmail: user.email,
    suggestedConcept: body.suggestedConcept,
    suggestedRule: body.suggestedRule,
    suggestedQuestion: body.suggestedQuestion,
  });

  return NextResponse.json({ suggestion: created }, { status: 201 });
}

export async function PATCH(req: Request) {
  const user = await getCurrentWorkUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    suggestionId: string;
    action: "approve" | "dismiss";
  };

  try {
    const result = await reviewCardSuggestion({
      suggestionId: body.suggestionId,
      action: body.action,
      owner: user,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Review failed" },
      { status: 403 },
    );
  }
}
