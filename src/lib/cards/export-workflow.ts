/**
 * @title Skill Card spec-review workflow export
 * @notice Turns any Skill Card into a draft GitHub Actions workflow.
 *         The review questions stay the same for every team. The card fills in
 *         what this organisation is about, what is allowed, and what is not.
 *         Secrets on MCP servers are never written into the YAML.
 */

export interface WorkflowCardSource {
  title: string;
  department?: string;
  teamName?: string;
  tagline?: string;
  summary?: string;
  outOfScope?: string;
  ownerName?: string;
  ownerEmail?: string;
  ownerRole?: string;
  concepts?: Array<{
    name?: string;
    summary?: string;
    details?: string;
  }>;
  rules?: Array<{
    title?: string;
    instruction?: string;
    authoritySource?: string;
  }>;
  exampleQuestions?: Array<{
    question?: string;
    whyItMatters?: string;
    investigationHint?: string;
  }>;
  toolConnectors?: Array<{
    name?: string;
    toolKey?: string;
    requirement?: string;
    resources?: string[];
    whyNeeded?: string;
  }>;
  bookmarks?: Array<{
    label?: string;
    target?: string;
    note?: string;
    toolKey?: string;
  }>;
  skills?: Array<{
    name?: string;
    description?: string;
    instructions?: string;
  }>;
  systemPrompts?: Array<{
    title?: string;
    promptText?: string;
  }>;
  referenceDocs?: Array<{
    title?: string;
    docType?: string;
    content?: string;
  }>;
  mcpServers?: Array<{
    name?: string;
    transport?: string;
    url?: string;
    command?: string;
    args?: string[];
    enabled?: boolean;
    env?: Array<{ key?: string }>;
    headers?: Array<{ name?: string }>;
  }>;
}

const MAX_BASENAME_LENGTH = 60;
const FALLBACK_BASENAME = "untitled-card";
const RUBRIC_MARK = "CARD_RUBRIC";

