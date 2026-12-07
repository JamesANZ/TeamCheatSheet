/**
 * @title Guided signup intake
 * @notice Department first, then a voice or typed interview that pauses to confirm likely files, then a knowledge card.
 */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { UIMessage } from "ai";
import {
  ArrowRight,
  Check,
  FolderGit2,
  HardDrive,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { VoiceTextInterviewer } from "@/components/interview/voice-text-interviewer";
import { getDepartmentBadgeClasses } from "@/lib/catalog/templates-and-tools";
import {
  type GuidedIntakeState,
  type RankedSource,
  GUIDED_DEPARTMENTS,
  PAYOFF_LINE,
  PREVIEW_SOURCE_CANDIDATES,
  acceptUtterance,
  buildKnowledgeCard,
  chooseDepartment,
  confirmSources,
  emptyIntakeState,
  followOnLines,
  openingLine,
  rankLikelySources,
  sourceTopic,
} from "@/lib/onboarding/guided-intake";

const STORAGE_KEY = "tcs-guided-intake";

function toMessages(lines: { role: "user" | "assistant"; text: string }[]): UIMessage[] {
  return lines.map((line, index) => ({
    id: `line-${index}`,
    role: line.role,
    parts: [{ type: "text" as const, text: line.text }],
  }));
}

export function GuidedIntakeFlow({
  preview,
  nextUrl,
}: {
  preview: boolean;
  nextUrl: string;
}) {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [state, setState] = useState<GuidedIntakeState>(emptyIntakeState);
  const [customDepartment, setCustomDepartment] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [suggestions, setSuggestions] = useState<RankedSource[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [redirectQuery, setRedirectQuery] = useState("");
  const [loadingSources, setLoadingSources] = useState(false);
  const [sourceNotice, setSourceNotice] = useState<string | null>(null);
  const [connections, setConnections] = useState({
    github: false,
    google_drive: false,
  });
  const [shareWithOrg, setShareWithOrg] = useState(true);
  const [shareWithAi, setShareWithAi] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{
    cardId?: string;
    needsOrg: boolean;
    preview: boolean;
  } | null>(null);

  useEffect(() => {
    if (preview) {
      setHydrated(true);
      return;
    }
    if (status === "unauthenticated") {
      router.replace(
        `/login?callbackUrl=${encodeURIComponent("/onboarding/guided")}`,
      );
    }
  }, [preview, status, router]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as GuidedIntakeState;
        if (parsed?.phase && parsed.phase !== "department") {
          setState(parsed);
        }
      }
    } catch {
      // Ignore a broken draft.
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [hydrated, state]);

  const ownerName = session?.user?.name || (preview ? "Alex Rivera" : "You");
  const topic = sourceTopic(state);
  const visibleSuggestions = suggestions.filter(
    (item) => !dismissedIds.includes(item.id),
  );

  const loadSuggestions = useCallback(
    async (query?: string) => {
      if (!topic || !state.departmentId) return;
      const answer = state.answers.at(-1)?.text || "";
      setLoadingSources(true);
      setSourceNotice(null);
      try {
        if (preview) {
          setConnections({ github: true, google_drive: true });
          setSuggestions(
            rankLikelySources({
              departmentId: state.departmentId,
              departmentLabel: state.departmentLabel,
              topic,
              answer,
              redirectQuery: query,
              candidates: PREVIEW_SOURCE_CANDIDATES,
            }),
          );
          return;
        }
        const res = await fetch("/api/onboarding/suggest-sources", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            departmentId: state.departmentId,
            departmentLabel: state.departmentLabel,
            topic,
            answer,
            redirectQuery: query || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Could not look up likely files.");
        }
        setConnections(
          data.connections || { github: false, google_drive: false },
        );
        setSuggestions(data.suggestions || []);
        if (Array.isArray(data.notices) && data.notices[0]) {
          setSourceNotice(data.notices[0]);
        }
      } catch (err) {
        setSuggestions([]);
        setSourceNotice(
          err instanceof Error ? err.message : "Could not look up likely files.",
        );
      } finally {
        setLoadingSources(false);
      }
    },
    [preview, state.answers, state.departmentId, state.departmentLabel, topic],
  );

  const sourcePauseKey =
    state.phase === "sources" ? `${state.topicIndex}:${state.answers.length}` : "";

  useEffect(() => {
    if (!sourcePauseKey) return;
    setSelectedIds([]);
    setDismissedIds([]);
    setRedirectQuery("");
    void loadSuggestions();
  }, [sourcePauseKey, loadSuggestions]);

  const starter = state.departmentId ? openingLine(state) : PAYOFF_LINE;
  const messages = useMemo(
    () => toMessages(state.departmentId ? followOnLines(state) : []),
    [state],
  );

  const card =
    state.phase === "card"
      ? buildKnowledgeCard({
          departmentLabel: state.departmentLabel,
          ownerName,
          answers: state.answers,
          sources: state.confirmed,
        })
      : null;

  const onSend = (text: string) => {
    if (state.phase === "sources") {
      setRedirectQuery(text);
      setDismissedIds([]);
      void loadSuggestions(text);
      return;
    }
    if (state.phase !== "interview") return;
    setState((current) => acceptUtterance(current, text));
  };

  const connectHref = (provider: "github" | "google") => {
    const returnTo = encodeURIComponent("/onboarding/guided?resume=sources");
    return provider === "github"
      ? `/api/connectors/github/oauth?returnTo=${returnTo}`
      : `/api/connectors/google/oauth?returnTo=${returnTo}`;
  };

  const saveCard = async () => {
    if (!card) return;
    if (preview) {
      setSaved({ preview: true, needsOrg: false });
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch("/api/onboarding/knowledge-card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentLabel: state.departmentLabel,
          answers: state.answers,
          sources: state.confirmed,
          shareWithOrg,
          shareWithAi,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not save the knowledge card.");
      }
      sessionStorage.removeItem(STORAGE_KEY);
      setSaved({
        cardId: data.card?.id,
        needsOrg: Boolean(data.needsOrg),
        preview: false,
      });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  if (!preview && status === "loading") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <div className="h-64 animate-pulse rounded-2xl bg-surface-subtle" />
      </div>
    );
  }

  if (!hydrated) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-8 sm:px-6">
      <header className="space-y-3">
        <p className="eyebrow">Guided intake</p>
        <h1 className="text-3xl font-semibold tracking-[-0.03em] text-ink">
          Tell us how the work actually runs
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary">
          {PAYOFF_LINE} Your department changes the questions. Halfway through,
          we will hold up a few likely files and ask you to confirm them.
        </p>
        {preview && (
          <p className="text-xs font-medium text-ink-muted">
            Preview uses sample GitHub and Drive files so you can walk the
            interview without a connected account.
          </p>
        )}
      </header>

      {state.phase === "department" && (
        <section className="float-card space-y-4 p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-semibold text-ink">
              Which department are you in?
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              This is the first question because it decides every question
              after it.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {GUIDED_DEPARTMENTS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => {
                  if (option.id === "Custom") {
                    document.getElementById("custom-department")?.focus();
                    return;
                  }
                  setState(chooseDepartment(option.id));
                }}
                className={`rounded-xl px-3.5 py-3 text-left ring-1 ring-black/[0.06] transition hover:bg-surface-subtle ${
                  state.departmentId === option.id ? "bg-brand-50" : "bg-white"
                }`}
              >
                <span className="block text-sm font-medium text-ink">
                  {option.label}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                  {option.hint}
                </span>
              </button>
            ))}
          </div>
          <form
            className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault();
              if (!customDepartment.trim()) return;
              setState(chooseDepartment("Custom", customDepartment));
            }}
          >
            <label className="sr-only" htmlFor="custom-department">
              Other department
            </label>
            <input
              id="custom-department"
              className="input"
              value={customDepartment}
              onChange={(event) => setCustomDepartment(event.target.value)}
              placeholder="Or name it: Customer success, security, research..."
            />
            <button type="submit" className="btn-primary shrink-0">
              Use this department
            </button>
          </form>
        </section>
      )}

      {(state.phase === "interview" || state.phase === "sources") && (
        <section className="float-card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
            <div>
              <p className="text-xs font-medium text-ink-muted">
                {state.departmentLabel}
              </p>
              <p className="text-sm font-medium text-ink">
                Question{" "}
                {state.phase === "sources"
                  ? state.answers.length
                  : Math.min(state.answers.length + 1, 5)}{" "}
                of 5
                {state.phase === "sources" ? " · confirm a source" : ""}
              </p>
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
              onClick={() => {
                sessionStorage.removeItem(STORAGE_KEY);
                setState(emptyIntakeState());
                setSaved(null);
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Start over
            </button>
          </div>
          <div className="h-[440px]">
            <VoiceTextInterviewer
              starterPrompt={starter}
              messages={messages}
              chatStatus="ready"
              onSendMessage={onSend}
            />
          </div>
          {state.phase === "sources" && topic && (
            <SourceConfirm
              topicLabel={
                suggestions[0]?.tiedTo ||
                (topic === "contacts"
                  ? "Where contacts come from"
                  : "Systems they own")
              }
              loading={loadingSources}
              suggestions={visibleSuggestions}
              selectedIds={selectedIds}
              redirectQuery={redirectQuery}
              notice={sourceNotice}
              connections={connections}
              preview={preview}
              connectHref={connectHref}
              onToggle={(id) =>
                setSelectedIds((current) =>
                  current.includes(id)
                    ? current.filter((item) => item !== id)
                    : [...current, id],
                )
              }
              onDismiss={(id) =>
                setDismissedIds((current) => [...current, id])
              }
              onRedirectQuery={setRedirectQuery}
              onRedirect={() => {
                setDismissedIds([]);
                void loadSuggestions(redirectQuery);
              }}
              onContinue={() => {
                const picked = suggestions.filter((item) =>
                  selectedIds.includes(item.id),
                );
                setState((current) => confirmSources(current, picked));
              }}
            />
          )}
        </section>
      )}

      {state.phase === "card" && card && (
        <section className="space-y-4">
          <div className="float-card space-y-5 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Knowledge card</p>
                <h2 className="mt-1 text-2xl font-semibold text-ink">
                  {card.title}
                </h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-secondary">
                  {card.summary}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
                  onClick={() => {
                    sessionStorage.removeItem(STORAGE_KEY);
                    setSaved(null);
                    setState(emptyIntakeState());
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Start over
                </button>
                <span
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium ${getDepartmentBadgeClasses(card.department)}`}
                >
                  {card.department}
                </span>
              </div>
            </div>
            <p className="rounded-xl bg-surface-subtle px-3.5 py-3 text-sm leading-relaxed text-ink-secondary">
              {card.payoffNote}
            </p>
            <ul className="space-y-3">
              {card.facts.map((fact) => (
                <li
                  key={fact.id}
                  className="rounded-xl px-3.5 py-3 ring-1 ring-black/[0.06]"
                >
                  <p className="text-xs font-medium tracking-wide text-ink-muted uppercase">
                    {fact.topicLabel}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap text-ink">
                    {fact.text}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                      Department: {fact.department}
                    </span>
                    {fact.sources.map((source) => (
                      <span
                        key={`${fact.id}-${source.provider}-${source.label}`}
                        className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-800"
                      >
                        {source.provider === "interview"
                          ? "Source: intake"
                          : source.label}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            {card.sources.length > 0 && (
              <div>
                <p className="text-xs font-medium text-ink-muted">
                  Confirmed sources
                </p>
                <ul className="mt-2 space-y-1.5">
                  {card.sources.map((source) => (
                    <li key={source.id} className="text-sm text-ink">
                      <span className="font-medium">{source.label}</span>
                      <span className="text-ink-muted">
                        {" "}
                        · {source.feedTag} · {source.tiedTo}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="float-card space-y-4 p-5 sm:p-6">
            <h3 className="text-base font-semibold text-ink">
              Who should still have this if you leave?
            </h3>
            <label className="flex items-start gap-2.5 text-sm text-ink">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={shareWithOrg}
                onChange={(event) => setShareWithOrg(event.target.checked)}
              />
              <span>
                <span className="font-medium">Share with the organisation</span>
                <span className="mt-0.5 block text-ink-muted">
                  Teammates can find the card and request it. Without an
                  organisation yet, it stays private until you create one.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-sm text-ink">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={shareWithAi}
                onChange={(event) => setShareWithAi(event.target.checked)}
              />
              <span>
                <span className="font-medium">Hand it to AI</span>
                <span className="mt-0.5 block text-ink-muted">
                  The same card is what Claude, ChatGPT, Copilot, or the
                  built-in chat should read instead of guessing.
                </span>
              </span>
            </label>
            {saveError && (
              <p className="text-sm text-clay-700">{saveError}</p>
            )}
            {saved?.preview && (
              <p className="text-sm text-ink-secondary">
                Preview only. Sign in to store this card on your account.
              </p>
            )}
            {saved && !saved.preview && (
              <div className="space-y-2 text-sm text-ink-secondary">
                <p>The knowledge card is saved.</p>
                <div className="flex flex-wrap gap-3">
                  {saved.cardId && (
                    <Link
                      href={`/cards/${saved.cardId}`}
                      className="font-medium text-brand-700"
                    >
                      Open the card
                    </Link>
                  )}
                  <Link href="/onboarding" className="font-medium text-brand-700">
                    Set up the organisation
                  </Link>
                  <button
                    type="button"
                    className="font-medium text-brand-700"
                    onClick={() => router.push(nextUrl)}
                  >
                    Continue
                  </button>
                </div>
                {saved.needsOrg && (
                  <p>
                    Organisation sharing waits until you join or create an
                    organisation. The card is private until then, and AI can
                    still use it from your account.
                  </p>
                )}
              </div>
            )}
            {!saved && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={saving}
                  onClick={() => void saveCard()}
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  Keep this knowledge card
                </button>
                <Link href="/onboarding" className="btn-secondary">
                  Organisation setup
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function SourceConfirm({
  topicLabel,
  loading,
  suggestions,
  selectedIds,
  redirectQuery,
  notice,
  connections,
  preview,
  connectHref,
  onToggle,
  onDismiss,
  onRedirectQuery,
  onRedirect,
  onContinue,
}: {
  topicLabel: string;
  loading: boolean;
  suggestions: RankedSource[];
  selectedIds: string[];
  redirectQuery: string;
  notice: string | null;
  connections: { github: boolean; google_drive: boolean };
  preview: boolean;
  connectHref: (provider: "github" | "google") => string;
  onToggle: (id: string) => void;
  onDismiss: (id: string) => void;
  onRedirectQuery: (value: string) => void;
  onRedirect: () => void;
  onContinue: () => void;
}) {
  return (
    <div className="space-y-3 border-t border-line bg-surface-subtle/60 px-5 py-4">
      <div>
        <p className="text-sm font-medium text-ink">
          Does this answer “{topicLabel}”?
        </p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          A few likely files from GitHub and Drive, tied to what you just
          said. Confirm one, or send us somewhere else. You are not browsing
          the whole drive.
        </p>
      </div>
      {loading && (
        <p className="flex items-center gap-2 text-xs text-ink-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Looking for the likely files...
        </p>
      )}
      {notice && <p className="text-xs text-clay-700">{notice}</p>}
      {!preview && (!connections.github || !connections.google_drive) && (
        <div className="flex flex-wrap gap-2">
          {!connections.github && (
            <a href={connectHref("github")} className="btn-secondary">
              <FolderGit2 className="h-3.5 w-3.5" />
              Connect GitHub
            </a>
          )}
          {!connections.google_drive && (
            <a href={connectHref("google")} className="btn-secondary">
              <HardDrive className="h-3.5 w-3.5" />
              Connect Google Drive
            </a>
          )}
        </div>
      )}
      <ul className="space-y-2">
        {suggestions.map((source) => {
          const selected = selectedIds.includes(source.id);
          return (
            <li
              key={source.id}
              className={`rounded-xl bg-white px-3.5 py-3 ring-1 ${
                selected ? "ring-brand-400" : "ring-black/[0.06]"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-ink">{source.label}</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {source.whyLikely}
                  </p>
                </div>
                {source.provider === "github" ? (
                  <FolderGit2 className="h-4 w-4 shrink-0 text-ink-muted" />
                ) : (
                  <HardDrive className="h-4 w-4 shrink-0 text-ink-muted" />
                )}
              </div>
              <p className="mt-2 text-[11px] font-medium text-brand-800">
                {source.feedTag} · {source.tiedTo}
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  className={selected ? "btn-primary" : "btn-secondary"}
                  onClick={() => onToggle(source.id)}
                >
                  {selected ? "Confirmed" : "This is the one"}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onDismiss(source.id)}
                >
                  Not this
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {!loading && suggestions.length === 0 && (
        <p className="text-xs text-ink-muted">
          Nothing likely turned up. Tell us the file or repo name and we will
          look again, or continue and keep the answer as something you said.
        </p>
      )}
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          onRedirect();
        }}
      >
        <label className="sr-only" htmlFor="source-redirect">
          Look for a different file
        </label>
        <input
          id="source-redirect"
          className="input"
          value={redirectQuery}
          onChange={(event) => onRedirectQuery(event.target.value)}
          placeholder="Not those. Look for the pricing sheet, or owner/repo..."
        />
        <button type="submit" className="btn-secondary shrink-0">
          Look there instead
        </button>
      </form>
      <button type="button" className="btn-primary" onClick={onContinue}>
        Continue the interview
        <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
