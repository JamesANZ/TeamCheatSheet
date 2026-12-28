import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { readSkillCardContext } from "./skill-card-context.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

type SpecCheck = {
  SKILL_CARD_CONTEXT_PATH: string;
  RUBRIC_KEYS: string[];
  loadSkillCardContext: (path?: string) => string;
  buildRubric: (context: string) => string;
  passes: (scores: Record<string, number>) => boolean;
};
const specCheck = (await import(
  resolve(root, ".github/scripts/spec-check.mjs")
)) as SpecCheck;

const CI_STEPS = ["npm ci", "npm run test:unit", "npm run typecheck", "npm run lint"];
const PURPOSE =
  "TeamCheatSheet shares the tools and plain-English context coworkers need to work with each team and get more out of AI.";

describe(".github/skill-card-context.md", () => {
  const ctx = readSkillCardContext(read(".github/skill-card-context.md"));

  it("has the purpose", () => {
    assert.equal(ctx.purpose, PURPOSE);
  });

  it("lists where to look", () => {
    assert.deepEqual(ctx.lookHere, [
      "README.md",
      "AGENTS.md",
      ".github/ISSUE_TEMPLATE/spec.yml",
      ".github/workflows/spec-to-pr.yml",
      ".github/scripts/spec-check.mjs",
      ".github/workflows/ci.yml",
      ".github/workflows/pr-jury.yml",
      ".github/scripts/pr-jury.mjs",
      "src/lib/types.ts",
    ]);
  });

  it("lists what to ignore", () => {
    assert.deepEqual(ctx.ignore, [
      "closed pull request #15",
      "branch `cursor/skill-card-workflow-export-f16e`",
      "issue #13",
      "pull request #12",
    ]);
  });

  it("lists the four CI steps", () => {
    assert.deepEqual(ctx.ciSteps, CI_STEPS);
  });
});

describe("readSkillCardContext", () => {
  it("returns empty values for empty input", () => {
    assert.deepEqual(readSkillCardContext(""), {
      purpose: "",
      lookHere: [],
      ignore: [],
      ciSteps: [],
    });
  });

  it("returns empty values for missing or empty headings", () => {
    const ctx = readSkillCardContext("## Purpose\n\n## CI steps\n- `npm ci`\n");
    assert.equal(ctx.purpose, "");
    assert.deepEqual(ctx.lookHere, []);
    assert.deepEqual(ctx.ignore, []);
    assert.deepEqual(ctx.ciSteps, ["npm ci"]);
  });

  it("joins a multi-line purpose and ignores prose in list sections", () => {
    const ctx = readSkillCardContext(
      "## Purpose\nLine one\nline two.\n\n## Where to look\nIntro text.\n* `a.ts`\n- b.ts\n",
    );
    assert.equal(ctx.purpose, "Line one line two.");
    assert.deepEqual(ctx.lookHere, ["a.ts", "b.ts"]);
  });
});

describe("spec-check.mjs", () => {
  it("reads .github/skill-card-context.md", () => {
    assert.equal(specCheck.SKILL_CARD_CONTEXT_PATH, resolve(root, ".github/skill-card-context.md"));
    assert.equal(specCheck.loadSkillCardContext(), read(".github/skill-card-context.md").trim());
  });

  it("includes the Skill Card context in the judge prompt", () => {
    const prompt = specCheck.buildRubric(specCheck.loadSkillCardContext());
    assert.ok(prompt.includes(PURPOSE));
    assert.ok(prompt.includes("cursor/skill-card-workflow-export-f16e"));
    assert.ok(prompt.includes("src/lib/types.ts"));
    for (const step of CI_STEPS) assert.ok(prompt.includes(step));
  });

  it("scores org_fit and card_checks alongside the original items", () => {
    assert.deepEqual(specCheck.RUBRIC_KEYS, [
      "goal",
      "scope",
      "out_of_scope",
      "acceptance",
      "unambiguous",
      "org_fit",
      "card_checks",
    ]);
    const prompt = specCheck.buildRubric("");
    assert.match(prompt, /org_fit: .*purpose/);
    assert.match(prompt, /card_checks: .*unambiguous and to the point/);
    assert.match(prompt, /"org_fit":0,"card_checks":0/);
  });

  it("passes only when no score is 0 and at most one score is 1", () => {
    const all = (n: number) => Object.fromEntries(specCheck.RUBRIC_KEYS.map((k) => [k, n]));
    assert.equal(specCheck.passes(all(2)), true);
    assert.equal(specCheck.passes({ ...all(2), org_fit: 1 }), true);
    assert.equal(specCheck.passes({ ...all(2), org_fit: 1, card_checks: 1 }), false);
    assert.equal(specCheck.passes({ ...all(2), card_checks: 0 }), false);
    assert.equal(specCheck.passes({ ...all(2), goal: 0 }), false);
    const missing = all(2);
    delete missing.card_checks;
    assert.equal(specCheck.passes(missing), false);
  });
});

describe("agent-first workflows", () => {
  it("spec-to-pr runs the spec check, then hands a passing issue to Claude", () => {
    const yml = read(".github/workflows/spec-to-pr.yml");
    assert.match(yml, /run: node \.github\/scripts\/spec-check\.mjs/);
    assert.match(yml, /needs: spec-check/);
    assert.match(yml, /if: needs\.spec-check\.outputs\.passed == 'true'/);
    assert.match(yml, /anthropics\/claude-code-action/);
    assert.match(yml, /gh pr create/);
    assert.match(yml, /"Closes #\$\{\{ github\.event\.issue\.number \}\}"/);
  });

  it("pr-jury grades the PR against the linked spec's acceptance criteria", () => {
    const yml = read(".github/workflows/pr-jury.yml");
    assert.match(yml, /gh issue view "\$ISSUE" --json body -q \.body > spec\.md/);
    assert.match(yml, /run: node \.github\/scripts\/pr-jury\.mjs/);
    assert.match(yml, /gh pr comment/);
    const jury = read(".github/scripts/pr-jury.mjs");
    assert.ok(jury.includes(String.raw`\[[ xX]\]`));
  });

  it("ci runs the four CI steps in order", () => {
    const runs = [...read(".github/workflows/ci.yml").matchAll(/^\s*- run: (.+)$/gm)].map((m) =>
      m[1].trim(),
    );
    assert.deepEqual(runs, CI_STEPS);
  });

  it("README describes the agent-first loop", () => {
    const readme = read("README.md");
    const section = readme.slice(readme.indexOf("## Agent-first execution"));
    assert.ok(readme.includes("## Agent-first execution"));
    for (const word of ["spec", "spec check", "Claude", "CI", "jury"]) {
      assert.ok(section.toLowerCase().includes(word.toLowerCase()), word);
    }
  });
});
