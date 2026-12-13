/**
 * @title Skill Card gap finder
 * @notice Turns a card and its sources into questions, conflicts, and suggested updates.
 *         Questions ask the creator what to keep. They do not decide which fact is true.
 */
import crypto from "node:crypto";
import { z } from "zod";
import type {
  CapabilityCard,
  CardGapState,
  CardQualityStatus,
  CardTextPatch,
  ConflictSide,
  GapQuestion,
  GapReviewEvent,
  GapRubric,
  GapSourceKind,
  GapTarget,
  LivingUpdate,
  SourceConflict,
  SourceWatch,
} from "@/lib/types";

export interface SourceDocument {
  id: string;
  kind: GapSourceKind;
  key: string;
  label: string;
  url?: string;
  text: string;
  modifiedAt?: string;
  restricted: boolean;
  readable: boolean;
}

export const RUBRIC_LINES = [
  "Every system or document should say where it lives (repo, folder, file, or link).",
  "Terms and acronyms used on the card should be defined.",
  "The card should name an owner and a fallback contact.",
  "Do not decide which fact is true. When the card and a source, or two sources, disagree, ask which value the card should keep and show both claims.",
  "Ask about important details that appear in a source and are missing from the card.",
  "Ask when a source looks older or describes something the card still states as current, including removed or renamed paths.",
] as const;

export const gapJudgeSchema = z.object({
  questions: z.array(
    z.object({
      rubric: z.enum([
        "location",
        "definition",
        "owner",
        "contradiction",
        "missing",
        "stale",
      ]),
      question: z.string(),
      suggestion: z.string(),
      target: z.enum(["summary", "bookmark", "rule", "concept", "owner"]),
      sourceIds: z.array(z.string()),
    }),
  ),
  conflicts: z.array(
    z.object({
      topic: z.string(),
      question: z.string(),
      sides: z.array(
        z.object({
          sourceId: z.string(),
          claim: z.string(),
        }),
      ),
    }),
  ),
  updates: z.array(
    z.object({
      title: z.string(),
      why: z.string(),
      before: z.string(),
      after: z.string(),
      risk: z.enum(["low", "normal"]),
      sourceId: z.string(),
      change: z.enum(["edited", "added", "renamed", "removed"]),
    }),
  ),
});

export type GapJudgeOutput = z.infer<typeof gapJudgeSchema>;

const ACRONYM_SKIP = new Set([
  "AI",
  "ID",
  "URL",
  "PDF",
  "FAQ",
  "UI",
  "UX",
  "PR",
  "QA",
  "HR",
  "IT",
  "US",
  "UK",
  "EU",
  "OK",
  "AM",
  "PM",
]);

const PATH_PATTERN = /\b(?:[\w.-]+\/)+[\w.-]+\.[\w]+\b/g;
const CLAIM_PATTERN =
  /(?:^|\n)\s*(?:[-*]|\d+\.)?\s*([A-Za-z][A-Za-z0-9 .\/_-]{1,48}?)\s*[:=]\s*([^\n]{1,180})/g;

export function newGapId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function fingerprintText(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex").slice(0, 16);
}

export function emptyGapState(cardId: string): CardGapState {
  return {
    id: `gap-${cardId}`,
    cardId,
    reviewedVersion: 0,
    autoApplyLowRisk: false,
    questions: [],
    conflicts: [],
    updates: [],
    watches: [],
    flags: [],
    log: [],
  };
}

export function qualityFromState(state: CardGapState): CardQualityStatus {
  return {
    openQuestions: state.questions.filter((item) => item.status === "open")
      .length,
    openConflicts: state.conflicts.filter((item) => item.status === "open")
      .length,
    pendingUpdates: state.updates.filter((item) => item.status === "pending")
      .length,
    reviewedAt: state.reviewedAt,
    reviewedVersion: state.reviewedVersion,
  };
}

/**
 * @notice Short status teammates can see. Counts only, no source text.
 */
