/**
 * @title Audit text limits
 * @notice Caps stored questions, answers, and source excerpts so one call cannot bloat the graph.
 */

export const AUDIT_QUESTION_MAX = 20_000;
export const AUDIT_ANSWER_MAX = 20_000;
export const AUDIT_SUMMARY_MAX = 2_000;
export const AUDIT_AGENT_MAX = 300;

export function clipText(
  value: string | undefined | null,
  max: number,
): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}…`;
}

export function uniqueStrings(values: Array<string | undefined>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const trimmed = value?.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}
