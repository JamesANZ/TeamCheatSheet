// Spec gate: an LLM judge scores the issue against a rubric.
// No dependencies. Node 20+ has fetch built in.
// Writes passed=true|false to GITHUB_OUTPUT and the feedback to feedback.md.
// The judge prompt includes this repo's Skill Card context from
// .github/skill-card-context.md (purpose, where to look, what to ignore, CI steps).

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const SKILL_CARD_CONTEXT_PATH = fileURLToPath(
  new URL("../skill-card-context.md", import.meta.url),
);

export const RUBRIC_KEYS = [
  "goal",
  "scope",
  "out_of_scope",
  "acceptance",
  "unambiguous",
  "org_fit",
  "card_checks",
];

export function loadSkillCardContext(path = SKILL_CARD_CONTEXT_PATH) {
  return existsSync(path) ? readFileSync(path, "utf8").trim() : "";
}

export function buildRubric(skillCardContext) {
  const context = skillCardContext || "(No Skill Card context file found.)";
  return `
You review engineering specs before a coding agent builds them.
The coding agent CAN read the whole repo (types, existing code, tests, conventions),
so do not mark a spec down for details the code already answers, such as field names,
type shapes, file layout or test style. Mark it down only for decisions the code
cannot answer: what to build, what not to touch, and how to tell it is done.

This repo's Skill Card context is below. Use it for org_fit and card_checks.
<skill_card_context>
${context}
</skill_card_context>

Score each item 0 (missing), 1 (vague) or 2 (clear enough to build):

1. goal: the outcome and why it matters are clear.
2. scope: the concrete changes are named (files, behaviour, output).
3. out_of_scope: limits are stated so the agent will not wander.
4. acceptance: the criteria are testable (a reviewer or a test can say pass/fail).
5. unambiguous: a competent engineer with the repo open could build it without
   asking the author a question. Rare edge cases the engineer can sensibly decide
   alone do not count against this.
6. org_fit: the spec fits the Skill Card purpose and does not revive work listed
   under "What to ignore".
7. card_checks: the spec is unambiguous and to the point, and it names where to
   look and what not to touch using the Skill Card context.

Put only blocking problems in "feedback". Put optional polish in "suggestions".
Reply with JSON only, no prose around it:
{"scores":{${RUBRIC_KEYS.map((k) => `"${k}":0`).join(",")}},
 "feedback":["blocking fix", "..."],
 "suggestions":["optional polish", "..."]}
`;
}

// Threshold, computed in code rather than trusted from the model:
// pass if nothing is missing (no 0) and at most one item is merely vague (1).
// A rubric item the judge left out counts as 0.
export function passes(scores) {
  const values = RUBRIC_KEYS.map((k) => Number(scores?.[k] ?? 0));
  return values.every((s) => s >= 1) && values.filter((s) => s < 2).length <= 1;
}

async function main() {
  const title = process.env.ISSUE_TITLE ?? "";
  const body = process.env.ISSUE_BODY ?? "";
  const rubric = buildRubric(loadSkillCardContext());

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.JUDGE_MODEL || "claude-sonnet-5-5",
      // Newer models may think before answering, and that counts toward max_tokens.
      max_tokens: 4000,
      system: rubric,
      messages: [{ role: "user", content: `TITLE: ${title}\n\n${body}` }],
    }),
  });

  if (!res.ok) {
    console.error(await res.text());
    process.exit(1);
  }

  const data = await res.json();
  const text = data.content.map((c) => c.text ?? "").join("");

  if (data.stop_reason === "max_tokens") {
    console.error("Judge reply was cut off (max_tokens). Raise max_tokens.\n" + text);
    process.exit(1);
  }

  let verdict;
  try {
    verdict = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    console.error("Judge reply was not valid JSON:\n" + text);
    process.exit(1);
  }

  const passed = passes(verdict.scores);

  const table = RUBRIC_KEYS.map((k) => [k, verdict.scores?.[k] ?? 0])
      .map(([k, v]) => `| ${k} | ${v === 2 ? "✅" : `${v}/2`} |`)
      .join("\n");

  const list = (items) => (items ?? []).map((f) => `- ${f}`).join("\n");
  const feedback = list(verdict.feedback);
  const suggestions = list(verdict.suggestions);

  writeFileSync(
      "feedback.md",
      `### Spec check: ${passed ? "passed, handing to Claude" : "needs work"}\n\n` +
      `| item | score |\n|---|---|\n${table}\n\n` +
      (!passed && feedback ? `**Blocking**\n\n${feedback}\n\n` : "") +
      (suggestions ? `**Suggestions (not blocking)**\n\n${suggestions}\n\n` : "") +
      (passed ? "" : "Edit the issue and it will be re-checked.")
  );

  appendFileSync(process.env.GITHUB_OUTPUT, `passed=${passed}\n`);
  console.log(JSON.stringify(verdict, null, 2));
}

// Run only when executed directly, so tests can import the helpers above.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}

