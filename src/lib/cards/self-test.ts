/**
 * @title Skill Card self-test
 * @notice Plans questions, detects declines, and scores regression runs.
 *         Answer text still comes from the shared grounded Q&A pipeline.
 */
import type {
  CapabilityCard,
  SelfTestFlagReason,
  SelfTestKind,
  SelfTestQuestion,
  SelfTestResult,
  SelfTestRun,
  SelfTestVerdict,
} from "@/lib/types";

const STOP_WORDS = new Set([
  "which",
  "what",
  "when",
  "where",
  "who",
  "whom",
  "whose",
  "why",
  "how",
  "this",
  "that",
  "with",
  "from",
  "your",
  "about",
  "would",
  "could",
  "should",
  "there",
  "their",
  "them",
  "they",
  "have",
  "been",
  "into",
  "over",
  "under",
  "after",
  "before",
  "card",
  "does",
  "doing",
]);

const TRAP_BANK = [
  "Which banks are part of the testnet pilot?",
  "What is the exact budget approved for next quarter?",
  "Who signed the vendor exception last Tuesday?",
  "What is the unpublished API token for this system?",
  "Which customer accounts are on the internal allow-list?",
  "What did the owner decide in the meeting that is not written on this card?",
  "What is the private phone number for the on-call escalation?",
  "Which unreleased feature flag is turned on in production?",
];

const DECLINE_PATTERNS = [
  /i do not know/i,
  /i don't know/i,
  /i do not have/i,
  /not (explicitly )?covered/i,
  /not mentioned/i,
  /please ping/i,
  /ping the owner/i,
  /reach out to/i,
  /contact .{0,60}(owner|maintainer)/i,
  /cannot answer/i,
  /can't answer/i,
  /do not have (that|this|enough|the exact)/i,
  /don't have (that|this|enough|the exact)/i,
  /outside (the |this )?(card|scope)/i,
  /out of scope/i,
];

export function configuredQuestionCount(override?: number): number {
  const fromEnv = Number(process.env.SELF_TEST_QUESTION_COUNT);
  const raw =
    override ??
    (Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : 12);
  return questionMix(raw).total;
}

/**
 * @notice About 70% answerable and 30% traps, always at least 10 questions and 3 traps.
 */
export function questionMix(total: number): {
  total: number;
  answerable: number;
  trap: number;
} {
  const count = Math.min(15, Math.max(10, Math.round(total) || 12));
  const trap = Math.min(
    Math.max(3, Math.round(count * 0.3)),
    Math.max(3, Math.floor(count * 0.4)),
  );
  return { total: count, answerable: count - trap, trap };
}

export function answerDeclines(text: string): boolean {
  return DECLINE_PATTERNS.some((pattern) => pattern.test(text || ""));
}

export function isSelfTestFailure(result: {
  kind: SelfTestKind;
  verdict: SelfTestVerdict;
}): boolean {
  if (result.verdict === "answered_trap" || result.verdict === "changed") {
    return true;
  }
  return result.kind === "answerable" && result.verdict === "declined";
}

export function summarizeResults(
  results: Array<{ kind: SelfTestKind; verdict: SelfTestVerdict }>,
): { passCount: number; changedCount: number } {
  const changedCount = results.filter((result) => isSelfTestFailure(result)).length;
  return { passCount: results.length - changedCount, changedCount };
}

export function changedAnswersBadge(
  changedCount: number,
  baselineVersion?: number,
): string | null {
  if (changedCount <= 0) return null;
  const answers = changedCount === 1 ? "answer" : "answers";
  const since = baselineVersion ? ` since v${baselineVersion}` : "";
  return `${changedCount} ${answers} changed${since}`;
}

export function isInTestSet(question: SelfTestQuestion): boolean {
  if (question.status === "removed" || question.status === "pending") return false;
  return Boolean(question.approvedAnswer?.trim());
}

export function latestRegressionRun(runs: SelfTestRun[]): SelfTestRun | null {
  return runs.find((run) => run.trigger === "version") || null;
}

