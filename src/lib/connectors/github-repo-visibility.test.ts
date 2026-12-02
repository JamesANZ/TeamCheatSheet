import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { listAccessibleGitHubRepos } from "./github.ts";
import {
  matchReposNamedInText,
  userWantsReposAttached,
} from "./github-targets.ts";

const known = [
  "JamesANZ/workbase",
  "JamesANZ/medical-mcp",
  "APlusFinance/contracts",
  "APlusFinance/website",
];

describe("matchReposNamedInText", () => {
  it("ignores an ordinary interview reply", () => {
    const named = matchReposNamedInText(
      "I help the team with payments and onboarding questions.",
      known,
    );
    assert.deepEqual(named, []);
    assert.equal(
      userWantsReposAttached("I help the team with payments."),
      false,
    );
  });

  it("matches a repo the person actually named", () => {
    const named = matchReposNamedInText(
      "Please look at medical-mcp and APlusFinance/contracts.",
      known,
    );
    assert.deepEqual([...named].sort(), [
      "APlusFinance/contracts",
      "JamesANZ/medical-mcp",
    ]);
  });

  it("matches two adjacent words that form a repo name", () => {
    const named = matchReposNamedInText(
      "The medical mcp repo is the one.",
      known,
    );
    assert.deepEqual(named, ["JamesANZ/medical-mcp"]);
  });

  it("attaches only when they ask to add a repo", () => {
    assert.equal(
      userWantsReposAttached("Add the medical-mcp repo to this card."),
      true,
    );
    assert.equal(
      userWantsReposAttached("Look at the medical-mcp repo."),
      false,
    );
  });
});

describe("listAccessibleGitHubRepos", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("follows later pages and includes organization repositories", async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/user/repos") && !url.includes("page=2")) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              full_name: "me/recent",
              private: false,
              updated_at: "2024-01-01T00:00:00Z",
            },
          ]),
          {
            status: 200,
            headers: {
              link: '<https://api.github.com/user/repos?page=2>; rel="next"',
            },
          },
        );
      }
      if (url.includes("page=2")) {
        return new Response(
          JSON.stringify([
            {
              id: 2,
              full_name: "me/older",
              private: true,
              updated_at: "2020-01-01T00:00:00Z",
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("/user/orgs")) {
        return new Response(JSON.stringify([{ login: "APlusFinance" }]), {
          status: 200,
        });
      }
      if (url.includes("/orgs/APlusFinance/repos")) {
        return new Response(
          JSON.stringify([
            {
              id: 3,
              full_name: "APlusFinance/contracts",
              private: true,
              description: "Solidity",
              updated_at: "2024-06-01T00:00:00Z",
            },
          ]),
          { status: 200 },
        );
      }
      return new Response("missing", { status: 404 });
    }) as typeof fetch;

    const listed = await listAccessibleGitHubRepos("token-page-and-org");
    assert.deepEqual(listed.repos.map((repo) => repo.fullName).sort(), [
      "APlusFinance/contracts",
      "me/older",
      "me/recent",
    ]);
    assert.equal(listed.status, 200);
  });
});
