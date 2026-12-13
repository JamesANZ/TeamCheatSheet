/**
 * @title Gap review runner
 * @notice Reads the creator's sources, asks a different model to review, and records every change.
 */
import crypto from "node:crypto";
import { generateText, Output } from "ai";
import { getJudgeSelection } from "@/lib/ai/models";
import { recordAuditEvent } from "@/lib/audit/record";
import type { AuditCitationDraft } from "@/lib/audit/citations";
import {
  appendReviewLog,
  applyCardTextPatch,
  emptyGapState,
  fingerprintText,
  gapJudgePrompt,
  gapJudgeSchema,
  isAutoApplicable,
  mergeLivingUpdates,
  patchFromAnswer,
  patchFromConflictSide,
  publicChangeSummary,
  reviewSources,
  updatesFromSourceChange,
  type GapJudgeOutput,
  type SourceDocument,
} from "@/lib/cards/gap-finder";
import {
  collectCreatorSources,
  linkedDriveFiles,
  linkedGitHubRepos,
  registerDriveChangeChannel,
} from "@/lib/cards/gap-sources";
import {
  getGapState,
  getUserByEmail,
  getUserById,
  listCardIds,
  saveGapState,
  updateCapabilityCard,
  getCardDetailsBundle,
} from "@/lib/neo4j/graph-repository";
import type {
  CapabilityCard,
  CardGapState,
  CardTextPatch,
  LivingUpdate,
  WorkUser,
} from "@/lib/types";

const inflight = new Map<string, Promise<CardGapState | null>>();

function ownerOf(card: CapabilityCard): WorkUser | undefined {
  return getUserById(card.ownerId) || getUserByEmail(card.ownerEmail);
}

function appBaseUrl(): string {
  const configured = process.env.NEXTAUTH_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "";
}

async function askJudge(prompt: string): Promise<{
  output: GapJudgeOutput | null;
  modelId: string;
  provider: string;
}> {
  const selection = getJudgeSelection();
  if (!selection) {
    return { output: null, modelId: "rubric-fallback", provider: "rubric" };
  }
  try {
    const { output } = await generateText({
      model: selection.model,
      output: Output.object({ schema: gapJudgeSchema }),
      prompt,
    });
    return {
      output,
      modelId: selection.modelId,
      provider: selection.provider,
    };
  } catch (error) {
    console.error(
      "[gap-review] judge failed, using the rubric:",
      error instanceof Error ? error.message : error,
    );
    return { output: null, modelId: "rubric-fallback", provider: "rubric" };
  }
}

function citation(source: {
  kind: SourceDocument["kind"];
  label: string;
  url?: string;
  restricted: boolean;
  cardId: string;
}): AuditCitationDraft {
  const kind =
    source.kind === "github"
      ? "live_github"
      : source.kind === "attachment"
        ? "attachment"
        : source.kind === "card"
          ? "card"
          : "live_connector";
  return {
    kind,
    label: source.label,
    why: "Connected source for this card review",
    cardId: source.cardId,
    url: source.restricted ? undefined : source.url,
    toolKey:
      source.kind === "github"
        ? "github"
        : source.kind === "google_drive"
          ? "google_drive"
          : undefined,
  };
}

async function recordReview(input: {
  card: CapabilityCard;
  actor?: WorkUser;
  title: string;
  detail: string;
  modelId?: string;
  sources?: Array<Pick<SourceDocument, "kind" | "label" | "url" | "restricted">>;
}): Promise<void> {
  const actor = input.actor || ownerOf(input.card);
  await recordAuditEvent({
    kind: "card_review",
    actor: actor
      ? {
          id: actor.id,
          email: actor.email,
          name: actor.name,
          activeOrgId: actor.activeOrgId,
        }
      : null,
    authMode: "session",
    question: input.title,
    answer: input.detail,
    modelId: input.modelId,
    status: "ok",
    finishReason: "complete",
    cards: [
      {
        id: input.card.id,
        title: input.card.title,
        ownerId: input.card.ownerId,
        orgId: input.card.orgId,
        why: "Gap review",
      },
    ],
    citations: (input.sources || []).slice(0, 12).map((source) =>
      citation({ ...source, cardId: input.card.id }),
    ),
  });
}

