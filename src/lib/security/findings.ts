import { createHash } from "node:crypto";
import { z } from "zod";

const nonEmpty = z.string().min(1);
const nonEmptyList = z.array(nonEmpty).min(1);

export const Severity = z.enum(["low", "medium", "high", "critical"]);
export type Severity = z.infer<typeof Severity>;

export const Finding = z.object({
  title: nonEmpty,
  severity: Severity,
  file: nonEmpty,
  line: z.number().int().positive().optional(),
  description: nonEmpty,
  fix: z.object({
    goal: nonEmpty,
    inScope: nonEmptyList,
    outOfScope: nonEmptyList,
    acceptance: nonEmptyList,
  }),
});
export type Finding = z.infer<typeof Finding>;

export type ParsedFindings = {
  findings: Finding[];
  dropped: number;
  error?: string;
};

export function parseFindings(text: string): ParsedFindings {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end <= start) {
    return { findings: [], dropped: 0, error: "No JSON array found" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return { findings: [], dropped: 0, error: "Invalid JSON" };
  }
  if (!Array.isArray(parsed)) {
    return { findings: [], dropped: 0, error: "JSON is not an array" };
  }

  const findings: Finding[] = [];
  let dropped = 0;
  for (const item of parsed) {
    const result = Finding.safeParse(item);
    if (result.success) findings.push(result.data);
    else dropped++;
  }
  return { findings, dropped };
}

export function findingKey(f: Finding): string {
  return createHash("sha256")
    .update(`${f.file}|${f.title.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 16);
}

export function renderFindingIssue(f: Finding): { title: string; body: string } {
  const location = f.line === undefined ? f.file : `${f.file}:${f.line}`;
  const body = [
    "### Goal",
    "",
    f.fix.goal,
    "",
    "### In scope",
    "",
    ...f.fix.inScope.map((item) => `- ${item}`),
    "",
    "### Out of scope",
    "",
    ...f.fix.outOfScope.map((item) => `- ${item}`),
    "",
    "### Acceptance criteria",
    "",
    ...f.fix.acceptance.map((item) => `- [ ] ${item}`),
    "",
    "### Notes / context",
    "",
    `Severity: ${f.severity}`,
    `Location: ${location}`,
    `Key: ${findingKey(f)}`,
    "",
    f.description,
    "",
  ].join("\n");
  return { title: `[security][${f.severity}] ${f.title}`, body };
}

export function summaryLine(findings: Finding[]): string {
  const counts: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };
  for (const f of findings) counts[f.severity]++;
  return `security sweep: ${findings.length} findings (critical ${counts.critical}, high ${counts.high}, medium ${counts.medium}, low ${counts.low})`;
}
