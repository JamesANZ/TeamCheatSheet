import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  CapabilityCard,
  CardMcpServer,
  CardSkill,
  CardToolConnector,
} from "@/lib/types";
import { cardToMarkdown } from "./export-markdown.ts";

function sampleCard(overrides: Partial<CapabilityCard> = {}): CapabilityCard {
  return {
    id: "card-1",
    slug: "a-plus-faq",
    title: "A+ FAQ",
    department: "Support",
    tagline: "",
    summary: "",
    outOfScope: "",
    ownerId: "user-1",
    ownerName: "Ada",
    ownerEmail: "ada@example.com",
    ownerRole: "Owner",
    visibility: "private",
    version: 2,
    concepts: [],
    rules: [],
    exampleQuestions: [],
    toolConnectors: [],
    referenceDocs: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    ...overrides,
  };
}

function skill(overrides: Partial<CardSkill> = {}): CardSkill {
  return {
    id: "skill-1",
    name: "Triage",
    description: "Sort incoming questions.",
    instructions: "Read the question.\nTag it.",
    sourceTool: "claude",
    ...overrides,
  } as CardSkill;
}

function connector(overrides: Partial<CardToolConnector> = {}): CardToolConnector {
  return {
    id: "tc-1",
    toolKey: "github",
    name: "GitHub",
    requirement: "required",
    resources: ["org/repo-a"],
    whyNeeded: "Source of truth",
    ...overrides,
  } as CardToolConnector;
}

function server(overrides: Partial<CardMcpServer> = {}): CardMcpServer {
  return {
    id: "mcp-1",
    name: "Docs",
    transport: "http",
    url: "https://user:pass@docs.dev/mcp?token=abc",
    env: [
      { id: "env-1", key: "API_KEY", value: "v", secret: true, inject: "header" },
    ],
    headers: [{ id: "h-1", name: "X-Team", value: "hv", secret: false }],
    enabled: true,
    ...overrides,
  };
}

function workedExampleCard(): CapabilityCard {
  return sampleCard({
    tagline: "Answers for the A+ team",
    summary: "How to answer common questions.",
    outOfScope: "",
    skills: [skill()],
    toolConnectors: [connector()],
    mcpServers: [server()],
    rules: [
      {
        id: "rule-1",
        title: "No advice",
        instruction: "Never give legal advice.",
        authoritySource: "Policy 4",
        conceptNames: [],
      },
    ],
  });
}

const WORKED_EXAMPLE = `# A+ FAQ

_Answers for the A+ team_

How to answer common questions.

## Skills

### Triage

Sort incoming questions.

Read the question.
Tag it.

## Tool connectors

- **GitHub** (required): Source of truth
  - org/repo-a

## MCP servers

- **Docs** (http)
  - URL: https://docs.dev/mcp
  - Env: API_KEY
  - Headers: X-Team

## Rules

- **No advice**: Never give legal advice. (source: Policy 4)
`;

function mcpOutput(overrides: Partial<CardMcpServer>): string {
  return cardToMarkdown(sampleCard({ mcpServers: [server(overrides)] }));
}

