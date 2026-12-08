import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canViewAuditEvent } from "./access.ts";
import { auditScope, citationsFromContext } from "./citations.ts";
import { clipText } from "./text.ts";
import type { GraphContextPacket } from "@/lib/types";

const emptyPacket: GraphContextPacket = {
  cardsUsed: [],
  matchedConcepts: [],
  matchedRules: [],
  relevantConnectors: [],
  matchedDocs: [],
  liveGitHubFindings: [],
  discoverableCardStubs: [],
};

describe("audit visibility", () => {
  const event = {
    actorUserId: "user-asker",
    cardOwnerIds: ["user-owner"],
    orgIds: ["org-1"],
  };

  it("lets the asker, the card owner, and an org admin see the log", () => {
    assert.equal(
      canViewAuditEvent(event, { userId: "user-asker", adminOrgIds: [] }),
      true,
    );
    assert.equal(
      canViewAuditEvent(event, { userId: "user-owner", adminOrgIds: [] }),
      true,
    );
    assert.equal(
      canViewAuditEvent(event, {
        userId: "user-admin",
        adminOrgIds: ["org-1"],
      }),
      true,
    );
  });

  it("hides the log from a coworker who is none of those", () => {
    assert.equal(
      canViewAuditEvent(event, {
        userId: "user-other",
        adminOrgIds: ["org-2"],
      }),
      false,
    );
  });

  it("lets a card owner see an anonymous public question", () => {
    assert.equal(
      canViewAuditEvent(
        { actorUserId: undefined, cardOwnerIds: ["user-owner"], orgIds: [] },
        { userId: "user-owner", adminOrgIds: [] },
      ),
      true,
    );
  });
});

describe("audit citations", () => {
  it("explains a direct concept match and a one-hop link", () => {
    const citations = citationsFromContext({
      packet: {
        ...emptyPacket,
        matchedConcepts: [
          {
            cardId: "card-1",
            cardTitle: "Engineering",
            department: "Engineering",
            conceptId: "concept-1",
            name: "Bank Onboarding",
            summary: "How a bank joins",
            details: "details",
            score: 0.82,
            hop: 0,
          },
          {
            cardId: "card-1",
            cardTitle: "Engineering",
            department: "Engineering",
            conceptId: "concept-2",
            name: "Upgrade Security",
            summary: "Timelock",
            details: "details",
            score: 0.7,
            hop: 1,
            viaConcept: "Bank Onboarding",
          },
        ],
      },
      cards: [
        {
          id: "card-1",
          title: "Engineering",
          ownerId: "user-owner",
          orgId: "org-1",
        },
      ],
      attachmentTitles: ["notes.pdf"],
    });

    assert.equal(
      citations.find((item) => item.label === "Bank Onboarding")?.why,
      "Semantic match 0.82, direct hit on this concept.",
    );
    assert.match(
      citations.find((item) => item.label === "Upgrade Security")?.why || "",
      /one hop via Bank Onboarding/,
    );
    assert.equal(
      citations.find((item) => item.kind === "attachment")?.why,
      "File the asker attached to this question. The file body is not stored in the log.",
    );
    assert.equal(
      citations.find((item) => item.kind === "attachment")?.summary,
      undefined,
    );
  });

  it("scopes the event to the asker org and the cards that were used", () => {
    assert.deepEqual(
      auditScope({
        actorOrgId: "org-actor",
        cards: [
          {
            id: "card-1",
            title: "Engineering",
            ownerId: "user-owner",
            orgId: "org-card",
          },
        ],
      }),
      {
        orgIds: ["org-actor", "org-card"],
        cardIds: ["card-1"],
        cardOwnerIds: ["user-owner"],
        cardTitles: ["Engineering"],
      },
    );
  });

  it("caps stored text", () => {
    assert.equal(clipText("  hello  ", 10), "hello");
    assert.equal(clipText("abcdefghijk", 5), "abcde…");
  });
});
