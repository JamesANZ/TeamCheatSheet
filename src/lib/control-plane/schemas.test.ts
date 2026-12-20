import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { validateRegistry } from "./registry.ts";
import { Spec, type Project, type Scope } from "./schemas.ts";

function githubScope(overrides: Partial<Scope> = {}): Scope {
  return {
    connector: "github",
    account: "acme",
    resources: [{ type: "repo", match: "acme/press-site", access: "write" }],
    ...overrides,
  };
}

function slackScope(overrides: Partial<Scope> = {}): Scope {
  return {
    connector: "slack",
    account: "acme",
    resources: [{ type: "channel", match: "#press", access: "read" }],
    ...overrides,
  };
}

function project(overrides: Partial<Project> = {}): Project {
  return {
    id: "press-site",
    name: "Press Site",
    department: "Marketing",
    owner: "ada@example.com",
    scopes: [githubScope(), slackScope()],
    ...overrides,
  };
}

function registry(projects: unknown[]) {
  return { alwaysAllowed: ["read:docs"], projects };
}

function spec(overrides: Record<string, unknown> = {}) {
  return {
    projectId: "press-site",
    filedBy: "ada@example.com",
    goal: "Publish the launch post.",
    inScope: ["Add the post"],
    outOfScope: ["Redesign the site"],
    acceptance: ["The post is live"],
    ...overrides,
  };
}

function errorsOf(input: unknown): string[] {
  const result = validateRegistry(input);
  assert.equal(result.ok, false);
  return result.ok ? [] : result.errors;
}

describe("validateRegistry", () => {
  it("accepts two valid projects with GitHub and Slack scopes", () => {
    const input = registry([
      project(),
      project({
        id: "billing-api",
        name: "Billing API",
        scopes: [
          githubScope({
            resources: [{ type: "repo", match: "acme/billing", access: "read" }],
          }),
          slackScope({
            resources: [{ type: "channel", match: "#billing", access: "write" }],
          }),
        ],
      }),
    ]);
    const result = validateRegistry(input);
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.registry.projects.length, 2);
  });

  it("reports exactly one error for a duplicated project id", () => {
    const errors = errorsOf(registry([project(), project()]));
    assert.equal(errors.filter((e) => e.includes("press-site")).length, 1);
    assert.equal(errors.length, 1);
  });

  it("reports the owner path for an empty owner", () => {
    const errors = errorsOf(registry([project({ owner: "" })]));
    assert.ok(errors.some((e) => e.includes("owner")));
    assert.ok(errors.some((e) => e.includes("projects.0.owner")));
  });

  it("rejects a project with no scopes", () => {
    errorsOf(registry([project({ scopes: [] })]));
  });

  it("rejects a project id with spaces and capitals", () => {
    const errors = errorsOf(registry([project({ id: "Press Site" })]));
    assert.ok(errors.some((e) => e.includes("projects.0.id")));
  });

  it("rejects a resource with admin access", () => {
    const errors = errorsOf(
      registry([
        project({
          scopes: [
            githubScope({
              resources: [
                { type: "repo", match: "acme/x", access: "admin" as "read" },
              ],
            }),
          ],
        }),
      ]),
    );
    assert.ok(errors.some((e) => e.includes("access")));
  });

  it("rejects two scopes sharing a connector and account", () => {
    const errors = errorsOf(
      registry([
        project({
          scopes: [
            slackScope(),
            slackScope({
              resources: [{ type: "channel", match: "#other", access: "read" }],
            }),
          ],
        }),
      ]),
    );
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes("press-site"));
  });

  it("allows the same connector with different accounts", () => {
    const input = registry([
      project({ scopes: [slackScope(), slackScope({ account: "acme-eu" })] }),
    ]);
    assert.equal(validateRegistry(input).ok, true);
  });

  it("rejects input that is not a registry object", () => {
    assert.ok(errorsOf(null).length > 0);
    assert.ok(errorsOf(registry("nope" as unknown as unknown[])).length > 0);
  });
});

describe("Spec", () => {
  it("fails with an empty acceptance list", () => {
    assert.equal(Spec.safeParse(spec({ acceptance: [] })).success, false);
  });

  it("fails without a projectId", () => {
    const input: Record<string, unknown> = spec();
    delete input.projectId;
    assert.equal(Spec.safeParse(input).success, false);
  });

  it("succeeds for a complete spec without notes", () => {
    const result = Spec.safeParse(spec());
    assert.equal(result.success, true);
    if (result.success) assert.equal(result.data.notes, undefined);
  });
});

describe("control-plane imports", () => {
  it("source files import only zod and files in this folder", () => {
    const dir = new URL("./", import.meta.url);
    const sources = readdirSync(dir).filter(
      (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
    );
    assert.ok(sources.length >= 2);
    const importPattern = /(?:import|export)[^;]*?from\s+["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']|require\s*\(\s*["']([^"']+)["']/g;
    for (const name of sources) {
      const text = readFileSync(new URL(name, dir), "utf8");
      for (const match of text.matchAll(importPattern)) {
        const specifier = match[1] ?? match[2] ?? match[3];
        const allowed =
          specifier === "zod" ||
          /^\.\/[^/]+$/.test(specifier) ||
          /^@\/lib\/control-plane\/[^/]+$/.test(specifier);
        assert.ok(allowed, `${name} imports "${specifier}"`);
      }
    }
  });
});
