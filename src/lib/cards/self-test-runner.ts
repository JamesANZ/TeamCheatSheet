/**
 * @title Skill Card self-test runner
 * @notice Generates questions, answers them with grounded Q&A, and reruns the approved set.
 */
import crypto from "node:crypto";
import { generateText, Output } from "ai";
import { z } from "zod";
import { getFastStructuredModel } from "@/lib/ai/models";
import { recordAuditEvent } from "@/lib/audit/record";
import { answerGroundedQuestion } from "@/lib/qa/grounded-turn";
import type {
  CapabilityCard,
  SelfTestQuestion,
  SelfTestResult,
  SelfTestRun,
  SelfTestVerdict,
  WorkUser,
} from "@/lib/types";
import {
  activitySummary,
  cardExcerpt,
  classifyFreshAnswer,
  classifyRegression,
  configuredQuestionCount,
  fallbackQuestions,
  isInTestSet,
  latestRegressionRun,
  normalizeGeneratedQuestions,
  questionGeneratorPrompt,
  questionMix,
  regressionJudgePrompt,
  summarizeResults,
  unreviewedChangeCount,
} from "@/lib/cards/self-test";
import {
  listSelfTestQuestions,
  listSelfTestRuns,
  loadGraphState,
  patchCardSelfTest,
  saveSelfTestQuestions,
  saveSelfTestRun,
} from "@/lib/neo4j/graph-repository";

const questionSchema = z.object({
  answerable: z.array(z.string()),
  trap: z.array(z.string()),
});

const judgeSchema = z.object({
  verdict: z.enum(["match", "changed", "declined", "answered_trap"]),
  reason: z.string(),
});

const inflight = new Map<string, Promise<SelfTestRun | null>>();

function nowIso(): string {
  return new Date().toISOString();
}

function ownerAsUser(card: CapabilityCard): WorkUser {
  const state = loadGraphState();
  const found = state.users.find(
    (user) =>
      user.id === card.ownerId ||
      user.email.toLowerCase() === card.ownerEmail.toLowerCase(),
  );
  if (found) return found;
  return {
    id: card.ownerId,
    name: card.ownerName,
    email: card.ownerEmail,
    role: card.ownerRole || "Owner",
    department: card.department,
    createdAt: card.createdAt,
  };
}

async function mapPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await fn(items[index], index);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

async function generateQuestionPlan(card: CapabilityCard, count: number) {
  const mix = questionMix(count);
  const fallback = fallbackQuestions(card, mix.total);
  try {
    const { output } = await generateText({
      model: getFastStructuredModel(),
      output: Output.object({ schema: questionSchema }),
      prompt: questionGeneratorPrompt(cardExcerpt(card), mix),
    });
    return normalizeGeneratedQuestions(output, fallback, mix);
  } catch (error) {
    console.error(
      "[self-test] question generator fell back:",
      error instanceof Error ? error.message : error,
    );
    return normalizeGeneratedQuestions(
      { answerable: [], trap: [] },
      fallback,
      mix,
    );
  }
}