export function qualityStatusLabel(
  quality?: CardQualityStatus | null,
): string | null {
  if (!quality?.reviewedAt) return null;
  const questions = quality.openQuestions;
  const conflicts = quality.openConflicts;
  if (questions === 0 && conflicts === 0) return "No open questions";
  const parts: string[] = [];
  if (questions > 0) {
    parts.push(
      `${questions} open question${questions === 1 ? "" : "s"}`,
    );
  }
  if (conflicts > 0) {
    parts.push(`${conflicts} conflict${conflicts === 1 ? "" : "s"}`);
  }
  return parts.join(" · ");
}

export function cardPlainText(card: CapabilityCard): string {
  const parts = [
    card.title,
    card.tagline,
    card.summary,
    card.outOfScope,
    card.ownerName,
    card.ownerEmail,
    card.ownerRole,
    ...(card.concepts || []).flatMap((item) => [
      item.name,
      item.summary,
      item.details,
    ]),
    ...(card.rules || []).flatMap((item) => [item.title, item.instruction]),
    ...(card.bookmarks || []).flatMap((item) => [
      item.label,
      item.target,
      item.note,
    ]),
    ...(card.toolConnectors || []).flatMap((item) => [
      item.name,
      item.whyNeeded,
      ...(item.resources || []),
      item.accessContactEmail || "",
    ]),
    ...(card.referenceDocs || []).flatMap((item) => [item.title, item.content]),
    ...(card.skills || []).flatMap((item) => [
      item.name,
      item.description,
      item.instructions,
    ]),
  ];
  return parts.filter(Boolean).join("\n");
}

export function cardSource(card: CapabilityCard): SourceDocument {
  return {
    id: "card",
    kind: "card",
    key: card.id,
    label: "Skill Card",
    text: cardPlainText(card),
    restricted: false,
    readable: true,
  };
}

export function attachmentSources(card: CapabilityCard): SourceDocument[] {
  return (card.referenceDocs || []).map((doc) => ({
    id: `attachment:${doc.id}`,
    kind: "attachment" as const,
    key: doc.id,
    label: doc.title || "Attachment",
    text: doc.content || "",
    modifiedAt: doc.addedAt,
    restricted: false,
    readable: Boolean(doc.content?.trim()),
  }));
}

export function gapJudgePrompt(input: {
  cardTitle: string;
  sources: SourceDocument[];
  changed?: { sourceId: string; before: string; after: string };
}): string {
  const packed = input.sources
    .map((source) => {
      const body = source.readable
        ? source.text.slice(0, 6000)
        : `(not readable${source.text ? `: ${source.text.slice(0, 240)}` : ""})`;
      return [
        `SOURCE ${source.id}`,
        `Label: ${source.label}`,
        `Kind: ${source.kind}`,
        source.url ? `Link: ${source.url}` : "",
        body,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n---\n\n");

  const changeBlock = input.changed
    ? [
        "A connected source changed. Review only the affected part of the card.",
        `Changed source id: ${input.changed.sourceId}`,
        "Previous text:",
        input.changed.before.slice(0, 4000),
        "Current text:",
        input.changed.after.slice(0, 4000),
        "Return a short suggested update for each real change, with a before and after the creator can approve.",
        "Mark risk as low only for a renamed path. Everything else is normal.",
      ].join("\n")
    : "This is a full review of the card. Leave updates empty unless a source text below is explicitly a change.";

  return [
    `Review the Skill Card "${input.cardTitle}" for its creator.`,
    "You ask questions. You never decide whether a fact is true, and you never pick which side of a disagreement is correct.",
    "Rubric:",
    ...RUBRIC_LINES.map((line, index) => `${index + 1}. ${line}`),
    changeBlock,
    "Write questions a person can answer in a sentence. Each suggestion is text they might add, which they can edit.",
    "If two sources or the card and a source give different values for the same thing, add a conflict with both claims and a question. Do not say which claim is right.",
    "Use only source ids from the pack.",
    "",
    packed,
  ].join("\n");
}

function clip(value: string, max = 180): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function claimKey(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, " ").trim();
}

interface Claim {
  key: string;
  label: string;
  value: string;
  source: SourceDocument;
}

function extractClaims(source: SourceDocument): Claim[] {
  if (!source.readable || !source.text.trim()) return [];
  const found: Claim[] = [];
  const seen = new Set<string>();
  for (const match of source.text.matchAll(CLAIM_PATTERN)) {
    const label = match[1].trim().replace(/[.:]$/, "");
    const value = match[2].trim();
    if (label.length < 2 || value.length < 1) continue;
    const key = claimKey(label);
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ key, label, value, source });
  }
  return found;
}

