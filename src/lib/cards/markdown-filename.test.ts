import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cardMarkdownFilename } from "./markdown-filename.ts";

describe("cardMarkdownFilename", () => {
  it("replaces symbols and spaces with a single dash", () => {
    assert.equal(cardMarkdownFilename("A+ FAQ"), "a-faq.md");
  });

  it("collapses runs and trims leading and trailing dashes", () => {
    assert.equal(cardMarkdownFilename("  Hello,   World!  "), "hello-world.md");
  });

  it("treats non-ASCII letters as separators", () => {
    assert.equal(cardMarkdownFilename("Café Menu"), "caf-menu.md");
  });

  it("falls back to untitled-card when nothing is left", () => {
    assert.equal(cardMarkdownFilename(""), "untitled-card.md");
    assert.equal(cardMarkdownFilename("!!!"), "untitled-card.md");
  });

  it("cuts long titles to 60 characters", () => {
    assert.equal(cardMarkdownFilename("a".repeat(100)), `${"a".repeat(60)}.md`);
  });

  it("removes a trailing dash left by the 60-character cut", () => {
    const title = `${"a".repeat(59)} bcd`;
    assert.equal(cardMarkdownFilename(title), `${"a".repeat(59)}.md`);
  });
});
