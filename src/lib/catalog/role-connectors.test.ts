import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  followUpsAfterSource,
  peerMayUseCard,
  planConnectorsForSignup,
} from "./role-connectors.ts";

describe("planConnectorsForSignup", () => {
  it("asks an engineer for GitHub repository permissions first", () => {
    const plan = planConnectorsForSignup({
      department: "Engineering",
      jobTitle: "Staff Backend Engineer",
      whatYouDo: "I maintain the bank smart contracts and the deploy repos.",
    });
    assert.equal(plan[0]?.toolKey, "github");
    assert.equal(plan[0]?.requirement, "required");
    assert.ok(plan[0]?.oauthScopes.includes("repo"));
    assert.ok(plan[0]?.oauthScopes.includes("read:org"));
    assert.ok(
      plan[0]?.permissions.some((p) => p.label.includes("Repository contents")),
    );
  });

  it("asks business development for Notion when playbooks are mentioned", () => {
    const plan = planConnectorsForSignup({
      department: "Business Development",
      whatYouDo: "Partner playbooks and pricing live in our Notion wiki.",
    });
    assert.equal(plan[0]?.toolKey, "notion");
    assert.equal(plan[0]?.requirement, "required");
    assert.ok(plan[0]?.permissions.some((p) => p.scope === "read_content"));
  });

  it("still asks business development for Notion from the role alone", () => {
    const plan = planConnectorsForSignup({
      department: "Business Development",
      whatYouDo: "I run enterprise partnerships.",
    });
    assert.ok(plan.some((ask) => ask.toolKey === "notion"));
  });

  it("promotes GitHub when a non-engineer says they work in repos", () => {
    const plan = planConnectorsForSignup({
      department: "Legal",
      whatYouDo: "I review the GitHub repo that holds our contract templates.",
    });
    assert.equal(plan[0]?.toolKey, "github");
  });
});

describe("followUpsAfterSource", () => {
  it("asks which org repos matter after GitHub is read", () => {
    const questions = followUpsAfterSource({
      department: "Engineering",
      toolKey: "github",
      whatYouDo: "Bank contracts",
      resources: ["acme/contracts", "acme/legacy-v1"],
    });
    assert.match(questions[0] || "", /acme\/contracts/);
    assert.match(questions[1] || "", /ignore/i);
  });
});

describe("peerMayUseCard", () => {
  it("lets another engineer in the org add context", () => {
    assert.equal(
      peerMayUseCard({
        sharesOrg: true,
        onCardTeam: false,
        userDepartment: "Engineering",
        cardDepartment: "Engineering",
      }),
      true,
    );
  });

  it("does not let a different function open the card just by sharing an org", () => {
    assert.equal(
      peerMayUseCard({
        sharesOrg: true,
        onCardTeam: false,
        userDepartment: "Legal",
        cardDepartment: "Engineering",
      }),
      false,
    );
  });
});
