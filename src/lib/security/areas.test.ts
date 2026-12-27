import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { splitIntoAreas } from "./areas.ts";
import { securityFindingsRepo } from "./config.ts";

describe("securityFindingsRepo", () => {
  it("defaults to the private findings repo", () => {
    assert.equal(securityFindingsRepo({}), "JamesANZ/security-findings");
  });

  it("uses SECURITY_FINDINGS_REPO when set", () => {
    assert.equal(securityFindingsRepo({ SECURITY_FINDINGS_REPO: "a/b" }), "a/b");
  });

  it("ignores an empty SECURITY_FINDINGS_REPO", () => {
    assert.equal(
      securityFindingsRepo({ SECURITY_FINDINGS_REPO: "" }),
      "JamesANZ/security-findings",
    );
  });
});

describe("splitIntoAreas", () => {
  it("groups source files into sorted areas and drops the rest", () => {
    const areas = splitIntoAreas([
      "src/lib/cards/a.ts",
      "src/lib/cards/b.test.ts",
      "src/app/api/auth/route.ts",
      "src/app/page.tsx",
      "scripts/x.mjs",
      "next.config.ts",
      "README.md",
      "node_modules/z/index.js",
    ]);

    assert.deepEqual(areas, [
      { slug: "root", key: "root", files: ["next.config.ts"] },
      { slug: "scripts", key: "scripts", files: ["scripts/x.mjs"] },
      { slug: "src-app", key: "src/app", files: ["src/app/page.tsx"] },
      {
        slug: "src-app-api-auth",
        key: "src/app/api/auth",
        files: ["src/app/api/auth/route.ts"],
      },
      { slug: "src-lib-cards", key: "src/lib/cards", files: ["src/lib/cards/a.ts"] },
    ]);

    const all = areas.flatMap((area) => area.files);
    assert.ok(!all.includes("src/lib/cards/b.test.ts"));
    assert.ok(!all.includes("README.md"));
    assert.ok(!all.some((file) => file.startsWith("node_modules/")));
  });

  it("drops .next and .git paths", () => {
    assert.deepEqual(splitIntoAreas([".next/server/a.js", ".git/hooks/b.js"]), []);
  });

  it("sorts files within an area", () => {
    const [area] = splitIntoAreas(["src/lib/cards/b.ts", "src/lib/cards/a.ts"]);
    assert.deepEqual(area.files, ["src/lib/cards/a.ts", "src/lib/cards/b.ts"]);
  });

  it("splits a large area into numbered chunks", () => {
    const files = Array.from(
      { length: 85 },
      (_, i) => `src/lib/big/f${String(i).padStart(3, "0")}.ts`,
    );
    const areas = splitIntoAreas(files, 40);

    assert.deepEqual(
      areas.map((area) => area.slug),
      ["src-lib-big-1", "src-lib-big-2", "src-lib-big-3"],
    );
    assert.deepEqual(
      areas.map((area) => area.files.length),
      [40, 40, 5],
    );
    assert.deepEqual(areas.flatMap((area) => area.files), [...files].sort());
  });
});