function definedIn(text: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`\\b${escaped}\\b\\s*\\(`),
    new RegExp(`\\b${escaped}\\b[^.\\n]{0,40}\\b(means|stands for)\\b`, "i"),
    new RegExp(`\\b(means|stands for)\\b[^.\\n]{0,40}\\b${escaped}\\b`, "i"),
  ];
  return patterns.some((pattern) => pattern.test(text));
}

function hasLocation(card: CapabilityCard, name: string): boolean {
  const needle = name.toLowerCase();
  const connector = (card.toolConnectors || []).find(
    (item) => item.name.toLowerCase() === needle,
  );
  if (connector?.resources.some((item) => item.trim())) return true;
  return (card.bookmarks || []).some((item) => {
    const blob = `${item.label} ${item.note}`.toLowerCase();
    return blob.includes(needle) && item.target.trim().length > 0;
  });
}

function hasFallbackContact(card: CapabilityCard): boolean {
  const text = cardPlainText(card);
  if (/\bfallback\b/i.test(text) || /if .{0,40}unavailable/i.test(text)) {
    return true;
  }
  const emails = new Set<string>();
  for (const match of text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)) {
    emails.add(match[0].toLowerCase());
  }
  emails.delete(card.ownerEmail.toLowerCase());
  const connectorEmails = (card.toolConnectors || [])
    .map((item) => item.accessContactEmail?.toLowerCase())
    .filter((email): email is string => Boolean(email));
  return (
    emails.size > 0 ||
    connectorEmails.some((email) => email !== card.ownerEmail.toLowerCase())
  );
}

function question(input: {
  rubric: GapRubric;
  question: string;
  suggestion: string;
  target: GapTarget;
  sourceIds: string[];
  now: string;
}): GapQuestion {
  return {
    id: newGapId("gapq"),
    rubric: input.rubric,
    question: input.question,
    suggestion: input.suggestion,
    target: input.target,
    sourceIds: input.sourceIds,
    status: "open",
    fingerprint: fingerprintText(
      `${input.rubric}:${input.question.toLowerCase().replace(/\s+/g, " ").trim()}`,
    ),
    createdAt: input.now,
    updatedAt: input.now,
  };
}