describe("cardToMarkdown", () => {
  it("renders the worked example exactly", () => {
    assert.equal(cardToMarkdown(workedExampleCard()), WORKED_EXAMPLE);
  });

  it("renders a title-only card as just the heading", () => {
    const card = sampleCard({
      skills: undefined,
      mcpServers: undefined,
      bookmarks: undefined,
    });
    assert.equal(cardToMarkdown(card), "# A+ FAQ\n");
  });

  it("outputs only Skills and Rules, in that order, for a skills-and-rules card", () => {
    const output = cardToMarkdown(
      sampleCard({
        skills: [skill()],
        rules: [
          { id: "r", title: "Be brief", instruction: "", conceptNames: [] },
        ],
      }),
    );
    const headings = output
      .split("\n")
      .filter((line) => line.startsWith("## "));
    assert.deepEqual(headings, ["## Skills", "## Rules"]);
    assert.match(output, /- \*\*Be brief\*\*\n$/);
  });

  it("treats empty arrays and undefined fields identically", () => {
    const withEmpty = sampleCard({ skills: [], mcpServers: [], bookmarks: [] });
    const withUndefined = sampleCard({
      skills: undefined,
      mcpServers: undefined,
      bookmarks: undefined,
      concepts: undefined as unknown as [],
      rules: undefined as unknown as [],
      exampleQuestions: undefined as unknown as [],
      toolConnectors: undefined as unknown as [],
    });
    assert.equal(cardToMarkdown(withEmpty), cardToMarkdown(withUndefined));
  });

  it("never outputs secrets but keeps env keys and header names", () => {
    const secret = "SENTINEL_SECRET_123";
    const output = mcpOutput({
      url: `https://admin:${secret}@docs.dev/mcp?token=${secret}#${secret}`,
      env: [
        { id: "e", key: "API_KEY", value: secret, secret: true, inject: "query" },
      ],
      headers: [{ id: "h", name: "Authorization", value: secret, secret: true }],
    });
    assert.ok(!output.includes(secret));
    assert.ok(output.includes("API_KEY"));
    assert.ok(output.includes("Authorization"));
    assert.ok(output.includes("  - URL: https://docs.dev/mcp\n"));
  });

  it("flattens newlines in single-line fields", () => {
    const output = cardToMarkdown(sampleCard({ summary: "line one\n\nline two  " }));
    assert.equal(output, "# A+ FAQ\n\nline one line two\n");
  });

  it("renders a stdio command with no args without a trailing space", () => {
    const output = mcpOutput({
      transport: "stdio",
      url: undefined,
      command: "npx",
      args: [],
      env: [],
      headers: [],
    });
    assert.ok(output.includes("\n  - Command: npx\n"));
    assert.ok(!output.includes("URL:"));
  });

  it("joins stdio command parts and skips empty ones", () => {
    const output = mcpOutput({
      transport: "stdio",
      command: "npx",
      args: ["-y", " ", "@scope/server"],
    });
    assert.ok(output.includes("  - Command: npx -y @scope/server\n"));
    assert.ok(!output.includes("URL:"));
  });

  it("is deterministic, has no trailing whitespace and ends with one newline", () => {
    const card = sampleCard({
      ...workedExampleCard(),
      skills: [skill({ instructions: "  a   \n\n\n\n  b  \t\n" })],
      concepts: [
        {
          id: "c",
          name: "Onboarding ",
          summary: "How a customer joins  ",
          details: "SECRET_DETAILS",
          relatedConceptNames: [],
        },
      ],
      bookmarks: [
        { id: "b", label: "Docs", target: "https://x.dev ", note: " main  " },
      ],
      exampleQuestions: [
        {
          id: "q",
          question: "How?  ",
          whyItMatters: "",
          investigationHint: "",
          conceptNames: [],
        },
      ],
    });
    const first = cardToMarkdown(card);
    assert.equal(first, cardToMarkdown(card));
    for (const line of first.split("\n")) {
      assert.doesNotMatch(line, /\s$/);
    }
    assert.ok(first.endsWith("\n"));
    assert.ok(!first.endsWith("\n\n"));
    assert.ok(first.includes("a\n\n  b\n"));
    assert.ok(!first.includes("SECRET_DETAILS"));
    assert.ok(first.includes("## Concepts\n\n- **Onboarding**: How a customer joins\n"));
    assert.ok(first.includes("## Bookmarks\n\n- **Docs**: https://x.dev (main)\n"));
    assert.ok(first.endsWith("## Example questions\n\n- How?\n"));
  });

  it("renders an empty title as Untitled card", () => {
    assert.equal(cardToMarkdown(sampleCard({ title: " \n " })), "# Untitled card\n");
  });

  it("skips items whose key field is empty", () => {
    const output = cardToMarkdown(
      sampleCard({
        skills: [skill({ name: " " })],
        toolConnectors: [connector({ name: "" })],
        mcpServers: [server({ name: "\n" })],
        rules: [{ id: "r", title: "", instruction: "x", conceptNames: [] }],
        concepts: [
          { id: "c", name: "", summary: "x", details: "", relatedConceptNames: [] },
        ],
        bookmarks: [{ id: "b", label: " ", target: "t", note: "" }],
        exampleQuestions: [
          {
            id: "q",
            question: "  ",
            whyItMatters: "",
            investigationHint: "",
            conceptNames: [],
          },
        ],
      }),
    );
    assert.equal(output, "# A+ FAQ\n");
  });

  it("renders a bookmark with an empty target", () => {
    const output = cardToMarkdown(
      sampleCard({
        bookmarks: [
          { id: "b1", label: "One", target: "", note: "" },
          { id: "b2", label: "Two", target: " ", note: "hint" },
        ],
      }),
    );
    assert.ok(output.endsWith("## Bookmarks\n\n- **One**\n- **Two** (hint)\n"));
  });

  it("drops empty env keys before joining", () => {
    const output = mcpOutput({
      env: ["A", " ", "B"].map((key, i) => ({
        id: `e${i}`,
        key,
        value: "",
        secret: false,
        inject: "placeholder" as const,
      })),
      headers: [],
    });
    assert.ok(output.includes("  - Env: A, B\n"));
    assert.ok(!output.includes("Headers:"));
  });

  it("strips userinfo without a password", () => {
    assert.ok(mcpOutput({ url: "https://user@host/p" }).includes("  - URL: https://host/p\n"));
  });

  it("leaves an @ after the host path alone", () => {
    assert.ok(mcpOutput({ url: "https://host/a@b" }).includes("  - URL: https://host/a@b\n"));
  });

  it("skips the URL line when nothing remains after cleaning", () => {
    assert.ok(!mcpOutput({ url: "?token=x" }).includes("URL:"));
  });

  it("emits only the name line for an unknown transport", () => {
    const output = mcpOutput({ transport: "sse" as CardMcpServer["transport"] });
    assert.ok(output.endsWith("## MCP servers\n\n- **Docs** (sse)\n"));
  });

  it("normalizes CRLF in instructions into separate lines", () => {
    const output = cardToMarkdown(
      sampleCard({ skills: [skill({ description: "", instructions: "a\r\nb" })] }),
    );
    assert.ok(output.endsWith("### Triage\n\na\nb\n"));
  });
});
