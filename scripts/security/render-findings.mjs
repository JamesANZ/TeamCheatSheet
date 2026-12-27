// Turns sweep agent output into fix-spec issues in out/issues.json.
// Public logs must only ever see the summary line, so nothing else is printed.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  findingKey,
  parseFindings,
  renderFindingIssue,
  summaryLine,
} from "../../src/lib/security/findings.ts";

const dir = process.argv[2];
if (!dir) {
  process.stderr.write("usage: render-findings.mjs <dir>\n");
  process.exit(1);
}

const files = readdirSync(dir)
  .filter((name) => name.endsWith(".json"))
  .sort();

const unique = new Map();
for (const name of files) {
  const { findings } = parseFindings(readFileSync(join(dir, name), "utf8"));
  for (const finding of findings) {
    const key = findingKey(finding);
    if (!unique.has(key)) unique.set(key, finding);
  }
}

const issues = [...unique].map(([key, finding]) => ({
  key,
  ...renderFindingIssue(finding),
}));

mkdirSync("out", { recursive: true });
writeFileSync(join("out", "issues.json"), `${JSON.stringify(issues, null, 2)}\n`);

process.stdout.write(`${summaryLine([...unique.values()])}\n`);
