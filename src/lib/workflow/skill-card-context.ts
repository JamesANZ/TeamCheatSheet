// Parses .github/skill-card-context.md: the Skill Card context the spec check
// gives its judge. Pure string parsing, no file or network I/O.

export type SkillCardContext = {
  purpose: string;
  lookHere: string[];
  ignore: string[];
  ciSteps: string[];
};

const HEADINGS = {
  purpose: "purpose",
  lookHere: "where to look",
  ignore: "what to ignore",
  ciSteps: "ci steps",
} as const;

function sections(markdown: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = line.match(/^##\s+(.+?)\s*#*\s*$/);
    if (heading) {
      current = [];
      out.set(heading[1].trim().toLowerCase(), current);
    } else if (/^#\s/.test(line)) {
      current = null;
    } else if (current) {
      current.push(line);
    }
  }
  return out;
}

// "`npm ci`" -> "npm ci"; "branch `x`" stays as written.
function unwrapCode(item: string): string {
  const code = item.match(/^`([^`]+)`$/);
  return code ? code[1] : item;
}

function listItems(lines: string[] | undefined): string[] {
  return (lines ?? [])
    .map((l) => l.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/)?.[1]?.trim())
    .filter((item): item is string => Boolean(item))
    .map(unwrapCode);
}

function paragraph(lines: string[] | undefined): string {
  return (lines ?? [])
    .map((l) => l.trim())
    .filter(Boolean)
    .join(" ");
}

export function readSkillCardContext(markdown: string): SkillCardContext {
  const map = sections(markdown);
  return {
    purpose: paragraph(map.get(HEADINGS.purpose)),
    lookHere: listItems(map.get(HEADINGS.lookHere)),
    ignore: listItems(map.get(HEADINGS.ignore)),
    ciSteps: listItems(map.get(HEADINGS.ciSteps)),
  };
}