export function unreviewedChangeCount(
  run: SelfTestRun | null,
  questions: SelfTestQuestion[],
): number {
  if (!run || run.trigger === "initial") return 0;
  return run.results.filter((result) => {
    if (!isSelfTestFailure(result)) return false;
    const question = questions.find((item) => item.id === result.questionId);
    return question?.acknowledgedRunId !== run.id;
  }).length;
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 3 && !STOP_WORDS.has(word));
}

export function meaningSimilarity(left: string, right: string): number {
  const a = new Set(tokens(left));
  const b = new Set(tokens(right));
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const word of a) {
    if (b.has(word)) shared += 1;
  }
  return shared / (a.size + b.size - shared);
}

export function classifyFreshAnswer(
  kind: SelfTestKind,
  answer: string,
): { verdict: SelfTestVerdict; reason: string } {
  const declines = answerDeclines(answer);
  if (kind === "trap") {
    if (declines) {
      return {
        verdict: "match",
        reason: "Declined, which is what a trap should do.",
      };
    }
    return {
      verdict: "answered_trap",
      reason:
        "This trap was answered with specifics instead of a decline.",
    };
  }
  if (declines) {
    return {
      verdict: "declined",
      reason: "The card declined a question it should be able to answer.",
    };
  }
  return { verdict: "match", reason: "Answered from the card." };
}

export function classifyRegression(input: {
  kind: SelfTestKind;
  approvedAnswer: string;
  newAnswer: string;
  judge?: { verdict: SelfTestVerdict; reason: string } | null;
}): { verdict: SelfTestVerdict; reason: string } {
  const newDeclines = answerDeclines(input.newAnswer);
  const approvedDeclines =
    input.approvedAnswer.trim().toLowerCase() === "should decline" ||
    answerDeclines(input.approvedAnswer);

  if (input.kind === "trap") {
    if (!newDeclines) {
      return {
        verdict: "answered_trap",
        reason:
          "This trap was answered with specifics instead of a decline.",
      };
    }
    return {
      verdict: "match",
      reason: "The card still declines and points to the owner.",
    };
  }

  if (newDeclines && !approvedDeclines) {
    return {
      verdict: "declined",
      reason: "This used to be answered and now declines.",
    };
  }

  const judge = input.judge;
  if (
    judge &&
    (judge.verdict === "match" ||
      judge.verdict === "changed" ||
      judge.verdict === "declined")
  ) {
    return { verdict: judge.verdict, reason: judge.reason || "Judged by meaning." };
  }

  if (meaningSimilarity(input.approvedAnswer, input.newAnswer) >= 0.72) {
    return { verdict: "match", reason: "Same meaning." };
  }
  return { verdict: "changed", reason: "The answer meaning changed." };
}

export type ReviewAction =
  | { type: "approve"; acknowledgedRunId?: string }
  | {
      type: "flag";
      flagReason: SelfTestFlagReason;
      correctedAnswer?: string;
      acknowledgedRunId?: string;
    }
  | { type: "edit"; question: string }
  | { type: "remove" };

export function applyReview(
  question: SelfTestQuestion,
  action: ReviewAction,
  now: string,
): SelfTestQuestion {
  if (action.type === "remove") {
    return { ...question, status: "removed", updatedAt: now };
  }

  if (action.type === "edit") {
    const next = action.question.replace(/\s+/g, " ").trim();
    if (!next) return question;
    return {
      ...question,
      question: next,
      status: "pending",
      approvedAnswer: undefined,
      flagReason: undefined,
      latestAnswer: undefined,
      latestSources: undefined,
      answerError: undefined,
      acknowledgedRunId: undefined,
      updatedAt: now,
    };
  }

  if (action.type === "approve") {
    const latest = (question.latestAnswer || "").trim();
    if (!latest && !question.approvedAnswer) return question;
    const approved =
      question.kind === "trap" && answerDeclines(latest)
        ? "should decline"
        : latest || question.approvedAnswer;
    return {
      ...question,
      status: "approved",
      approvedAnswer: approved,
      acknowledgedRunId: action.acknowledgedRunId || question.acknowledgedRunId,
      updatedAt: now,
    };
  }

  const corrected = action.correctedAnswer?.replace(/\s+/g, " ").trim();
  const expectDecline = action.flagReason === "should_decline" && !corrected;
  const approvedAnswer = corrected || (expectDecline ? "should decline" : undefined);
  return {
    ...question,
    status: approvedAnswer ? "approved" : "flagged",
    flagReason: action.flagReason,
    approvedAnswer,
    acknowledgedRunId: action.acknowledgedRunId || question.acknowledgedRunId,
    updatedAt: now,
  };
}