async function maybeWatchDrive(
  card: CapabilityCard,
  state: CardGapState,
): Promise<CardGapState> {
  const secret = process.env.CRON_SECRET?.trim();
  const base = appBaseUrl();
  const owner = ownerOf(card);
  const token = owner?.connections?.google_drive?.accessToken;
  const file = linkedDriveFiles(card)[0];
  if (!secret || !base || !token || !file) return state;
  if (state.driveChannel?.id) return state;
  const channel = await registerDriveChangeChannel({
    token,
    fileId: file.id,
    channelId: crypto.randomUUID(),
    address: `${base}/api/connectors/google/notify`,
    channelToken: secret,
  });
  if (!channel) return state;
  return { ...state, driveChannel: channel };
}

async function writeState(
  card: CapabilityCard,
  state: CardGapState,
): Promise<CardGapState> {
  const watched = await maybeWatchDrive(card, state);
  return saveGapState(watched);
}

export async function runGapReview(
  cardId: string,
  options?: { force?: boolean },
): Promise<CardGapState | null> {
  const existingRun = inflight.get(`review:${cardId}`);
  if (existingRun) return existingRun;
  const run = reviewNow(cardId, options).finally(() => {
    inflight.delete(`review:${cardId}`);
  });
  inflight.set(`review:${cardId}`, run);
  return run;
}

async function reviewNow(
  cardId: string,
  options?: { force?: boolean },
): Promise<CardGapState | null> {
  const bundle = getCardDetailsBundle(cardId);
  if (!bundle) return null;
  const card = bundle.card;
  const previous = getGapState(card.id) || emptyGapState(card.id);
  if (
    !options?.force &&
    previous.reviewedVersion === card.version &&
    previous.reviewedAt
  ) {
    return previous;
  }

  const owner = ownerOf(card);
  const sources = await collectCreatorSources({
    card,
    connections: owner?.connections,
  });
  const judged = await askJudge(
    gapJudgePrompt({ cardTitle: card.title, sources }),
  );
  const now = new Date().toISOString();
  const reviewed = reviewSources({
    card,
    sources,
    previous,
    judge: judged.output,
    now,
  });
  let next: CardGapState = appendReviewLog(
    {
      ...previous,
      ...reviewed,
      reviewedVersion: card.version,
      reviewedAt: now,
      modelId: judged.modelId,
      judgeProvider: judged.provider,
    },
    {
      action: "reviewed",
      summary: `Reviewed version ${card.version} with ${reviewed.questions.filter((item) => item.status === "open").length} open questions.`,
      at: now,
    },
  );
  next = await writeState(card, next);
  await recordReview({
    card,
    actor: owner,
    title: `Gap review for ${card.title}`,
    detail: `Version ${card.version}. ${next.questions.filter((item) => item.status === "open").length} open questions, ${next.conflicts.filter((item) => item.status === "open").length} conflicts.`,
    modelId: judged.modelId,
    sources,
  });
  return next;
}

function watchToDocument(
  watch: CardGapState["watches"][number],
): SourceDocument {
  return {
    id: watch.id,
    kind: watch.kind,
    key: watch.key,
    label: watch.label,
    url: watch.url,
    text: watch.excerpt,
    modifiedAt: watch.modifiedAt,
    restricted: watch.restricted,
    readable: Boolean(watch.excerpt.trim()),
  };
}

