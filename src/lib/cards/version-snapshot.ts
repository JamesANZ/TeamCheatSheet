/**
 * @title Skill Card version snapshots
 * @notice Builds a restorable snapshot and plain-language change lines.
 *         Concept embeddings are left out: they are large and rebuilt on save.
 */
import type {
  CapabilityCard,
  CardBookmark,
  CardConcept,
  CardMcpServer,
  CardRule,
  CardSkill,
  CardSystemPrompt,
  CardToolConnector,
  CardVersionSnapshot,
  ExampleQuestion,
  ReferenceDoc,
} from "@/lib/types";
import { sanitizeCardAppearance } from "@/lib/cards/appearance";

const OPTIONAL_SNAPSHOT_KEYS = [
  "department",
  "tagline",
  "outOfScope",
  "visibility",
  "bookmarks",
  "skills",
  "systemPrompts",
  "referenceDocs",
  "appearance",
  "attachmentsCount",
] as const;

const VISIBILITY_LABEL: Record<string, string> = {
  private: "Private",
  org_stub_requestable: "Visible in the organisation",
  public: "Public",
};

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function clip(text: string, max = 140): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function conceptWithoutEmbedding(concept: CardConcept): CardConcept {
  const { embedding: _embedding, ...rest } = concept;
  return rest;
}

/**
 * @notice Full snapshot of the live card, safe to store and restore.
 */
export function snapshotFromCard(card: CapabilityCard): CardVersionSnapshot {
  const concepts = (card.concepts || []).map(conceptWithoutEmbedding);
  const rules = structuredClone(card.rules || []);
  const exampleQuestions = structuredClone(card.exampleQuestions || []);
  const toolConnectors = structuredClone(card.toolConnectors || []);
  const bookmarks = structuredClone(card.bookmarks || []);
  const skills = structuredClone(card.skills || []);
  const systemPrompts = structuredClone(card.systemPrompts || []);
  const referenceDocs = structuredClone(card.referenceDocs || []);
  const mcpServers = structuredClone(card.mcpServers || []);
  const appearance = sanitizeCardAppearance(card.appearance);

  return {
    title: card.title,
    department: card.department,
    tagline: card.tagline,
    summary: card.summary,
    outOfScope: card.outOfScope,
    visibility: card.visibility,
    conceptsCount: concepts.length,
    rulesCount: rules.length,
    connectorsCount: toolConnectors.length,
    attachmentsCount: referenceDocs.length,
    concepts,
    rules,
    exampleQuestions,
    toolConnectors,
    mcpServers,
    bookmarks,
    skills,
    systemPrompts,
    referenceDocs,
    ...(appearance ? { appearance } : {}),
  };
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (source[key] === undefined) continue;
      sorted[key] = canonicalize(source[key]);
    }
    return sorted;
  }
  return value;
}

function normalizeSnapshot(snapshot: CardVersionSnapshot): CardVersionSnapshot {
  const copy = structuredClone(snapshot);
  copy.concepts = (copy.concepts || []).map(conceptWithoutEmbedding);
  return copy;
}

/**
 * @notice Deep-compare two snapshots. Concept embeddings are ignored.
 *         An optional field missing on either side is not treated as empty.
 */
export function snapshotsEqual(
  left: CardVersionSnapshot,
  right: CardVersionSnapshot,
): boolean {
  const a = normalizeSnapshot(left);
  const b = normalizeSnapshot(right);
  for (const key of OPTIONAL_SNAPSHOT_KEYS) {
    if (!hasOwn(left, key) || !hasOwn(right, key)) {
      delete a[key];
      delete b[key];
    }
  }
  const leftMcp = hasOwn(left, "mcpServers") ? left.mcpServers || [] : null;
  const rightMcp = hasOwn(right, "mcpServers") ? right.mcpServers || [] : null;
  delete a.mcpServers;
  delete b.mcpServers;
  if (JSON.stringify(canonicalize(a)) !== JSON.stringify(canonicalize(b))) {
    return false;
  }
  if (leftMcp === null || rightMcp === null) {
    return (leftMcp?.length ?? 0) === 0 && (rightMcp?.length ?? 0) === 0;
  }
  return (
    JSON.stringify(canonicalize(leftMcp)) === JSON.stringify(canonicalize(rightMcp))
  );
}

