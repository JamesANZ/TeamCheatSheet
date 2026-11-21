/**
 * @title Capability Card Detail & Management Page
 * @notice Displays card concepts, tool setup guides, private invitations, suggestion approvals, and version history.
 */
"use client";

import { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Wrench,
  Lock,
  ArrowRight,
  Users,
  History,
  Sparkles,
  Copy,
  Check,
  ShieldAlert,
  UserPlus,
  Ban,
  CheckCircle2,
  XCircle,
  Edit3,
  Network,
  FileText,
} from "lucide-react";
import {
  TOOL_CONNECTOR_CATALOG,
  WORK_AI_PLATFORMS,
} from "@/lib/catalog/templates-and-tools";
import {
  AccessRequestItem,
  CapabilityCard,
  CardInvitation,
  CardVersion,
  UpdateSuggestion,
  WorkAIPlatform,
} from "@/lib/types";

interface CardBundleResponse {
  card: CapabilityCard;
  isOwner: boolean;
  myInvitation: CardInvitation | null;
  invitations: CardInvitation[];
  versions: CardVersion[];
  suggestions: UpdateSuggestion[];
  accessRequests: AccessRequestItem[];
}

/**
 * @notice Inner card view handling overview, setup guides, private sharing, and updates.
 * @param props Card identifier (`id`).
 */
