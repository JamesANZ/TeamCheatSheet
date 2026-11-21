"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import {
  CheckCircle2,
  Circle,
  Lock,
  Wrench,
  AlertTriangle,
  ArrowRight,
  Copy,
  Check,
  ShieldAlert,
  Sparkles,
  GitBranch,
  Loader2,
} from "lucide-react";
import {
  TOOL_CONNECTOR_CATALOG,
  WORK_AI_PLATFORMS,
} from "@/lib/catalog/templates-and-tools";
import {
  CardToolConnector,
  Department,
  ExampleQuestion,
  WorkAIPlatform,
} from "@/lib/types";

interface InvitePageData {
  invitation: {
    id: string;
    token: string;
    cardId: string;
    cardTitle: string;
    cardDepartment: Department;
    invitedEmail: string;
    invitedName?: string;
    invitedByName: string;
    status: "pending" | "accepted" | "revoked";
    selectedPlatform: WorkAIPlatform;
    completedConnectorIds: string[];
    missingAccessConnectorIds: string[];
    activated: boolean;
  };
  signedInEmail: string | null;
  emailMatches: boolean;
  personalMcpToken: string | null;
  githubConnected: boolean;
  githubUsername: string | null;
  cardPreview: {
    id: string;
    title: string;
    department: Department;
    tagline: string;
    summary: string;
    ownerName: string;
    ownerEmail: string;
    ownerRole: string;
    toolConnectors: CardToolConnector[];
    exampleQuestions: ExampleQuestion[];
  };
}

