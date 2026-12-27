export type SecurityArea = { slug: string; key: string; files: string[] };

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".mjs", ".cjs"];
const IGNORED_PREFIXES = ["node_modules/", ".next/", ".git/"];

function isReviewable(path: string): boolean {
  if (!SOURCE_EXTENSIONS.some((ext) => path.endsWith(ext))) return false;
  if (IGNORED_PREFIXES.some((prefix) => path.startsWith(prefix))) return false;
  return !path.includes(".test.");
}

function areaKey(path: string): string {
  const parts = path.split("/");
  if (parts.length > 3 && parts[0] === "src" && parts[1] === "lib") {
    return `src/lib/${parts[2]}`;
  }
  if (
    parts.length > 4 &&
    parts[0] === "src" &&
    parts[1] === "app" &&
    parts[2] === "api"
  ) {
    return `src/app/api/${parts[3]}`;
  }
  if (parts.length > 2 && parts[0] === "src" && parts[1] === "app") {
    return "src/app";
  }
  if (parts.length > 1) return parts[0];
  return "root";
}

export function splitIntoAreas(
  files: string[],
  maxFiles = 40,
): SecurityArea[] {
  const groups = new Map<string, string[]>();
  for (const file of files) {
    if (!isReviewable(file)) continue;
    const key = areaKey(file);
    const group = groups.get(key);
    if (group) group.push(file);
    else groups.set(key, [file]);
  }

  const areas: SecurityArea[] = [];
  const keys = [...groups.keys()].sort();
  for (const key of keys) {
    const slug = key.replaceAll("/", "-");
    const sorted = [...(groups.get(key) ?? [])].sort();
    if (sorted.length <= maxFiles) {
      areas.push({ slug, key, files: sorted });
      continue;
    }
    for (let i = 0; i * maxFiles < sorted.length; i++) {
      areas.push({
        slug: `${slug}-${i + 1}`,
        key,
        files: sorted.slice(i * maxFiles, (i + 1) * maxFiles),
      });
    }
  }
  return areas;
}
