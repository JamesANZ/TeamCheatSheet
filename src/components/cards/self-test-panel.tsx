/**
 * @title Skill Card self-test review
 * @notice Asks the owner to approve grounded answers, flag gaps, and watch regressions.
 */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Loader2,
  Pencil,
  Trash2,
} from "lucide-react";
import { FormattedText } from "@/components/ui/formatted-text";
import {
  changedAnswersBadge,
  classifyFreshAnswer,
  isSelfTestFailure,
  latestRegressionRun,
} from "@/lib/cards/self-test";
import type {
  SelfTestFlagReason,
  SelfTestKind,
  SelfTestQuestion,
  SelfTestRun,
} from "@/lib/types";

const FLAG_OPTIONS: Array<{ id: SelfTestFlagReason; label: string }> = [
  { id: "wrong", label: "Wrong" },
  { id: "incomplete", label: "Incomplete" },
  { id: "outdated", label: "Outdated" },
  { id: "should_decline", label: "Should have declined" },
  { id: "should_not_decline", label: "Shouldn't have declined" },
];

interface SelfTestBundle {
  offer: "pending" | "skipped" | "started";
  changedCount: number;
  baselineVersion?: number;
  questions: SelfTestQuestion[];
  runs: SelfTestRun[];
  error?: string;
  question?: SelfTestQuestion;
  result?: { verdict: string; reason: string; answer: string };
}

async function readJson(res: Response): Promise<SelfTestBundle> {
  const data = (await res.json().catch(() => ({}))) as SelfTestBundle;
  if (!res.ok) {
    throw new Error(data.error || "Self-test failed.");
  }
  return data;
}

