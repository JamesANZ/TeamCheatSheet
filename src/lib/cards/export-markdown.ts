import type { CapabilityCard, CardMcpServer } from "@/lib/types";

/**
 * @notice Normalizes line endings and trims a field. Missing values become "".
 */
function normalize(value: string | undefined | null): string {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

/**
 * @notice Trims a field and turns each whitespace run containing a newline into one space.
 */
function flat(value: string | undefined | null): string {
  return normalize(value).replace(/\s*\n\s*/g, " ");
}

/**
 * @notice Trims a multi-line field, right-trims each line and collapses blank-line runs.
 */
function multiline(value: string | undefined | null): string {
  return normalize(value)
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

/**
 * @notice Drops query string, fragment and userinfo from a URL using string operations only.
 */
function cleanUrl(value: string): string {
  let url = value;
  const cut = url.search(/[?#]/);
  if (cut !== -1) url = url.slice(0, cut);
  const scheme = url.indexOf("://");
  if (scheme !== -1) {
    const start = scheme + 3;
    const slash = url.indexOf("/", start);
    const end = slash === -1 ? url.length : slash;
    const at = url.lastIndexOf("@", end - 1);
    if (at >= start && at < end) {
      url = url.slice(0, start) + url.slice(at + 1);
    }
  }
  return url.trim();
}

function listSection(heading: string, lines: string[]): string[] {
  return lines.length ? [`## ${heading}`, lines.join("\n")] : [];
}

function mcpServerLines(server: CardMcpServer): string[] {
  const name = flat(server.name);
  if (!name) return [];
  const transport = flat(server.transport);
  const lines = [`- **${name}** (${transport})`];
  if (transport !== "http" && transport !== "stdio") return lines;

  if (transport === "http") {
    const url = cleanUrl(flat(server.url));
    if (url) lines.push(`  - URL: ${url}`);
  } else {
    const command = [server.command, ...(server.args ?? [])]
      .map(flat)
      .filter(Boolean)
      .join(" ");
    if (command) lines.push(`  - Command: ${command}`);
  }
  const env = (server.env ?? [])
    .map((entry) => flat(entry.key))
    .filter(Boolean)
    .join(", ");
  if (env) lines.push(`  - Env: ${env}`);
  const headers = (server.headers ?? [])
    .map((entry) => flat(entry.name))
    .filter(Boolean)
    .join(", ");
  if (headers) lines.push(`  - Headers: ${headers}`);
  return lines;
}

/**
 * @notice Renders a Capability Card as Markdown for pasting into an AI assistant or doc.
 *         Secrets (env/header values, URL query strings and userinfo) are never included.
 */
export function cardToMarkdown(card: CapabilityCard): string {
  const blocks: string[] = [];

  blocks.push(`# ${flat(card.title) || "Untitled card"}`);
  const tagline = flat(card.tagline);
  if (tagline) blocks.push(`_${tagline}_`);
  const summary = flat(card.summary);
  if (summary) blocks.push(summary);
  const outOfScope = flat(card.outOfScope);
  if (outOfScope) blocks.push(`**Out of scope:** ${outOfScope}`);

  const skillBlocks: string[] = [];
  for (const skill of card.skills ?? []) {
    const name = flat(skill.name);
    if (!name) continue;
    skillBlocks.push(`### ${name}`);
    const description = flat(skill.description);
    if (description) skillBlocks.push(description);
    const instructions = multiline(skill.instructions);
    if (instructions) skillBlocks.push(instructions);
  }
  if (skillBlocks.length) blocks.push("## Skills", ...skillBlocks);

  const connectorLines: string[] = [];
  for (const connector of card.toolConnectors ?? []) {
    const name = flat(connector.name);
    if (!name) continue;
    const why = flat(connector.whyNeeded);
    connectorLines.push(
      `- **${name}** (${flat(connector.requirement)})${why ? `: ${why}` : ""}`,
    );
    for (const resource of connector.resources ?? []) {
      const value = flat(resource);
      if (value) connectorLines.push(`  - ${value}`);
    }
  }
  blocks.push(...listSection("Tool connectors", connectorLines));

  blocks.push(
    ...listSection("MCP servers", (card.mcpServers ?? []).flatMap(mcpServerLines)),
  );

  const ruleLines: string[] = [];
  for (const rule of card.rules ?? []) {
    const title = flat(rule.title);
    if (!title) continue;
    const instruction = flat(rule.instruction);
    const source = flat(rule.authoritySource);
    ruleLines.push(
      `- **${title}**${instruction ? `: ${instruction}` : ""}${
        source ? ` (source: ${source})` : ""
      }`,
    );
  }
  blocks.push(...listSection("Rules", ruleLines));

  const conceptLines: string[] = [];
  for (const concept of card.concepts ?? []) {
    const name = flat(concept.name);
    if (!name) continue;
    const conceptSummary = flat(concept.summary);
    conceptLines.push(`- **${name}**${conceptSummary ? `: ${conceptSummary}` : ""}`);
  }
  blocks.push(...listSection("Concepts", conceptLines));

  const bookmarkLines: string[] = [];
  for (const bookmark of card.bookmarks ?? []) {
    const label = flat(bookmark.label);
    if (!label) continue;
    const target = flat(bookmark.target);
    const note = flat(bookmark.note);
    bookmarkLines.push(
      `- **${label}**${target ? `: ${target}` : ""}${note ? ` (${note})` : ""}`,
    );
  }
  blocks.push(...listSection("Bookmarks", bookmarkLines));

  const questionLines = (card.exampleQuestions ?? [])
    .map((item) => flat(item.question))
    .filter(Boolean)
    .map((question) => `- ${question}`);
  blocks.push(...listSection("Example questions", questionLines));

  return `${blocks.join("\n\n")}\n`;
}
