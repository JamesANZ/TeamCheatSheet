/**
 * @title Audit citations
 * @notice Turns a context packet or MCP card list into source rows with a retrieval reason.
 */
import type { GraphContextPacket } from "@/lib/types";
import { AUDIT_SUMMARY_MAX, clipText } from "@/lib/audit/text";

export interface AuditCardRef {
  id: string;
  title: string;
  orgId?: string;
  ownerId: string;
  why?: string;
}

export interface AuditCitationDraft {
  kind:
    | "card"
    | "concept"
    | "rule"
    | "doc"
    | "skill"
    | "prompt"
    | "live_github"
    | "live_connector"
    | "mcp"
    | "attachment";
  label: string;
  why: string;
  cardId?: string;
  conceptId?: string;
  score?: number;
  hop?: 0 | 1;
  status?: string;
  url?: string;
  toolKey?: string;
  summary?: string;
}

const MAX_CITATIONS = 40;

function scoreLabel(score: number): string {
  return Number.isFinite(score) ? score.toFixed(2) : "n/a";
}

export function auditScope(input: {
  actorOrgId?: string;
  cards: AuditCardRef[];
}): {
  orgIds: string[];
  cardIds: string[];
  cardOwnerIds: string[];
  cardTitles: string[];
} {
  const orgIds: string[] = [];
  const cardIds: string[] = [];
  const cardOwnerIds: string[] = [];
  const cardTitles: string[] = [];
  const seenOrg = new Set<string>();
  const seenCard = new Set<string>();
  const seenOwner = new Set<string>();
  const seenTitle = new Set<string>();

  const push = (bucket: string[], seen: Set<string>, value?: string) => {
    const trimmed = value?.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    bucket.push(trimmed);
  };

  push(orgIds, seenOrg, input.actorOrgId);
  for (const card of input.cards) {
    push(cardIds, seenCard, card.id);
    push(cardOwnerIds, seenOwner, card.ownerId);
    push(cardTitles, seenTitle, card.title);
    push(orgIds, seenOrg, card.orgId);
  }

  return { orgIds, cardIds, cardOwnerIds, cardTitles };
}

function pushCitation(
  out: AuditCitationDraft[],
  seen: Set<string>,
  draft: AuditCitationDraft,
) {
  if (out.length >= MAX_CITATIONS) return;
  const key = `${draft.kind}:${draft.cardId || ""}:${draft.label}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({
    ...draft,
    label: clipText(draft.label, 300) || draft.kind,
    why: clipText(draft.why, 500) || "Used while answering",
    summary: clipText(draft.summary, AUDIT_SUMMARY_MAX),
  });
}

export function citationsFromCards(
  cards: AuditCardRef[],
): AuditCitationDraft[] {
  const out: AuditCitationDraft[] = [];
  const seen = new Set<string>();
  for (const card of cards) {
    pushCitation(out, seen, {
      kind: "card",
      cardId: card.id,
      label: card.title,
      why: card.why || "This Skill Card was returned to the MCP client.",
    });
  }
  return out;
}

export function citationsFromContext(input: {
  packet: GraphContextPacket;
  cards: AuditCardRef[];
  attachmentTitles?: string[];
}): AuditCitationDraft[] {
  const out: AuditCitationDraft[] = [];
  const seen = new Set<string>();

  for (const card of input.cards) {
    pushCitation(out, seen, {
      kind: "card",
      cardId: card.id,
      label: card.title,
      why:
        card.why || "This Skill Card was selected or matched for the question.",
    });
  }

  for (const card of input.packet.cardsUsed) {
    pushCitation(out, seen, {
      kind: "card",
      cardId: card.id,
      label: card.title,
      why: "This Skill Card was part of the context used to answer.",
    });
  }

  for (const concept of input.packet.matchedConcepts) {
    const score = scoreLabel(concept.score);
    pushCitation(out, seen, {
      kind: "concept",
      cardId: concept.cardId,
      conceptId: concept.conceptId,
      label: concept.name,
      score: concept.score,
      hop: concept.hop,
      summary: concept.summary,
      why:
        concept.hop === 0
          ? `Semantic match ${score}, direct hit on this concept.`
          : `Connected one hop via ${concept.viaConcept || "a related concept"} (score ${score}).`,
    });
  }

  for (const rule of input.packet.matchedRules) {
    pushCitation(out, seen, {
      kind: "rule",
      cardId: rule.cardId,
      label: rule.title,
      summary: rule.instruction,
      why: rule.authoritySource
        ? `Owner rule on this card. Authority: ${rule.authoritySource}.`
        : "Owner rule on this card.",
    });
  }

  for (const doc of input.packet.matchedDocs) {
    pushCitation(out, seen, {
      kind: "doc",
      cardId: doc.cardId,
      label: doc.title,
      summary: doc.excerpt,
      why: "Reference note or bookmark on a card used for this question.",
    });
  }

  for (const skill of input.packet.matchedSkills || []) {
    pushCitation(out, seen, {
      kind: "skill",
      cardId: skill.cardId,
      label: skill.name,
      summary: skill.description,
      why: "Attached skill included because its card was in context.",
    });
  }

  for (const prompt of input.packet.matchedSystemPrompts || []) {
    pushCitation(out, seen, {
      kind: "prompt",
      cardId: prompt.cardId,
      label: prompt.title,
      why: "Creator system prompt included because its card was in context.",
    });
  }

  for (const finding of input.packet.liveGitHubFindings || []) {
    pushCitation(out, seen, {
      kind: "live_github",
      label: finding.repo,
      status: finding.status,
      url: finding.url,
      toolKey: "github",
      summary: finding.summary,
      why: `Live GitHub lookup for a repo named on a card used for this question. Status: ${finding.status}.`,
    });
  }

  for (const finding of input.packet.liveConnectorFindings || []) {
    pushCitation(out, seen, {
      kind: "live_connector",
      label: finding.target,
      status: finding.status,
      url: finding.url,
      toolKey: finding.toolKey,
      summary: finding.summary,
      why: `Live ${finding.toolKey} lookup because a card connects ${finding.target}. Status: ${finding.status}.`,
    });
  }

  for (const title of input.attachmentTitles || []) {
    pushCitation(out, seen, {
      kind: "attachment",
      label: title,
      why: "File the asker attached to this question. The file body is not stored in the log.",
    });
  }

  return out;
}