export async function runLivingCheck(cardId: string): Promise<CardGapState | null> {
  const bundle = getCardDetailsBundle(cardId);
  if (!bundle) return null;
  const card = bundle.card;
  const owner = ownerOf(card);
  let state = getGapState(card.id) || emptyGapState(card.id);
  const sources = await collectCreatorSources({
    card,
    connections: owner?.connections,
  });
  const currentById = new Map(sources.map((source) => [source.id, source]));
  const freshUpdates: ReturnType<typeof updatesFromSourceChange> = [];
  const changed: SourceDocument[] = [];

  for (const watch of state.watches) {
    if (watch.kind === "attachment" || watch.kind === "card") continue;
    const current = currentById.get(watch.id);
    if (!current) continue;
    if (fingerprintText(current.text) === watch.fingerprint) continue;
    changed.push(current);
    freshUpdates.push(
      ...updatesFromSourceChange({
        card,
        previous: watchToDocument(watch),
        next: current,
      }),
    );
  }

  if (changed.length > 0) {
    const judged = await askJudge(
      gapJudgePrompt({
        cardTitle: card.title,
        sources: [sources.find((source) => source.kind === "card")!, ...changed].filter(
          Boolean,
        ),
        changed: {
          sourceId: changed[0].id,
          before:
            state.watches.find((watch) => watch.id === changed[0].id)?.excerpt ||
            "",
          after: changed[0].text,
        },
      }),
    );
    if (judged.output) {
      for (const update of judged.output.updates) {
        const source = currentById.get(update.sourceId) || changed[0];
        const risk =
          update.change === "renamed" &&
          update.before.includes("/") &&
          update.after.includes("/")
            ? "low"
            : "normal";
        freshUpdates.push({
          id: `gapu-${crypto.randomUUID().slice(0, 8)}`,
          title: update.title,
          why: update.why,
          diff: `${update.before}\n→ ${update.after}`,
          risk,
          status: "pending",
          sourceId: source.id,
          sourceLabel: source.label,
          sourceUrl: source.restricted ? undefined : source.url,
          sourceKind: source.kind,
          change: update.change,
          patch:
            risk === "low"
              ? { replaceInCard: { from: update.before, to: update.after } }
              : { appendToSummary: update.after },
          fingerprint: fingerprintText(
          `${source.id}|${update.change}|${update.before}|${update.after}`,
        ),
          createdAt: new Date().toISOString(),
        });
      }
    }
    const seen = new Set(state.updates.map((item) => item.fingerprint));
    state = {
      ...state,
      modelId: judged.modelId,
      judgeProvider: judged.provider,
      updates: mergeLivingUpdates(state.updates, freshUpdates),
    };
    for (const update of state.updates.filter(
      (item) => item.status === "pending" && !seen.has(item.fingerprint),
    )) {
      state = appendReviewLog(state, {
        action: "suggestion",
        summary: update.title,
        sourceLabel: update.sourceLabel,
        sourceUrl: update.sourceUrl,
      });
      await recordReview({
        card,
        actor: owner,
        title: `Suggested update for ${card.title}`,
        detail: `${update.title}. ${update.why}`,
        modelId: state.modelId,
        sources: [currentById.get(update.sourceId)].filter(
          (item): item is SourceDocument => Boolean(item),
        ),
      });
    }
  }

  const reviewed = reviewSources({
    card,
    sources,
    previous: state,
    now: new Date().toISOString(),
  });
  state = {
    ...state,
    questions: reviewed.questions,
    conflicts: reviewed.conflicts,
    watches: reviewed.watches,
    reviewedVersion: card.version,
    reviewedAt: new Date().toISOString(),
  };
  state = await applyReadyUpdates(card, owner, state);
  return writeState(card, state);
}

async function applyReadyUpdates(
  card: CapabilityCard,
  owner: WorkUser | undefined,
  state: CardGapState,
): Promise<CardGapState> {
  if (!state.autoApplyLowRisk || !owner) return state;
  let currentCard = card;
  let next = state;
  for (const update of [...next.updates]) {
    if (update.status !== "pending" || !isAutoApplicable(update)) continue;
    const applied = await applyUpdateToCard({
      card: currentCard,
      editor: owner,
      update,
      summary: publicChangeSummary({
        action: "Auto-applied a low-risk path update.",
        sourceLabel: update.sourceLabel,
        sourceUrl: update.sourceUrl,
        detail: update.title,
      }),
    });
    if (!applied.card) continue;
    currentCard = applied.card;
    next = markUpdate(next, update.id, "approved", true, applied.card.version);
    next = appendReviewLog(next, {
      action: "auto_applied",
      summary: update.title,
      sourceLabel: update.sourceLabel,
      sourceUrl: update.sourceUrl,
      version: applied.card.version,
    });
    await recordReview({
      card: currentCard,
      actor: owner,
      title: `Auto-applied update on ${card.title}`,
      detail: `${update.title}. Revert it from History.`,
      sources: [
        {
          kind: update.sourceKind,
          label: update.sourceLabel,
          url: update.sourceUrl,
          restricted: !update.sourceUrl,
        },
      ],
    });
  }
  return next;
}

function markUpdate(
  state: CardGapState,
  updateId: string,
  status: LivingUpdate["status"],
  autoApplied: boolean,
  version?: number,
): CardGapState {
  return {
    ...state,
    updates: state.updates.map((item) =>
      item.id === updateId
        ? {
            ...item,
            status,
            autoApplied: autoApplied || item.autoApplied,
            resolvedAt: new Date().toISOString(),
          }
        : item,
    ),
    log: version
      ? state.log.map((entry) =>
          entry.summary && entry.version === undefined && entry.action === "auto_applied"
            ? entry
            : entry,
        )
      : state.log,
  };
}

