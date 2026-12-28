import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Paths are relative to the repo root, where `npm test` runs.
const studioPage = readFileSync("src/app/cards/new/page.tsx", "utf8");
const attachments = readFileSync(
  "src/components/connectors/document-attachments.tsx",
  "utf8",
);
const selfTest = readFileSync("src/components/cards/self-test-panel.tsx", "utf8");

function classNameBefore(source, marker) {
  const index = source.indexOf(marker);
  assert.notEqual(index, -1, `marker not found: ${marker}`);
  const openTag = source.lastIndexOf("<", index);
  const classStart = source.indexOf("className=", openTag);
  assert.ok(classStart !== -1 && classStart < index, `no className before ${marker}`);
  return source.slice(classStart, index);
}

test("/cards/new studio columns can shrink with min-w-0", () => {
  const columns = [...studioPage.matchAll(/className=\{?["`][^"`]*lg:col-span-(\d+)[^"`]*/g)];
  const spans = columns.map((match) => match[1]).sort();
  assert.deepEqual(spans, ["5", "7"], "expected the two studio columns");
  for (const match of columns) {
    assert.match(match[0], /\bmin-w-0\b/, `studio column lg:col-span-${match[1]} lacks min-w-0`);
  }
});

test("empty Skill Card Preview copy does not say 'on the left'", () => {
  const start = studioPage.indexOf("Skill Card Preview\n");
  assert.notEqual(start, -1);
  const emptyState = studioPage.slice(start, studioPage.indexOf(") : (", start));
  assert.match(emptyState, /Build Skill Card/);
  assert.doesNotMatch(emptyState, /on the left/i);
  assert.doesNotMatch(studioPage, /interview on the left/i);
});

test("document attach helper text is not in a non-wrapping flex row", () => {
  const className = classNameBefore(attachments, "up to 12MB each");
  const textIndex = attachments.indexOf("up to 12MB each");
  const container = attachments.slice(attachments.lastIndexOf("<p", textIndex), textIndex);
  const pClass = container.match(/className="([^"]*)"/)?.[1] ?? "";
  const textWrapper = className.match(/className="([^"]*)"/)?.[1] ?? "";
  const isFlex = /(^|\s)(inline-)?flex(\s|$)/.test(pClass);
  if (isFlex) {
    // A flex row must either wrap or put the text in a shrinkable child.
    const wraps = /\bflex-wrap\b|\bflex-col\b/.test(pClass);
    const shrinkableChild = textWrapper !== pClass && /\bmin-w-0\b/.test(textWrapper);
    assert.ok(wraps || shrinkableChild, "helper text sits in a flex row that cannot wrap");
  }
  assert.doesNotMatch(pClass, /whitespace-nowrap|truncate/);
  assert.doesNotMatch(textWrapper, /whitespace-nowrap|truncate/);
});

test("self-test add-question field does not use min-w-[16rem]", () => {
  assert.ok(selfTest.includes("Add a question"));
  assert.doesNotMatch(selfTest, /min-w-\[16rem\]/);
});