function normalize(value: string | undefined | null): string {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

function flat(value: string | undefined | null): string {
  return normalize(value).replace(/\s*\n\s*/g, " ");
}

function cleanUrl(value: string): string {
  let url = value;
  const cut = url.search(/[?#]/);
  if (cut !== -1) url = url.slice(0, cut);
  const scheme = url.indexOf("://");
  if (scheme !== -1) {
    const start = scheme + 3;
    const slash = url.indexOf("/", start);
    const end = slash === -1 ? url.length : slash;
    const at = url.lastIndexOf("@", end - 1);
    if (at >= start && at < end) {
      url = url.slice(0, start) + url.slice(at + 1);
    }
  }
  return url.trim();
}

function safeText(value: string): string {
  return value
    .replaceAll(RUBRIC_MARK, "CARD RUBRIC")
    .replaceAll("${{", "$ {{")
    .replace(/\t/g, "  ");
}

function yamlQuote(value: string): string {
  return `"${safeText(flat(value)).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function indentBlock(text: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return safeText(text)
    .split("\n")
    .map((line) => (line ? pad + line : pad))
    .join("\n");
}

function looksLikeIgnore(value: string): boolean {
  return /\b(ignore|outdated|archived|legacy|do not use|don't use)\b/i.test(
    value,
  );
}

function cardHasCodeRepo(card: WorkflowCardSource): boolean {
  const connectors = card.toolConnectors ?? [];
  if (
    connectors.some(
      (connector) =>
        connector.toolKey === "github" ||
        /\bgithub\b/i.test(connector.name || ""),
    )
  ) {
    return true;
  }
  return (card.bookmarks ?? []).some((bookmark) =>
    /github\.com\//i.test(bookmark.target || ""),
  );
}

function lookHereLines(card: WorkflowCardSource): string[] {
  const lines: string[] = [];
  for (const connector of card.toolConnectors ?? []) {
    const name = flat(connector.name);
    if (!name) continue;
    const why = flat(connector.whyNeeded);
    const requirement = flat(connector.requirement);
    lines.push(
      `- Connected source: ${name}${requirement ? ` (${requirement})` : ""}${
        why ? `. ${why}` : ""
      }`,
    );
    for (const resource of connector.resources ?? []) {
      const value = cleanUrl(flat(resource));
      if (value) lines.push(`  - ${value}`);
    }
  }
  for (const bookmark of card.bookmarks ?? []) {
    const label = flat(bookmark.label);
    if (!label) continue;
    const target = cleanUrl(flat(bookmark.target));
    const note = flat(bookmark.note);
    const haystack = `${label} ${target} ${note}`;
    if (looksLikeIgnore(haystack)) continue;
    lines.push(
      `- Bookmark: ${label}${target ? ` -> ${target}` : ""}${
        note ? ` (${note})` : ""
      }`,
    );
  }
  for (const server of card.mcpServers ?? []) {
    const name = flat(server.name);
    if (!name) continue;
    const transport = flat(server.transport);
    const parts = [
      `- Connected tool: ${name}${transport ? ` (${transport})` : ""}`,
    ];
    if (transport === "http") {
      const url = cleanUrl(flat(server.url));
      if (url) parts.push(`URL ${url}`);
    } else if (transport === "stdio") {
      const command = [server.command, ...(server.args ?? [])]
        .map(flat)
        .filter(Boolean)
        .join(" ");
      if (command) parts.push(`command ${command}`);
    }
    const envKeys = (server.env ?? [])
      .map((entry) => flat(entry.key))
      .filter(Boolean);
    if (envKeys.length) parts.push(`env keys ${envKeys.join(", ")}`);
    const headerNames = (server.headers ?? [])
      .map((header) => flat(header.name))
      .filter(Boolean);
    if (headerNames.length)
      parts.push(`header names ${headerNames.join(", ")}`);
    lines.push(parts.join("; "));
  }
  for (const doc of card.referenceDocs ?? []) {
    const title = flat(doc.title);
    if (!title) continue;
    lines.push(
      `- Attached note: ${title}${doc.docType ? ` (${flat(doc.docType)})` : ""}`,
    );
  }
  return lines;
}

function ignoreLines(card: WorkflowCardSource): string[] {
  const lines: string[] = [];
  for (const bookmark of card.bookmarks ?? []) {
    const haystack = `${bookmark.label || ""} ${bookmark.target || ""} ${bookmark.note || ""}`;
    if (!looksLikeIgnore(haystack)) continue;
    const label = flat(bookmark.label) || cleanUrl(flat(bookmark.target));
    if (!label) continue;
    const note = flat(bookmark.note);
    lines.push(`- ${label}${note ? ` (${note})` : ""}`);
  }
  const outOfScope = flat(card.outOfScope);
  if (outOfScope) lines.push(`- Out of scope: ${outOfScope}`);
  return lines;
}

function orgFitLines(card: WorkflowCardSource): string[] {
  const lines: string[] = [];
  const summary = flat(card.summary);
  if (summary) lines.push(`- What this card is about: ${summary}`);
  const tagline = flat(card.tagline);
  if (tagline) lines.push(`- Purpose: ${tagline}`);
  for (const concept of card.concepts ?? []) {
    const name = flat(concept.name);
    if (!name) continue;
    const summaryText = flat(concept.summary);
    const details = flat(concept.details);
    lines.push(
      `- ${name}${summaryText ? `: ${summaryText}` : ""}${
        details ? `. ${details}` : ""
      }`,
    );
  }
  for (const rule of card.rules ?? []) {
    const title = flat(rule.title);
    const instruction = flat(rule.instruction);
    if (!title && !instruction) continue;
    const source = flat(rule.authoritySource);
    lines.push(
      `- Rule${title ? ` "${title}"` : ""}: ${instruction || title}${
        source ? ` (source: ${source})` : ""
      }`,
    );
  }
  for (const skill of card.skills ?? []) {
    const name = flat(skill.name);
    if (!name) continue;
    const description = flat(skill.description);
    const instructions = flat(skill.instructions).slice(0, 400);
    lines.push(
      `- Skill "${name}"${description ? `: ${description}` : ""}${
        instructions ? `. ${instructions}` : ""
      }`,
    );
  }
  for (const prompt of card.systemPrompts ?? []) {
    const title = flat(prompt.title);
    if (!title) continue;
    lines.push(`- Prompt "${title}": ${flat(prompt.promptText).slice(0, 400)}`);
  }
  for (const question of card.exampleQuestions ?? []) {
    const text = flat(question.question);
    if (!text) continue;
    const hint = flat(question.investigationHint);
    lines.push(
      `- A clear spec should leave this answerable: ${text}${
        hint ? ` (look at ${hint})` : ""
      }`,
    );
  }
  return lines;
}

export function cardWorkflowFilename(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_BASENAME_LENGTH)
    .replace(/-+$/, "");
  return `${base || FALLBACK_BASENAME}-spec-review.yml`;
}

export function cardReviewRubric(card: WorkflowCardSource): string {
  const title = flat(card.title) || "Untitled card";
  const team = flat(card.teamName) || flat(card.department) || "this team";
  const owner =
    [flat(card.ownerName), flat(card.ownerRole), flat(card.ownerEmail)]
      .filter(Boolean)
      .join(", ") || "the card owner";
  const lookHere = lookHereLines(card);
  const ignore = ignoreLines(card);
  const orgFit = orgFitLines(card);

  return [
    "You review an issue or spec against this organisation's Skill Card.",
    "The card says what this team is about, what is allowed, and what is not.",
    "Do not use a department-specific checklist. Use the card.",
    "",
    "CARD",
    `- Title: ${title}`,
    `- Team: ${team}`,
    `- Owner: ${owner}`,
    flat(card.tagline) ? `- Purpose: ${flat(card.tagline)}` : "",
    "",
    "1. FIRST LOOK",
    "Before scoring, read the card and the connected sources named below.",
    "If a connected source cannot be opened, say so. Do not guess its contents.",
    lookHere.length
      ? lookHere.join("\n")
      : "- No connected sources are listed yet. Judge from the card text only.",
    ignore.length ? "Ignore these sources or topics:" : "",
    ignore.length ? ignore.join("\n") : "",
    "",
    "2. UNAMBIGUOUS",
    "The issue must say what should exist when the work is done, and why.",
    'Reject vague requests such as "update this", "fix it", or "make it better".',
    "",
    "3. TO THE POINT",
    "The issue should ask for the requested change only.",
    "Call out extra work, side quests, and unrelated changes unless the issue names them.",
    "",
    "4. NOTHING UNCLEAR",
    "Names, sources, limits, and pass/fail checks must be stated.",
    'Fail vague phrases such as "the usual process", "as appropriate", or "align with the team" unless the card already defines them.',
    "",
    "5. SOUNDS RIGHT FOR THIS ORG",
    "The issue must fit this card: what is current, what is allowed, and what is not.",
    "Do not revive ignored sources. Do not approve work the card marks as out of scope.",
    "If the card and a source disagree, do not pick a winner. Ask the author.",
    orgFit.length
      ? orgFit.join("\n")
      : "- The card has little written context yet. Ask the author to fill in purpose, limits, and sources.",
    "",
    "6. IF THE CARD IS SILENT",
    `Do not invent facts, numbers, or approvals. Tell the author to ping ${owner}.`,
    "",
    "Score each item 0 (missing), 1 (vague) or 2 (clear enough):",
    "goal, to_the_point, unambiguous, org_fit, card_checks.",
    "Pass only if nothing is missing and at most one item is merely vague.",
    'Reply with JSON only: {"scores":{"goal":0,"to_the_point":0,"unambiguous":0,"org_fit":0,"card_checks":0},"feedback":["blocking fix"],"suggestions":["optional polish"]}',
  ]
    .filter((line, index, all) => line !== "" || all[index - 1] !== "")
    .join("\n");
}

function judgeScript(): string {
  return `import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const title = process.env.ISSUE_TITLE ?? "";
const body = process.env.ISSUE_BODY ?? "";
const rubric = readFileSync("card-rubric.txt", "utf8");

const res = await fetch("https://api.anthropic.com/v1/messages", {
  method: "POST",
  headers: {
    "x-api-key": process.env.ANTHROPIC_API_KEY,
    "anthropic-version": "2023-06-01",
    "content-type": "application/json",
  },
  body: JSON.stringify({
    model: process.env.JUDGE_MODEL || "claude-sonnet-5-5",
    max_tokens: 4000,
    system: rubric,
    messages: [{ role: "user", content: "TITLE: " + title + "\\n\\n" + body }],
  }),
});

if (!res.ok) {
  console.error(await res.text());
  process.exit(1);
}

const data = await res.json();
const text = data.content.map((c) => c.text ?? "").join("");
if (data.stop_reason === "max_tokens") {
  console.error("Judge reply was cut off.");
  process.exit(1);
}

let verdict;
try {
  verdict = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
} catch {
  console.error("Judge reply was not valid JSON:\\n" + text);
  process.exit(1);
}

const scores = Object.values(verdict.scores ?? {});
const passed =
  scores.length > 0 &&
  scores.every((s) => s >= 1) &&
  scores.filter((s) => s < 2).length <= 1;

const table = Object.entries(verdict.scores ?? {})
  .map(([k, v]) => "| " + k + " | " + (v === 2 ? "pass" : v + "/2") + " |")
  .join("\\n");
const list = (items) => (items ?? []).map((f) => "- " + f).join("\\n");
const feedback = list(verdict.feedback);
const suggestions = list(verdict.suggestions);

writeFileSync(
  "feedback.md",
  "### Spec check: " + (passed ? "passed" : "needs work") + "\\n\\n" +
    "| item | score |\\n|---|---|\\n" + table + "\\n\\n" +
    (!passed && feedback ? "**Blocking**\\n\\n" + feedback + "\\n\\n" : "") +
    (suggestions ? "**Suggestions (not blocking)**\\n\\n" + suggestions + "\\n\\n" : "") +
    (passed ? "" : "Edit the issue and it will be re-checked."),
);

appendFileSync(process.env.GITHUB_OUTPUT, "passed=" + passed + "\\n");
`;
}

export function cardToSpecReviewWorkflow(card: WorkflowCardSource): string {
  const title = flat(card.title) || "Untitled card";
  const rubric = cardReviewRubric(card);
  const includeBuild = cardHasCodeRepo(card);
  const outOfScope =
    flat(card.outOfScope) || "anything the card marks as out of scope";

  const lines = [
    `# DRAFT generated from Skill Card: ${safeText(title)}`,
    "# This file is a starting point. Review it before committing.",
    "# Opening or editing an issue runs the spec check against this card.",
    "# If it passes, the follow-up job may carry out the approved work.",
    `name: ${yamlQuote(`Spec review (${title})`)}`,
    "",
    "on:",
    "  issues:",
    "    types: [opened, edited]",
    "",
    "jobs:",
    "  spec-check:",
    "    if: >",
    '      contains(fromJSON(\'["OWNER","MEMBER","COLLABORATOR"]\'), github.event.issue.author_association) &&',
    "      !contains(github.event.issue.labels.*.name, 'agent-building')",
    "    runs-on: ubuntu-latest",
    "    permissions:",
    "      contents: read",
    "      issues: write",
    "    outputs:",
    "      passed: ${{ steps.judge.outputs.passed }}",
    "    steps:",
    "      - uses: actions/checkout@v4",
    "      - uses: actions/setup-node@v4",
    "        with:",
    "          node-version: 22",
    "      - name: Write the card review brief",
    "        run: |",
    "          cat > card-rubric.txt << 'CARD_RUBRIC'",
    indentBlock(rubric, 10),
    "          CARD_RUBRIC",
    "      - id: judge",
    "        run: node --input-type=module << 'JUDGE'",
    indentBlock(judgeScript().trimEnd(), 10),
    "          JUDGE",
    "        env:",
    "          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}",
    "          ISSUE_TITLE: ${{ github.event.issue.title }}",
    "          ISSUE_BODY: ${{ github.event.issue.body }}",
    "      - name: Comment and label",
    "        env:",
    "          GH_TOKEN: ${{ github.token }}",
    "          N: ${{ github.event.issue.number }}",
    "        run: |",
    '          gh issue comment "$N" --body-file feedback.md',
    '          if [ "${{ steps.judge.outputs.passed }}" = "true" ]; then',
    "            gh label create agent-building --color 1d76db --force",
    '            gh issue edit "$N" --add-label agent-building --remove-label needs-spec || true',
    "          else",
    "            gh label create needs-spec --color d93f0b --force",
    '            gh issue edit "$N" --add-label needs-spec',
    "          fi",
  ];

  if (includeBuild) {
    lines.push(
      "",
      "  build:",
      "    needs: spec-check",
      "    if: needs.spec-check.outputs.passed == 'true'",
      "    runs-on: ubuntu-latest",
      "    timeout-minutes: 60",
      "    permissions:",
      "      contents: write",
      "      pull-requests: write",
      "      issues: write",
      "      id-token: write",
      "    steps:",
      "      - uses: actions/checkout@v4",
      "        with:",
      "          fetch-depth: 0",
      "      - uses: anthropics/claude-code-action@v1",
      "        with:",
      "          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}",
      "          prompt: |",
      "            REPO: ${{ github.repository }}",
      "            ISSUE: #${{ github.event.issue.number }}",
      "",
      "            The issue below is an approved spec. Do exactly what it asks, nothing more.",
      `            Stay inside this Skill Card. Out of scope: ${safeText(outOfScope)}`,
      "            If the spec turns out to be impossible or contradictory, stop and comment on the issue instead.",
      "",
      "            TITLE: ${{ github.event.issue.title }}",
      "            ${{ github.event.issue.body }}",
    );
  } else {
    lines.push(
      "",
      "  accept:",
      "    needs: spec-check",
      "    if: needs.spec-check.outputs.passed == 'true'",
      "    runs-on: ubuntu-latest",
      "    permissions:",
      "      issues: write",
      "    steps:",
      "      - name: Mark the spec ready to carry out",
      "        env:",
      "          GH_TOKEN: ${{ github.token }}",
      "          N: ${{ github.event.issue.number }}",
      "        run: |",
      '          gh issue comment "$N" --body "This spec passed the Skill Card review. Carry out only what the approved issue asks, and stay inside the card limits."',
    );
  }

  return `${lines.join("\n")}\n`;
}
