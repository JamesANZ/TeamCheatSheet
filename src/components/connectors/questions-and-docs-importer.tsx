/**
 * @title Messaging (Slack / Teams) & Docs (Notion) Typical Questions Importer
 * @notice Connects to Slack or Notion APIs, or analyzes pasted Slack/Teams/Doc threads, to show what teammates typically ask you.
 */
"use client";

import { useReducer, useState } from "react";
import {
  MessageSquareMore,
  FileText,
  Sparkles,
  Loader2,
  ArrowDownToLine,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { questionImportReducer } from "@/lib/state/machines";

interface DiscoveredQuestionItem {
  question: string;
  askedByOrWhere: string;
  whatContextToProvide: string;
  suggestedNoteTitle: string;
  starterNoteTemplate: string;
}

interface QuestionsAndDocsImporterProps {
  onSelectQuestionPrompt: (title: string, starterContent: string) => void;
  onImportBookmarks?: (
    bookmarks: Array<{ label: string; target: string; note: string }>,
  ) => void;
}

export function QuestionsAndDocsImporter({
  onSelectQuestionPrompt,
  onImportBookmarks,
}: QuestionsAndDocsImporterProps) {
  const [open, setOpen] = useState(false);
  const [sourceTab, setSourceTab] = useState<"slack" | "notion" | "paste">(
    "slack",
  );

  // Slack state
  const [slackToken, setSlackToken] = useState("");
  const [slackTeamName, setSlackTeamName] = useState<string | null>(null);
  const [slackChannels, setSlackChannels] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>([]);
  const [importWork, dispatchImport] = useReducer(questionImportReducer, {
    status: "idle",
    error: null,
  });
  const connectingSlack =
    importWork.status === "busy" && importWork.task === "connecting";
  const analyzing =
    importWork.status === "busy" && importWork.task === "analyzing";
  const errorMsg = importWork.status === "idle" ? importWork.error : null;

  // Notion state
  const [notionToken, setNotionToken] = useState("");
  const [notionQuery, setNotionQuery] = useState("");

  // Paste Slack / Teams / Docs state
  const [pastedText, setPastedText] = useState("");

  const [questions, setQuestions] = useState<DiscoveredQuestionItem[]>([]);

  const handleLoadSlackChannels = async () => {
    if (!slackToken.trim()) return;
    dispatchImport({ type: "start", task: "connecting" });
    try {
      const res = await fetch("/api/connectors/discover-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "slack-list-channels",
          token: slackToken.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchImport({
          type: "fail",
          message: data.error || "Could not connect to Slack.",
        });
        return;
      }
      setSlackTeamName(data.teamName || "Slack Workspace");
      setSlackChannels(data.channels || []);
      if (data.channels?.length > 0) {
        setSelectedChannelIds(
          data.channels.slice(0, 2).map((c: { id: string }) => c.id),
        );
      }
    } finally {
      dispatchImport({ type: "done" });
    }
  };

  const handleAnalyzeSlack = async () => {
    if (!slackToken.trim() || selectedChannelIds.length === 0) return;
    dispatchImport({ type: "start", task: "analyzing" });
    try {
      const res = await fetch("/api/connectors/discover-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "slack-analyze",
          token: slackToken.trim(),
          channelIds: selectedChannelIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchImport({
          type: "fail",
          message: data.error || "Could not analyze Slack channels.",
        });
        return;
      }
      setQuestions(data.typicalQuestions || []);
    } finally {
      dispatchImport({ type: "done" });
    }
  };

  const handleAnalyzeNotion = async () => {
    if (!notionToken.trim()) return;
    dispatchImport({ type: "start", task: "analyzing" });
    try {
      const res = await fetch("/api/connectors/discover-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "notion-analyze",
          token: notionToken.trim(),
          searchQuery: notionQuery.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchImport({
          type: "fail",
          message: data.error || "Could not analyze Notion docs.",
        });
        return;
      }
      setQuestions(data.typicalQuestions || []);
      if (data.extractedDocBookmarks?.length > 0) {
        onImportBookmarks?.(data.extractedDocBookmarks);
      }
    } finally {
      dispatchImport({ type: "done" });
    }
  };

  const handleAnalyzePasted = async () => {
    if (!pastedText.trim()) return;
    dispatchImport({ type: "start", task: "analyzing" });
    try {
      const res = await fetch("/api/connectors/discover-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "paste-analyze",
          pastedText: pastedText.trim(),
          sourceName: "Slack / Teams / Docs",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dispatchImport({
          type: "fail",
          message: data.error || "Could not analyze messages.",
        });
        return;
      }
      setQuestions(data.typicalQuestions || []);
      if (data.extractedDocBookmarks?.length > 0) {
        onImportBookmarks?.(data.extractedDocBookmarks);
      }
    } finally {
      dispatchImport({ type: "done" });
    }
  };

  return (
    <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2">
          <MessageSquareMore className="h-4 w-4 shrink-0 text-brand-600" />
          <div>
            <div className="text-xs font-semibold text-ink">
              Not sure what to write? Pull what teammates ask you in Slack,
              Teams, or Docs
            </div>
            <div className="text-[11px] text-ink-secondary">
              Connect Slack or Notion, or paste recent chat threads/docs to spot
              the top questions people come to you for.
            </div>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-ink-muted" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" />
        )}
      </button>

      {open && (
        <div className="mt-4 space-y-3 border-t border-brand-200/70 pt-3.5">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSourceTab("slack")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                sourceTab === "slack"
                  ? "bg-ink text-white"
                  : "bg-surface text-ink-secondary hover:bg-surface-subtle"
              }`}
            >
              Connect Slack
            </button>
            <button
              type="button"
              onClick={() => setSourceTab("notion")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                sourceTab === "notion"
                  ? "bg-ink text-white"
                  : "bg-surface text-ink-secondary hover:bg-surface-subtle"
              }`}
            >
              Connect Notion Docs
            </button>
            <button
              type="button"
              onClick={() => setSourceTab("paste")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                sourceTab === "paste"
                  ? "bg-ink text-white"
                  : "bg-surface text-ink-secondary hover:bg-surface-subtle"
              }`}
            >
              Paste Slack / Teams / Google Doc
            </button>
          </div>

          {sourceTab === "slack" && (
            <div className="space-y-2.5 rounded-xl ring-1 ring-black/[0.06] bg-surface p-3.5">
              <div className="flex gap-2">
                <input
                  type="password"
                  value={slackToken}
                  onChange={(e) => setSlackToken(e.target.value)}
                  placeholder="Slack Token (xoxp-... or xoxb-... with channels:history)"
                  className="flex-1 rounded-lg border border-black/[0.12] px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={connectingSlack || !slackToken.trim()}
                  onClick={handleLoadSlackChannels}
                  className="rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {connectingSlack ? "Loading..." : "Load Channels"}
                </button>
              </div>

              {slackChannels.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-ink-secondary">
                    {slackTeamName}: Pick channels where people ask your team
                    questions:
                  </div>
                  <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    {slackChannels.map((ch) => {
                      const active = selectedChannelIds.includes(ch.id);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() =>
                            setSelectedChannelIds((prev) =>
                              prev.includes(ch.id)
                                ? prev.filter((id) => id !== ch.id)
                                : [...prev, ch.id],
                            )
                          }
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            active
                              ? "border-brand-600 bg-brand-600 text-white"
                              : "border-black/[0.06] bg-surface-subtle text-ink-secondary"
                          }`}
                        >
                          {ch.name}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={analyzing || selectedChannelIds.length === 0}
                    onClick={handleAnalyzeSlack}
                    className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                  >
                    {analyzing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Spot Typical Questions
                  </button>
                </div>
              )}
            </div>
          )}

          {sourceTab === "notion" && (
            <div className="space-y-2.5 rounded-xl ring-1 ring-black/[0.06] bg-surface p-3.5">
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="password"
                  value={notionToken}
                  onChange={(e) => setNotionToken(e.target.value)}
                  placeholder="Notion Integration Token (ntn_... / secret_...)"
                  className="rounded-lg border border-black/[0.12] px-3 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={notionQuery}
                  onChange={(e) => setNotionQuery(e.target.value)}
                  placeholder="Optional page search (e.g. Architecture, FAQ)"
                  className="rounded-lg border border-black/[0.12] px-3 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={analyzing || !notionToken.trim()}
                onClick={handleAnalyzeNotion}
                className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {analyzing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                Pull Topics &amp; FAQs from Notion
              </button>
            </div>
          )}

          {sourceTab === "paste" && (
            <div className="space-y-2.5 rounded-xl ring-1 ring-black/[0.06] bg-surface p-3.5">
              <textarea
                rows={3}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paste recent Slack DMs, Microsoft Teams threads, or Google Doc FAQs where coworkers asked you how things work..."
                className="w-full rounded-lg border border-black/[0.12] px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={analyzing || !pastedText.trim()}
                onClick={handleAnalyzePasted}
                className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {analyzing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Spot What People Ask Me
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {errorMsg}
            </div>
          )}

          {questions.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-semibold text-ink-secondary">
                Questions spotted (click any to draft a context note below):
              </div>
              {questions.map((q, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-xl ring-1 ring-black/[0.06] bg-surface p-3 text-xs"
                >
                  <div className="max-w-xl space-y-0.5">
                    <div className="font-semibold text-ink">“{q.question}”</div>
                    <div className="text-[11px] text-ink-secondary">
                      <strong>What to add:</strong> {q.whatContextToProvide}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onSelectQuestionPrompt(
                        q.suggestedNoteTitle,
                        q.starterNoteTemplate,
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-[11px] font-semibold text-brand-700 hover:bg-brand-100"
                  >
                    <ArrowDownToLine className="h-3 w-3" />
                    Draft Note
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
