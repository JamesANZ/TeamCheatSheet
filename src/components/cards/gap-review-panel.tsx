/**
 * @title Gap review
 * @notice Questions, conflicts, and source updates for the card owner.
 */
"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Pencil, X } from "lucide-react";
import type { CardGapState, CardQualityStatus } from "@/lib/types";

function qualityStatusLabel(quality?: CardQualityStatus | null): string | null {
  if (!quality?.reviewedAt) return null;
  const questions = quality.openQuestions;
  const conflicts = quality.openConflicts;
  if (questions === 0 && conflicts === 0) return "No open questions";
  const parts: string[] = [];
  if (questions > 0) {
    parts.push(`${questions} open question${questions === 1 ? "" : "s"}`);
  }
  if (conflicts > 0) {
    parts.push(`${conflicts} conflict${conflicts === 1 ? "" : "s"}`);
  }
  return parts.join(" · ");
}

const RUBRIC_LABEL: Record<string, string> = {
  location: "Where it lives",
  definition: "Definition",
  owner: "Owner",
  contradiction: "Conflict",
  missing: "Missing detail",
  stale: "Possibly stale",
};

export function QualityStatusBadge({
  quality,
}: {
  quality?: CardQualityStatus | null;
}) {
  const label = qualityStatusLabel(quality);
  if (!label) return null;
  const open = (quality?.openQuestions || 0) + (quality?.openConflicts || 0) > 0;
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${
        open
          ? "border-amber-200 bg-amber-50 text-amber-800"
          : "border-emerald-200 bg-emerald-50 text-emerald-800"
      }`}
    >
      {label}
    </span>
  );
}

async function readState(res: Response): Promise<CardGapState | null> {
  const data = (await res.json().catch(() => ({}))) as {
    state?: CardGapState | null;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || "Could not update the review.");
  return data.state || null;
}

export function GapReviewPanel({
  cardId,
  cardVersion,
  onCardUpdated,
}: {
  cardId: string;
  cardVersion: number;
  onCardUpdated: () => Promise<void>;
}) {
  const [state, setState] = useState<CardGapState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const send = useCallback(
    async (body: Record<string, unknown>, key: string) => {
      setBusy(key);
      setError(null);
      try {
        const res = await fetch(`/api/cards/${cardId}/gap-review`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const next = await readState(res);
        setState(next);
        if (body.action && body.action !== "review" && body.action !== "edit-question" && body.action !== "edit-update") {
          await onCardUpdated();
        }
        if (body.apply) await onCardUpdated();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not update the review.");
      } finally {
        setBusy(null);
      }
    },
    [cardId, onCardUpdated],
  );

  useEffect(() => {
    let cancelled = false;
    setBusy("review");
    fetch(`/api/cards/${cardId}/gap-review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "review" }),
    })
      .then(readState)
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not review this card.");
        }
      })
      .finally(() => {
        if (!cancelled) setBusy((current) => (current === "review" ? null : current));
      });
    return () => {
      cancelled = true;
    };
  }, [cardId, cardVersion]);

  const questions = (state?.questions || []).filter((item) => item.status === "open");
  const conflicts = (state?.conflicts || []).filter((item) => item.status === "open");
  const updates = (state?.updates || []).filter((item) => item.status === "pending");

  return (
    <section className="float-card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.04] px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-ink">Gap review</h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-secondary">
            Questions for you to answer. The review does not decide which fact is true.
            Teammates only see how many questions are still open.
          </p>
          {state?.judgeProvider === "rubric" && (
            <p className="mt-2 text-xs text-ink-muted">
              This pass used the written rubric. Add a second model provider key and the judge will use a different provider from the one that answers card questions.
            </p>
          )}
          {state?.modelId && state.judgeProvider !== "rubric" && (
            <p className="mt-2 text-xs text-ink-muted">
              Reviewed by {state.modelId}, separate from the model that answers questions.
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-ink-secondary">
            <input
              type="checkbox"
              checked={Boolean(state?.autoApplyLowRisk)}
              onChange={(event) =>
                void send(
                  { action: "set-auto", autoApplyLowRisk: event.target.checked },
                  "auto",
                )
              }
            />
            Auto-apply renamed paths
          </label>
          <button
            type="button"
            onClick={() => void send({ action: "check" }, "check")}
            className="rounded-lg border border-black/[0.12] bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-subtle"
          >
            Check sources
          </button>
        </div>
      </div>

      {error && (
        <p className="px-5 pt-3 text-xs text-red-700">{error}</p>
      )}

      {busy === "review" && !state ? (
        <div className="flex items-center gap-2 px-5 py-6 text-sm text-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin" />
          Reviewing the card, attachments, and connected sources
        </div>
      ) : (
        <div className="space-y-5 px-5 py-4">
          <QuestionList
            questions={questions}
            drafts={drafts}
            busy={busy}
            onDraft={(id, value) => setDrafts((current) => ({ ...current, [id]: value }))}
            onAnswer={(id) =>
              void send(
                { action: "answer", questionId: id, text: drafts[id] },
                id,
              )
            }
            onDismiss={(id) => void send({ action: "dismiss", questionId: id }, id)}
            onEdit={(id) =>
              void send(
                { action: "edit-question", questionId: id, text: drafts[id] },
                id,
              )
            }
          />
          <ConflictList
            conflicts={conflicts}
            busy={busy}
            onUse={(conflictId, sideId, flagOther) =>
              void send(
                { action: "resolve-conflict", conflictId, sideId, flagOther },
                conflictId,
              )
            }
            onFlag={(conflictId, sideId) =>
              void send({ action: "flag-source", conflictId, sideId }, conflictId)
            }
          />
          <UpdateList
            updates={updates}
            drafts={drafts}
            busy={busy}
            onDraft={(id, value) => setDrafts((current) => ({ ...current, [id]: value }))}
            onApprove={(id) =>
              void send({ action: "approve-update", updateId: id }, id)
            }
            onDecline={(id) =>
              void send({ action: "decline-update", updateId: id }, id)
            }
            onEdit={(id, apply) =>
              void send(
                {
                  action: "edit-update",
                  updateId: id,
                  text: drafts[id],
                  apply,
                },
                id,
              )
            }
          />
          {(state?.log || []).length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-ink">Review history</h3>
              <ul className="mt-2 space-y-1.5">
                {state!.log.slice(0, 8).map((entry) => (
                  <li key={entry.id} className="text-xs text-ink-secondary">
                    <span className="font-medium text-ink">{entry.summary}</span>
                    {entry.sourceLabel ? ` · ${entry.sourceLabel}` : ""}
                    {entry.sourceUrl ? (
                      <>
                        {" "}
                        <a
                          href={entry.sourceUrl}
                          className="text-brand-700 underline"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open source
                        </a>
                      </>
                    ) : null}
                    {entry.version ? ` · version ${entry.version}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function QuestionList({
  questions,
  drafts,
  busy,
  onDraft,
  onAnswer,
  onDismiss,
  onEdit,
}: {
  questions: CardGapState["questions"];
  drafts: Record<string, string>;
  busy: string | null;
  onDraft: (id: string, value: string) => void;
  onAnswer: (id: string) => void;
  onDismiss: (id: string) => void;
  onEdit: (id: string) => void;
}) {
  return (
    <div>
      <h3 className="text-xs font-semibold text-ink">
        Open questions ({questions.length})
      </h3>
      {questions.length === 0 ? (
        <p className="mt-2 text-xs text-ink-muted">No open questions.</p>
      ) : (
        <ul className="mt-2 space-y-3">
          {questions.map((item) => {
            const draft = drafts[item.id] ?? item.suggestion;
            return (
              <li
                key={item.id}
                className="rounded-xl bg-surface-subtle/80 p-3 ring-1 ring-black/[0.05]"
              >
                <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  {RUBRIC_LABEL[item.rubric] || item.rubric}
                </div>
                <p className="mt-1 text-sm text-ink">{item.question}</p>
                <label className="mt-2 block text-[11px] font-medium text-ink-secondary">
                  Suggestion you can edit
                  <textarea
                    value={draft}
                    onChange={(event) => onDraft(item.id, event.target.value)}
                    rows={2}
                    className="mt-1 w-full rounded-lg border border-black/[0.08] bg-surface px-2.5 py-1.5 text-xs text-ink"
                  />
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy === item.id}
                    onClick={() => onAnswer(item.id)}
                    className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Answer
                  </button>
                  <button
                    type="button"
                    disabled={busy === item.id}
                    onClick={() => onEdit(item.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1 text-xs font-medium text-ink"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Save suggestion
                  </button>
                  <button
                    type="button"
                    disabled={busy === item.id}
                    onClick={() => onDismiss(item.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1 text-xs font-medium text-ink-secondary"
                  >
                    <X className="h-3.5 w-3.5" />
                    Dismiss
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ConflictList({
  conflicts,
  busy,
  onUse,
  onFlag,
}: {
  conflicts: CardGapState["conflicts"];
  busy: string | null;
  onUse: (conflictId: string, sideId: string, flagOther: boolean) => void;
  onFlag: (conflictId: string, sideId: string) => void;
}) {
  if (conflicts.length === 0) return null;
  return (
    <div>
      <h3 className="text-xs font-semibold text-ink">
        Conflicts ({conflicts.length})
      </h3>
      <ul className="mt-2 space-y-3">
        {conflicts.map((conflict) => (
          <li
            key={conflict.id}
            className="rounded-xl bg-amber-50/60 p-3 ring-1 ring-amber-200"
          >
            <p className="text-sm text-ink">{conflict.question}</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {conflict.sides.map((side) => (
                <div
                  key={side.id}
                  className="rounded-lg bg-surface p-2.5 text-xs ring-1 ring-black/[0.05]"
                >
                  <div className="font-semibold text-ink">{side.label}</div>
                  <p className="mt-1 text-ink-secondary">{side.claim}</p>
                  {side.url && (
                    <a
                      href={side.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-block text-brand-700 underline"
                    >
                      Open source
                    </a>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busy === conflict.id}
                      onClick={() => onUse(conflict.id, side.id, true)}
                      className="rounded-full bg-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Use this and flag the other
                    </button>
                    <button
                      type="button"
                      disabled={busy === conflict.id}
                      onClick={() => onUse(conflict.id, side.id, false)}
                      className="rounded-lg border border-black/[0.12] px-2.5 py-1 text-[11px] font-medium text-ink"
                    >
                      Use this
                    </button>
                    <button
                      type="button"
                      disabled={busy === conflict.id}
                      onClick={() => onFlag(conflict.id, side.id)}
                      className="rounded-lg border border-black/[0.12] px-2.5 py-1 text-[11px] font-medium text-ink-secondary"
                    >
                      Flag this source
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UpdateList({
  updates,
  drafts,
  busy,
  onDraft,
  onApprove,
  onDecline,
  onEdit,
}: {
  updates: CardGapState["updates"];
  drafts: Record<string, string>;
  busy: string | null;
  onDraft: (id: string, value: string) => void;
  onApprove: (id: string) => void;
  onDecline: (id: string) => void;
  onEdit: (id: string, apply: boolean) => void;
}) {
  if (updates.length === 0) return null;
  return (
    <div>
      <h3 className="text-xs font-semibold text-ink">
        Suggested updates ({updates.length})
      </h3>
      <ul className="mt-2 space-y-3">
        {updates.map((update) => (
          <li
            key={update.id}
            className="rounded-xl bg-surface-subtle/80 p-3 ring-1 ring-black/[0.05]"
          >
            <div className="text-sm font-medium text-ink">{update.title}</div>
            <p className="mt-1 text-xs text-ink-secondary">{update.why}</p>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg bg-surface px-2.5 py-2 text-[11px] text-ink">
              {update.diff}
            </pre>
            <p className="mt-1 text-[11px] text-ink-muted">
              From {update.sourceLabel}
              {update.sourceUrl ? (
                <>
                  {" "}
                  <a
                    href={update.sourceUrl}
                    className="text-brand-700 underline"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open source
                  </a>
                </>
              ) : null}
              {update.risk === "low" ? " · low risk" : ""}
            </p>
            <label className="mt-2 block text-[11px] font-medium text-ink-secondary">
              Edit the new text
              <textarea
                value={drafts[update.id] ?? update.patch.replaceInCard?.to ?? update.patch.appendToSummary ?? ""}
                onChange={(event) => onDraft(update.id, event.target.value)}
                rows={2}
                className="mt-1 w-full rounded-lg border border-black/[0.08] bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy === update.id}
                onClick={() => onApprove(update.id)}
                className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white"
              >
                <Check className="h-3.5 w-3.5" />
                Approve
              </button>
              <button
                type="button"
                disabled={busy === update.id}
                onClick={() => onEdit(update.id, true)}
                className="inline-flex items-center gap-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1 text-xs font-medium text-ink"
              >
                <Pencil className="h-3.5 w-3.5" />
                Approve edit
              </button>
              <button
                type="button"
                disabled={busy === update.id}
                onClick={() => onDecline(update.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1 text-xs font-medium text-ink-secondary"
              >
                <X className="h-3.5 w-3.5" />
                Decline
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