function CardDetailContent({ id }: { id: string }) {
  const { status: authStatus } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab =
    (searchParams.get("tab") as
      | "overview"
      | "setup"
      | "sharing"
      | "updates"
      | null) || "overview";

  const [activeTab, setActiveTab] = useState<
    "overview" | "setup" | "sharing" | "updates"
  >(initialTab);
  const [bundle, setBundle] = useState<CardBundleResponse | null>(null);
  const [forbiddenStub, setForbiddenStub] = useState<{
    id: string;
    title: string;
    department: string;
    tagline: string;
    ownerName: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviting, setInviting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [selectedPlatform, setSelectedPlatform] =
    useState<WorkAIPlatform>("claude_enterprise");

  const [sugTitle, setSugTitle] = useState("");
  const [sugReason, setSugReason] = useState("");
  const [sugSubmitted, setSugSubmitted] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editOutOfScope, setEditOutOfScope] = useState("");
  const [changeNote, setChangeNote] = useState("");
  const [requestSent, setRequestSent] = useState(false);

  const loadCard = async () => {
    setLoading(true);
    const res = await fetch(`/api/cards/${id}`);
    const data = await res.json();

    if (res.status === 403 && data.pendingInviteToken) {
      router.replace(`/invite/${data.pendingInviteToken}`);
      return;
    }

    if (!res.ok) {
      setErrorMsg(data.error || "Unable to view this card.");
      setForbiddenStub(data.stub || null);
      setLoading(false);
      return;
    }

    setBundle(data);
    setEditTitle(data.card.title);
    setEditSummary(data.card.summary);
    setEditOutOfScope(data.card.outOfScope);
    if (data.myInvitation?.selectedPlatform) {
      setSelectedPlatform(data.myInvitation.selectedPlatform);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (authStatus === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (authStatus === "authenticated") {
      loadCard();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authStatus, id]);

  const copyValue = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !inviteEmail.includes("@")) return;
    setInviting(true);
    try {
      const res = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardId: bundle.card.id,
          invitedEmail: inviteEmail.trim(),
          invitedName: inviteName.trim() || undefined,
        }),
      });
      if (res.ok) {
        setInviteEmail("");
        setInviteName("");
        await loadCard();
      }
    } finally {
      setInviting(false);
    }
  };

  const handleRevokeInvite = async (invId: string) => {
    await fetch(`/api/invitations?id=${encodeURIComponent(invId)}`, {
      method: "DELETE",
    });
    await loadCard();
  };

  const handleReviewSuggestion = async (
    suggestionId: string,
    action: "approve" | "dismiss",
  ) => {
    await fetch("/api/suggestions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ suggestionId, action }),
    });
    await loadCard();
  };

  const handleSubmitSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !sugTitle.trim()) return;
    await fetch("/api/suggestions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cardId: bundle.card.id,
        title: sugTitle.trim(),
        reason: sugReason.trim() || "Suggested by an authorized card user.",
        suggestedQuestion: {
          question: sugTitle.trim(),
          whyItMatters: sugReason.trim() || "Recurring coworker question.",
          investigationHint: "Check card concepts and connected tools.",
          conceptNames: [],
        },
      }),
    });
    setSugTitle("");
    setSugReason("");
    setSugSubmitted(true);
    await loadCard();
  };

  const handleSaveCardEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    const res = await fetch(`/api/cards/${bundle.card.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        changeSummary: changeNote.trim() || "Updated card summary and scope",
        patch: {
          title: editTitle.trim(),
          summary: editSummary.trim(),
          outOfScope: editOutOfScope.trim(),
        },
      }),
    });
    if (res.ok) {
      setEditing(false);
      setChangeNote("");
      await loadCard();
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12">
        <div className="h-72 animate-pulse rounded-3xl bg-slate-200" />
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-slate-900">
          {forbiddenStub ? forbiddenStub.title : "Private Capability Card"}
        </h1>
        <p className="mt-2 text-sm text-slate-600">{errorMsg}</p>
        {forbiddenStub && (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 text-left text-xs">
            <div className="font-bold text-slate-900">
              {forbiddenStub.department} • Maintained by{" "}
              {forbiddenStub.ownerName}
            </div>
            <p className="mt-1 text-slate-600">{forbiddenStub.tagline}</p>
            <button
              type="button"
              disabled={requestSent}
              onClick={async () => {
                await fetch("/api/access-requests", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    cardId: forbiddenStub.id,
                    requestType: "card_invite",
                  }),
                });
                setRequestSent(true);
              }}
              className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white disabled:bg-emerald-600"
            >
              {requestSent
                ? "Invitation Requested"
                : `Request Invite from ${forbiddenStub.ownerName}`}
            </button>
          </div>
        )}
      </div>
    );
  }

  const { card, isOwner, invitations, versions, suggestions, accessRequests } =
    bundle;
  const pendingSuggestions = suggestions.filter((s) => s.status === "pending");

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
              {card.department} Card
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
              <Lock className="h-3 w-3" />
              {isOwner ? "Owner" : "Authorized"}
            </span>
            <span className="text-xs text-slate-400">v{card.version}</span>
          </div>

          <Link
            href={`/ask?cardId=${card.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Ask With This Card
          </Link>
        </div>

        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          {card.title}
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
          {card.summary}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-500">
          <span>
            Maintained by{" "}
            <strong className="text-slate-800">{card.ownerName}</strong> (
            {card.ownerRole})
          </span>
          <span>•</span>
          <span>{card.concepts.length} Neo4j Concepts</span>
          <span>•</span>
          <span>{card.toolConnectors.length} Tool Connectors</span>
        </div>

        <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === "overview"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("setup")}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === "setup"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Setup for Claude, ChatGPT &amp; Copilot
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setActiveTab("sharing")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                activeTab === "sharing"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Sharing &amp; Access (
              {invitations.filter((i) => i.status !== "revoked").length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("updates")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === "updates"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Updates &amp; History
            {isOwner && pendingSuggestions.length > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 py-0.2 text-[10px] font-extrabold text-slate-900">
                {pendingSuggestions.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {activeTab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">
                Example Questions
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Click any question to run it right away:
              </p>
              <div className="mt-4 space-y-2.5">
                {card.exampleQuestions.map((eq) => (
                  <Link
                    key={eq.id}
                    href={`/ask?cardId=${card.id}&q=${encodeURIComponent(eq.question)}`}
                    className="group flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 transition hover:border-indigo-400 hover:bg-indigo-50/50"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900 group-hover:text-indigo-700">
                        “{eq.question}”
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {eq.whyItMatters}
                      </p>
                    </div>
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-400 group-hover:text-indigo-600" />
                  </Link>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <Network className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Connected Concepts
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Approved by {card.ownerName} and linked in Neo4j for focused AI
                context.
              </p>

              <div className="mt-4 space-y-3">
                {card.concepts.map((concept) => (
                  <div
                    key={concept.id}
                    className="rounded-2xl border border-slate-200 p-4"
                  >
                    <h3 className="text-sm font-bold text-slate-900">
                      {concept.name}
                    </h3>
                    <p className="mt-1 text-xs font-medium text-slate-700">
                      {concept.summary}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      {concept.details}
                    </p>
                    {concept.relatedConceptNames.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {concept.relatedConceptNames.map((rel) => (
                          <span
                            key={rel}
                            className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
                          >
                            Linked: {rel}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">
                Recommended Tool Connectors
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Enable in Claude, ChatGPT, or Copilot:
              </p>

              <div className="mt-4 space-y-3">
                {card.toolConnectors.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No external tools needed. All context is inside this card.
                  </p>
                ) : (
                  card.toolConnectors.map((conn) => (
                    <div
                      key={conn.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Wrench className="h-4 w-4 text-indigo-600" />
                          <span className="text-sm font-bold text-slate-900">
                            {conn.name}
                          </span>
                        </div>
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
                      <p className="mt-1.5 text-xs text-slate-600">
                        {conn.whyNeeded}
                      </p>
                      {conn.resources.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {conn.resources.map((r) => (
                            <code
                              key={r}
                              className="rounded bg-white px-2 py-0.5 text-[11px] text-indigo-700 shadow-2xs"
                            >
                              {r}
                            </code>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                onClick={() => setActiveTab("setup")}
                className="mt-4 w-full rounded-xl border border-slate-300 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                Setup Steps for Claude / ChatGPT / Copilot →
              </button>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">Card Rules</h2>
              <div className="mt-3 space-y-2.5">
                {card.rules.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                  >
                    <div className="font-bold text-slate-900">{r.title}</div>
                    <p className="mt-1 text-slate-600">{r.instruction}</p>
                  </div>
                ))}
              </div>

              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                <strong>Ask {card.ownerName} directly for:</strong>{" "}
                {card.outOfScope}
              </div>
            </div>

            {card.referenceDocs.length > 0 && (
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-base font-bold text-slate-900">
                  Reference Notes
                </h2>
                <div className="mt-3 space-y-2">
                  {card.referenceDocs.map((doc) => (
                    <div
                      key={doc.id}
                      className="rounded-xl border border-slate-200 p-3 text-xs"
                    >
                      <div className="flex items-center gap-1.5 font-bold text-slate-900">
                        <FileText className="h-3.5 w-3.5 text-indigo-600" />
                        {doc.title}
                      </div>
                      <p className="mt-1.5 leading-relaxed text-slate-600">
                        {doc.content}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "setup" && (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-bold text-slate-900">
            Setup for Your Work AI Assistant
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Pick your assistant for exact connector setup steps.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {WORK_AI_PLATFORMS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setSelectedPlatform(p.key)}
                className={`rounded-xl border px-4 py-2 text-xs font-bold transition ${
                  selectedPlatform === p.key
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>

          <div className="mt-6 space-y-4">
            {card.toolConnectors.map((conn, idx) => {
              const guides =
                TOOL_CONNECTOR_CATALOG[conn.toolKey]?.platformGuides[
                  selectedPlatform
                ] || [];
              return (
                <div
                  key={conn.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-5"
                >
                  <div className="text-xs font-bold text-indigo-600">
                    Connector {idx + 1} • {conn.requirement.toUpperCase()}
                  </div>
                  <h3 className="mt-0.5 text-base font-bold text-slate-900">
                    Connect {conn.name}
                  </h3>
                  {conn.resources.length > 0 && (
                    <p className="mt-1 text-xs text-slate-600">
                      Verify access to:{" "}
                      <strong>{conn.resources.join(", ")}</strong>
                    </p>
                  )}
                  <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-xs text-slate-700">
                    {guides.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ol>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5">
            <div>
              <div className="text-sm font-bold text-slate-900">
                Ready to ask a question?
              </div>
              <p className="text-xs text-slate-600">
                Open Q&amp;A to query this card or copy your personal MCP URL.
              </p>
            </div>
            <Link
              href={`/ask?cardId=${card.id}`}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
            >
              Open Q&amp;A &amp; MCP Sync
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {activeTab === "sharing" && isOwner && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Invite a Coworker
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Private by default. Never bypasses underlying GitHub or Drive
                permissions.
              </p>

              <form onSubmit={handleSendInvite} className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Work Email
                  </label>
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="colleague@teamcheatsheet.com"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="e.g. Jordan Lee"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={inviting}
                  className="w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {inviting ? "Sending..." : "Send Private Invite"}
                </button>
              </form>
            </div>

            {accessRequests.length > 0 && (
              <div className="rounded-3xl border border-amber-200 bg-amber-50/60 p-6">
                <h3 className="text-sm font-bold text-amber-950">
                  Access Requests ({accessRequests.length})
                </h3>
                <div className="mt-3 space-y-2.5">
                  {accessRequests.map((reqItem) => (
                    <div
                      key={reqItem.id}
                      className="rounded-2xl border border-amber-200 bg-white p-3.5 text-xs"
                    >
                      <div className="font-bold text-slate-900">
                        {reqItem.requesterName} ({reqItem.requesterEmail})
                      </div>
                      <p className="mt-1 text-slate-600">{reqItem.note}</p>
                      {reqItem.requestType === "card_invite" && (
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch("/api/invitations", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                cardId: card.id,
                                invitedEmail: reqItem.requesterEmail,
                                invitedName: reqItem.requesterName,
                              }),
                            });
                            await loadCard();
                          }}
                          className="mt-2 rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white"
                        >
                          Approve &amp; Invite
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
            <h2 className="text-base font-bold text-slate-900">
              Invited Colleagues ({invitations.length})
            </h2>
            <div className="mt-4 space-y-3">
              {invitations.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Nobody invited yet. Visible only to you.
                </p>
              ) : (
                invitations.map((inv) => {
                  const inviteUrl =
                    typeof window !== "undefined"
                      ? `${window.location.origin}/invite/${inv.token}`
                      : `/invite/${inv.token}`;
                  return (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {inv.invitedName || inv.invitedEmail}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              inv.status === "accepted"
                                ? "bg-emerald-100 text-emerald-800"
                                : inv.status === "pending"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {inv.status}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {inv.invitedEmail} •{" "}
                          {inv.selectedPlatform.replace("_", " ")}
                        </div>
                      </div>

                      {inv.status !== "revoked" && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyValue(inv.id, inviteUrl)}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {copiedId === inv.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedId === inv.id ? "Copied" : "Copy Link"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokeInvite(inv.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Revoke
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "updates" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            {isOwner && (
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Suggested Updates ({pendingSuggestions.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Spotted from recurring coworker questions. Nothing changes
                      without your approval.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditing((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    {editing ? "Close Editor" : "Edit Card"}
                  </button>
                </div>

                {editing && (
                  <form
                    onSubmit={handleSaveCardEdits}
                    className="mt-4 space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4"
                  >
                    <div className="text-xs font-bold text-indigo-900">
                      Edit Summary &amp; Scope (Publishes v{card.version + 1})
                    </div>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
                    />
                    <textarea
                      rows={3}
                      value={editSummary}
                      onChange={(e) => setEditSummary(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={editOutOfScope}
                      onChange={(e) => setEditOutOfScope(e.target.value)}
                      placeholder="Out of scope boundary"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={changeNote}
                      onChange={(e) => setChangeNote(e.target.value)}
                      placeholder="Version note (e.g. Updated Q4 escalation rules)"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                    >
                      Save Version {card.version + 1}
                    </button>
                  </form>
                )}

                <div className="mt-4 space-y-3">
                  {pendingSuggestions.length === 0 ? (
                    <div className="rounded-2xl bg-slate-50 p-4 text-xs text-slate-500">
                      No pending suggestions.
                    </div>
                  ) : (
                    pendingSuggestions.map((sug) => (
                      <div
                        key={sug.id}
                        className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4"
                      >
                        <div className="text-sm font-bold text-slate-900">
                          {sug.title}
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {sug.reason}
                        </p>
                        {sug.suggestedConcept && (
                          <div className="mt-2 rounded-xl bg-white p-3 text-xs">
                            <strong>Proposed Concept:</strong>{" "}
                            {sug.suggestedConcept.name}:{" "}
                            {sug.suggestedConcept.summary}
                          </div>
                        )}
                        <div className="mt-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleReviewSuggestion(sug.id, "approve")
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleReviewSuggestion(sug.id, "dismiss")
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Dismiss
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">
                Suggest an Update for {card.ownerName}
              </h2>
              <form
                onSubmit={handleSubmitSuggestion}
                className="mt-3 space-y-3"
              >
                <input
                  type="text"
                  required
                  value={sugTitle}
                  onChange={(e) => setSugTitle(e.target.value)}
                  placeholder="Question or topic to add"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={sugReason}
                  onChange={(e) => setSugReason(e.target.value)}
                  placeholder="Why would this help coworkers?"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Send Suggestion
                </button>
                {sugSubmitted && (
                  <p className="text-xs font-semibold text-emerald-700">
                    Sent to {card.ownerName}&apos;s inbox.
                  </p>
                )}
              </form>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
            <h2 className="text-base font-bold text-slate-900">
              Version History ({versions.length})
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Every approved update is recorded.
            </p>
            <div className="mt-4 space-y-3">
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-bold text-indigo-800">
                      v{ver.version}
                    </span>
                    <span className="text-slate-400">
                      {new Date(ver.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-2 font-medium text-slate-800">
                    {ver.changeSummary}
                  </p>
                  <div className="mt-1.5 text-[11px] text-slate-500">
                    {ver.authorName} • {ver.snapshot.conceptsCount} concepts •{" "}
                    {ver.snapshot.connectorsCount} connectors
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * @notice Route entry point wrapped in `Suspense` for search param access.
 * @param props Dynamic route params containing card `id`.
 */
export default function CardDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center text-sm text-slate-500">
          Loading Card...
        </div>
      }
    >
      <CardDetailContent id={id} />
    </Suspense>
  );
}