function namedLines<T>(
  singular: string,
  items: T[] | undefined,
  emptyLine: string,
  labelOf: (item: T) => string,
): string[] {
  if (!items) return [`${singular}s were not saved with this version.`];
  if (items.length === 0) return [emptyLine];
  return items.map((item) => `${singular}: ${labelOf(item) || "(untitled)"}`);
}

function firstStateLines(current: CardVersionSnapshot): string[] {
  const lines = [
    `Title: ${current.title || "(untitled)"}`,
    `Summary: ${current.summary?.trim() ? clip(current.summary) : "(empty)"}`,
  ];

  if (!hasOwn(current, "referenceDocs") || !current.referenceDocs) {
    lines.push("Attachments were not saved with this version.");
  } else if (current.referenceDocs.length === 0) {
    lines.push("No attachments.");
  } else {
    for (const doc of current.referenceDocs) {
      const count = (doc.content || "").length;
      lines.push(
        `Attachment: ${doc.title || "(untitled)"} (${doc.docType || "notes"}, ${count} characters)`,
      );
    }
  }

  if (hasOwn(current, "appearance") && current.appearance) {
    lines.push("Card look: custom layout or colours.");
  }

  lines.push(
    ...namedLines("Rule", current.rules, "No rules.", (rule) => rule.title),
    ...namedLines(
      "Concept",
      current.concepts,
      "No concepts.",
      (concept) => concept.name,
    ),
  );

  if (hasOwn(current, "bookmarks")) {
    lines.push(
      ...namedLines(
        "Bookmark",
        current.bookmarks,
        "No bookmarks.",
        (bookmark) => bookmark.label,
      ),
    );
  }
  if (hasOwn(current, "skills")) {
    lines.push(
      ...namedLines(
        "Skill",
        current.skills,
        "No skills.",
        (skill) => skill.name,
      ),
    );
  }
  if (hasOwn(current, "systemPrompts")) {
    lines.push(
      ...namedLines(
        "Prompt",
        current.systemPrompts,
        "No prompts.",
        (prompt) => prompt.title,
      ),
    );
  }
  lines.push(
    ...namedLines(
      "Question",
      current.exampleQuestions,
      "No questions.",
      (question) => question.question,
    ),
  );
  if ((current.toolConnectors || []).length > 0) {
    lines.push(
      ...namedLines(
        "Connector",
        current.toolConnectors,
        "No connectors.",
        (connector) => connector.name,
      ),
    );
  }
  if (hasOwn(current, "mcpServers")) {
    lines.push(...mcpStateLines(current.mcpServers));
  }

  return lines;
}

function mcpStateLines(servers: CardMcpServer[] | undefined): string[] {
  if (!servers || servers.length === 0) return ["No MCP servers."];
  return servers.map((server) => {
    const keys = (server.env || []).map((item) => item.key).filter(Boolean);
    const kind = server.transport === "stdio" ? "local" : "https";
    const state = server.enabled ? "on" : "off";
    return `MCP server: ${server.name || "(untitled)"} (${kind}, ${state}${keys.length ? `, env ${keys.join(", ")}` : ""})`;
  });
}

function itemKey(id: string | undefined, label: string): string {
  const trimmed = id?.trim();
  if (trimmed) return `id:${trimmed}`;
  return `label:${label.trim().toLowerCase()}`;
}

function quote(label: string): string {
  const clean = clip(label || "(untitled)", 80);
  return `"${clean || "(untitled)"}"`;
}

function diffList<T extends { id?: string }>(
  previous: T[] | undefined,
  current: T[] | undefined,
  noun: string,
  labelOf: (item: T) => string,
  changed: (before: T, after: T) => boolean,
): string[] {
  if (!previous || !current) return [];
  const previousByKey = new Map<string, T>();
  for (const item of previous) {
    const key = itemKey(item.id, labelOf(item));
    if (!previousByKey.has(key)) previousByKey.set(key, item);
  }
  const currentKeys = new Set<string>();
  const lines: string[] = [];
  for (const item of current) {
    const key = itemKey(item.id, labelOf(item));
    currentKeys.add(key);
    const before = previousByKey.get(key);
    if (!before) {
      lines.push(`${noun} added: ${quote(labelOf(item))}.`);
      continue;
    }
    if (changed(before, item)) {
      lines.push(`${noun} updated: ${quote(labelOf(item))}.`);
    }
  }
  for (const [key, item] of previousByKey) {
    if (!currentKeys.has(key)) {
      lines.push(`${noun} removed: ${quote(labelOf(item))}.`);
    }
  }
  return lines;
}

