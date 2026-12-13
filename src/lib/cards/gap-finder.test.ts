/**
 * @title Gap finder and living-card updates
 * @notice Covers the rubric, a Drive contradiction, and a GitHub file change.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CapabilityCard } from "@/lib/types";
import { getJudgeSelection, getPrimaryChatProvider } from "@/lib/ai/models";
import {
  applyCardTextPatch,
  cardSource,
  emptyGapState,
  findConflicts,
  gapJudgePrompt,
  gapJudgeSchema,
  isAutoApplicable,
  qualityStatusLabel,
  reviewSources,
  updatesFromSourceChange,
  verifyGitHubSignature,
  type SourceDocument,
} from "@/lib/cards/gap-finder";
import {
  linkedDriveFiles,
  linkedGitHubRepos,
  readDriveSnapshot,
  readGitHubRepoSnapshot,
} from "@/lib/cards/gap-sources";
import crypto from "node:crypto";

function card(overrides: Partial<CapabilityCard> = {}): CapabilityCard {
  return {
    id: "card-billing",
    slug: "billing",
    title: "Billing desk",
    department: "Finance",
    tagline: "How billing works",
    summary:
      "The billing service lives at src/legacy/billing.ts. The SLA is strict.",
    outOfScope: "Unreleased pricing.",
    ownerId: "user-ada",
    ownerName: "Ada",
    ownerEmail: "ada@example.com",
    ownerRole: "Finance owner",
    visibility: "private",
    status: "published",
    version: 1,
    concepts: [
      {
        id: "concept-1",
        name: "Billing service",
        summary: "The service that records charges.",
        details: "It is the system of record for invoices.",
        relatedConceptNames: [],
      },
    ],
    rules: [],
    exampleQuestions: [],
    toolConnectors: [
      {
        id: "conn-1",
        toolKey: "google_drive",
        name: "Ledger",
        requirement: "required",
        resources: [],
        whyNeeded: "The ledger folder.",
        accessContactEmail: "ada@example.com",
      },
    ],
    bookmarks: [
      {
        id: "bm-1",
        label: "Finance policy",
        target: "https://drive.google.com/file/d/policyFile1234567890ab/view",
        note: "",
      },
      {
        id: "bm-2",
        label: "Billing repo",
        target: "https://github.com/acme/billing",
        note: "",
      },
    ],
    referenceDocs: [
      {
        id: "doc-1",
        title: "Desk notes",
        content: "Owners check the policy before changing a limit.",
        docType: "notes",
        addedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function drive(id: string, label: string, text: string): SourceDocument {
  return {
    id: `google_drive:${id}`,
    kind: "google_drive",
    key: id,
    label,
    url: `https://drive.google.com/file/d/${id}/view`,
    text,
    restricted: true,
    readable: true,
  };
}

describe("gap review rubric", () => {
  it("asks about location, definitions, and a fallback without judging the facts", () => {
    const sample = card();
    const sources = [
      cardSource(sample),
      drive("policy", "Finance policy", "Spend limit: $500"),
      drive("draft", "Finance draft", "Spend limit: $50"),
    ];
    const reviewed = reviewSources({ card: sample, sources });
    const open = reviewed.questions.filter((item) => item.status === "open");
    assert.ok(open.some((item) => item.rubric === "location" && item.question.includes("Ledger")));
    assert.ok(open.some((item) => item.rubric === "definition" && item.question.includes("SLA")));
    assert.ok(open.some((item) => item.rubric === "owner" && item.question.includes("unavailable")));
    for (const item of open) {
      assert.match(item.question, /\?/);
      assert.doesNotMatch(item.question, /is wrong|is correct|the truth/i);
    }

    const conflicts = findConflicts(sources);
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].topic, "Spend limit");
    assert.match(conflicts[0].question, /Which should the card use/);
    assert.equal(conflicts[0].sides.length, 2);
    assert.ok(conflicts[0].sides.every((side) => side.url));
    assert.ok(conflicts[0].sides.some((side) => side.claim.includes("$500")));
    assert.ok(conflicts[0].sides.some((side) => side.claim.includes("$50")));
  });

  it("does not reopen a question the creator dismissed", () => {
    const sample = card();
    const sources = [cardSource(sample)];
    const first = reviewSources({ card: sample, sources });
    const target = first.questions[0];
    const previous = emptyGapState(sample.id);
    previous.questions = [{ ...target, status: "dismissed" }];
    const second = reviewSources({ card: sample, sources, previous });
    assert.equal(
      second.questions.some(
        (item) => item.fingerprint === target.fingerprint && item.status === "open",
      ),
      false,
    );
  });

  it("uses a judge schema and a prompt that refuses verdicts", () => {
    const parsed = gapJudgeSchema.parse({
      questions: [
        {
          rubric: "location",
          question: "Where does the ledger live?",
          suggestion: "https://drive.example/ledger",
          target: "bookmark",
          sourceIds: ["card"],
        },
      ],
      conflicts: [],
      updates: [],
    });
    assert.equal(parsed.questions[0].rubric, "location");
    const prompt = gapJudgePrompt({
      cardTitle: "Billing desk",
      sources: [cardSource(card())],
    });
    assert.match(prompt, /never decide whether a fact is true/i);
    assert.match(prompt, /fallback contact/i);
    assert.match(prompt, /where it lives/i);
  });

  it("shows teammates a count and not the source text", () => {
    assert.equal(
      qualityStatusLabel({
        openQuestions: 3,
        openConflicts: 1,
        pendingUpdates: 2,
        reviewedAt: "2026-12-01T00:00:00.000Z",
      }),
      "3 open questions · 1 conflict",
    );
    assert.equal(
      qualityStatusLabel({
        openQuestions: 0,
        openConflicts: 0,
        pendingUpdates: 1,
        reviewedAt: "2026-12-01T00:00:00.000Z",
      }),
      "No open questions",
    );
    assert.equal(qualityStatusLabel(undefined), null);
  });

  it("picks a judge provider that is not the one answering questions", () => {
    const previous = {
      google: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
      anthropic: process.env.ANTHROPIC_API_KEY,
    };
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-google";
    process.env.ANTHROPIC_API_KEY = "test-anthropic";
    try {
      assert.equal(getPrimaryChatProvider(), "google");
      const judge = getJudgeSelection();
      assert.ok(judge);
      assert.equal(judge?.provider, "anthropic");
      assert.notEqual(judge?.provider, getPrimaryChatProvider());
    } finally {
      if (previous.google === undefined) delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      else process.env.GOOGLE_GENERATIVE_AI_API_KEY = previous.google;
      if (previous.anthropic === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous.anthropic;
    }
  });
});

describe("linked Drive and GitHub changes", () => {
  it("reads a changed Drive file and a changed GitHub repo into a suggestion", async () => {
    const sample = card();
    assert.deepEqual(linkedGitHubRepos(sample), ["acme/billing"]);
    assert.equal(linkedDriveFiles(sample)[0]?.id, "policyFile1234567890ab");

    const driveFetch = (text: string) =>
      (async (url: string | URL | Request) => {
        const href = String(url);
        if (href.includes("fields=")) {
          return Response.json({
            id: "policyFile1234567890ab",
            name: "Finance policy",
            mimeType: "text/plain",
            webViewLink: "https://drive.google.com/file/d/policyFile1234567890ab/view",
            modifiedTime: "2026-12-01T00:00:00.000Z",
          });
        }
        if (href.includes("alt=media")) return new Response(text);
        return new Response("missing", { status: 404 });
      }) as typeof fetch;

    const firstDrive = await readDriveSnapshot({
      fileId: "policyFile1234567890ab",
      token: "creator-token",
      fetchImpl: driveFetch("Spend limit: $500"),
    });
    const editedDrive = await readDriveSnapshot({
      fileId: "policyFile1234567890ab",
      token: "creator-token",
      fetchImpl: driveFetch("Spend limit: $50"),
    });
    assert.equal(firstDrive[0]?.readable, true);
    assert.match(editedDrive[0]?.text || "", /\$50/);
    assert.equal(editedDrive[0]?.restricted, true);

    const githubFetch = (readme: string) =>
      (async (url: string | URL | Request) => {
        const href = String(url);
        if (href.endsWith("/repos/acme/billing")) {
          return Response.json({
            private: false,
            html_url: "https://github.com/acme/billing",
            pushed_at: "2026-12-13T00:00:00.000Z",
            description: "Billing service",
          });
        }
        if (href.endsWith("/contents")) {
          return Response.json([{ name: "README.md", type: "file" }]);
        }
        if (href.endsWith("/README.md")) {
          return Response.json({
            content: Buffer.from(readme).toString("base64"),
            encoding: "base64",
          });
        }
        return new Response("missing", { status: 404 });
      }) as typeof fetch;

    const oldReadme = [
      "# Billing",
      "The service lives at src/legacy/billing.ts",
      "Spend limit: $500",
    ].join("\n");
    const newReadme = [
      "# Billing",
      "The service lives at src/billing/billing.ts",
      "src/legacy/billing.ts was removed.",
      "Spend limit: $500",
    ].join("\n");

    const beforeRepo = await readGitHubRepoSnapshot({
      fullName: "acme/billing",
      token: "creator-token",
      fetchImpl: githubFetch(oldReadme),
    });
    const afterRepo = await readGitHubRepoSnapshot({
      fullName: "acme/billing",
      token: "creator-token",
      fetchImpl: githubFetch(newReadme),
    });
    assert.equal(beforeRepo.readable, true);
    assert.match(beforeRepo.text, /src\/legacy\/billing\.ts/);
    assert.match(afterRepo.text, /src\/billing\/billing\.ts/);
    assert.equal(afterRepo.url, "https://github.com/acme/billing");

    const updates = updatesFromSourceChange({
      card: sample,
      previous: beforeRepo,
      next: afterRepo,
    });
    const rename = updates.find((item) => item.change === "renamed");
    assert.ok(rename);
    assert.equal(rename?.risk, "low");
    assert.match(rename?.diff || "", /src\/legacy\/billing\.ts/);
    assert.match(rename?.diff || "", /src\/billing\/billing\.ts/);
    assert.equal(rename?.sourceLabel, afterRepo.label);
    assert.equal(isAutoApplicable(rename!), true);

    const patched = applyCardTextPatch(sample, rename!.patch);
    assert.match(patched?.summary || "", /src\/billing\/billing\.ts/);
    assert.doesNotMatch(patched?.summary || "", /src\/legacy\/billing\.ts/);

    const driveUpdates = updatesFromSourceChange({
      card: {
        ...sample,
        summary: "Spend limit: $500",
      },
      previous: firstDrive[0],
      next: editedDrive[0],
    });
    assert.ok(driveUpdates.some((item) => item.diff.includes("$50")));
    assert.equal(driveUpdates[0]?.sourceKind, "google_drive");
  });
});

describe("github webhook signature", () => {
  it("accepts a matching signature and rejects a tampered body", () => {
    const secret = "webhook-secret";
    const body = JSON.stringify({ repository: { full_name: "acme/billing" } });
    const digest = crypto.createHmac("sha256", secret).update(body).digest("hex");
    assert.equal(
      verifyGitHubSignature(body, `sha256=${digest}`, secret),
      true,
    );
    assert.equal(
      verifyGitHubSignature(`${body} `, `sha256=${digest}`, secret),
      false,
    );
  });
});