function heuristicQuestions(
  card: CapabilityCard,
  sources: SourceDocument[],
  now: string,
): GapQuestion[] {
  const items: GapQuestion[] = [];
  const text = cardPlainText(card);
  const cardDoc = sources.find((source) => source.kind === "card");

  for (const connector of card.toolConnectors || []) {
    if (hasLocation(card, connector.name)) continue;
    items.push(
      question({
        rubric: "location",
        question: `Where does ${connector.name} live? Add the repo, folder, or link teammates should open.`,
        suggestion: "",
        target: "bookmark",
        sourceIds: cardDoc ? [cardDoc.id] : [],
        now,
      }),
    );
  }

  for (const concept of card.concepts || []) {
    if (hasLocation(card, concept.name)) continue;
    if ((card.toolConnectors || []).some((item) => item.name === concept.name)) {
      continue;
    }
    const mentionedAsSystem =
      /\b(system|service|repo|folder|doc|document|dashboard)\b/i.test(
        `${concept.summary} ${concept.details}`,
      );
    if (!mentionedAsSystem) continue;
    items.push(
      question({
        rubric: "location",
        question: `Where does ${concept.name} live? The card describes it without a path or link.`,
        suggestion: "",
        target: "bookmark",
        sourceIds: cardDoc ? [cardDoc.id] : [],
        now,
      }),
    );
  }

  const acronyms = new Set<string>();
  for (const match of text.matchAll(/\b[A-Z]{2,6}\b/g)) {
    const term = match[0];
    if (ACRONYM_SKIP.has(term) || definedIn(text, term)) continue;
    acronyms.add(term);
  }
  for (const term of acronyms) {
    items.push(
      question({
        rubric: "definition",
        question: `What does ${term} mean on this card?`,
        suggestion: `${term} means `,
        target: "summary",
        sourceIds: cardDoc ? [cardDoc.id] : [],
        now,
      }),
    );
  }

  if (!hasFallbackContact(card)) {
    items.push(
      question({
        rubric: "owner",
        question: `Who should teammates contact if ${card.ownerName || "the owner"} is unavailable?`,
        suggestion: "Fallback contact: ",
        target: "owner",
        sourceIds: cardDoc ? [cardDoc.id] : [],
        now,
      }),
    );
  }

  const external = sources.filter((source) => source.kind !== "card");
  for (const source of external) {
    if (!source.readable) {
      if (source.kind === "github" || source.kind === "google_drive") {
        items.push(
          question({
            rubric: "location",
            question: `${source.label} is linked, but this review could not read it with your connection. Where should teammates look, or should the connection be refreshed?`,
            suggestion: "",
            target: "bookmark",
            sourceIds: [source.id],
            now,
          }),
        );
      }
      continue;
    }
    for (const claim of extractClaims(source)) {
      if (text.toLowerCase().includes(claim.key)) continue;
      items.push(
        question({
          rubric: "missing",
          question: `${source.label} mentions ${claim.label}. Should the card include it?`,
          suggestion: `${claim.label}: ${claim.value}`,
          target: "summary",
          sourceIds: [source.id],
          now,
        }),
      );
    }

    const stale = source.text.match(
      /\b(?:removed|deprecated|no longer|renamed to|was renamed)\b[^\n]{0,80}/i,
    );
    if (stale) {
      const paths = source.text.match(PATH_PATTERN) || [];
      const stillOnCard = paths.find((path) => text.includes(path));
      if (stillOnCard || /\bremoved\b/i.test(stale[0])) {
        items.push(
          question({
            rubric: "stale",
            question: `${source.label} describes a removal or rename${stillOnCard ? ` around ${stillOnCard}` : ""}. Does the card still match that source?`,
            suggestion: stillOnCard
              ? `Check whether ${stillOnCard} should stay on the card.`
              : "",
            target: "summary",
            sourceIds: [source.id],
            now,
          }),
        );
      }
    }
  }

  return dedupeQuestions(items).slice(0, 8);
}

function dedupeQuestions(items: GapQuestion[]): GapQuestion[] {
  const seen = new Set<string>();
  const kept: GapQuestion[] = [];
  for (const item of items) {
    if (seen.has(item.fingerprint)) continue;
    seen.add(item.fingerprint);
    kept.push(item);
  }
  return kept;
}

export function findConflicts(
  sources: SourceDocument[],
  now: string,
): SourceConflict[] {
  const grouped = new Map<string, Claim[]>();
  for (const source of sources) {
    for (const claim of extractClaims(source)) {
      const list = grouped.get(claim.key) || [];
      list.push(claim);
      grouped.set(claim.key, list);
    }
  }

  const conflicts: SourceConflict[] = [];
  for (const [key, claims] of grouped) {
    const distinct = new Set(claims.map((claim) => claimKey(claim.value)));
    if (distinct.size < 2) continue;
    const sides: ConflictSide[] = claims.slice(0, 4).map((claim) => ({
      id: `${claim.source.id}:${key}`,
      sourceId: claim.source.id,
      label: claim.source.label,
      url: claim.source.url,
      claim: `${claim.label}: ${claim.value}`,
      kind: claim.source.kind,
      restricted: claim.source.restricted,
    }));
    const topic = claims[0]?.label || key;
    const fingerprint = fingerprintText(
      `${key}|${sides
        .map((side) => claimKey(side.claim))
        .sort()
        .join("|")}`,
    );
    conflicts.push({
      id: newGapId("gapc"),
      topic,
      question: `These sources give different values for ${topic}. Which should the card use?`,
      sides,
      status: "open",
      fingerprint,
      createdAt: now,
    });
  }
  return conflicts.slice(0, 6);
}

function pathsIn(text: string): string[] {
  return [...new Set(text.match(PATH_PATTERN) || [])];
}

