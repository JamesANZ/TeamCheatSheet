/**
 * @title Conversational AI Card Studio Page
 * @notice Guides employees through a plain-English interview, tool connector selection, and human-reviewed publishing.
 */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  Sparkles,
  Send,
  Wrench,
  FileText,
  CheckCircle2,
  Plus,
  Trash2,
  GitBranch,
  Search,
  Network,
  Loader2,
} from "lucide-react";
import {
  DEPARTMENT_TEMPLATES,
  TOOL_CONNECTOR_CATALOG,
} from "@/lib/catalog/templates-and-tools";
import { Department, ToolKey } from "@/lib/types";
import { FormattedText } from "@/components/ui/formatted-text";

interface DraftConnector {
  toolKey: ToolKey;
  name: string;
  requirement: "required" | "optional";
  resources: string[];
  whyNeeded: string;
}

interface DraftCard {
  title: string;
  department: Department;
  tagline: string;
  summary: string;
  outOfScope: string;
  visibility: "private" | "org_stub_requestable";
  concepts: Array<{
    name: string;
    summary: string;
    details: string;
    relatedConceptNames: string[];
  }>;
  rules: Array<{
    title: string;
    instruction: string;
    authoritySource: string;
    conceptNames: string[];
  }>;
  exampleQuestions: Array<{
    question: string;
    whyItMatters: string;
    investigationHint: string;
    conceptNames: string[];
  }>;
  toolConnectors: DraftConnector[];
}

/**
 * @notice Interactive two-column studio for creating and approving Capability Cards.
 */
