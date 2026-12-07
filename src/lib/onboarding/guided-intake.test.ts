import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  acceptUtterance,
  buildKnowledgeCard,
  chooseDepartment,
  confirmSources,
  followOnLines,
  openingLine,
  PREVIEW_SOURCE_CANDIDATES,
  questionFor,
  rankLikelySources,
  sourceFeedTag,
  toCapabilityPayload,
} from "./guided-intake.ts";

describe("guided intake", () => {
  it("asks a different first question for engineering than for marketing", () => {
    assert.notEqual(
      questionFor("Engineering", "job"),
      questionFor("Marketing", "job"),
    );
    const engineering = chooseDepartment("Engineering");
    assert.match(openingLine(engineering), /normal week/);
    const marketing = chooseDepartment("Marketing");
    assert.match(openingLine(marketing), /positioning/);
  });

  it("nudges a short answer once, then keeps going", () => {
    let state = chooseDepartment("Business Development");
    state = acceptUtterance(state, "Deals");
    assert.equal(state.pendingFollowUp, true);
    assert.equal(state.answers.length, 0);
    const lines = followOnLines(state);
    assert.equal(lines[0]?.role, "user");
    assert.match(lines[1]?.text || "", /Deals, partners, or both/);

    state = acceptUtterance(
      state,
      "I close enterprise partnerships for the APAC segment and spend the week in partner conversations.",
    );
    assert.equal(state.pendingFollowUp, false);
    assert.equal(state.answers[0]?.topic, "job");
    assert.equal(state.phase, "interview");
    assert.match(state.answers[0]?.text || "", /Deals/);
  });

  it("pauses for sources after contacts and finishes on a card after systems", () => {
    let state = chooseDepartment("Engineering");
    state = acceptUtterance(
      state,
      "I spend the week on payment APIs and the deploy pipeline.",
    );
    state = acceptUtterance(
      state,
      "I am in charge of the payments platform and its on-call rotation.",
    );
    state = acceptUtterance(
      state,
      "Requests come from support and from partner incidents in the payments channel.",
    );
    assert.equal(state.phase, "sources");
    assert.equal(state.answers.at(-1)?.topic, "contacts");

    state = confirmSources(state, []);
    assert.equal(state.phase, "interview");
    state = acceptUtterance(
      state,
      "Support and finance are stuck when a payment incident is only in my head.",
    );
    state = acceptUtterance(
      state,
      "I own the payments service and the deploy pipeline in GitHub.",
    );
    assert.equal(state.phase, "sources");
    state = confirmSources(state, []);
    assert.equal(state.phase, "card");
    assert.equal(state.answers.length, 5);
  });

  it("ranks engineering systems toward GitHub and BD contacts toward Drive", () => {
    const engineering = rankLikelySources({
      departmentId: "Engineering",
      departmentLabel: "Engineering",
      topic: "systems",
      answer: "I own the payments service and the deploy pipeline.",
      candidates: PREVIEW_SOURCE_CANDIDATES,
    });
    assert.equal(engineering[0]?.id, "gh-payments");
    assert.equal(
      engineering[0]?.feedTag,
      "Engineering questions answered from GitHub",
    );

    const bd = rankLikelySources({
      departmentId: "Business Development",
      departmentLabel: "Business Development",
      topic: "contacts",
      answer: "Partners arrive as founder intros tracked in the partner pipeline.",
      candidates: PREVIEW_SOURCE_CANDIDATES,
    });
    assert.equal(bd[0]?.provider, "google_drive");
    assert.equal(bd[0]?.id, "drive-pipeline");
    assert.equal(sourceFeedTag("Business Development", "google_drive"), "BD questions answered from Drive");
  });

  it("redirects the short list instead of browsing everything", () => {
    const pricing = rankLikelySources({
      departmentId: "Business Development",
      departmentLabel: "Business Development",
      topic: "systems",
      answer: "The commercial terms live in a sheet.",
      redirectQuery: "pricing guardrails",
      candidates: PREVIEW_SOURCE_CANDIDATES,
    });
    assert.equal(pricing.length, 1);
    assert.equal(pricing[0]?.id, "drive-pricing");
    assert.match(pricing[0]?.whyLikely || "", /pricing guardrails/);

    const missing = rankLikelySources({
      departmentId: "Legal",
      departmentLabel: "Legal",
      topic: "systems",
      answer: "Templates live in Drive.",
      redirectQuery: "zzzz-not-a-file",
      candidates: PREVIEW_SOURCE_CANDIDATES,
    });
    assert.equal(missing.length, 0);
  });

  it("tags every fact with the department and the source that feeds it", () => {
    let state = chooseDepartment("Business Development");
    state = acceptUtterance(
      state,
      "I run enterprise partnerships and spend the week qualifying new partners.",
    );
    state = acceptUtterance(
      state,
      "I am in charge of the APAC partner motion and those accounts.",
    );
    state = acceptUtterance(
      state,
      "Contacts come from founder intros logged in the partner pipeline.",
    );
    const [pipeline] = rankLikelySources({
      departmentId: "Business Development",
      departmentLabel: state.departmentLabel,
      topic: "contacts",
      answer: state.answers.at(-1)?.text || "",
      candidates: PREVIEW_SOURCE_CANDIDATES,
    });
    assert.ok(pipeline);
    state = confirmSources(state, [pipeline]);
    state = acceptUtterance(
      state,
      "Legal and finance depend on me for the commercial context of each deal.",
    );
    state = acceptUtterance(
      state,
      "The pricing sheet and the CRM are the systems I keep true.",
    );
    state = confirmSources(state, []);

    const card = buildKnowledgeCard({
      departmentLabel: state.departmentLabel,
      ownerName: "Amina",
      answers: state.answers,
      sources: state.confirmed,
    });
    const contacts = card.facts.find((fact) => fact.topic === "contacts");
    assert.equal(contacts?.department, "Business development");
    assert.ok(contacts?.sources.some((source) => source.provider === "interview"));
    assert.ok(
      contacts?.sources.some(
        (source) => source.label === "BD questions answered from Drive",
      ),
    );

    const payload = toCapabilityPayload(card, "org_stub_requestable");
    assert.equal(payload.visibility, "org_stub_requestable");
    assert.equal(payload.bookmarks[0]?.toolKey, "google_drive");
    assert.match(payload.referenceDocs[0]?.content || "", /Department: Business development/);
    assert.match(payload.rules[0]?.instruction || "", /BD questions answered from Drive/);
  });
});
