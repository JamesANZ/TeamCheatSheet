export type SpecDraft = {
  repo?: string;
  title?: string;
  goal?: string;
  inScope: string[];
  outOfScope: string[];
  acceptance: string[];
  notes?: string;
};

export type JudgeScores = {
  goal: 0 | 1 | 2;
  scope: 0 | 1 | 2;
  out_of_scope: 0 | 1 | 2;
  acceptance: 0 | 1 | 2;
  unambiguous: 0 | 1 | 2;
};

const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function isBlank(value: string | undefined): boolean {
  return !value || value.trim() === "";
}

function cleanItems(items: string[] | undefined): string[] {
  return (items ?? []).map((item) => item.trim()).filter((item) => item !== "");
}

export function findGaps(draft: SpecDraft): { field: string; question: string }[] {
  const gaps: { field: string; question: string }[] = [];
  const repo = draft.repo?.trim() ?? "";
  if (repo === "" || !REPO_PATTERN.test(repo)) {
    gaps.push({ field: "repo", question: "Which repository should this change go to?" });
  }
  if (isBlank(draft.title)) {
    gaps.push({ field: "title", question: "What is a short title for this change?" });
  }
  if (isBlank(draft.goal)) {
    gaps.push({
      field: "goal",
      question: "What should be true when this is done, and why does it matter?",
    });
  }
  if (cleanItems(draft.inScope).length === 0) {
    gaps.push({ field: "inScope", question: "What exactly should change?" });
  }
  if (cleanItems(draft.outOfScope).length === 0) {
    gaps.push({ field: "outOfScope", question: "What must not be changed?" });
  }
  if (cleanItems(draft.acceptance).length === 0) {
    gaps.push({
      field: "acceptance",
      question: "How will we know it's done? Give one checkable outcome per line.",
    });
  }
  return gaps;
}

// Same rule as .github/scripts/spec-check.mjs: no 0, and at most one 1.
export function passesThreshold(scores: JudgeScores): boolean {
  const values = [
    scores.goal,
    scores.scope,
    scores.out_of_scope,
    scores.acceptance,
    scores.unambiguous,
  ];
  return values.every((s) => s >= 1) && values.filter((s) => s < 2).length <= 1;
}

function list(items: string[], prefix: string): string {
  return cleanItems(items)
    .map((item) => `${prefix}${item}`)
    .join("\n");
}

export function renderIssueBody(draft: SpecDraft): string {
  const goal = draft.goal?.trim() ?? "";
  const notes = draft.notes?.trim() || "_No response_";
  return (
    `### Goal\n\n${goal}\n\n` +
    `### In scope\n\n${list(draft.inScope, "- ")}\n\n` +
    `### Out of scope\n\n${list(draft.outOfScope, "- ")}\n\n` +
    `### Acceptance criteria\n\n${list(draft.acceptance, "- [ ] ")}\n\n` +
    `### Notes / context\n\n${notes}\n`
  );
}

export function canFile(draft: SpecDraft, scores: JudgeScores | null): boolean {
  return findGaps(draft).length === 0 && scores !== null && passesThreshold(scores);
}
