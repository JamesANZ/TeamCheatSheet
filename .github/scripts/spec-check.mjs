// Spec gate: an LLM judge scores the issue against a rubric.
// No dependencies. Node 20+ has fetch built in.
// Writes passed=true|false to GITHUB_OUTPUT and the feedback to feedback.md.

import { appendFileSync, writeFileSync } from "node:fs";

const title = process.env.ISSUE_TITLE ?? "";
const body = process.env.ISSUE_BODY ?? "";

const rubric = `
You are a strict reviewer of engineering specs that will be handed to a coding agent
with no chance to ask questions. Score each item 0 (missing), 1 (vague) or 2 (clear):

1. goal: the outcome and why it matters are clear.
2. scope: the concrete changes are named (files, routes, components, behaviour).
3. out_of_scope: limits are stated so the agent will not wander.
4. acceptance: every criterion is testable (a reviewer or a test can say pass/fail).
5. unambiguous: a competent engineer new to the repo could build it without guessing.

Pass only if every item scores 2.
Reply with JSON only, no prose around it:
{"scores":{"goal":0,"scope":0,"out_of_scope":0,"acceptance":0,"unambiguous":0},
 "pass":false,
 "feedback":["short, specific fix", "..."]}
`;

const res = await fetch("https://api.anthropic.com/v1/messages", {
  method: "POST",
  headers: {
    "x-api-key": process.env.ANTHROPIC_API_KEY,
    "anthropic-version": "2023-06-01",
    "content-type": "application/json",
  },
  body: JSON.stringify({
    model: process.env.JUDGE_MODEL || "claude-sonnet-5-5",
    max_tokens: 800,
    temperature: 0,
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
const verdict = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));

// Don't trust the model's own "pass" flag; recompute it from the scores.
const passed = Object.values(verdict.scores).every((s) => s === 2);

const table = Object.entries(verdict.scores)
  .map(([k, v]) => `| ${k} | ${v === 2 ? "✅" : `${v}/2`} |`)
  .join("\n");

writeFileSync(
  "feedback.md",
  `### Spec check: ${passed ? "passed, handing to Claude" : "needs work"}\n\n| item | score |\n|---|---|\n${table}\n\n` +
    (passed ? "" : verdict.feedback.map((f) => `- ${f}`).join("\n") + "\n\nEdit the issue and it will be re-checked.")
);

appendFileSync(process.env.GITHUB_OUTPUT, `passed=${passed}\n`);
console.log(JSON.stringify(verdict, null, 2));