function pathIsCurrent(text: string, path: string): boolean {
  if (!text.includes(path)) return false;
  const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const retired = new RegExp(
    `${escaped}\\s+was removed|removed\\s+${escaped}|${escaped}\\s+(?:is|was)\\s+deprecated`,
    "i",
  );
  return !retired.test(text);
}

function basename(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

export function isPathRename(before: string, after: string): boolean {
  const left = before.trim();
  const right = after.trim();
  if (!left || !right || left === right) return false;
  if (!left.includes("/") || !right.includes("/")) return false;
  return basename(left) === basename(right);
}

export function formatDiff(before: string, after: string): string {
  return `${before.trim()}\n→ ${after.trim()}`;
}

/**
 * @notice Suggested card updates from one source's previous and current text.
 */
export function updatesFromSourceChange(input: {
  card: CapabilityCard;
  previous: SourceDocument;
  next: SourceDocument;
  now?: string;
}): LivingUpdate[] {
  const now = input.now || new Date().toISOString();
  const cardText = cardPlainText(input.card);
  const oldPaths = pathsIn(input.previous.text);
  const newPaths = pathsIn(input.next.text);
  const updates: LivingUpdate[] = [];

  for (const oldPath of oldPaths) {
    if (pathIsCurrent(input.next.text, oldPath) || !cardText.includes(oldPath)) {
      continue;
    }
    const renamed = newPaths.find(
      (path) => path !== oldPath && basename(path) === basename(oldPath),
    );
    if (renamed) {
      updates.push(
        livingUpdate({
          title: `Update path for ${basename(oldPath)}`,
          why: `${input.next.label} renamed ${oldPath} to ${renamed}.`,
          before: oldPath,
          after: renamed,
          risk: "low",
          source: input.next,
          change: "renamed",
          now,
        }),
      );
      continue;
    }
    updates.push(
      livingUpdate({
        title: `${basename(oldPath)} is no longer in ${input.next.label}`,
        why: `${input.next.label} no longer lists ${oldPath}, which the card still mentions.`,
        before: oldPath,
        after: "",
        risk: "normal",
        source: input.next,
        change: "removed",
        now,
      }),
    );
  }

  const previousClaims = new Map(
    extractClaims(input.previous).map((claim) => [claim.key, claim.value]),
  );
  for (const claim of extractClaims(input.next)) {
    const previousValue = previousClaims.get(claim.key);
    if (!previousValue || claimKey(previousValue) === claimKey(claim.value)) {
      continue;
    }
    if (!cardText.toLowerCase().includes(claimKey(previousValue)) &&
      !cardText.includes(previousValue)) {
      continue;
    }
    updates.push(
      livingUpdate({
        title: `${claim.label} changed in ${input.next.label}`,
        why: `${input.next.label} changed ${claim.label}. The card still has room to record which value teammates should use.`,
        before: `${claim.label}: ${previousValue}`,
        after: `${claim.label}: ${claim.value}`,
        risk: "normal",
        source: input.next,
        change: "edited",
        now,
      }),
    );
  }

  if (updates.length === 0 && input.previous.text.trim() !== input.next.text.trim()) {
    const added = clip(input.next.text, 220);
    updates.push(
      livingUpdate({
        title: `${input.next.label} was updated`,
        why: `${input.next.label} changed. Read the new text and decide whether the card should change.`,
        before: clip(input.previous.text, 220),
        after: added,
        risk: "normal",
        source: input.next,
        change: input.previous.text.trim() ? "edited" : "added",
        now,
      }),
    );
  }

  return updates.slice(0, 6);
}

function livingUpdate(input: {
  title: string;
  why: string;
  before: string;
  after: string;
  risk: "low" | "normal";
  source: SourceDocument;
  change: LivingUpdate["change"];
  now: string;
}): LivingUpdate {
  const patch: CardTextPatch = input.after
    ? input.change === "renamed" || isPathRename(input.before, input.after)
      ? { replaceInCard: { from: input.before, to: input.after } }
      : { appendToSummary: input.after }
    : { appendToSummary: `Confirm whether to remove: ${input.before}` };
  return {
    id: newGapId("gapu"),
    title: input.title,
    why: input.why,
    diff: input.after
      ? formatDiff(input.before, input.after)
      : formatDiff(input.before, "(remove from the card)"),
    risk: input.risk,
    status: "pending",
    sourceId: input.source.id,
    sourceLabel: input.source.label,
    sourceUrl: input.source.url,
    sourceKind: input.source.kind,
    change: input.change,
    patch,
    fingerprint: fingerprintText(
      `${input.source.id}|${input.change}|${input.before}|${input.after}`,
    ),
    createdAt: input.now,
  };
}

export function isAutoApplicable(update: LivingUpdate): boolean {
  return (
    update.risk === "low" &&
    update.change === "renamed" &&
    Boolean(update.patch.replaceInCard?.from) &&
    Boolean(update.patch.replaceInCard?.to) &&
    isPathRename(
      update.patch.replaceInCard?.from || "",
      update.patch.replaceInCard?.to || "",
    )
  );
}

export function watchesFromSources(sources: SourceDocument[]): SourceWatch[] {
  return sources
    .filter((source) => source.kind !== "card")
    .map((source) => ({
      id: source.id,
      kind: source.kind,
      key: source.key,
      label: source.label,
      url: source.url,
      fingerprint: fingerprintText(source.text),
      excerpt: source.text.slice(0, 4000),
      modifiedAt: source.modifiedAt,
      restricted: source.restricted,
    }));
}

function dropSettledQuestions(
  fresh: GapQuestion[],
  previous: GapQuestion[],
): GapQuestion[] {
  const settled = new Set(
    previous
      .filter((item) => item.status !== "open")
      .map((item) => item.fingerprint),
  );
  return fresh.filter((item) => !settled.has(item.fingerprint));
}

function dropSettledConflicts(
  fresh: SourceConflict[],
  previous: SourceConflict[],
): SourceConflict[] {
  const settled = new Set(
    previous
      .filter((item) => item.status !== "open")
      .map((item) => item.fingerprint),
  );
  return fresh.filter((item) => !settled.has(item.fingerprint));
}

export function applyJudgeOutput(input: {
  output: GapJudgeOutput;
  sources: SourceDocument[];
  now: string;
}): { questions: GapQuestion[]; conflicts: SourceConflict[] } {
  const known = new Map(input.sources.map((source) => [source.id, source]));
  const questions = input.output.questions.slice(0, 8).map((item) =>
    question({
      rubric: item.rubric,
      question: item.question.trim(),
      suggestion: item.suggestion.trim(),
      target: item.target,
      sourceIds: item.sourceIds.filter((id) => known.has(id)),
      now: input.now,
    }),
  );
  const conflicts: SourceConflict[] = [];
  for (const item of input.output.conflicts.slice(0, 6)) {
    const sides: ConflictSide[] = [];
    for (const side of item.sides) {
      const source = known.get(side.sourceId);
      if (!source || !side.claim.trim()) continue;
      sides.push({
        id: `${source.id}:${claimKey(item.topic)}`,
        sourceId: source.id,
        label: source.label,
        url: source.url,
        claim: side.claim.trim(),
        kind: source.kind,
        restricted: source.restricted,
      });
    }
    if (sides.length < 2) continue;
    conflicts.push({
      id: newGapId("gapc"),
      topic: item.topic.trim(),
      question:
        item.question.trim() ||
        `These sources give different values for ${item.topic.trim()}. Which should the card use?`,
      sides,
      status: "open",
      fingerprint: fingerprintText(
        `${claimKey(item.topic)}|${sides
          .map((side) => claimKey(side.claim))
          .sort()
          .join("|")}`,
      ),
      createdAt: input.now,
    });
  }
  return { questions: dedupeQuestions(questions), conflicts };
}

/**
 * @notice Full rubric pass. Model output wins when it returns questions; the rubric pass still adds conflicts the model missed.
 */
export function reviewSources(input: {
  card: CapabilityCard;
  sources: SourceDocument[];
  previous?: CardGapState | null;
  judge?: GapJudgeOutput | null;
  now?: string;
}): Pick<CardGapState, "questions" | "conflicts" | "watches"> {
  const now = input.now || new Date().toISOString();
  const previous = input.previous;
  const rubricQuestions = heuristicQuestions(input.card, input.sources, now);
  const rubricConflicts = findConflicts(input.sources, now);
  let questions = rubricQuestions;
  let conflicts = rubricConflicts;
  if (input.judge && input.judge.questions.length > 0) {
    const applied = applyJudgeOutput({
      output: input.judge,
      sources: input.sources,
      now,
    });
    questions = applied.questions;
    const topics = new Set(applied.conflicts.map((item) => claimKey(item.topic)));
    conflicts = [
      ...applied.conflicts,
      ...rubricConflicts.filter((item) => !topics.has(claimKey(item.topic))),
    ];
  }
  if (previous) {
    questions = dropSettledQuestions(questions, previous.questions);
    conflicts = dropSettledConflicts(conflicts, previous.conflicts);
    const kept = previous.questions.filter((item) => item.status !== "open");
    const keptConflicts = previous.conflicts.filter(
      (item) => item.status !== "open",
    );
    questions = [...questions, ...kept].slice(0, 40);
    conflicts = [...conflicts, ...keptConflicts].slice(0, 30);
  }
  return {
    questions,
    conflicts,
    watches: watchesFromSources(input.sources),
  };
}

export function mergeLivingUpdates(
  previous: LivingUpdate[],
  fresh: LivingUpdate[],
): LivingUpdate[] {
  const settled = new Set(
    previous
      .filter((item) => item.status !== "pending")
      .map((item) => item.fingerprint),
  );
  const pendingFingerprints = new Set(
    previous
      .filter((item) => item.status === "pending")
      .map((item) => item.fingerprint),
  );
  const additions = fresh.filter(
    (item) =>
      !settled.has(item.fingerprint) && !pendingFingerprints.has(item.fingerprint),
  );
  return [...additions, ...previous].slice(0, 40);
}

function replaceAll(value: string, from: string, to: string): string {
  if (!from || !value.includes(from)) return value;
  return value.split(from).join(to);
}

/**
 * @notice Applies a creator-approved text change. Returns null when nothing on the card would change.
 */
export function applyCardTextPatch(
  card: CapabilityCard,
  patch: CardTextPatch,
): Partial<CapabilityCard> | null {
  const next: Partial<CapabilityCard> = {};
  let changed = false;

  if (patch.replaceInCard?.from && patch.replaceInCard.to) {
    const { from, to } = patch.replaceInCard;
    const summary = replaceAll(card.summary || "", from, to);
    const outOfScope = replaceAll(card.outOfScope || "", from, to);
    const tagline = replaceAll(card.tagline || "", from, to);
    if (summary !== card.summary) {
      next.summary = summary;
      changed = true;
    }
    if (outOfScope !== card.outOfScope) {
      next.outOfScope = outOfScope;
      changed = true;
    }
    if (tagline !== card.tagline) {
      next.tagline = tagline;
      changed = true;
    }
    const concepts = (card.concepts || []).map((item) => ({
      ...item,
      summary: replaceAll(item.summary, from, to),
      details: replaceAll(item.details, from, to),
    }));
    if (JSON.stringify(concepts) !== JSON.stringify(card.concepts || [])) {
      next.concepts = concepts;
      changed = true;
    }
    const rules = (card.rules || []).map((item) => ({
      ...item,
      title: replaceAll(item.title, from, to),
      instruction: replaceAll(item.instruction, from, to),
    }));
    if (JSON.stringify(rules) !== JSON.stringify(card.rules || [])) {
      next.rules = rules;
      changed = true;
    }
    const bookmarks = (card.bookmarks || []).map((item) => ({
      ...item,
      label: replaceAll(item.label, from, to),
      target: replaceAll(item.target, from, to),
      note: replaceAll(item.note, from, to),
    }));
    if (JSON.stringify(bookmarks) !== JSON.stringify(card.bookmarks || [])) {
      next.bookmarks = bookmarks;
      changed = true;
    }
    const toolConnectors = (card.toolConnectors || []).map((item) => ({
      ...item,
      resources: (item.resources || []).map((resource) =>
        replaceAll(resource, from, to),
      ),
      whyNeeded: replaceAll(item.whyNeeded, from, to),
    }));
    if (
      JSON.stringify(toolConnectors) !==
      JSON.stringify(card.toolConnectors || [])
    ) {
      next.toolConnectors = toolConnectors;
      changed = true;
    }
  }

  if (patch.appendToSummary?.trim()) {
    const line = patch.appendToSummary.trim();
    const summary = card.summary || "";
    if (!summary.includes(line)) {
      next.summary = summary.trim() ? `${summary.trim()}\n${line}` : line;
      changed = true;
    }
  }

  if (patch.addBookmark?.target.trim()) {
    const bookmark = patch.addBookmark;
    const exists = (card.bookmarks || []).some(
      (item) => item.target === bookmark.target && item.label === bookmark.label,
    );
    if (!exists) {
      next.bookmarks = [
        ...(next.bookmarks || card.bookmarks || []),
        {
          id: newGapId("bm"),
          label: bookmark.label || bookmark.target,
          target: bookmark.target,
          note: bookmark.note || "",
          toolKey: bookmark.toolKey,
        },
      ];
      changed = true;
    }
  }

  if (patch.addRule?.instruction.trim()) {
    next.rules = [
      ...(next.rules || card.rules || []),
      {
        id: newGapId("rule"),
        title: patch.addRule.title || "Note",
        instruction: patch.addRule.instruction.trim(),
        conceptNames: [],
      },
    ];
    changed = true;
  }

  if (patch.addConcept?.name.trim()) {
    next.concepts = [
      ...(next.concepts || card.concepts || []),
      {
        id: newGapId("concept"),
        name: patch.addConcept.name.trim(),
        summary: patch.addConcept.summary || "",
        details: patch.addConcept.details || "",
        relatedConceptNames: [],
      },
    ];
    changed = true;
  }

  return changed ? next : null;
}

export function patchFromAnswer(
  item: GapQuestion,
  text: string,
): CardTextPatch {
  const answer = text.trim();
  if (item.target === "bookmark") {
    return {
      addBookmark: {
        label: answer.slice(0, 80) || "Location",
        target: answer,
        note: item.question,
      },
    };
  }
  if (item.target === "rule" || item.target === "owner") {
    return {
      addRule: {
        title: item.target === "owner" ? "Fallback contact" : clip(item.question, 80),
        instruction: answer,
      },
    };
  }
  if (item.target === "concept") {
    return {
      addConcept: {
        name: clip(item.question, 60),
        summary: answer,
        details: answer,
      },
    };
  }
  return { appendToSummary: answer };
}

export function patchFromConflictSide(
  conflict: SourceConflict,
  side: ConflictSide,
): CardTextPatch {
  return {
    appendToSummary: `${conflict.topic}: ${side.claim.replace(/^[^:]+:\s*/, "")}`,
  };
}

export function appendReviewLog(
  state: CardGapState,
  event: Omit<GapReviewEvent, "id" | "at"> & { at?: string },
): CardGapState {
  const entry: GapReviewEvent = {
    id: newGapId("glog"),
    at: event.at || new Date().toISOString(),
    action: event.action,
    summary: event.summary,
    sourceLabel: event.sourceLabel,
    sourceUrl: event.sourceUrl,
    version: event.version,
  };
  return { ...state, log: [entry, ...state.log].slice(0, 80) };
}

/**
 * @notice Activity and history lines name the source. They omit restricted excerpts.
 */
export function verifyGitHubSignature(
  body: string,
  header: string | null,
  secret: string,
): boolean {
  if (!header || !secret) return false;
  const digest = crypto.createHmac("sha256", secret).update(body).digest("hex");
  const expected = Buffer.from(`sha256=${digest}`);
  const actual = Buffer.from(header);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function publicChangeSummary(input: {
  action: string;
  sourceLabel?: string;
  sourceUrl?: string;
  detail: string;
}): string {
  const source = input.sourceLabel
    ? ` Source: ${input.sourceLabel}${input.sourceUrl ? ` (${input.sourceUrl})` : ""}.`
    : "";
  return `${input.action}${source} ${input.detail}`.trim();
}
