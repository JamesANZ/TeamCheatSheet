import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cardReviewRubric,
  cardToSpecReviewWorkflow,
  cardWorkflowFilename,
  type WorkflowCardSource,
} from "./export-workflow.ts";

function marketingCard(
  overrides: Partial<WorkflowCardSource> = {},
): WorkflowCardSource {
  return {
    title: "Approved customer claims",
    department: "Marketing",
    tagline: "Keep customer copy on approved claims.",
    summary:
      "Use current positioning. Last year's site copy is outdated and must be ignored.",
    outOfScope: "Do not invent customer results or retired claims.",
    ownerName: "Marketing lead",
    toolConnectors: [
      {
        name: "Notion",
        toolKey: "notion",
        requirement: "required",
        resources: ["Brand & Messaging Hub"],
        whyNeeded: "Current positioning lives here.",
      },
      {
        name: "Google Drive",
        toolKey: "google_drive",
        requirement: "required",
        resources: ["Launch Playbooks"],
        whyNeeded: "Latest launch assets.",
      },
    ],
    bookmarks: [
      {
        label: "Current positioning",
        target: "https://notion.so/brand-messaging",
        note: "Approved claims list",
      },
      {
        label: "Last year's site copy",
        target: "https://example.com/old-site",
        note: "Ignore this outdated copy",
      },
    ],
    rules: [
      {
        title: "Claims compliance",
        instruction:
          "Only use claims on the approved list. Retired claims stay retired.",
        authoritySource: "Brand & Messaging Hub",
      },
    ],
    exampleQuestions: [
      {
        question:
          "Can we say we cut onboarding time in half in this customer email?",
        investigationHint: "Brand & Messaging Hub",
      },
    ],
    ...overrides,
  };
}

function engineeringCard(): WorkflowCardSource {
  return {
    title: "Platform Architecture & Security",
    department: "Engineering",
    tagline: "How platform architecture and deploy security work.",
    summary:
      "Tenant isolation lives in services/tenancy/. Deploy approvals and rollout gates live in infra/releases/.",
    outOfScope: "Do not use org/legacy-v1.",
    ownerName: "Staff Engineer",
    toolConnectors: [
      {
        name: "GitHub",
        toolKey: "github",
        requirement: "required",
        resources: ["org/core-platform"],
        whyNeeded: "Source of truth for platform code.",
      },
    ],
    bookmarks: [
      {
        label: "Architecture doc",
        target: "docs/architecture.md",
        note: "Current architecture",
      },
      {
        label: "legacy-v1",
        target: "org/legacy-v1",
        note: "Ignore this repo",
      },
    ],
    rules: [
      {
        title: "Tenant isolation",
        instruction:
          "Each customer gets its own isolated environment. Do not collapse customers into one shared environment.",
      },
      {
        title: "Deploy approvals",
        instruction:
          "Production upgrades need 2-of-3 code-owner approvals, CI verification, and staged rollout gates.",
      },
    ],
  };
}

describe("cardWorkflowFilename", () => {
  it("turns a card title into a workflow filename", () => {
    assert.equal(
      cardWorkflowFilename("Approved customer claims"),
      "approved-customer-claims-spec-review.yml",
    );
  });
});

describe("cardToSpecReviewWorkflow", () => {
  it("asks the same review questions for a marketing card", () => {
    const yaml = cardToSpecReviewWorkflow(marketingCard());
    assert.match(yaml, /UNAMBIGUOUS/);
    assert.match(yaml, /TO THE POINT/);
    assert.match(yaml, /NOTHING UNCLEAR/);
    assert.match(yaml, /SOUNDS RIGHT FOR THIS ORG/);
    assert.match(yaml, /Claims compliance/);
    assert.match(yaml, /Brand & Messaging Hub/);
    assert.match(yaml, /Last year's site copy/);
    assert.match(yaml, /cut onboarding time in half/);
    assert.doesNotMatch(yaml, /tenant isolation/i);
    assert.doesNotMatch(yaml, /npm ci/);
    assert.match(yaml, /accept:/);
  });

  it("derives engineering checks from that card's own context", () => {
    const yaml = cardToSpecReviewWorkflow(engineeringCard());
    assert.match(yaml, /org\/core-platform/);
    assert.match(yaml, /docs\/architecture.md/);
    assert.match(yaml, /legacy-v1/);
    assert.match(yaml, /Tenant isolation/);
    assert.match(yaml, /2-of-3 code-owner approvals/);
    assert.match(yaml, /build:/);
    assert.match(yaml, /claude-code-action/);
  });

  it("omits MCP secret values and URL tokens", () => {
    const yaml = cardToSpecReviewWorkflow(
      marketingCard({
        mcpServers: [
          {
            name: "Claims API",
            transport: "http",
            url: "https://user:secret@claims.dev/mcp?token=SENTINEL_SECRET_123",
            env: [{ key: "API_KEY" }],
            headers: [{ name: "X-Team" }],
          },
        ],
      }),
    );
    assert.match(yaml, /Claims API/);
    assert.match(yaml, /https:\/\/claims.dev\/mcp/);
    assert.match(yaml, /API_KEY/);
    assert.doesNotMatch(yaml, /SENTINEL_SECRET_123/);
    assert.doesNotMatch(yaml, /user:secret/);
  });

  it("still writes the generic review questions when the card is thin", () => {
    const rubric = cardReviewRubric({ title: "  " });
    assert.match(rubric, /Untitled card/);
    assert.match(rubric, /UNAMBIGUOUS/);
    assert.match(rubric, /No connected sources are listed yet/);
  });

  it("escapes GitHub expressions that appear in card text", () => {
    const yaml = cardToSpecReviewWorkflow(
      marketingCard({
        summary: "Never paste ${{ secrets.TOKEN }} into a spec.",
      }),
    );
    assert.match(yaml, /\$ \{\{ secrets.TOKEN \}\}/);
    assert.doesNotMatch(yaml, /Never paste \$\{\{ secrets\.TOKEN \}\}/);
  });
});