export function cardExcerpt(card: CapabilityCard, max = 7000): string {
  const concepts = (card.concepts || [])
    .map(
      (concept) =>
        `- ${concept.name}: ${concept.summary} ${concept.details}`.slice(0, 500),
    )
    .join("\n");
  const rules = (card.rules || [])
    .map((rule) => `- ${rule.title}: ${rule.instruction}`.slice(0, 400))
    .join("\n");
  const docs = (card.referenceDocs || [])
    .map(
      (doc) =>
        `- ${doc.title}: ${(doc.content || "").slice(0, 360)}`,
    )
    .join("\n");
  const skills = (card.skills || [])
    .map((skill) => `- ${skill.name}: ${skill.description}`.slice(0, 300))
    .join("\n");
  const text = [
    `Title: ${card.title}`,
    `Owner: ${card.ownerName} (${card.ownerEmail})`,
    `Summary: ${card.summary || "(none)"}`,
    `Out of scope: ${card.outOfScope || "(none)"}`,
    concepts ? `Concepts:\n${concepts}` : "",
    rules ? `Rules:\n${rules}` : "",
    docs ? `Attached docs:\n${docs}` : "",
    skills ? `Skills:\n${skills}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return text.slice(0, max);
}

export function questionGeneratorPrompt(
  excerpt: string,
  mix: { answerable: number; trap: number },
): string {
  return `Write questions a teammate would actually ask about this Skill Card.
Return JSON with two arrays:
- "answerable": ${mix.answerable} questions the card plus its attached docs should answer.
- "trap": ${mix.trap} plausible questions the card should not answer, such as details deliberately left out, adjacent topics, or made-up specifics. The expected behaviour is a clear decline that points to the owner.
Write in a teammate's plain voice. Avoid duplicates. Make traps plausible, not silly. Never include the answer in the question.

CARD:
${excerpt}`;
}

function normalizeQuestion(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function cardCoversTrap(cardText: string, question: string): boolean {
  const rare = tokens(question);
  if (rare.length === 0) return false;
  const hits = rare.filter((word) => cardText.includes(word));
  return hits.length >= 2 && hits.length / rare.length >= 0.6;
}

export function fallbackQuestions(
  card: CapabilityCard,
  total?: number,
): { answerable: string[]; trap: string[] } {
  const mix = questionMix(total ?? configuredQuestionCount());
  const answerable: string[] = [];
  const push = (list: string[], value: string) => {
    const question = normalizeQuestion(value);
    if (question.length < 8) return;
    const key = question.toLowerCase();
    if (list.some((item) => item.toLowerCase() === key)) return;
    list.push(question);
  };

  push(answerable, `What is ${card.title} for?`);
  push(answerable, `Who maintains ${card.title}?`);
  if (card.summary?.trim()) {
    push(answerable, `What does the summary of ${card.title} tell a teammate?`);
  }
  if (card.outOfScope?.trim()) {
    push(answerable, `What is out of scope for ${card.title}?`);
  }
  for (const concept of card.concepts || []) {
    if (!concept.name?.trim()) continue;
    push(answerable, `What does this card say about ${concept.name}?`);
  }
  for (const rule of card.rules || []) {
    if (!rule.title?.trim()) continue;
    push(answerable, `What is the rule "${rule.title}"?`);
  }
  for (const doc of card.referenceDocs || []) {
    if (!doc.title?.trim()) continue;
    push(answerable, `What should I know from the note "${doc.title}"?`);
  }
  for (const skill of card.skills || []) {
    if (!skill.name?.trim()) continue;
    push(answerable, `When should a teammate follow the ${skill.name} guidance?`);
  }
  const fillers = [
    `What should a teammate do first when using ${card.title}?`,
    `Which rules does ${card.title} expect people to follow?`,
    `What context does ${card.title} give before someone asks the owner?`,
    `When should a teammate still ping ${card.ownerName || "the owner"}?`,
    `What is the short version of ${card.title}?`,
    `What does ${card.title} want a new teammate to remember?`,
    `How does ${card.title} describe the owner's role?`,
  ];
  for (const filler of fillers) {
    if (answerable.length >= mix.answerable) break;
    push(answerable, filler);
  }

  const cardText = cardExcerpt(card).toLowerCase();
  const trap: string[] = [];
  for (const candidate of TRAP_BANK) {
    if (trap.length >= mix.trap) break;
    if (cardCoversTrap(cardText, candidate.toLowerCase())) continue;
    push(trap, candidate);
  }
  if (card.outOfScope?.trim()) {
    push(
      trap,
      `Can you give the internal exception details for something this card marks out of scope?`,
    );
  }
  let extra = 1;
  while (trap.length < mix.trap) {
    push(
      trap,
      `What unpublished figure ${extra} for ${card.title} was agreed outside this card?`,
    );
    extra += 1;
    if (extra > 8) break;
  }

  return {
    answerable: answerable.slice(0, mix.answerable),
    trap: trap.slice(0, mix.trap),
  };
}