export function SelfTestPanel({
  cardId,
  cardVersion,
  autoStart,
  changedCount,
  baselineVersion,
  onCardUpdated,
}: {
  cardId: string;
  cardVersion: number;
  autoStart: boolean;
  changedCount: number;
  baselineVersion?: number;
  onCardUpdated: () => Promise<void>;
}) {
  const [open, setOpen] = useState(autoStart || changedCount > 0);
  const [bundle, setBundle] = useState<SelfTestBundle | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  const badge =
    changedAnswersBadge(
      bundle?.changedCount ?? changedCount,
      bundle?.baselineVersion ?? baselineVersion,
    ) || null;

  const onCardUpdatedRef = useRef(onCardUpdated);
  onCardUpdatedRef.current = onCardUpdated;

  const applyBundle = useCallback((next: SelfTestBundle) => {
    setBundle(next);
    setError(null);
  }, []);

  const post = useCallback(
    async (body: Record<string, unknown>) => {
      const res = await fetch(`/api/cards/${cardId}/self-test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await readJson(res);
      applyBundle(data);
      await onCardUpdatedRef.current();
      return data;
    },
    [applyBundle, cardId],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async (attempt: number, allowStart: boolean) => {
      try {
        const res = await fetch(`/api/cards/${cardId}/self-test`);
        const data = await readJson(res);
        if (cancelled) return;
        const visible = data.questions.some(
          (question) => question.status !== "removed",
        );
        if (allowStart && autoStart && !visible) {
          setBusy("Writing teammate questions and answering them…");
          const startedRes = await fetch(`/api/cards/${cardId}/self-test`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "start" }),
          });
          const started = await readJson(startedRes);
          if (cancelled) return;
          applyBundle(started);
          await onCardUpdatedRef.current();
          setBusy(null);
          return;
        }
        applyBundle(data);
        const approved = data.questions.some(
          (question) =>
            question.status !== "removed" &&
            question.status !== "pending" &&
            Boolean(question.approvedAnswer),
        );
        const regression = latestRegressionRun(data.runs);
        const caughtUp = regression?.cardVersion === cardVersion;
        if (approved && !caughtUp && attempt < 12) {
          setBusy("Checking this version against the saved test set…");
          timer = setTimeout(() => {
            void load(attempt + 1, false);
          }, 2500);
        } else {
          setBusy(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load self-test.",
          );
          setBusy(null);
        }
      }
    };

    void load(0, true);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [open, cardId, cardVersion, autoStart, applyBundle]);

  const questions = (bundle?.questions || []).filter(
    (question) => question.status !== "removed",
  );
  const regression = latestRegressionRun(bundle?.runs || []);

  return (
    <section className="float-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-ink">Self-test</h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-secondary">
            We&apos;ll test this card with questions teammates might ask. Answers
            come from the same grounded Q&amp;A teammates use.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {badge && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
            >
              {badge}
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((current) => !current)}
            className="rounded-full bg-surface px-3 py-1 text-xs font-medium text-ink ring-1 ring-black/[0.08]"
          >
            {open ? "Hide" : "Review self-test"}
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-4 space-y-3">
          {busy && (
            <p className="flex items-center gap-2 text-xs text-ink-secondary">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {busy}
            </p>
          )}
          {error && <p className="text-xs text-red-700">{error}</p>}

          {!busy && questions.length === 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setBusy("Writing teammate questions and answering them…");
                  void post({ action: "start" }).finally(() => setBusy(null));
                }}
                className="rounded-full bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Start self-test
              </button>
              <button
                type="button"
                onClick={() => {
                  void post({ action: "skip" }).then(() => setOpen(false));
                }}
                className="rounded-full bg-surface px-3 py-1.5 text-xs font-medium text-ink ring-1 ring-black/[0.08]"
              >
                Skip for now
              </button>
            </div>
          )}

          {questions.map((question) => {
            const prior = regression?.results.find(
              (result) => result.questionId === question.id,
            );
            const fresh = question.latestAnswer
              ? classifyFreshAnswer(question.kind, question.latestAnswer)
              : null;
            const failure =
              (prior && isSelfTestFailure(prior)) ||
              (fresh && isSelfTestFailure({ kind: question.kind, verdict: fresh.verdict }));
            const runId =
              prior && isSelfTestFailure(prior) ? regression?.id : undefined;
            return (
              <QuestionRow
                key={question.id}
                question={question}
                failure={Boolean(failure)}
                failureReason={prior?.reason || fresh?.reason}
                busy={busy !== null}
                editing={activeId === question.id}
                onEditToggle={() =>
                  setActiveId((current) =>
                    current === question.id ? null : question.id,
                  )
                }
                onApprove={() =>
                  void post({
                    action: "review",
                    decision: "approve",
                    questionId: question.id,
                    acknowledgedRunId: runId,
                  })
                }
                onRemove={() =>
                  void post({
                    action: "review",
                    decision: "remove",
                    questionId: question.id,
                  })
                }
                onSaveEdit={(text) =>
                  void post({
                    action: "review",
                    decision: "edit",
                    questionId: question.id,
                    question: text,
                  }).then(() => setActiveId(null))
                }
                onFlag={(flag) =>
                  void post(
                    flag.cardNote
                      ? {
                          action: "quick_add",
                          questionId: question.id,
                          text: flag.cardNote,
                          decision: "flag",
                          flagReason: flag.flagReason,
                          correctedAnswer: flag.correctedAnswer,
                          acknowledgedRunId: runId,
                        }
                      : {
                          action: "review",
                          decision: "flag",
                          questionId: question.id,
                          flagReason: flag.flagReason,
                          correctedAnswer: flag.correctedAnswer,
                          acknowledgedRunId: runId,
                        },
                  )
                }
              />
            );
          })}

          {questions.length > 0 && <AddQuestion onAdd={(body) => void post(body)} />}

          {bundle && bundle.runs.length > 0 && (
            <RunLog runs={bundle.runs} />
          )}
        </div>
      )}
    </section>
  );
}

function QuestionRow({
  question,
  failure,
  failureReason,
  busy,
  editing,
  onEditToggle,
  onApprove,
  onRemove,
  onSaveEdit,
  onFlag,
}: {
  question: SelfTestQuestion;
  failure: boolean;
  failureReason?: string;
  busy: boolean;
  editing: boolean;
  onEditToggle: () => void;
  onApprove: () => void;
  onRemove: () => void;
  onSaveEdit: (question: string) => void;
  onFlag: (flag: {
    flagReason: SelfTestFlagReason;
    correctedAnswer?: string;
    cardNote?: string;
  }) => void;
}) {
  const [draft, setDraft] = useState(question.question);
  const [flagging, setFlagging] = useState(false);
  const [flagReason, setFlagReason] = useState<SelfTestFlagReason>("wrong");
  const [corrected, setCorrected] = useState("");
  const [cardNote, setCardNote] = useState("");

  return (
    <article
      className={`rounded-xl p-3.5 ring-1 ${
        failure
          ? "bg-amber-50/80 ring-amber-200"
          : "bg-surface-subtle/60 ring-black/[0.06]"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded border border-black/[0.08] bg-surface px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-secondary">
          {question.kind}
        </span>
        {question.status === "approved" && (
          <span className="text-[10px] font-semibold text-emerald-700">Approved</span>
        )}
        {question.flagReason && (
          <span className="text-[10px] font-medium text-amber-800">
            {FLAG_OPTIONS.find((option) => option.id === question.flagReason)?.label}
          </span>
        )}
      </div>
      {editing ? (
        <label className="mt-2 block text-xs font-semibold text-ink">
          Edit question
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className="mt-1 w-full rounded-lg border border-black/[0.12] bg-surface px-3 py-2 text-sm font-normal text-ink"
          />
        </label>
      ) : (
        <p className="mt-2 text-sm font-medium text-ink">{question.question}</p>
      )}

      {question.answerError && (
        <p className="mt-2 text-xs text-red-700">{question.answerError}</p>
      )}
      {question.latestAnswer && (
        <div className="mt-2 text-sm text-ink">
          <FormattedText text={question.latestAnswer} />
        </div>
      )}
      {failure && failureReason && (
        <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {failureReason}
        </p>
      )}
      {(question.latestSources || []).length > 0 && (
        <ul className="mt-2 space-y-1">
          {(question.latestSources || []).map((source) => (
            <li key={source.label} className="text-[11px] text-ink-secondary">
              <span className="font-semibold text-ink">Source:</span> {source.label}
              {source.why ? `. ${source.why}` : ""}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || !question.latestAnswer}
          onClick={onApprove}
          className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
        >
          <Check className="h-3.5 w-3.5" />
          Correct
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setFlagging((current) => !current)}
          className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-950 disabled:opacity-50"
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Flag
        </button>
        {editing ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onSaveEdit(draft)}
            className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
          >
            Save question
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={onEditToggle}
            className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-xs font-medium text-ink ring-1 ring-black/[0.08] disabled:opacity-50"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit question
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={onRemove}
          className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-xs font-medium text-ink ring-1 ring-black/[0.08] disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Remove
        </button>
      </div>

      {flagging && (
        <form
          className="mt-3 space-y-2 rounded-lg bg-surface p-3 ring-1 ring-black/[0.06]"
          onSubmit={(event) => {
            event.preventDefault();
            onFlag({
              flagReason,
              correctedAnswer: corrected.trim() || undefined,
              cardNote: cardNote.trim() || undefined,
            });
            setFlagging(false);
          }}
        >
          <label className="block text-xs font-semibold text-ink">
            Why is this answer off?
            <select
              value={flagReason}
              onChange={(event) =>
                setFlagReason(event.target.value as SelfTestFlagReason)
              }
              className="mt-1 w-full rounded-lg border border-black/[0.12] bg-surface px-3 py-2 text-sm font-normal"
            >
              {FLAG_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-ink">
            Correct answer (optional)
            <textarea
              value={corrected}
              onChange={(event) => setCorrected(event.target.value)}
              rows={2}
              className="mt-1 w-full rounded-lg border border-black/[0.12] px-3 py-2 text-sm font-normal"
              placeholder="Leave blank if this trap should decline."
            />
          </label>
          <label className="block text-xs font-semibold text-ink">
            Add the missing or corrected info to the card?
            <textarea
              value={cardNote}
              onChange={(event) => setCardNote(event.target.value)}
              rows={3}
              className="mt-1 w-full rounded-lg border border-black/[0.12] px-3 py-2 text-sm font-normal"
              placeholder="This is saved as a new card version, then the question is asked again."
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
          >
            {cardNote.trim() ? "Save flag and update card" : "Save flag"}
          </button>
        </form>
      )}
    </article>
  );
}

function AddQuestion({
  onAdd,
}: {
  onAdd: (body: { action: "add_question"; question: string; kind: SelfTestKind }) => void;
}) {
  const [question, setQuestion] = useState("");
  const [kind, setKind] = useState<SelfTestKind>("answerable");
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (question.trim().length < 8) return;
        onAdd({ action: "add_question", question: question.trim(), kind });
        setQuestion("");
      }}
    >
      <label className="min-w-0 flex-[1_1_16rem] text-xs font-semibold text-ink">
        Add a question
        <input
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          className="mt-1 w-full rounded-lg border border-black/[0.12] bg-surface px-3 py-2 text-sm font-normal"
        />
      </label>
      <label className="text-xs font-semibold text-ink">
        Kind
        <select
          value={kind}
          onChange={(event) => setKind(event.target.value as SelfTestKind)}
          className="mt-1 block rounded-lg border border-black/[0.12] bg-surface px-3 py-2 text-sm font-normal"
        >
          <option value="answerable">answerable</option>
          <option value="trap">trap</option>
        </select>
      </label>
      <button
        type="submit"
        className="rounded-full bg-surface px-3 py-2 text-xs font-semibold text-ink ring-1 ring-black/[0.08]"
      >
        Add
      </button>
    </form>
  );
}

function RunLog({ runs }: { runs: SelfTestRun[] }) {
  return (
    <div>
      <h3 className="text-xs font-bold text-ink">Self-test runs</h3>
      <ul className="mt-2 space-y-1.5">
        {runs.slice(0, 8).map((run) => (
          <li key={run.id} className="text-[11px] text-ink-secondary">
            Version {run.cardVersion}: {run.passCount} passed, {run.changedCount}{" "}
            changed
            <span className="text-ink-muted">
              {" "}
              · {run.trigger} · {new Date(run.finishedAt).toLocaleString()}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SelfTestRunList({ cardId }: { cardId: string }) {
  const [runs, setRuns] = useState<SelfTestRun[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/cards/${cardId}/self-test`)
      .then(async (res) => {
        if (!res.ok) return { runs: [] as SelfTestRun[] };
        return (await res.json()) as { runs: SelfTestRun[] };
      })
      .then((data) => {
        if (!cancelled) setRuns(data.runs || []);
      })
      .catch(() => {
        if (!cancelled) setRuns([]);
      });
    return () => {
      cancelled = true;
    };
  }, [cardId]);

  if (!runs || runs.length === 0) return null;

  return (
    <div className="mt-6 border-t border-black/[0.06] pt-4">
      <h3 className="text-sm font-bold text-ink">Self-test</h3>
      <ul className="mt-2 space-y-2">
        {runs.map((run) => (
          <li key={run.id} className="text-xs text-ink-secondary">
            <span className="font-semibold text-ink">Version {run.cardVersion}</span>
            {": "}
            {run.passCount} passed, {run.changedCount} changed
          </li>
        ))}
      </ul>
    </div>
  );
}
