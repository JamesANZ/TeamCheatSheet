const MAX_BASENAME_LENGTH = 60;
const FALLBACK_BASENAME = "untitled-card";

export function cardMarkdownFilename(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_BASENAME_LENGTH)
    .replace(/-+$/, "");
  return `${base || FALLBACK_BASENAME}.md`;
}