async function applyUpdateToCard(input: {
  card: CapabilityCard;
  editor: WorkUser;
  update: LivingUpdate;
  summary: string;
  patch?: CardTextPatch;
}): Promise<{ card: CapabilityCard | null }> {
  const patch = applyCardTextPatch(
    input.card,
    input.patch || input.update.patch,
  );
  if (!patch) return { card: input.card };
  const updated = await updateCapabilityCard({
    cardId: input.card.id,
    editor: input.editor,
    changeSummary: input.summary,
    patch,
  });
  return { card: updated };
}

export interface GapActionInput {
  editor: WorkUser;
  action:
    | "answer"
    | "dismiss"
    | "edit-question"
    | "resolve-conflict"
    | "flag-source"
    | "approve-update"
    | "decline-update"
    | "edit-update"
    | "set-auto";
  questionId?: string;
  conflictId?: string;
  sideId?: string;
  updateId?: string;
  text?: string;
  note?: string;
  flagOther?: boolean;
  apply?: boolean;
  autoApplyLowRisk?: boolean;
  patch?: CardTextPatch;
}

export async function performGapAction(
  cardId: string,
  input: GapActionInput,
): Promise<CardGapState> {
  const bundle = getCardDetailsBundle(cardId);
  if (!bundle) throw new Error("Card not found");
  const card = bundle.card;
  if (
    card.ownerId !== input.editor.id &&
    card.ownerEmail.toLowerCase() !== input.editor.email.toLowerCase()
  ) {
    throw new Error("Only the card owner can review these questions.");
  }
  let state = getGapState(card.id) || emptyGapState(card.id);

  if (input.action === "set-auto") {
    state = {
      ...state,
      autoApplyLowRisk: Boolean(input.autoApplyLowRisk),
    };
    state = appendReviewLog(state, {
      action: "edited",
      summary: state.autoApplyLowRisk
        ? "Low-risk path updates will apply automatically. Each one is a new version you can restore."
        : "Low-risk path updates now wait for approval.",
    });
    state = await saveGapState(state);
    if (state.autoApplyLowRisk) {
      state = await applyReadyUpdates(card, input.editor, state);
      state = await saveGapState(state);
    }
    return state;
  }

  if (input.action === "dismiss" || input.action === "edit-question" || input.action === "answer") {
    const question = state.questions.find((item) => item.id === input.questionId);
    if (!question) throw new Error("Question not found.");
    if (input.action === "edit-question") {
      state = {
        ...state,
        questions: state.questions.map((item) =>
          item.id === question.id
            ? {
                ...item,
                suggestion: input.text ?? item.suggestion,
                updatedAt: new Date().toISOString(),
              }
            : item,
        ),
      };
      state = appendReviewLog(state, {
        action: "edited",
        summary: `Edited the suggestion for: ${question.question}`,
      });
      return saveGapState(state);
    }
    if (input.action === "dismiss") {
      state = {
        ...state,
        questions: state.questions.map((item) =>
          item.id === question.id
            ? { ...item, status: "dismissed", updatedAt: new Date().toISOString() }
            : item,
        ),
      };
      state = appendReviewLog(state, {
        action: "dismissed",
        summary: question.question,
      });
      await recordReview({
        card,
        actor: input.editor,
        title: `Dismissed a gap question on ${card.title}`,
        detail: question.question,
      });
      return saveGapState(state);
    }
    const text = (input.text ?? question.suggestion).trim();
    if (!text) throw new Error("Write an answer before updating the card.");
    const source = state.watches.find((item) =>
      question.sourceIds.includes(item.id),
    );
    const patch = applyCardTextPatch(card, patchFromAnswer(question, text));
    let version = card.version;
    if (patch) {
      const updated = await updateCapabilityCard({
        cardId: card.id,
        editor: input.editor,
        changeSummary: publicChangeSummary({
          action: "Answered a gap question.",
          sourceLabel: source?.label,
          sourceUrl: source?.restricted ? undefined : source?.url,
          detail: question.question,
        }),
        patch,
      });
      version = updated?.version || version;
    }
    state = {
      ...state,
      questions: state.questions.map((item) =>
        item.id === question.id
          ? {
              ...item,
              suggestion: text,
              status: "answered",
              updatedAt: new Date().toISOString(),
            }
          : item,
      ),
    };
    state = appendReviewLog(state, {
      action: "answered",
      summary: question.question,
      version,
    });
    await recordReview({
      card,
      actor: input.editor,
      title: `Answered a gap question on ${card.title}`,
      detail: question.question,
    });
    return saveGapState(state);
  }

  if (input.action === "resolve-conflict" || input.action === "flag-source") {
    const conflict = state.conflicts.find((item) => item.id === input.conflictId);
    if (!conflict) throw new Error("Conflict not found.");
    const side = conflict.sides.find((item) => item.id === input.sideId);
    if (!side) throw new Error("Choose which source the card should follow.");
    if (input.action === "flag-source") {
      state = await flagSides({
        card,
        editor: input.editor,
        state,
        conflict,
        sides: [side],
        note: input.note,
      });
      return saveGapState(state);
    }
    if (input.flagOther) {
      state = await flagSides({
        card,
        editor: input.editor,
        state,
        conflict,
        sides: conflict.sides.filter((item) => item.id !== side.id),
        note: input.note,
      });
    }
    const patch = applyCardTextPatch(card, patchFromConflictSide(conflict, side));
    let version = card.version;
    if (patch) {
      const updated = await updateCapabilityCard({
        cardId: card.id,
        editor: input.editor,
        changeSummary: publicChangeSummary({
          action: `Kept ${conflict.topic} from the chosen source.`,
          sourceLabel: side.label,
          sourceUrl: side.restricted ? undefined : side.url,
          detail: "",
        }),
        patch,
      });
      version = updated?.version || version;
    }
    state = {
      ...state,
      conflicts: state.conflicts.map((item) =>
        item.id === conflict.id
          ? {
              ...item,
              status: "resolved",
              chosenSideId: side.id,
              resolvedAt: new Date().toISOString(),
            }
          : item,
      ),
    };
    state = appendReviewLog(state, {
      action: "resolved",
      summary: `Chose ${side.label} for ${conflict.topic}.`,
      sourceLabel: side.label,
      sourceUrl: side.restricted ? undefined : side.url,
      version,
    });
    await recordReview({
      card,
      actor: input.editor,
      title: `Resolved a conflict on ${card.title}`,
      detail: `${conflict.topic} now follows ${side.label}.`,
      sources: [
        {
          kind: side.kind,
          label: side.label,
          url: side.url,
          restricted: side.restricted,
        },
      ],
    });
    return saveGapState(state);
  }

  const update = state.updates.find((item) => item.id === input.updateId);
  if (!update) throw new Error("Suggestion not found.");
  if (input.action === "decline-update") {
    state = markUpdate(state, update.id, "declined", false);
    state = appendReviewLog(state, {
      action: "declined",
      summary: update.title,
      sourceLabel: update.sourceLabel,
      sourceUrl: update.sourceUrl,
    });
    await recordReview({
      card,
      actor: input.editor,
      title: `Declined a suggested update on ${card.title}`,
      detail: update.title,
      sources: [
        {
          kind: update.sourceKind,
          label: update.sourceLabel,
          url: update.sourceUrl,
          restricted: !update.sourceUrl,
        },
      ],
    });
    return saveGapState(state);
  }

  let patch = input.patch || update.patch;
  let nextUpdate = update;
  if (input.action === "edit-update") {
    const text = (input.text || "").trim();
    if (text) {
      const from = update.patch.replaceInCard?.from;
      patch =
        from && text !== from
          ? { replaceInCard: { from, to: text } }
          : { appendToSummary: text };
    }
    nextUpdate = {
      ...update,
      patch,
      diff: input.text ? `${update.diff.split("\n")[0]}\n→ ${input.text}` : update.diff,
    };
    state = {
      ...state,
      updates: state.updates.map((item) =>
        item.id === update.id ? nextUpdate : item,
      ),
    };
    state = appendReviewLog(state, {
      action: "edited",
      summary: `Edited the suggestion: ${update.title}`,
      sourceLabel: update.sourceLabel,
      sourceUrl: update.sourceUrl,
    });
    if (!input.apply) return saveGapState(state);
  }

  const applied = await applyUpdateToCard({
    card,
    editor: input.editor,
    update: nextUpdate,
    patch,
    summary: publicChangeSummary({
      action: "Approved a suggested update.",
      sourceLabel: update.sourceLabel,
      sourceUrl: update.sourceUrl,
      detail: update.title,
    }),
  });
  state = markUpdate(
    state,
    update.id,
    "approved",
    false,
    applied.card?.version,
  );
  state = {
    ...state,
    updates: state.updates.map((item) =>
      item.id === update.id ? { ...nextUpdate, status: "approved", resolvedAt: new Date().toISOString() } : item,
    ),
  };
  state = appendReviewLog(state, {
    action: "approved",
    summary: update.title,
    sourceLabel: update.sourceLabel,
    sourceUrl: update.sourceUrl,
    version: applied.card?.version,
  });
  await recordReview({
    card: applied.card || card,
    actor: input.editor,
    title: `Approved a suggested update on ${card.title}`,
    detail: `${update.title}. ${update.why}`,
    sources: [
      {
        kind: update.sourceKind,
        label: update.sourceLabel,
        url: update.sourceUrl,
        restricted: !update.sourceUrl,
      },
    ],
  });
  return saveGapState(state);
}