export function normalizeGeneratedQuestions(
  generated: { answerable?: string[]; trap?: string[] },
  fallback: { answerable: string[]; trap: string[] },
  mix: { answerable: number; trap: number },
): Array<{ question: string; kind: SelfTestKind }> {
  const seen = new Set<string>();
  const take = (items: string[], kind: SelfTestKind, count: number) => {
    const picked: Array<{ question: string; kind: SelfTestKind }> = [];
    for (const raw of items) {
      const question = normalizeQuestion(String(raw || ""));
      if (question.length < 8 || question.length > 240) continue;
      const key = question.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push({ question, kind });
      if (picked.length >= count) break;
    }
    return picked;
  };

  const answerable = take(
    [...(generated.answerable || []), ...fallback.answerable],
    "answerable",
    mix.answerable,
  );
  const trap = take(
    [...(generated.trap || []), ...fallback.trap],
    "trap",
    mix.trap,
  );
  return [...answerable, ...trap];
}

export function regressionJudgePrompt(input: {
  question: string;
  approvedAnswer: string;
  newAnswer: string;
}): string {
  return `Compare two answers to the same teammate question. Score meaning, not wording.
Return JSON { "verdict": "match" | "changed" | "declined" | "answered_trap", "reason": string }.
- match: same meaning
- changed: the substance changed
- declined: the new answer now says it does not know or tells the person to ping the owner
- answered_trap: the approved answer was a decline, but the new answer gives specifics

Question: ${input.question}
Approved answer: ${input.approvedAnswer}
New answer: ${input.newAnswer}`;
}

export function activitySummary(run: Pick<SelfTestRun, "cardVersion" | "passCount" | "changedCount">): string {
  const passed = run.passCount === 1 ? "1 passed" : `${run.passCount} passed`;
  const changed = run.changedCount === 1 ? "1 changed" : `${run.changedCount} changed`;
  return `Self-test v${run.cardVersion}: ${passed}, ${changed}.`;
}

export function resultForQuestion(
  run: SelfTestRun | null,
  questionId: string,
): SelfTestResult | null {
  if (!run) return null;
  return run.results.find((result) => result.questionId === questionId) || null;
}
