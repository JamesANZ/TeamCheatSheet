import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  findingKey,
  parseFindings,
  renderFindingIssue,
  summaryLine,
  type Finding,
} from "./findings.ts";

function sampleFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    title: "Open redirect in callback",
    severity: "high",
    file: "src/app/api/auth/route.ts",
    line: 12,
    description: "The callback URL is not checked against the site origin.",
    fix: {
      goal: "Only redirect to same-origin URLs.",
      inScope: ["Validate the callback URL"],
      outOfScope: ["Changing the sign-in flow"],
      acceptance: ["Off-site callback URLs are rejected"],
    },
    ...overrides,
  };
}

describe("parseFindings", () => {
  it("finds a valid array inside surrounding prose", () => {
    const findings = [sampleFinding(), sampleFinding({ title: "Second", line: undefined })];
    const text = `Here is what I found:\n${JSON.stringify(findings)}\nThat is all.`;
    const result = parseFindings(text);

    assert.equal(result.findings.length, 2);
    assert.equal(result.dropped, 0);
    assert.equal(result.error, undefined);
    assert.equal(result.findings[1].title, "Second");
  });

  it("drops and counts invalid items", () => {
    const text = JSON.stringify([
      sampleFinding(),
      { ...sampleFinding(), severity: "urgent" },
    ]);
    const result = parseFindings(text);

    assert.equal(result.findings.length, 1);
    assert.equal(result.dropped, 1);
  });

  it("returns an error when there is no JSON", () => {
    const result = parseFindings("no json here");

    assert.deepEqual(result.findings, []);
    assert.equal(result.dropped, 0);
    assert.ok(result.error);
  });

  it("returns an error for malformed JSON", () => {
    const result = parseFindings("[ not json ]");

    assert.deepEqual(result.findings, []);
    assert.equal(result.dropped, 0);
    assert.ok(result.error);
  });
});

describe("findingKey", () => {
  it("ignores title case and surrounding spaces", () => {
    const a = sampleFinding({ title: "Open Redirect" });
    const b = sampleFinding({ title: "  open redirect  " });

    assert.equal(findingKey(a), findingKey(b));
    assert.match(findingKey(a), /^[0-9a-f]{16}$/);
  });

  it("differs when the file differs", () => {
    const a = sampleFinding();
    const b = sampleFinding({ file: "src/lib/other.ts" });

    assert.notEqual(findingKey(a), findingKey(b));
  });
});

describe("renderFindingIssue", () => {
  it("renders a fix spec in the issue form's format", () => {
    const finding = sampleFinding();
    const { title, body } = renderFindingIssue(finding);

    assert.equal(title, "[security][high] Open redirect in callback");

    const headings = [
      "### Goal",
      "### In scope",
      "### Out of scope",
      "### Acceptance criteria",
      "### Notes / context",
    ];
    const positions = headings.map((heading) => body.indexOf(heading));
    assert.ok(positions.every((position) => position >= 0));
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b));

    assert.ok(body.includes("- Validate the callback URL"));
    assert.ok(body.includes("- Changing the sign-in flow"));
    assert.ok(body.includes("- [ ] Off-site callback URLs are rejected"));
    assert.ok(body.includes("Severity: high"));
    assert.ok(body.includes("Location: src/app/api/auth/route.ts:12"));
    assert.ok(body.includes(`Key: ${findingKey(finding)}`));
    assert.ok(body.includes(finding.description));
  });

  it("omits the line number when it is not set", () => {
    const { body } = renderFindingIssue(sampleFinding({ line: undefined }));
    assert.ok(body.includes("Location: src/app/api/auth/route.ts\n"));
  });
});

describe("summaryLine", () => {
  it("counts findings by severity", () => {
    const findings = [
      sampleFinding({ severity: "critical" }),
      sampleFinding({ severity: "low" }),
      sampleFinding({ severity: "low" }),
    ];
    assert.equal(
      summaryLine(findings),
      "security sweep: 3 findings (critical 1, high 0, medium 0, low 2)",
    );
  });

  it("never reveals a finding's title, file or description", () => {
    const finding = sampleFinding({
      title: "SQL injection in search",
      file: "src/lib/db/search.ts",
      description: "User input is concatenated into a query string.",
    });
    const line = summaryLine([finding]);

    assert.ok(!line.includes(finding.title));
    assert.ok(!line.includes(finding.file));
    assert.ok(!line.includes(finding.description));
  });
});
