/**
 * @title Skill Card View & Sharing Page
 * @notice Clean, scannable Skill Card showing Connectors to Add, Bookmarks, Owner Notes, and 1-click sharing.
 */
"use client";

import { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Plug,
  Bookmark,
  StickyNote,
  ArrowRight,
  Users,
  Copy,
  Check,
  ShieldAlert,
  UserPlus,
  Ban,
  History,
  CheckCircle2,
  XCircle,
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

function CardDetailContent({ id }: { id: string }) {
  const { status: authStatus } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab =
    (searchParams.get("tab") as "card" | "sharing" | "updates" | null) ||
    "card";

  const [activeTab, setActiveTab] = useState<"card" | "sharing" | "updates">(
    initialTab === "sharing" || initialTab === "updates" ? initialTab : "card",
  );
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

  const [selectedPlatform, setSelectedPlatform] =
    useState<WorkAIPlatform>("claude_enterprise");
  const [mcpData, setMcpData] = useState<{
    mcpEndpointUrl: string;
    portableInstructionsPack: string;
  } | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviting, setInviting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [requestSent, setRequestSent] = useState(false);
  const [requestedConnIds, setRequestedConnIds] = useState<string[]>([]);

  const loadCard = async () => {
    setLoading(true);
    const res = await fetch(`/api/cards/${id}`);
    if (res.status === 401) {
      router.replace("/login");
      return;
    }
    const data = await res.json();

    if (res.status === 403 && data.pendingInviteToken) {
      router.replace(`/invite/${data.pendingInviteToken}`);
      return;
    }

    if (!res.ok) {
      setErrorMsg(data.error || "Unable to view this Skill Card.");
      setForbiddenStub(data.stub || null);
      setLoading(false);
      return;
    }

    setBundle(data);
    if (data.myInvitation?.selectedPlatform) {
      setSelectedPlatform(data.myInvitation.selectedPlatform);
    }
    setLoading(false);

    fetch("/api/mcp")
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => {
        if (m) setMcpData(m);
      })
      .catch(() => {});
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

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-lg font-bold text-slate-900">
          {forbiddenStub ? forbiddenStub.title : "Private Skill Card"}
        </h1>
        <p className="mt-1.5 text-xs text-slate-600">{errorMsg}</p>
        {forbiddenStub && (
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
            className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white disabled:bg-emerald-600"
          >
            {requestSent
              ? "Access Requested"
              : `Request Card from ${forbiddenStub.ownerName}`}
          </button>
        )}
      </div>
    );
  }

  const { card, isOwner, invitations, versions, suggestions } = bundle;
  const pendingSuggestions = suggestions.filter((s) => s.status === "pending");
  const bookmarks = card.bookmarks || [];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      {/* Crisp Skill Card Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-bold text-indigo-700">
                {card.teamName || card.department}
              </span>
              <span className="text-slate-500">
                By <strong className="text-slate-800">{card.ownerName}</strong>{" "}
                ({card.ownerRole})
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-extrabold text-slate-900">
              {card.title}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              {card.summary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOwner && (
              <button
                type="button"
                onClick={() => setActiveTab("sharing")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <UserPlus className="h-3.5 w-3.5 text-indigo-600" />
                Share with Teammate
              </button>
            )}
            <Link
              href={`/ask?cardId=${card.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
            >
              Ask with Card
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="mt-5 flex gap-2 border-t border-slate-100 pt-3.5">
          <button
            type="button"
            onClick={() => setActiveTab("card")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              activeTab === "card"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Skill Card
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setActiveTab("sharing")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                activeTab === "sharing"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Shared With (
              {invitations.filter((i) => i.status !== "revoked").length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("updates")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              activeTab === "updates"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            History (v{card.version})
            {isOwner && pendingSuggestions.length > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-extrabold text-slate-900">
                {pendingSuggestions.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {activeTab === "card" && (
        <div className="space-y-5">
          {/* 1. Add to Claude / ChatGPT / Copilot + Connectors */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Plug className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  1. Connectors to Add in Your AI Stack
                </h2>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {WORK_AI_PLATFORMS.filter((p) => p.key !== "builtin").map(
                  (p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setSelectedPlatform(p.key)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                        selectedPlatform === p.key
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {p.shortLabel}
                    </button>
                  ),
                )}
              </div>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {card.toolConnectors.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No external connectors required — everything is in the notes
                  below.
                </p>
              ) : (
                card.toolConnectors.map((conn) => {
                  const steps =
                    TOOL_CONNECTOR_CATALOG[conn.toolKey]?.platformGuides[
                      selectedPlatform
                    ] || [];
                  return (
                    <div
                      key={conn.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-900">
                          {conn.name}
                        </span>
                        <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                          {conn.requirement}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600">{conn.whyNeeded}</p>
                      {steps[0] && (
                        <p className="mt-2 border-t border-slate-200/80 pt-2 text-[11px] text-slate-500">
                          {steps[0]}
                        </p>
                      )}
                      {!isOwner && (
                        <div className="mt-2 flex items-center justify-between border-t border-slate-200/80 pt-2 text-[11px]">
                          <span className="text-slate-500">
                            Don&apos;t have {conn.name} read access yet?
                          </span>
                          {requestedConnIds.includes(conn.id) ? (
                            <span className="font-semibold text-emerald-700">
                              Access requested
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={async () => {
                                await fetch("/api/access-requests", {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify({
                                    cardId: card.id,
                                    requestType: "tool_permission",
                                    connectorName: conn.name,
                                    resourceName: conn.resources.join(", "),
                                  }),
                                });
                                setRequestedConnIds((prev) => [
                                  ...prev,
                                  conn.id,
                                ]);
                              }}
                              className="font-bold text-indigo-600 hover:underline"
                            >
                              Request access from {card.ownerName} →
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {mcpData && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-xs">
                <div className="text-slate-700">
                  <strong>Sync this Skill Card into Claude / ChatGPT:</strong>{" "}
                  Copy your MCP link or paste the card notes into a Project.
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyValue("mcp", mcpData.mcpEndpointUrl)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                  >
                    {copiedId === "mcp" ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedId === "mcp" ? "Copied MCP URL" : "Copy MCP URL"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyValue("pack", mcpData.portableInstructionsPack)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    {copiedId === "pack" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedId === "pack" ? "Copied Notes" : "Copy Card Notes"}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 2. Bookmarks + 3. Owner Notes side-by-side */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="flex items-center gap-2">
                <Bookmark className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  2. Bookmarks (What Lives Where)
                </h2>
              </div>

              {bookmarks.length === 0 &&
              card.toolConnectors.every((c) => c.resources.length === 0) ? (
                <p className="mt-3 text-xs text-slate-500">
                  No specific repo or folder bookmarks listed.
                </p>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {bookmarks.map((bm) => (
                    <div
                      key={bm.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {bm.label}
                        </span>
                        <code className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                          {bm.target}
                        </code>
                      </div>
                      <p className="mt-1 text-slate-600">{bm.note}</p>
                    </div>
                  ))}

                  {/* Fallback for any connector resources not already in bookmarks */}
                  {bookmarks.length === 0 &&
                    card.toolConnectors
                      .filter((c) => c.resources.length > 0)
                      .map((c) =>
                        c.resources.map((resName) => (
                          <div
                            key={`${c.id}-${resName}`}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900">
                                {c.name}
                              </span>
                              <code className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                                {resName}
                              </code>
                            </div>
                            <p className="mt-1 text-slate-600">{c.whyNeeded}</p>
                          </div>
                        )),
                      )}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="flex items-center gap-2">
                <StickyNote className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  3. Notes from {card.ownerName}
                </h2>
              </div>

              <div className="mt-4 space-y-2.5">
                {card.rules.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="font-bold text-slate-900">{r.title}</div>
                    <p className="mt-1 leading-relaxed text-slate-600">
                      {r.instruction}
                    </p>
                  </div>
                ))}

                {card.concepts.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 p-3.5 text-xs"
                  >
                    <div className="font-bold text-slate-900">{c.name}</div>
                    <p className="mt-1 leading-relaxed text-slate-600">
                      {c.summary}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Starter Questions */}
          {card.exampleQuestions.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="text-xs font-bold text-slate-500">
                Try asking with this Skill Card:
              </div>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {card.exampleQuestions.map((eq) => (
                  <Link
                    key={eq.id}
                    href={`/ask?cardId=${card.id}&q=${encodeURIComponent(eq.question)}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:border-indigo-400 hover:bg-indigo-50/40"
                  >
                    <span>“{eq.question}”</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {activeTab === "sharing" && isOwner && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-5">
            <h2 className="text-base font-bold text-slate-900">
              Send Skill Card to a Teammate
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Creates a private link for their work email.
            </p>

            <form onSubmit={handleSendInvite} className="mt-4 space-y-3">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@company.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <input
                type="text"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Name (optional)"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={inviting}
                className="w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {inviting ? "Creating Link..." : "Create Share Link"}
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-7">
            <h2 className="text-base font-bold text-slate-900">
              Shared Teammates ({invitations.length})
            </h2>
            <div className="mt-4 space-y-2.5">
              {invitations.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Not shared with anyone yet.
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
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3.5 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900">
                          {inv.invitedName || inv.invitedEmail}
                        </span>{" "}
                        <span className="text-slate-500">({inv.status})</span>
                      </div>
                      {inv.status !== "revoked" && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyValue(inv.id, inviteUrl)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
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
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-700"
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
          {isOwner && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-7">
              <h2 className="text-base font-bold text-slate-900">
                Suggested Card Additions ({pendingSuggestions.length})
              </h2>
              <div className="mt-3 space-y-2.5">
                {pendingSuggestions.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No pending suggestions.
                  </p>
                ) : (
                  pendingSuggestions.map((sug) => (
                    <div
                      key={sug.id}
                      className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs"
                    >
                      <div className="font-bold text-slate-900">
                        {sug.title}
                      </div>
                      <p className="mt-1 text-slate-600">{sug.reason}</p>
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleReviewSuggestion(sug.id, "approve")
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleReviewSuggestion(sug.id, "dismiss")
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-700"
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

          <div
            className={`rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs ${
              isOwner ? "lg:col-span-5" : "lg:col-span-12"
            }`}
          >
            <h2 className="text-base font-bold text-slate-900">
              Versions ({versions.length})
            </h2>
            <div className="mt-3 space-y-2">
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>v{ver.version}</span>
                    <span className="font-normal text-slate-400">
                      {new Date(ver.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">{ver.changeSummary}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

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
          Loading...
        </div>
      }
    >
      <CardDetailContent id={id} />
    </Suspense>
  );
}
