import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  canFile,
  findGaps,
  passesThreshold,
  renderIssueBody,
  type JudgeScores,
  type SpecDraft,
} from "./spec-draft.ts";

function emptyDraft(): SpecDraft {
  return { inScope: [], outOfScope: [], acceptance: [] };
}

function completeDraft(overrides: Partial<SpecDraft> = {}): SpecDraft {
  return {
    repo: "JamesANZ/TeamCheatSheet",
    title: "Add a thing",
    goal: "  The thing exists.  ",
    inScope: ["First change", "  ", "Second change "],
    outOfScope: ["No UI", ""],
    acceptance: [" Test one passes", "Test two passes"],
    ...overrides,
  };
}

function scores(overrides: Partial<JudgeScores> = {}): JudgeScores {
  return {
    goal: 2,
    scope: 2,
    out_of_scope: 2,
    acceptance: 2,
    unambiguous: 2,
    ...overrides,
  };
}

describe("findGaps", () => {
  it("returns all six gaps in order with exact questions for an empty draft", () => {
    assert.deepEqual(findGaps(emptyDraft()), [
      { field: "repo", question: "Which repository should this change go to?" },
      { field: "title", question: "What is a short title for this change?" },
      {
        field: "goal",
        question: "What should be true when this is done, and why does it matter?",
      },
      { field: "inScope", question: "What exactly should change?" },
      { field: "outOfScope", question: "What must not be changed?" },
      {
        field: "acceptance",
        question: "How will we know it's done? Give one checkable outcome per line.",
      },
    ]);
  });

  it("flags a repo that is not owner/name", () => {
    const fields = findGaps(completeDraft({ repo: "not a repo" })).map((g) => g.field);
    assert.deepEqual(fields, ["repo"]);
  });

  it("flags whitespace-only strings", () => {
    const fields = findGaps(completeDraft({ title: "  ", goal: "\n" })).map((g) => g.field);
    assert.deepEqual(fields, ["title", "goal"]);
  });

  it("flags acceptance with only blank items", () => {
    const fields = findGaps(completeDraft({ acceptance: ["  ", ""] })).map((g) => g.field);
    assert.deepEqual(fields, ["acceptance"]);
  });

  it("returns no gaps for a complete draft", () => {
    assert.deepEqual(findGaps(completeDraft()), []);
  });
});

describe("passesThreshold", () => {
  it("passes all 2s", () => {
    assert.equal(passesThreshold(scores()), true);
  });

  it("passes exactly one 1", () => {
    assert.equal(passesThreshold(scores({ scope: 1 })), true);
  });

  it("fails two 1s", () => {
    assert.equal(passesThreshold(scores({ scope: 1, unambiguous: 1 })), false);
  });

  it("fails any 0", () => {
    for (const key of Object.keys(scores()) as (keyof JudgeScores)[]) {
      assert.equal(passesThreshold(scores({ [key]: 0 })), false, key);
    }
  });
});

describe("renderIssueBody", () => {
  it("renders a complete draft without notes exactly", () => {
    assert.equal(
      renderIssueBody(completeDraft()),
      "### Goal\n\nThe thing exists.\n\n" +
        "### In scope\n\n- First change\n- Second change\n\n" +
        "### Out of scope\n\n- No UI\n\n" +
        "### Acceptance criteria\n\n- [ ] Test one passes\n- [ ] Test two passes\n\n" +
        "### Notes / context\n\n_No response_\n",
    );
  });

  it("renders checkbox and bullet lines in input order", () => {
    const body = renderIssueBody(
      completeDraft({
        inScope: ["b", "a", "c"],
        outOfScope: ["z", "y"],
        acceptance: ["2", "1", "3"],
      }),
    );
    assert.ok(body.includes("### In scope\n\n- b\n- a\n- c\n\n"));
    assert.ok(body.includes("### Out of scope\n\n- z\n- y\n\n"));
    assert.ok(body.includes("### Acceptance criteria\n\n- [ ] 2\n- [ ] 1\n- [ ] 3\n\n"));
  });

  it("renders trimmed notes when present", () => {
    const body = renderIssueBody(completeDraft({ notes: "  Some context \n" }));
    assert.ok(body.endsWith("### Notes / context\n\nSome context\n"));
  });

  it("uses _No response_ for whitespace-only notes", () => {
    assert.ok(renderIssueBody(completeDraft({ notes: "  " })).endsWith("_No response_\n"));
  });
});

describe("canFile", () => {
  it("is false when there are gaps", () => {
    assert.equal(canFile(completeDraft({ title: "" }), scores()), false);
  });

  it("is false with null scores", () => {
    assert.equal(canFile(completeDraft(), null), false);
  });

  it("is false with two 1s", () => {
    assert.equal(canFile(completeDraft(), scores({ goal: 1, acceptance: 1 })), false);
  });

  it("is true for a complete draft with passing scores", () => {
    assert.equal(canFile(completeDraft(), scores()), true);
  });
});

describe("src/lib/intake imports", () => {
  it("only imports from src/lib/intake or Node built-ins", () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const builtins = new Set(builtinModules);
    const files = readdirSync(dir).filter((f) => /\.(ts|tsx|mjs|js)$/.test(f));
    assert.ok(files.length > 0);
    const specifier = /(?:import|export)[^'"]*?from\s*["']([^"']+)["']|import\s*\(?\s*["']([^"']+)["']/g;
    for (const file of files) {
      const source = readFileSync(join(dir, file), "utf8");
      for (const match of source.matchAll(specifier)) {
        const spec = match[1] ?? match[2];
        if (spec.startsWith("node:") || builtins.has(spec)) continue;
        assert.ok(spec.startsWith("."), `${file} imports ${spec}`);
        const target = resolve(dir, spec);
        assert.ok(
          target === dir || target.startsWith(dir + "/"),
          `${file} imports ${spec} outside src/lib/intake`,
        );
      }
    }
  });
});