async function flagSides(input: {
  card: CapabilityCard;
  editor: WorkUser;
  state: CardGapState;
  conflict: CardGapState["conflicts"][number];
  sides: CardGapState["conflicts"][number]["sides"];
  note?: string;
}): Promise<CardGapState> {
  let state = input.state;
  for (const side of input.sides) {
    const note =
      input.note?.trim() ||
      `The card kept a different value for ${input.conflict.topic}. Please update or archive ${side.label}.`;
    const email = flagEmail(input.card, side.label);
    const notified = email ? await sendFlagEmail(email, side.label, note) : false;
    state = {
      ...state,
      flags: [
        {
          id: `flag-${crypto.randomUUID().slice(0, 8)}`,
          sourceId: side.sourceId,
          sourceLabel: side.label,
          sourceUrl: side.restricted ? undefined : side.url,
          topic: input.conflict.topic,
          note,
          notifiedEmail: notified ? email : undefined,
          createdAt: new Date().toISOString(),
        },
        ...state.flags,
      ].slice(0, 40),
      conflicts: state.conflicts.map((item) =>
        item.id === input.conflict.id
          ? { ...item, flaggedSideId: side.id }
          : item,
      ),
    };
    state = appendReviewLog(state, {
      action: "flagged",
      summary: `Flagged ${side.label} for its owner to update or archive.`,
      sourceLabel: side.label,
      sourceUrl: side.restricted ? undefined : side.url,
    });
    await recordReview({
      card: input.card,
      actor: input.editor,
      title: `Flagged an outdated source on ${input.card.title}`,
      detail: `${side.label} was flagged for ${input.conflict.topic}.`,
      sources: [
        {
          kind: side.kind,
          label: side.label,
          url: side.url,
          restricted: side.restricted,
        },
      ],
    });
  }
  return state;
}