function sameText(
  left: string | undefined,
  right: string | undefined,
): boolean {
  return (left || "") === (right || "");
}

function sameList(
  left: string[] | undefined,
  right: string[] | undefined,
): boolean {
  return JSON.stringify(left || []) === JSON.stringify(right || []);
}

function docChanged(before: ReferenceDoc, after: ReferenceDoc): boolean {
  return (
    !sameText(before.title, after.title) ||
    !sameText(before.content, after.content) ||
    before.docType !== after.docType
  );
}

function ruleChanged(before: CardRule, after: CardRule): boolean {
  return (
    !sameText(before.title, after.title) ||
    !sameText(before.instruction, after.instruction) ||
    !sameText(before.authoritySource, after.authoritySource) ||
    !sameList(before.conceptNames, after.conceptNames)
  );
}

function conceptChanged(before: CardConcept, after: CardConcept): boolean {
  return (
    !sameText(before.name, after.name) ||
    !sameText(before.summary, after.summary) ||
    !sameText(before.details, after.details) ||
    !sameList(before.relatedConceptNames, after.relatedConceptNames)
  );
}

function bookmarkChanged(before: CardBookmark, after: CardBookmark): boolean {
  return (
    !sameText(before.label, after.label) ||
    !sameText(before.target, after.target) ||
    !sameText(before.note, after.note) ||
    before.toolKey !== after.toolKey
  );
}

function skillChanged(before: CardSkill, after: CardSkill): boolean {
  return (
    !sameText(before.name, after.name) ||
    !sameText(before.description, after.description) ||
    !sameText(before.instructions, after.instructions) ||
    before.sourceTool !== after.sourceTool
  );
}

function promptChanged(
  before: CardSystemPrompt,
  after: CardSystemPrompt,
): boolean {
  return (
    !sameText(before.title, after.title) ||
    !sameText(before.promptText, after.promptText) ||
    before.sourceTool !== after.sourceTool
  );
}

function mcpChanged(before: CardMcpServer, after: CardMcpServer): boolean {
  return (
    !sameText(before.name, after.name) ||
    before.transport !== after.transport ||
    before.enabled !== after.enabled ||
    !sameText(before.url, after.url) ||
    !sameText(before.command, after.command) ||
    JSON.stringify(before.args || []) !== JSON.stringify(after.args || []) ||
    JSON.stringify(before.headers || []) !== JSON.stringify(after.headers || []) ||
    JSON.stringify(before.env || []) !== JSON.stringify(after.env || [])
  );
}

function connectorChanged(
  before: CardToolConnector,
  after: CardToolConnector,
): boolean {
  return (
    !sameText(before.name, after.name) ||
    before.toolKey !== after.toolKey ||
    before.requirement !== after.requirement ||
    !sameText(before.whyNeeded, after.whyNeeded) ||
    !sameText(before.accessContactEmail, after.accessContactEmail) ||
    !sameList(before.resources, after.resources)
  );
}

function questionChanged(
  before: ExampleQuestion,
  after: ExampleQuestion,
): boolean {
  return (
    !sameText(before.question, after.question) ||
    !sameText(before.whyItMatters, after.whyItMatters) ||
    !sameText(before.investigationHint, after.investigationHint) ||
    !sameList(before.conceptNames, after.conceptNames)
  );
}

function scalarLine(
  label: string,
  previous: string | undefined,
  current: string | undefined,
  mode: "quoted" | "hidden",
): string | null {
  if ((previous ?? "") === (current ?? "")) return null;
  if (mode === "hidden") return `${label} changed.`;
  const from = clip(previous?.trim() ? previous : "empty", 80);
  const to = clip(current?.trim() ? current : "empty", 80);
  return `${label} changed from "${from}" to "${to}".`;
}

function visibilityLine(
  previous: CardVersionSnapshot,
  current: CardVersionSnapshot,
): string | null {
  if ((previous.visibility || "") === (current.visibility || "")) return null;
  const from =
    VISIBILITY_LABEL[previous.visibility || ""] ||
    previous.visibility ||
    "empty";
  const to =
    VISIBILITY_LABEL[current.visibility || ""] || current.visibility || "empty";
  return `Visibility changed from "${from}" to "${to}".`;
}

