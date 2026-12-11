import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CapabilityCard, SelfTestQuestion, SelfTestRun } from "@/lib/types";
import { buildGroundedInstructions, GROUNDED_DECLINE_RULE } from "@/lib/qa/grounded-instructions";
import {
  activitySummary,
  answerDeclines,
  applyReview,
  changedAnswersBadge,
  classifyFreshAnswer,
  classifyRegression,
  configuredQuestionCount,
  fallbackQuestions,
  isInTestSet,
  isSelfTestFailure,
  normalizeGeneratedQuestions,
  questionGeneratorPrompt,
  questionMix,
  summarizeResults,
  unreviewedChangeCount,
} from "./self-test.ts";

function sampleCard(): CapabilityCard {
  return {
    id: "card-1",
    slug: "payments",
    title: "Payments desk",
    department: "Finance",
    tagline: "How we take payments",
    summary: "Teammates use this card to explain the payments desk.",
    outOfScope: "Bank partner lists and unreleased pricing.",
    ownerId: "user-1",
    ownerName: "Ada",
    ownerEmail: "ada@example.com",
    ownerRole: "Owner",
    visibility: "private",
    status: "published",
    version: 3,
    concepts: [
      {
        id: "concept-1",
        name: "Settlement window",
        summary: "Payments settle on business days.",
        details: "The secret sentinel zephyr-token-8841 stays in the details only.",
        relatedConceptNames: [],
      },
    ],
    rules: [
      {
        id: "rule-1",
        title: "No verbal exceptions",
        instruction: "Write exceptions on the card.",
        conceptNames: [],
      },
    ],
    exampleQuestions: [],
    toolConnectors: [],
    referenceDocs: [
      {
        id: "doc-1",
        title: "Desk hours",
        content: "The desk is covered 9 to 5.",
        docType: "notes",
        addedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
  };
}

function question(overrides: Partial<SelfTestQuestion> = {}): SelfTestQuestion {
  return {
    id: "stq-1",
    cardId: "card-1",
    question: "What is Payments desk for?",
    kind: "answerable",
    source: "generated",
    status: "pending",
    latestAnswer: "It explains the payments desk.",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("self-test questions", () => {
  it("plans at least 10 questions and at least 3 traps", () => {
    for (const total of [8, 10, 12, 15, 20]) {
      const mix = questionMix(total);
      assert.ok(mix.total >= 10 && mix.total <= 15);
      assert.ok(mix.trap >= 3);
      assert.equal(mix.answerable + mix.trap, mix.total);
      assert.ok(mix.trap / mix.total <= 0.4);
    }
    const previous = process.env.SELF_TEST_QUESTION_COUNT;
    process.env.SELF_TEST_QUESTION_COUNT = "12";
    assert.equal(configuredQuestionCount(), 12);
    process.env.SELF_TEST_QUESTION_COUNT = previous;
  });

  it("labels fallback questions and keeps answers out of the question", () => {
    const card = sampleCard();
    const fallback = fallbackQuestions(card, 12);
    const labelled = normalizeGeneratedQuestions(
      { answerable: [], trap: [] },
      fallback,
      questionMix(12),
    );
    assert.ok(labelled.length >= 10);
    assert.ok(labelled.filter((item) => item.kind === "trap").length >= 3);
    assert.ok(labelled.some((item) => item.kind === "answerable"));
    for (const item of labelled) {
      assert.equal(item.question.includes("zephyr-token-8841"), false);
    }
    const prompt = questionGeneratorPrompt("Card text", questionMix(12));
    assert.match(prompt, /Never include the answer/);
    assert.match(prompt, /trap/);
  });
});

describe("self-test review and regression", () => {
  it("detects a decline and treats a specific trap answer as a failure", () => {
    const decline = "I do not know which banks are in the pilot. Please ping the owner.";
    assert.equal(answerDeclines(decline), true);
    assert.equal(answerDeclines("The pilot includes Harbor Bank and First National."), false);

    const trapPass = classifyFreshAnswer("trap", decline);
    assert.equal(trapPass.verdict, "match");
    const trapFail = classifyFreshAnswer(
      "trap",
      "The pilot includes Harbor Bank and First National.",
    );
    assert.equal(trapFail.verdict, "answered_trap");
    assert.equal(isSelfTestFailure({ kind: "trap", verdict: trapFail.verdict }), true);

    const judged = classifyRegression({
      kind: "trap",
      approvedAnswer: "should decline",
      newAnswer: "Harbor Bank joined last week.",
    });
    assert.equal(judged.verdict, "answered_trap");

    const stillDeclines = classifyRegression({
      kind: "trap",
      approvedAnswer: "should decline",
      newAnswer: decline,
    });
    assert.equal(stillDeclines.verdict, "match");
  });

  it("approves, flags with a correction, edits, and removes", () => {
    const now = "2026-02-01T00:00:00.000Z";
    const empty = applyReview(
      question({ latestAnswer: undefined }),
      { type: "approve" },
      now,
    );
    assert.equal(empty.status, "pending");

    const approved = applyReview(question(), { type: "approve" }, now);
    assert.equal(approved.status, "approved");
    assert.equal(isInTestSet(approved), true);

    const flagged = applyReview(
      question(),
      { type: "flag", flagReason: "incomplete", correctedAnswer: "Settle on business days only." },
      now,
    );
    assert.equal(flagged.status, "approved");
    assert.equal(flagged.approvedAnswer, "Settle on business days only.");
    assert.equal(flagged.flagReason, "incomplete");

    const declineFlag = applyReview(
      question({ kind: "trap", latestAnswer: "Harbor Bank." }),
      { type: "flag", flagReason: "should_decline" },
      now,
    );
    assert.equal(declineFlag.approvedAnswer, "should decline");

    const openFlag = applyReview(
      question(),
      { type: "flag", flagReason: "wrong" },
      now,
    );
    assert.equal(openFlag.status, "flagged");
    assert.equal(isInTestSet(openFlag), false);

    const edited = applyReview(
      question({ answerError: "nope" }),
      { type: "edit", question: "Who covers the desk?" },
      now,
    );
    assert.equal(edited.status, "pending");
    assert.equal(edited.latestAnswer, undefined);
    assert.equal(edited.answerError, undefined);

    const removed = applyReview(question(), { type: "remove" }, now);
    assert.equal(removed.status, "removed");
  });

  it("badges changed answers and counts a regression run", () => {
    assert.equal(changedAnswersBadge(2, 3), "2 answers changed since v3");
    assert.equal(changedAnswersBadge(0, 3), null);

    const results = [
      { kind: "answerable" as const, verdict: "match" as const },
      { kind: "answerable" as const, verdict: "changed" as const },
      { kind: "trap" as const, verdict: "answered_trap" as const },
      { kind: "trap" as const, verdict: "match" as const },
    ];
    assert.deepEqual(summarizeResults(results), { passCount: 2, changedCount: 2 });

    const run: SelfTestRun = {
      id: "run-1",
      cardId: "card-1",
      cardVersion: 4,
      startedAt: "2026-02-01T00:00:00.000Z",
      finishedAt: "2026-02-01T00:00:00.000Z",
      trigger: "version",
      passCount: 2,
      changedCount: 2,
      results: results.map((result, index) => ({
        questionId: `stq-${index}`,
        question: "Q",
        kind: result.kind,
        answer: "A",
        sources: [],
        verdict: result.verdict,
        reason: "because",
      })),
    };
    const questions = [
      question({ id: "stq-1", acknowledgedRunId: "run-1" }),
      question({ id: "stq-2" }),
    ];
    assert.equal(unreviewedChangeCount(run, questions), 1);
    assert.match(activitySummary(run), /Self-test v4: 2 passed, 2 changed/);
  });

  it("shares the grounded decline rule with teammate Ask", () => {
    const instructions = buildGroundedInstructions({
      userName: "Ada",
      userRole: "Owner",
      userDepartment: "Finance",
      cardsBlock: "card",
      systemPromptsBlock: "None",
      skillsBlock: "None",
      conceptsBlock: "None",
      rulesBlock: "None",
      docsBlock: "None",
      connectorsBlock: "None",
      liveGitHubBlock: "None",
      liveFindingsBlock: "None",
      stubsBlock: "None.",
      hasAnyCardContext: true,
      hasLiveLookups: false,
    });
    assert.ok(instructions.includes(GROUNDED_DECLINE_RULE));
    assert.match(instructions, /do not know/);
    assert.match(instructions, /ping the card owner/);
  });
});
