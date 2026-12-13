import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CapabilityCard, CardVersionSnapshot } from "@/lib/types";
import {
  snapshotFromCard,
  snapshotsEqual,
  versionChangeLines,
} from "./version-snapshot.ts";

function sampleCard(overrides: Partial<CapabilityCard> = {}): CapabilityCard {
  return {
    id: "card-1",
    slug: "a-plus-faq",
    title: "A+ FAQ",
    department: "Support",
    tagline: "Answers for the A+ team",
    summary: "How to answer the common A+ questions.",
    outOfScope: "Billing disputes",
    ownerId: "user-1",
    ownerName: "Ada",
    ownerEmail: "ada@example.com",
    ownerRole: "Owner",
    visibility: "private",
    status: "published",
    version: 2,
    concepts: [
      {
        id: "concept-1",
        name: "Onboarding",
        summary: "How a customer joins",
        details: "Collect the signed form first.",
        relatedConceptNames: ["Billing"],
        embedding: [0.12, 0.34, 0.56],
      },
    ],
    rules: [
      {
        id: "rule-1",
        title: "Cite the source",
        instruction: "Quote the attached FAQ when you answer.",
        conceptNames: ["Onboarding"],
      },
    ],
    exampleQuestions: [
      {
        id: "eq-1",
        question: "How does onboarding start?",
        whyItMatters: "New teammates ask this first.",
        investigationHint: "Read the FAQ.",
        conceptNames: ["Onboarding"],
      },
    ],
    toolConnectors: [],
    bookmarks: [],
    skills: [],
    systemPrompts: [],
    referenceDocs: [
      {
        id: "doc-1",
        title: "A+ FAQ",
        content: "Question one answer",
        docType: "faq",
        addedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    ...overrides,
  };
}

describe("card version snapshots", () => {
  it("includes reference doc content and omits concept embeddings", () => {
    const snapshot = snapshotFromCard(sampleCard());
    assert.equal(snapshot.referenceDocs?.[0]?.content, "Question one answer");
    assert.equal(snapshot.referenceDocs?.[0]?.docType, "faq");
    assert.equal(snapshot.attachmentsCount, 1);
    assert.equal(snapshot.concepts[0]?.name, "Onboarding");
    assert.equal(snapshot.concepts[0]?.embedding, undefined);
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        snapshot.concepts[0] || {},
        "embedding",
      ),
      false,
    );
  });

  it("names every attachment on the first saved version", () => {
    const lines = versionChangeLines(snapshotFromCard(sampleCard()), null);
    assert.ok(
      lines.some(
        (line) =>
          line.includes("A+ FAQ") &&
          line.includes("faq") &&
          line.includes("19 characters"),
      ),
    );
    assert.ok(lines.some((line) => line.startsWith("Title:")));
    assert.ok(lines.some((line) => line.startsWith("Summary:")));
    assert.ok(lines.some((line) => line.includes("Cite the source")));
    assert.ok(lines.some((line) => line.includes("Onboarding")));
  });

  it("says when the first version has no attachments", () => {
    const lines = versionChangeLines(
      snapshotFromCard(sampleCard({ referenceDocs: [] })),
      null,
    );
    assert.ok(lines.some((line) => line === "No attachments."));
  });

  it("detects an attachment add, remove, and content change without the document body", () => {
    const before = snapshotFromCard(sampleCard());
    const added = snapshotFromCard(
      sampleCard({
        referenceDocs: [
          ...sampleCard().referenceDocs,
          {
            id: "doc-2",
            title: "Refund policy",
            content: "Refunds need a manager.",
            docType: "policy",
            addedAt: "2026-02-01T00:00:00.000Z",
          },
        ],
      }),
    );
    const addLines = versionChangeLines(added, before);
    assert.ok(
      addLines.some(
        (line) =>
          /attachment added/i.test(line) && line.includes("Refund policy"),
      ),
    );
    assert.ok(
      !addLines.some((line) => line.includes("Refunds need a manager.")),
    );

    const removed = snapshotFromCard(sampleCard({ referenceDocs: [] }));
    const removeLines = versionChangeLines(removed, before);
    assert.ok(
      removeLines.some(
        (line) => /attachment removed/i.test(line) && line.includes("A+ FAQ"),
      ),
    );

    const updated = snapshotFromCard(
      sampleCard({
        referenceDocs: [
          {
            ...sampleCard().referenceDocs[0],
            content: "Changed answer that must stay out of the history line",
          },
        ],
      }),
    );
    const updateLines = versionChangeLines(updated, before);
    assert.ok(
      updateLines.some(
        (line) => /attachment updated/i.test(line) && line.includes("A+ FAQ"),
      ),
    );
    assert.ok(
      !updateLines.some((line) =>
        line.includes("Changed answer that must stay out of the history line"),
      ),
    );
  });

  it("treats snapshots as equal when only embeddings differ", () => {
    const left = snapshotFromCard(sampleCard());
    const right = snapshotFromCard(sampleCard());
    right.concepts = right.concepts.map((concept) => ({
      ...concept,
      embedding: [9, 8, 7],
    }));
    assert.equal(snapshotsEqual(left, right), true);

    const renamed = snapshotFromCard(sampleCard({ title: "A+ FAQ revised" }));
    assert.equal(snapshotsEqual(left, renamed), false);
  });

  it("records an MCP server without writing secret values into the history line", () => {
    const secret = "super-secret-value";
    const withServer = snapshotFromCard(
      sampleCard({
        mcpServers: [
          {
            id: "mcp-evm0001",
            name: "EVM",
            transport: "http",
            url: "https://mcp.example.com/mcp",
            env: [
              {
                id: "env-key0001",
                key: "API_KEY",
                value: secret,
                secret: true,
                inject: "header",
              },
            ],
            enabled: true,
          },
        ],
      }),
    );
    const lines = versionChangeLines(withServer, snapshotFromCard(sampleCard()));
    assert.ok(lines.some((line) => /MCP server added/i.test(line) && line.includes("EVM")));
    assert.ok(!lines.some((line) => line.includes(secret)));

    const legacy = snapshotFromCard(sampleCard());
    delete legacy.mcpServers;
    assert.equal(snapshotsEqual(snapshotFromCard(sampleCard()), legacy), true);
    assert.equal(snapshotsEqual(withServer, legacy), false);
  });

  it("does not read a missing attachment list as zero attachments", () => {
    const current = snapshotFromCard(sampleCard());
    const legacy: CardVersionSnapshot = { ...current };
    delete legacy.referenceDocs;
    delete legacy.attachmentsCount;

    const lines = versionChangeLines(current, legacy);
    assert.ok(!lines.some((line) => /attachment added/i.test(line)));

    const first = versionChangeLines(legacy, null);
    assert.ok(first.some((line) => /not saved with this version/i.test(line)));
    assert.equal(snapshotsEqual(current, legacy), true);
  });
});