function flagEmail(card: CapabilityCard, label: string): string | undefined {
  const connector = (card.toolConnectors || []).find((item) =>
    label.toLowerCase().includes(item.name.toLowerCase()),
  );
  const email = connector?.accessContactEmail?.trim();
  if (!email) return undefined;
  if (email.toLowerCase() === card.ownerEmail.toLowerCase()) return undefined;
  return email;
}

async function sendFlagEmail(
  to: string,
  label: string,
  note: string,
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return false;
  const from =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "TeamCheatSheet <onboarding@resend.dev>";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: `A Skill Card flagged ${label}`,
        text: note,
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export { verifyGitHubSignature } from "@/lib/cards/gap-finder";

export async function runLivingCheckForRepo(fullName: string): Promise<number> {
  let count = 0;
  for (const cardId of listCardIds()) {
    const bundle = getCardDetailsBundle(cardId);
    if (!bundle) continue;
    const linked = linkedGitHubRepos(bundle.card).includes(fullName);
    const watched = (getGapState(cardId)?.watches || []).some(
      (watch) => watch.kind === "github" && watch.key === fullName,
    );
    if (!linked && !watched) continue;
    await runLivingCheck(cardId);
    count += 1;
  }
  return count;
}

export async function runLivingCheckForDrive(): Promise<number> {
  let count = 0;
  for (const cardId of listCardIds()) {
    const bundle = getCardDetailsBundle(cardId);
    if (!bundle) continue;
    const linked = linkedDriveFiles(bundle.card).length > 0;
    const watched = (getGapState(cardId)?.watches || []).some(
      (watch) => watch.kind === "google_drive",
    );
    if (!linked && !watched) continue;
    await runLivingCheck(cardId);
    count += 1;
    if (count >= 25) break;
  }
  return count;
}

export async function runLivingCheckAll(): Promise<number> {
  let count = 0;
  for (const cardId of listCardIds()) {
    const bundle = getCardDetailsBundle(cardId);
    if (!bundle) continue;
    const hasSource =
      linkedGitHubRepos(bundle.card).length > 0 ||
      linkedDriveFiles(bundle.card).length > 0;
    if (!hasSource) continue;
    await runLivingCheck(cardId);
    count += 1;
    if (count >= 25) break;
  }
  return count;
}
