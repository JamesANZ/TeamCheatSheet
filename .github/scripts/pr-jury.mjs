// PR jury: three models from different families grade a PR against its spec's
// acceptance criteria. Code (not a model) tallies the votes and measures agreement.
// Non-blocking: it writes jury.md for a PR comment and always exits 0 once it has
// at least one verdict. No dependencies. Node 20+ has fetch built in.
//
// Inputs: spec.md (issue body) and pr.diff (PR diff) in the working directory,
//   read from disk because a big diff is too large for an environment variable.
// Env: PR_TITLE,
//   ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY,
//   optional CLAUDE_MODEL, OPENAI_MODEL, GEMINI_MODEL.

import { readFileSync, writeFileSync, appendFileSync } from "node:fs";

const spec = readFileSync("spec.md", "utf8");
const prTitle = process.env.PR_TITLE ?? "";
const MAX_DIFF = 120_000; // characters; keeps each call well inside context limits
let diff = readFileSync("pr.diff", "utf8");
const truncated = diff.length > MAX_DIFF;
if (truncated) diff = diff.slice(0, MAX_DIFF);

// 1. Pull the acceptance criteria out of the spec in code, so every judge grades
//    the same numbered list and votes line up by index.
const criteria = spec
  .split("\n")
  .map((l) => l.match(/^\s*[-*]\s+\[[ xX]\]\s+(.*)$/)?.[1]?.trim())
  .filter(Boolean);

if (criteria.length === 0) {
  writeFileSync("jury.md", "### PR jury: skipped\n\nNo `- [ ]` acceptance criteria found in the linked spec.\n");
  process.exit(0);
}

const system = `You are one judge on a jury reviewing a pull request.
Grade the diff ONLY against the numbered acceptance criteria. Not style, not taste.
For each criterion answer:
- "met": the diff clearly satisfies it (including a test that checks it, if the criterion implies one)
- "not_met": the diff clearly fails it or ignores it
- "unclear": you cannot tell from the diff alone
Be concrete in "reason" (one sentence, cite a file or function).
Reply with JSON only:
{"verdicts":[{"id":1,"verdict":"met","reason":"..."}]}`;

const user =
  `PR: ${prTitle}\n\nACCEPTANCE CRITERIA:\n` +
  criteria.map((c, i) => `${i + 1}. ${c}`).join("\n") +
  `\n\nDIFF${truncated ? " (truncated)" : ""}:\n${diff}`;

// 2. One small function per provider, all returning raw text.
const judges = [
  {
    name: "Claude",
    model: process.env.CLAUDE_MODEL || "claude-sonnet-5-5",
    key: process.env.ANTHROPIC_API_KEY,
    async call() {
      const r = await post("https://api.anthropic.com/v1/messages", {
        "x-api-key": this.key,
        "anthropic-version": "2023-06-01",
      }, {
        model: this.model,
        max_tokens: 4000,
        system,
        messages: [{ role: "user", content: user }],
      });
      return r.content.map((c) => c.text ?? "").join("");
    },
  },
  {
    name: "GPT",
    model: process.env.OPENAI_MODEL || "gpt-5.4-mini",
    key: process.env.OPENAI_API_KEY,
    async call() {
      const r = await post("https://api.openai.com/v1/chat/completions", {
        authorization: `Bearer ${this.key}`,
      }, {
        model: this.model,
        max_completion_tokens: 8000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      });
      return r.choices[0].message.content;
    },
  },
  {
    name: "Gemini",
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    key: process.env.GEMINI_API_KEY,
    async call() {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`;
      const r = await post(url, { "x-goog-api-key": this.key }, {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: 8000 },
      });
      return r.candidates[0].content.parts.map((p) => p.text ?? "").join("");
    },
  },
];

async function post(url, headers, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

function parse(text) {
  const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  const byId = new Map(json.verdicts.map((v) => [Number(v.id), v]));
  // Anything missing or malformed counts as "unclear", never as a pass.
  return criteria.map((_, i) => {
    const v = byId.get(i + 1);
    const verdict = ["met", "not_met", "unclear"].includes(v?.verdict) ? v.verdict : "unclear";
    return { verdict, reason: String(v?.reason ?? "no answer") };
  });
}

// 3. Ask all three in parallel. A judge that errors is reported, not fatal.
const results = await Promise.all(
  judges.map(async (j) => {
    if (!j.key) return { ...j, error: "no API key secret set" };
    try {
      return { ...j, votes: parse(await j.call()) };
    } catch (e) {
      return { ...j, error: e.message };
    }
  })
);

const seated = results.filter((r) => r.votes);
if (seated.length === 0) {
  console.error(results.map((r) => `${r.name}: ${r.error}`).join("\n"));
  process.exit(1);
}

// 4. Tally in code: majority verdict per criterion, and whether the jury agreed.
const icon = { met: "✅", not_met: "❌", unclear: "❔" };
let unanimous = 0;
const rows = criteria.map((c, i) => {
  const votes = seated.map((r) => r.votes[i].verdict);
  const counts = votes.reduce((m, v) => ({ ...m, [v]: (m[v] ?? 0) + 1 }), {});
  const [top, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const agree = n === votes.length;
  if (agree) unanimous++;
  const majority = n > votes.length / 2 ? top : "split";
  return { c, votes, majority, agree, i };
});

const agreement = Math.round((unanimous / criteria.length) * 100);
const failing = rows.filter((r) => r.majority === "not_met").length;
const splits = rows.filter((r) => !r.agree);

const header = `| # | Criterion | ${seated.map((r) => r.name).join(" | ")} | Agreed |\n|---|---|${seated.map(() => "---|").join("")}---|`;
const table = rows
  .map((r) => `| ${r.i + 1} | ${r.c.replace(/\|/g, "\\|")} | ${r.votes.map((v) => icon[v]).join(" | ")} | ${r.agree ? "yes" : "**no**"} |`)
  .join("\n");

const disagreements = splits
  .map((r) =>
    `**${r.i + 1}. ${r.c}**\n` +
    seated.map((s) => `- ${s.name} ${icon[s.votes[r.i].verdict]}: ${s.votes[r.i].reason}`).join("\n")
  )
  .join("\n\n");

const absent = results.filter((r) => r.error).map((r) => `- ${r.name} (${r.model}) did not vote: ${r.error}`).join("\n");

writeFileSync(
  "jury.md",
  `### PR jury: ${failing ? `${failing} ${failing > 1 ? "criteria" : "criterion"} not met by majority` : "no criterion failed by majority"}\n\n` +
    `Agreement: **${agreement}%** of criteria unanimous across ${seated.length} judge${seated.length > 1 ? "s" : ""} ` +
    `(${seated.map((r) => r.model).join(", ")}). Advisory only, CI is the gate.\n\n` +
    `${header}\n${table}\n\n` +
    (disagreements ? `#### Where the judges disagreed\n\n${disagreements}\n\n` : "") +
    (absent ? `${absent}\n\n` : "") +
    (truncated ? `_Diff was truncated to ${MAX_DIFF.toLocaleString()} characters._\n` : "")
);

// One line per run in the job summary, so you can track agreement over time.
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `agreement=${agreement}% failing=${failing} judges=${seated.length}\n`);
}
console.log(JSON.stringify(results.map(({ name, model, votes, error }) => ({ name, model, votes, error })), null, 2));