export default function GuidedInviteSetupPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const { status: authStatus } = useSession();

  const [data, setData] = useState<InvitePageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [requestedIds, setRequestedIds] = useState<string[]>([]);

  // Live GitHub repo permission check state
  const [checkingGh, setCheckingGh] = useState(false);
  const [ghRepoResults, setGhRepoResults] = useState<
    Array<{ repo: string; accessible: boolean; reason: string }>
  >([]);

  const loadInvite = async () => {
    setLoading(true);
    const res = await fetch(`/api/invitations/${token}`);
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Invitation could not be loaded.");
      setLoading(false);
      return;
    }
    setData(json);
    setLoading(false);
  };

  useEffect(() => {
    loadInvite();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, authStatus]);

  const updateSetup = async (patch: {
    accept?: boolean;
    selectedPlatform?: WorkAIPlatform;
    completedConnectorIds?: string[];
    missingAccessConnectorIds?: string[];
    activated?: boolean;
  }) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/invitations/${token}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        await loadInvite();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCheckGitHubAccess = async (repos: string[]) => {
    setCheckingGh(true);
    try {
      const res = await fetch(
        `/api/connectors/github?mode=check-repos&repos=${encodeURIComponent(repos.join(","))}`,
      );
      const json = await res.json();
      setGhRepoResults(json.checks || []);
    } finally {
      setCheckingGh(false);
    }
  };

  const handleRequestToolPermission = async (conn: CardToolConnector) => {
    if (!data) return;
    await fetch("/api/access-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cardId: data.cardPreview.id,
        requestType: "tool_permission",
        connectorName: conn.name,
        resourceName: conn.resources.join(", "),
      }),
    });
    const nextMissing = Array.from(
      new Set([...data.invitation.missingAccessConnectorIds, conn.id]),
    );
    await updateSetup({ missingAccessConnectorIds: nextMissing });
    setRequestedIds((prev) => [...prev, conn.id]);
  };

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="h-64 animate-pulse rounded-3xl bg-slate-200" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-slate-900">
          Private Invitation Unavailable
        </h1>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Workspace
        </Link>
      </div>
    );
  }

  const { invitation, cardPreview, emailMatches, signedInEmail } = data;
  const accepted = invitation.status === "accepted";
  const selectedPlatform = invitation.selectedPlatform || "claude_enterprise";
  const mcpUrl =
    typeof window !== "undefined" && data.personalMcpToken
      ? `${window.location.origin}/api/mcp?token=${data.personalMcpToken}`
      : "";

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      {/* Invitation Header */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <Lock className="h-3.5 w-3.5" />
            Private Capability Card Invitation • {cardPreview.department}
          </span>
          <span className="text-xs text-slate-500">
            Shared by <strong>{invitation.invitedByName}</strong>
          </span>
        </div>

        <h1 className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">
          {cardPreview.title} — Guided Setup
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {cardPreview.summary}
        </p>

        {/* Identity Verification Gate */}
        {!emailMatches && (
          <div className="mt-6 rounded-2xl border-2 border-amber-300 bg-amber-50 p-5">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-amber-950">
                    Verify Your Work Identity to Open This Card
                  </h3>
                  <p className="mt-1 text-xs text-amber-900">
                    This private invitation was sent specifically to{" "}
                    <strong>{invitation.invitedEmail}</strong>.{" "}
                    {signedInEmail
                      ? `You are currently signed in as ${signedInEmail}.`
                      : "You are not signed in yet."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    signIn("work-identity", {
                      email: invitation.invitedEmail,
                      name: invitation.invitedName || undefined,
                      callbackUrl: `/invite/${token}`,
                    })
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Sign in as {invitation.invitedEmail} to Verify
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Guided Onboarding Checklist (Shown once verified as recipient) */}
      {emailMatches && (
        <div className="space-y-5">
          {/* Step 1: Accept Invitation */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {accepted ? (
                  <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                ) : (
                  <Circle className="h-6 w-6 text-indigo-600" />
                )}
                <div>
                  <div className="text-xs font-bold tracking-wider text-slate-400 uppercase">
                    Step 1 of 4
                  </div>
                  <h2 className="text-base font-bold text-slate-900">
                    Accept Private Invitation ({invitation.invitedEmail})
                  </h2>
                </div>
              </div>
              {accepted ? (
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Accepted
                </span>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => updateSetup({ accept: true })}
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
                >
                  Accept Invitation
                </button>
              )}
            </div>
          </div>

          {/* Step 2: Choose Where You Want to Use This Card */}
          <div
            className={`rounded-3xl border border-slate-200 bg-white p-6 shadow-sm ${
              !accepted ? "opacity-60 pointer-events-none" : ""
            }`}
          >
            <div className="text-xs font-bold tracking-wider text-slate-400 uppercase">
              Step 2 of 4
            </div>
            <h2 className="mt-0.5 text-base font-bold text-slate-900">
              Which AI assistant do you use at work?
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              We will tailor the tool connector steps below to match your AI
              assistant.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {WORK_AI_PLATFORMS.map((p) => {
                const selected = selectedPlatform === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => updateSetup({ selectedPlatform: p.key })}
                    className={`flex flex-col items-start rounded-2xl border p-4 text-left transition ${
                      selected
                        ? "border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="text-sm font-bold text-slate-900">
                        {p.name}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700 shadow-2xs">
                        {p.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {p.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Recommended Tool Connectors & Permission Check */}
          <div
            className={`rounded-3xl border border-slate-200 bg-white p-6 shadow-sm ${
              !accepted ? "opacity-60 pointer-events-none" : ""
            }`}
          >
            <div className="text-xs font-bold tracking-wider text-slate-400 uppercase">
              Step 3 of 4
            </div>
            <h2 className="mt-0.5 text-base font-bold text-slate-900">
              Turn On Recommended Tool Connectors
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {cardPreview.ownerName} recommends connecting these tools in{" "}
              <strong>
                {
                  WORK_AI_PLATFORMS.find((p) => p.key === selectedPlatform)
                    ?.shortLabel
                }
              </strong>
              . Even if an optional tool is not connected yet, this card&apos;s
              built-in knowledge already works right away.
            </p>

            {cardPreview.toolConnectors.length === 0 ? (
              <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-xs text-emerald-800">
                No external tool connectors needed—all knowledge is built right
                into this card!
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {cardPreview.toolConnectors.map((conn) => {
                  const catalogItem = TOOL_CONNECTOR_CATALOG[conn.toolKey];
                  const isDone = invitation.completedConnectorIds.includes(
                    conn.id,
                  );
                  const isMissingPerm =
                    invitation.missingAccessConnectorIds.includes(conn.id) ||
                    requestedIds.includes(conn.id);
                  const steps =
                    catalogItem?.platformGuides[selectedPlatform] || [];

                  return (
                    <div
                      key={conn.id}
                      className={`rounded-2xl border p-4 ${
                        isDone
                          ? "border-emerald-200 bg-emerald-50/40"
                          : "border-slate-200 bg-slate-50/70"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Wrench className="h-4 w-4 text-indigo-600" />
                          <span className="text-sm font-bold text-slate-900">
                            {conn.name}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              conn.requirement === "required"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {conn.requirement}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const next = isDone
                                ? invitation.completedConnectorIds.filter(
                                    (id) => id !== conn.id,
                                  )
                                : [
                                    ...invitation.completedConnectorIds,
                                    conn.id,
                                  ];
                              updateSetup({ completedConnectorIds: next });
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                              isDone
                                ? "bg-emerald-600 text-white"
                                : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                            }`}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {isDone ? "Connected" : "Mark Connected"}
                          </button>
                        </div>
                      </div>

                      <p className="mt-2 text-xs text-slate-600">
                        {conn.whyNeeded}
                      </p>

                      {conn.resources.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-500">
                            Relevant sources:
                          </span>
                          {conn.resources.map((resName) => (
                            <code
                              key={resName}
                              className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700 shadow-2xs"
                            >
                              {resName}
                            </code>
                          ))}
                        </div>
                      )}

                      {/* Step-by-step instructions for selected AI tool */}
                      <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs text-slate-700">
                        {steps.map((step, sIdx) => (
                          <li key={sIdx}>{step}</li>
                        ))}
                      </ol>

                      {/* Live GitHub Repo Permission Verification */}
                      {conn.toolKey === "github" &&
                        conn.resources.length > 0 && (
                          <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                                <GitBranch className="h-3.5 w-3.5" />
                                Verify Your GitHub Repository Access
                              </div>
                              <button
                                type="button"
                                disabled={checkingGh}
                                onClick={() =>
                                  handleCheckGitHubAccess(conn.resources)
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                              >
                                {checkingGh && (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                )}
                                Check My Access
                              </button>
                            </div>

                            {ghRepoResults.length > 0 && (
                              <div className="mt-2 space-y-1.5">
                                {ghRepoResults.map((r) => (
                                  <div
                                    key={r.repo}
                                    className={`rounded-lg px-2.5 py-1.5 text-[11px] ${
                                      r.accessible
                                        ? "bg-emerald-50 text-emerald-800"
                                        : "bg-amber-50 text-amber-900"
                                    }`}
                                  >
                                    <strong>{r.repo}:</strong> {r.reason}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                      {/* Missing Permission Help */}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-xs">
                        <span className="text-slate-500">
                          Missing permission to open these{" "}
                          {conn.toolKey === "github" ? "repos" : "folders"}?
                        </span>
                        {isMissingPerm ? (
                          <span className="font-semibold text-amber-800">
                            Access request sent to{" "}
                            {conn.accessContactEmail || cardPreview.ownerEmail}{" "}
                            — Card&apos;s built-in answers are still active!
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRequestToolPermission(conn)}
                            className="font-semibold text-indigo-600 hover:underline"
                          >
                            Request access from{" "}
                            {conn.accessContactEmail || cardPreview.ownerName} →
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Step 4: Activate & Ask First Question */}
          <div
            className={`rounded-3xl border border-indigo-200 bg-white p-6 shadow-sm ${
              !accepted ? "opacity-60 pointer-events-none" : ""
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-indigo-600 uppercase">
              <Sparkles className="h-4 w-4" />
              Step 4 of 4 — Ready to Use
            </div>
            <h2 className="mt-1 text-lg font-bold text-slate-900">
              Activate Capabilities & Ask Your First Question
            </h2>

            {selectedPlatform !== "builtin" && mcpUrl && (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-bold text-slate-800">
                  Connect Workbase Once to{" "}
                  {
                    WORK_AI_PLATFORMS.find((p) => p.key === selectedPlatform)
                      ?.name
                  }
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Add your personal Workbase MCP URL once so{" "}
                  {
                    WORK_AI_PLATFORMS.find((p) => p.key === selectedPlatform)
                      ?.shortLabel
                  }{" "}
                  automatically receives this card (plus any other cards you
                  activate) while respecting your permissions:
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={mcpUrl}
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => copyText("mcp", mcpUrl)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    {copiedKey === "mcp" ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy MCP URL
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5">
              <div className="text-xs font-bold text-slate-700">
                Click a Starter Question to Ask Right Now:
              </div>
              <div className="mt-2.5 space-y-2">
                {cardPreview.exampleQuestions.map((q) => (
                  <Link
                    key={q.id}
                    onClick={() => updateSetup({ activated: true })}
                    href={`/ask?cardId=${cardPreview.id}&q=${encodeURIComponent(q.question)}`}
                    className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-sm font-medium text-slate-900 transition hover:border-indigo-400 hover:bg-indigo-50/60"
                  >
                    <span>“{q.question}”</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-indigo-600" />
                  </Link>
                ))}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <Link
                href={`/cards/${cardPreview.id}`}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                View Full Card Details →
              </Link>
              <Link
                href={`/ask?cardId=${cardPreview.id}`}
                onClick={() => updateSetup({ activated: true })}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
              >
                Open Built-in Q&A Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