function diffLines(
  current: CardVersionSnapshot,
  previous: CardVersionSnapshot,
): string[] {
  const lines: string[] = [];
  const title = scalarLine("Title", previous.title, current.title, "quoted");
  if (title) lines.push(title);
  const summary = scalarLine(
    "Summary",
    previous.summary,
    current.summary,
    "hidden",
  );
  if (summary) lines.push(summary);

  if (hasOwn(previous, "tagline") && hasOwn(current, "tagline")) {
    const line = scalarLine(
      "Tagline",
      previous.tagline,
      current.tagline,
      "quoted",
    );
    if (line) lines.push(line);
  }
  if (hasOwn(previous, "outOfScope") && hasOwn(current, "outOfScope")) {
    const line = scalarLine(
      "Out of scope",
      previous.outOfScope,
      current.outOfScope,
      "hidden",
    );
    if (line) lines.push(line);
  }
  if (hasOwn(previous, "visibility") && hasOwn(current, "visibility")) {
    const line = visibilityLine(previous, current);
    if (line) lines.push(line);
  }
  if (hasOwn(previous, "department") && hasOwn(current, "department")) {
    const line = scalarLine(
      "Department",
      previous.department,
      current.department,
      "quoted",
    );
    if (line) lines.push(line);
  }

  if (hasOwn(previous, "appearance") && hasOwn(current, "appearance")) {
    if (
      JSON.stringify(previous.appearance || {}) !==
      JSON.stringify(current.appearance || {})
    ) {
      lines.push("Card look changed.");
    }
  }

  if (hasOwn(previous, "referenceDocs") && hasOwn(current, "referenceDocs")) {
    lines.push(
      ...diffList(
        previous.referenceDocs,
        current.referenceDocs,
        "Attachment",
        (doc) => doc.title,
        docChanged,
      ),
    );
  }
  lines.push(
    ...diffList(
      previous.rules,
      current.rules,
      "Rule",
      (rule) => rule.title,
      ruleChanged,
    ),
    ...diffList(
      previous.concepts,
      current.concepts,
      "Concept",
      (concept) => concept.name,
      conceptChanged,
    ),
  );
  if (hasOwn(previous, "bookmarks") && hasOwn(current, "bookmarks")) {
    lines.push(
      ...diffList(
        previous.bookmarks,
        current.bookmarks,
        "Bookmark",
        (bookmark) => bookmark.label,
        bookmarkChanged,
      ),
    );
  }
  if (hasOwn(previous, "skills") && hasOwn(current, "skills")) {
    lines.push(
      ...diffList(
        previous.skills,
        current.skills,
        "Skill",
        (skill) => skill.name,
        skillChanged,
      ),
    );
  }
  if (hasOwn(previous, "systemPrompts") && hasOwn(current, "systemPrompts")) {
    lines.push(
      ...diffList(
        previous.systemPrompts,
        current.systemPrompts,
        "Prompt",
        (prompt) => prompt.title,
        promptChanged,
      ),
    );
  }
  if (hasOwn(previous, "mcpServers") && hasOwn(current, "mcpServers")) {
    lines.push(
      ...diffList(
        previous.mcpServers,
        current.mcpServers,
        "MCP server",
        (server) => server.name,
        mcpChanged,
      ),
    );
  } else if (
    !hasOwn(previous, "mcpServers") &&
    (current.mcpServers || []).length > 0
  ) {
    for (const server of current.mcpServers || []) {
      lines.push(`MCP server added: ${quote(server.name)}.`);
    }
  }
  lines.push(
    ...diffList(
      previous.toolConnectors,
      current.toolConnectors,
      "Connector",
      (connector) => connector.name,
      connectorChanged,
    ),
    ...diffList(
      previous.exampleQuestions,
      current.exampleQuestions,
      "Question",
      (question) => question.question,
      questionChanged,
    ),
  );
  return lines;
}

/**
 * @notice Lines for history. A null previous snapshot is the first saved state.
 */
export function versionChangeLines(
  current: CardVersionSnapshot,
  previous: CardVersionSnapshot | null,
): string[] {
  if (!previous) return firstStateLines(current);
  return diffLines(current, previous);
}