async function judgeMeaning(input: {
  question: string;
  approvedAnswer: string;
  newAnswer: string;
}): Promise<{ verdict: SelfTestVerdict; reason: string } | null> {
  try {
    const { output } = await generateText({
      model: getFastStructuredModel(),
      output: Output.object({ schema: judgeSchema }),
      prompt: regressionJudgePrompt(input),
    });
    return output;
  } catch (error) {
    console.error(
      "[self-test] judge fell back to meaning overlap:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

function liveCard(cardId: string): CapabilityCard | null {
  return (
    loadGraphState().cards.find((card) => card.id === cardId || card.slug === cardId) ||
    null
  );
}

async function answerQuestion(
  card: CapabilityCard,
  question: SelfTestQuestion,
): Promise<SelfTestQuestion> {
  const user = ownerAsUser(card);
  try {
    const answered = await answerGroundedQuestion({
      user,
      question: question.question,
      cardId: card.id,
    });
    return {
      ...question,
      latestAnswer: answered.answer,
      latestSources: answered.sources.map((source) => ({
        label: source.label,
        why: source.why,
      })),
      answerError: undefined,
      updatedAt: nowIso(),
    };
  } catch (error) {
    const raw = error instanceof Error ? error.message : "Answer failed.";
    const message = /api key is missing/i.test(raw)
      ? "Grounded Q&A could not run because no model API key is configured."
      : raw;
    const groundedSources =
      error &&
      typeof error === "object" &&
      "groundedSources" in error &&
      Array.isArray(error.groundedSources)
        ? error.groundedSources
            .filter(
              (source): source is { label: string; why?: string } =>
                Boolean(source) &&
                typeof source === "object" &&
                typeof (source as { label?: unknown }).label === "string",
            )
            .map((source) => ({ label: source.label, why: source.why }))
        : [];
    return {
      ...question,
      latestAnswer: undefined,
      latestSources: groundedSources,
      answerError: message,
      updatedAt: nowIso(),
    };
  }
}

export async function syncSelfTestAlert(cardId: string): Promise<void> {
  await refreshAlert(cardId);
}

async function refreshAlert(cardId: string): Promise<void> {
  const card = liveCard(cardId);
  if (!card) return;
  const questions = listSelfTestQuestions(cardId);
  const latest = latestRegressionRun(listSelfTestRuns(cardId));
  const changedCount = unreviewedChangeCount(latest, questions);
  const hasSet = questions.some(isInTestSet);
  const baselineVersion =
    changedCount === 0 && hasSet
      ? card.version
      : card.selfTest?.baselineVersion ??
        (latest && latest.trigger !== "initial"
          ? Math.max(1, latest.cardVersion - 1)
          : card.selfTest?.baselineVersion);
  await patchCardSelfTest(cardId, {
    offer: card.selfTest?.offer || "started",
    changedCount,
    baselineVersion,
    latestRunId: latest?.id,
  });
}

async function recordRun(input: {
  card: CapabilityCard;
  trigger: SelfTestRun["trigger"];
  results: SelfTestResult[];
  actor?: WorkUser | null;
}): Promise<SelfTestRun> {
  const counts = summarizeResults(input.results);
  const startedAt = nowIso();
  const run: SelfTestRun = {
    id: `stest-${crypto.randomUUID().slice(0, 8)}`,
    cardId: input.card.id,
    cardVersion: input.card.version,
    startedAt,
    finishedAt: startedAt,
    trigger: input.trigger,
    passCount: counts.passCount,
    changedCount: counts.changedCount,
    results: input.results,
  };
  await saveSelfTestRun(run);
  const actor = input.actor || ownerAsUser(input.card);
  await recordAuditEvent({
    kind: "self_test",
    actor,
    authMode: "session",
    method: "POST",
    toolName: "self-test",
    question: `Self-test v${run.cardVersion}`,
    answer: activitySummary(run),
    status: "ok",
    finishReason: "complete",
    cards: [
      {
        id: input.card.id,
        title: input.card.title,
        orgId: input.card.orgId,
        ownerId: input.card.ownerId,
      },
    ],
  });
  return run;
}

const starting = new Map<
  string,
  Promise<{ questions: SelfTestQuestion[]; run: SelfTestRun | null }>
>();

export async function startSelfTest(input: {
  cardId: string;
  count?: number;
  actor?: WorkUser | null;
}): Promise<{ questions: SelfTestQuestion[]; run: SelfTestRun | null }> {
  const pending = starting.get(input.cardId);
  if (pending) return pending;
  const run = startSelfTestNow(input).finally(() => {
    if (starting.get(input.cardId) === run) starting.delete(input.cardId);
  });
  starting.set(input.cardId, run);
  return run;
}

async function startSelfTestNow(input: {
  cardId: string;
  count?: number;
  actor?: WorkUser | null;
}): Promise<{ questions: SelfTestQuestion[]; run: SelfTestRun | null }> {
  const card = liveCard(input.cardId);
  if (!card) throw new Error("Card not found");

  const existing = listSelfTestQuestions(card.id).filter(
    (question) => question.status !== "removed",
  );
  if (existing.length > 0) {
    const pending = existing.filter((question) => !question.latestAnswer);
    if (pending.length === 0) {
      return { questions: listSelfTestQuestions(card.id), run: null };
    }
  }

  const count = configuredQuestionCount(input.count);
  const plan =
    existing.length > 0
      ? existing.map((question) => ({
          question: question.question,
          kind: question.kind,
          id: question.id,
          source: question.source,
        }))
      : (await generateQuestionPlan(card, count)).map((item) => ({
          ...item,
          id: `stq-${crypto.randomUUID().slice(0, 8)}`,
          source: "generated" as const,
        }));

  const stamped: SelfTestQuestion[] = plan.map((item) => {
    const prior = existing.find((question) => question.id === item.id);
    return (
      prior || {
        id: item.id,
        cardId: card.id,
        question: item.question,
        kind: item.kind,
        source: item.source,
        status: "pending" as const,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      }
    );
  });

  const answered = await mapPool(stamped, 3, async (question) => {
    if (question.latestAnswer || question.answerError) return question;
    return answerQuestion(card, question);
  });

  await saveSelfTestQuestions(answered);
  await patchCardSelfTest(card.id, {
    offer: "started",
    changedCount: card.selfTest?.changedCount || 0,
    baselineVersion: card.selfTest?.baselineVersion,
    latestRunId: card.selfTest?.latestRunId,
  });

  const results: SelfTestResult[] = answered.map((question) => {
    const judged = question.latestAnswer
      ? classifyFreshAnswer(question.kind, question.latestAnswer)
      : {
          verdict: "changed" as const,
          reason: question.answerError || "Grounded Q&A did not return an answer.",
        };
    return {
      questionId: question.id,
      question: question.question,
      kind: question.kind,
      answer: question.latestAnswer || "",
      sources: question.latestSources || [],
      verdict: judged.verdict,
      reason: judged.reason,
    };
  });
  const run = await recordRun({
    card,
    trigger: "initial",
    results,
    actor: input.actor,
  });
  await refreshAlert(card.id);
  return { questions: listSelfTestQuestions(card.id), run };
}

async function scoreApprovedQuestion(
  card: CapabilityCard,
  question: SelfTestQuestion,
): Promise<SelfTestResult> {
  const answered = await answerQuestion(card, question);
  let verdict: SelfTestVerdict = "changed";
  let reason = answered.answerError || "Grounded Q&A did not return an answer.";
  if (answered.latestAnswer) {
    const fresh = classifyFreshAnswer(question.kind, answered.latestAnswer);
    verdict = fresh.verdict;
    reason = fresh.reason;
    if (isInTestSet(question)) {
      const declines = fresh.verdict === "declined" || fresh.verdict === "answered_trap";
      const judge =
        question.kind === "answerable" && !declines
          ? await judgeMeaning({
              question: question.question,
              approvedAnswer: question.approvedAnswer || "",
              newAnswer: answered.latestAnswer,
            })
          : null;
      const scored = classifyRegression({
        kind: question.kind,
        approvedAnswer: question.approvedAnswer || "",
        newAnswer: answered.latestAnswer,
        judge,
      });
      verdict = scored.verdict;
      reason = scored.reason;
    }
  }
  Object.assign(question, {
    latestAnswer: answered.latestAnswer,
    latestSources: answered.latestSources,
    answerError: answered.answerError,
    updatedAt: answered.updatedAt,
  });
  return {
    questionId: question.id,
    question: question.question,
    kind: question.kind,
    answer: answered.latestAnswer || "",
    sources: answered.latestSources || [],
    verdict,
    reason,
  };
}

export async function rerunApprovedSet(
  cardId: string,
  actor?: WorkUser | null,
): Promise<SelfTestRun | null> {
  const existing = inflight.get(cardId);
  if (existing) return existing;
  const run = rerunApprovedSetNow(cardId, actor).finally(() => {
    if (inflight.get(cardId) === run) inflight.delete(cardId);
  });
  inflight.set(cardId, run);
  return run;
}

async function rerunApprovedSetNow(
  cardId: string,
  actor?: WorkUser | null,
): Promise<SelfTestRun | null> {
  const card = liveCard(cardId);
  if (!card) return null;
  const approved = listSelfTestQuestions(card.id).filter(isInTestSet);
  if (approved.length === 0) return null;

  const working = approved.map((question) => ({ ...question }));
  const results = await mapPool(working, 3, (question) =>
    scoreApprovedQuestion(card, question),
  );
  await saveSelfTestQuestions(working);
  const saved = await recordRun({
    card,
    trigger: "version",
    results,
    actor,
  });
  await refreshAlert(card.id);
  return saved;
}

export async function rerunSingleQuestion(input: {
  cardId: string;
  questionId: string;
  actor?: WorkUser | null;
}): Promise<{ question: SelfTestQuestion; result: SelfTestResult } | null> {
  const card = liveCard(input.cardId);
  if (!card) return null;
  const question = listSelfTestQuestions(card.id).find(
    (item) => item.id === input.questionId,
  );
  if (!question || question.status === "removed") return null;
  const working = { ...question };
  const result = await scoreApprovedQuestion(card, working);
  await saveSelfTestQuestions([working]);
  await recordRun({
    card,
    trigger: "question",
    results: [result],
    actor: input.actor,
  });
  await refreshAlert(card.id);
  const saved = listSelfTestQuestions(card.id).find((item) => item.id === question.id);
  return saved ? { question: saved, result } : null;
}