export default function CreateCardPage() {
  const { status } = useSession();
  const router = useRouter();

  const [department, setDepartment] = useState<Department>("Engineering");
  const [leftTab, setLeftTab] = useState<"interview" | "tools" | "docs">(
    "interview",
  );
  const [chatInput, setChatInput] = useState("");

  const [selectedConnectors, setSelectedConnectors] = useState<
    DraftConnector[]
  >([
    {
      toolKey: "github",
      name: "GitHub",
      requirement: "optional",
      resources: [],
      whyNeeded:
        "Connect in Claude, ChatGPT, or Copilot to verify live repository files.",
    },
  ]);

  const [docs, setDocs] = useState<
    Array<{
      title: string;
      content: string;
      docType: "notes" | "policy" | "playbook" | "faq";
    }>
  >([]);
  const [newDocTitle, setNewDocTitle] = useState("");
  const [newDocContent, setNewDocContent] = useState("");

  const [ghTokenInput, setGhTokenInput] = useState("");
  const [ghConnected, setGhConnected] = useState(false);
  const [ghUsername, setGhUsername] = useState<string | null>(null);
  const [ghSearchOwner, setGhSearchOwner] = useState("OpenZeppelin");
  const [ghDiscovering, setGhDiscovering] = useState(false);
  const [ghDiscoveryResult, setGhDiscoveryResult] = useState<{
    repos: Array<{
      fullName: string;
      description: string;
      private: boolean;
      language: string | null;
    }>;
    aiSuggestions: {
      summaryNote: string;
      recommendedRepos: Array<{
        fullName: string;
        whyItMatters: string;
        suggestedQuestions: string[];
      }>;
    } | null;
  } | null>(null);

  const [extracting, setExtracting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [draft, setDraft] = useState<DraftCard | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeTemplate = useMemo(
    () =>
      DEPARTMENT_TEMPLATES.find((t) => t.department === department) ||
      DEPARTMENT_TEMPLATES[0],
    [department],
  );

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
    }
  }, [status, router]);

  useEffect(() => {
    fetch("/api/connectors/github")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setGhConnected(Boolean(d.githubConnected));
          setGhUsername(d.githubUsername || null);
        }
      })
      .catch(() => {});
  }, []);

  const handleSelectDepartment = (dept: Department) => {
    setDepartment(dept);
    const tmpl = DEPARTMENT_TEMPLATES.find((t) => t.department === dept);
    if (tmpl && !draft) {
      setSelectedConnectors(
        tmpl.suggestedTools.slice(0, 2).map((tk) => ({
          toolKey: tk,
          name: TOOL_CONNECTOR_CATALOG[tk].name,
          requirement: "optional",
          resources: [],
          whyNeeded: TOOL_CONNECTOR_CATALOG[tk].shortDescription,
        })),
      );
    }
  };

  const interviewBodyRef = useRef({
    department,
    selectedConnectors,
    docs,
  });
  interviewBodyRef.current = { department, selectedConnectors, docs };

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/interview/chat",
        body: () => ({
          department: interviewBodyRef.current.department,
          selectedTools: interviewBodyRef.current.selectedConnectors.map(
            (c) => `${c.name} (${c.resources.join(", ") || "general"})`,
          ),
          attachedDocsSummary: interviewBodyRef.current.docs
            .map((d) => `${d.title}: ${d.content.slice(0, 300)}`)
            .join("\n"),
        }),
      }),
    [],
  );

  const {
    messages,
    sendMessage,
    status: chatStatus,
  } = useChat({
    transport,
  });

  const transcriptText = useMemo(() => {
    return messages
      .map((m) => {
        const txt = (m.parts || [])
          .filter((p): p is { type: "text"; text: string } => p.type === "text")
          .map((p) => p.text)
          .join(" ");
        return `${m.role === "user" ? "Expert" : "Interviewer"}: ${txt}`;
      })
      .join("\n\n");
  }, [messages]);

  const handleToggleTool = (toolKey: ToolKey) => {
    const exists = selectedConnectors.some((c) => c.toolKey === toolKey);
    if (exists) {
      setSelectedConnectors((prev) =>
        prev.filter((c) => c.toolKey !== toolKey),
      );
    } else {
      const meta = TOOL_CONNECTOR_CATALOG[toolKey];
      setSelectedConnectors((prev) => [
        ...prev,
        {
          toolKey,
          name: meta.name,
          requirement: "optional",
          resources: [],
          whyNeeded: meta.shortDescription,
        },
      ]);
    }
  };

  const handleConnectGitHubToken = async () => {
    if (!ghTokenInput.trim()) return;
    const res = await fetch("/api/connectors/github", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "connect", token: ghTokenInput.trim() }),
    });
    const data = await res.json();
    if (res.ok) {
      setGhConnected(true);
      setGhUsername(data.githubUsername);
      setGhTokenInput("");
      setGhSearchOwner("");
    } else {
      setErrorMsg(data.error || "Could not verify GitHub token.");
    }
  };

  const handleRunGitHubDiscovery = async () => {
    setGhDiscovering(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        mode: "discover",
        query: ghSearchOwner.trim(),
        context: transcriptText.slice(-1200) || activeTemplate.headline,
      });
      const res = await fetch(`/api/connectors/github?${params.toString()}`);
      const data = await res.json();
      setGhDiscoveryResult({
        repos: data.repos || [],
        aiSuggestions: data.aiSuggestions || null,
      });
    } catch {
      setErrorMsg("GitHub discovery failed. Check network or repository name.");
    } finally {
      setGhDiscovering(false);
    }
  };

  const handleIncludeDiscoveredRepo = (
    fullName: string,
    whyItMatters: string,
  ) => {
    setSelectedConnectors((prev) => {
      const existingGh = prev.find((c) => c.toolKey === "github");
      if (existingGh) {
        const nextResources = Array.from(
          new Set([...existingGh.resources, fullName]),
        );
        return prev.map((c) =>
          c.toolKey === "github"
            ? { ...c, resources: nextResources, whyNeeded: whyItMatters }
            : c,
        );
      }
      return [
        ...prev,
        {
          toolKey: "github",
          name: "GitHub",
          requirement: "optional",
          resources: [fullName],
          whyNeeded: whyItMatters,
        },
      ];
    });
  };

  const handleAddDoc = () => {
    if (!newDocTitle.trim() || !newDocContent.trim()) return;
    setDocs((prev) => [
      ...prev,
      {
        title: newDocTitle.trim(),
        content: newDocContent.trim(),
        docType: "notes",
      },
    ]);
    setNewDocTitle("");
    setNewDocContent("");
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setDocs((prev) => [
      ...prev,
      {
        title: file.name,
        content: text.slice(0, 12000),
        docType: "policy",
      },
    ]);
    e.target.value = "";
  };

  const handleGeneratePreview = async () => {
    setExtracting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/interview/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          department,
          transcript: transcriptText,
          referenceDocs: docs,
          preselectedConnectors: selectedConnectors,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not generate card preview.");
      }
      setDraft({
        ...data.draft,
        visibility: "org_stub_requestable",
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to extract card preview.",
      );
    } finally {
      setExtracting(false);
    }
  };

  const handlePublishCard = async () => {
    if (!draft) return;
    setPublishing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          referenceDocs: docs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to publish card.");
      }
      router.push(`/cards/${data.card.id}?created=1`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to publish.");
      setPublishing(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600">
              <Sparkles className="h-4 w-4" />
              Capability Card Studio
            </span>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              Create a Shareable Capability Card
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Explain how your team works in plain English and pick which tools
              coworkers should connect in{" "}
              <strong>Claude, ChatGPT, or Copilot</strong>. Nothing is shared
              until you approve the preview.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGeneratePreview}
            disabled={
              extracting || (messages.length === 0 && docs.length === 0)
            }
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {extracting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Building Preview...
              </>
            ) : (
              <>
                <Network className="h-4 w-4" />
                Generate Card Preview
              </>
            )}
          </button>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {DEPARTMENT_TEMPLATES.map((t) => (
            <button
              key={t.department}
              type="button"
              onClick={() => handleSelectDepartment(t.department)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                department === t.department
                  ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col rounded-3xl border border-slate-200 bg-white shadow-sm lg:col-span-7">
          <div className="flex border-b border-slate-200 px-4 pt-3">
            <button
              type="button"
              onClick={() => setLeftTab("interview")}
              className={`border-b-2 px-4 py-2.5 text-xs font-bold transition ${
                leftTab === "interview"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              1. Interview
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("tools")}
              className={`border-b-2 px-4 py-2.5 text-xs font-bold transition ${
                leftTab === "tools"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              2. Tool Connectors ({selectedConnectors.length})
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("docs")}
              className={`border-b-2 px-4 py-2.5 text-xs font-bold transition ${
                leftTab === "docs"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              3. Notes &amp; Docs ({docs.length})
            </button>
          </div>

          {leftTab === "interview" && (
            <div className="flex h-[560px] flex-col justify-between p-5">
              <div className="space-y-4 overflow-y-auto pr-2">
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
                  <div className="text-xs font-bold text-indigo-900">
                    AI Interviewer ({department})
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-slate-700">
                    {activeTemplate.starterInterviewPrompt}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {activeTemplate.sampleQuestionsToAskCreator.map((q, i) => (
                      <span
                        key={i}
                        className="rounded-lg bg-white px-2.5 py-1 text-[11px] text-slate-600 shadow-2xs"
                      >
                        • {q}
                      </span>
                    ))}
                  </div>
                </div>

                {messages.map((m) => {
                  const text = (m.parts || [])
                    .filter(
                      (p): p is { type: "text"; text: string } =>
                        p.type === "text",
                    )
                    .map((p) => p.text)
                    .join("");
                  return (
                    <div
                      key={m.id}
                      className={`rounded-2xl p-4 ${
                        m.role === "user"
                          ? "ml-8 bg-slate-900 text-sm text-white"
                          : "mr-8 border border-slate-200 bg-slate-50"
                      }`}
                    >
                      <div
                        className={`mb-1 text-[11px] font-semibold ${
                          m.role === "user"
                            ? "text-slate-300"
                            : "text-indigo-600"
                        }`}
                      >
                        {m.role === "user" ? "You" : "AI Interviewer"}
                      </div>
                      {m.role === "user" ? (
                        <p className="whitespace-pre-wrap leading-relaxed">
                          {text}
                        </p>
                      ) : (
                        <FormattedText text={text} />
                      )}
                    </div>
                  );
                })}

                {(chatStatus === "submitted" || chatStatus === "streaming") && (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                    Thinking...
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatInput.trim() || chatStatus !== "ready") return;
                  sendMessage({ text: chatInput.trim() });
                  setChatInput("");
                }}
                className="mt-4 border-t border-slate-100 pt-3"
              >
                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Share what your team owns, common coworker questions, unwritten rules, and key repos or folders..."
                    className="flex-1 resize-none rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim() || chatStatus !== "ready"}
                    className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 text-white transition hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </form>
            </div>
          )}

          {leftTab === "tools" && (
            <div className="max-h-[560px] space-y-5 overflow-y-auto p-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Recommended Tool Connectors
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Optional. Tells recipients which connectors and folders or
                  repos to enable in Claude, ChatGPT, or Copilot.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(Object.keys(TOOL_CONNECTOR_CATALOG) as ToolKey[]).map(
                  (key) => {
                    const item = TOOL_CONNECTOR_CATALOG[key];
                    const active = selectedConnectors.some(
                      (c) => c.toolKey === key,
                    );
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleToggleTool(key)}
                        className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                          active
                            ? "border-indigo-600 bg-indigo-50/70"
                            : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="text-xs font-bold text-slate-900">
                            {item.name}
                          </span>
                          {active && (
                            <CheckCircle2 className="h-4 w-4 text-indigo-600" />
                          )}
                        </div>
                        <span className="mt-0.5 text-[11px] text-slate-500">
                          {item.category}
                        </span>
                      </button>
                    );
                  },
                )}
              </div>

              {selectedConnectors.length > 0 && (
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <div className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                    Selected Connector Details
                  </div>
                  {selectedConnectors.map((conn, idx) => {
                    const meta = TOOL_CONNECTOR_CATALOG[conn.toolKey];
                    return (
                      <div
                        key={conn.toolKey}
                        className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Wrench className="h-4 w-4 text-indigo-600" />
                            <span className="text-sm font-bold text-slate-900">
                              {conn.name}
                            </span>
                          </div>
                          <select
                            value={conn.requirement}
                            onChange={(e) => {
                              const val = e.target.value as
                                | "required"
                                | "optional";
                              setSelectedConnectors((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, requirement: val } : c,
                                ),
                              );
                            }}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium"
                          >
                            <option value="optional">Optional</option>
                            <option value="required">Required</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            {meta.resourceLabel} (comma-separated)
                          </label>
                          <input
                            type="text"
                            value={conn.resources.join(", ")}
                            onChange={(e) => {
                              const list = e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean);
                              setSelectedConnectors((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, resources: list } : c,
                                ),
                              );
                            }}
                            placeholder={meta.resourcePlaceholder}
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Why connect this?
                          </label>
                          <input
                            type="text"
                            value={conn.whyNeeded}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSelectedConnectors((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, whyNeeded: val } : c,
                                ),
                              );
                            }}
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
                    <GitBranch className="h-4 w-4" />
                    Live GitHub Discovery
                  </div>
                  {ghConnected && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      Connected as @{ghUsername}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Scan a GitHub org or repo to auto-suggest repositories and
                  starter questions.
                </p>

                {!ghConnected && (
                  <div className="mt-3 flex gap-2">
                    <input
                      type="password"
                      value={ghTokenInput}
                      onChange={(e) => setGhTokenInput(e.target.value)}
                      placeholder="Optional: Personal GitHub Token (for private repos)"
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleConnectGitHubToken}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Link Token
                    </button>
                  </div>
                )}

                <div className="mt-2.5 flex gap-2">
                  <input
                    type="text"
                    value={ghSearchOwner}
                    onChange={(e) => setGhSearchOwner(e.target.value)}
                    placeholder={
                      ghConnected
                        ? "Blank for your repos, or enter org/user (e.g. OpenZeppelin)"
                        : "GitHub org or owner/repo (e.g. OpenZeppelin)"
                    }
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={ghDiscovering}
                    onClick={handleRunGitHubDiscovery}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {ghDiscovering ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                    Scan
                  </button>
                </div>

                {ghDiscoveryResult?.aiSuggestions && (
                  <div className="mt-3 space-y-2 rounded-xl bg-white p-3">
                    <div className="text-xs font-semibold text-slate-800">
                      {ghDiscoveryResult.aiSuggestions.summaryNote}
                    </div>
                    {ghDiscoveryResult.aiSuggestions.recommendedRepos.map(
                      (rec) => (
                        <div
                          key={rec.fullName}
                          className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2.5"
                        >
                          <div className="text-xs">
                            <div className="font-bold text-slate-900">
                              {rec.fullName}
                            </div>
                            <div className="text-slate-600">
                              {rec.whyItMatters}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleIncludeDiscoveredRepo(
                                rec.fullName,
                                rec.whyItMatters,
                              )
                            }
                            className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                          >
                            + Add
                          </button>
                        </div>
                      ),
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {leftTab === "docs" && (
            <div className="max-h-[560px] space-y-4 overflow-y-auto p-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Reference Notes or Policies (Optional)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Embedded directly into your card so invited coworkers get
                  answers even without external tool connections.
                </p>
              </div>

              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
                <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-slate-700">
                  <span>Upload .md, .txt, .csv, or .json</span>
                  <input
                    type="file"
                    accept=".txt,.md,.csv,.json"
                    onChange={handleFileUpload}
                    className="text-xs"
                  />
                </label>
              </div>

              <div className="space-y-2 rounded-2xl border border-slate-200 p-4">
                <input
                  type="text"
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder="Note title (e.g. Partner Redline Rules)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <textarea
                  rows={4}
                  value={newDocContent}
                  onChange={(e) => setNewDocContent(e.target.value)}
                  placeholder="Paste guidelines, thresholds, FAQs, or rules..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddDoc}
                  disabled={!newDocTitle.trim() || !newDocContent.trim()}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Note
                </button>
              </div>

              {docs.length > 0 && (
                <div className="space-y-2">
                  {docs.map((d, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-indigo-600" />
                        <div>
                          <div className="font-bold text-slate-900">
                            {d.title}
                          </div>
                          <div className="text-slate-500">
                            {d.content.length} chars
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDocs((prev) => prev.filter((_, idx) => idx !== i))
                        }
                        className="text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
          {!draft ? (
            <div className="flex h-full min-h-[420px] flex-col items-center justify-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                <Network className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-bold text-slate-900">
                Card Preview &amp; Approval
              </h3>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">
                Chat on the left or paste notes, choose tool connectors, then
                click <strong>Generate Card Preview</strong> to review and edit
                before publishing.
              </p>
            </div>
          ) : (
            <div className="max-h-[600px] space-y-5 overflow-y-auto pr-1">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <span className="text-[11px] font-bold tracking-wider text-indigo-600 uppercase">
                    Draft Preview
                  </span>
                  <h3 className="text-base font-bold text-slate-900">
                    Review &amp; Approve Card
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={handlePublishCard}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  {publishing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Approve &amp; Publish
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Card Title
                  </label>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) =>
                      setDraft({ ...draft, title: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Summary
                  </label>
                  <textarea
                    rows={3}
                    value={draft.summary}
                    onChange={(e) =>
                      setDraft({ ...draft, summary: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Visibility
                  </label>
                  <select
                    value={draft.visibility}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        visibility: e.target.value as
                          | "private"
                          | "org_stub_requestable",
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="private">
                      Invite-Only (Hidden from uninvited coworkers)
                    </option>
                    <option value="org_stub_requestable">
                      Requestable Title (Private content, visible title &amp;
                      owner)
                    </option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Connected Concepts ({draft.concepts.length})
                </div>
                {draft.concepts.map((c, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <input
                        type="text"
                        value={c.name}
                        onChange={(e) => {
                          const next = [...draft.concepts];
                          next[idx] = { ...c, name: e.target.value };
                          setDraft({ ...draft, concepts: next });
                        }}
                        className="w-full bg-transparent font-bold text-slate-900 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            concepts: draft.concepts.filter(
                              (_, i) => i !== idx,
                            ),
                          })
                        }
                        className="ml-2 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={c.summary}
                      onChange={(e) => {
                        const next = [...draft.concepts];
                        next[idx] = { ...c, summary: e.target.value };
                        setDraft({ ...draft, concepts: next });
                      }}
                      className="mt-1 w-full rounded border border-slate-200 bg-white p-1.5 text-xs text-slate-600"
                    />
                    {c.relatedConceptNames.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {c.relatedConceptNames.map((rel, rIdx) => (
                          <span
                            key={rIdx}
                            className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700"
                          >
                            ↔ {rel}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Starter Questions ({draft.exampleQuestions.length})
                </div>
                {draft.exampleQuestions.map((eq, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 p-2.5 text-xs"
                  >
                    <input
                      type="text"
                      value={eq.question}
                      onChange={(e) => {
                        const next = [...draft.exampleQuestions];
                        next[idx] = { ...eq, question: e.target.value };
                        setDraft({ ...draft, exampleQuestions: next });
                      }}
                      className="w-full font-medium text-slate-800 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          exampleQuestions: draft.exampleQuestions.filter(
                            (_, i) => i !== idx,
                          ),
                        })
                      }
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-800">
                  Tool Connectors ({draft.toolConnectors.length})
                </div>
                {draft.toolConnectors.map((tc, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-bold text-slate-900">{tc.name}</span>{" "}
                    <span className="text-slate-500">({tc.requirement})</span>
                    {tc.resources.length > 0 && (
                      <div className="text-[11px] text-indigo-700">
                        {tc.resources.join(", ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
