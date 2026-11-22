/**
 * @title Skill Card View & Sharing Page
 * @notice Clean, scannable Skill Card showing Connectors to Add, Bookmarks, Owner Notes, and 1-click sharing.
 */
"use client";

import { Suspense, use, useEffect, useReducer, useState } from "react";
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
import { guardedResourceReducer } from "@/lib/state/machines";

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
  type ForbiddenStub = {
    id: string;
    title: string;
    department: string;
    tagline: string;
    ownerName: string;
  };
  const [cardView, dispatchCardView] = useReducer(
    guardedResourceReducer<CardBundleResponse, ForbiddenStub>,
    { status: "loading" },
  );
  const loading = cardView.status === "loading";
  const bundle = cardView.status === "ready" ? cardView.data : null;
  const forbiddenStub = cardView.status === "denied" ? cardView.stub : null;
  const errorMsg = cardView.status === "denied" ? cardView.message : null;
  const requestSent =
    cardView.status === "denied" && cardView.accessRequest === "sent";
  const inviting = cardView.status === "ready" && cardView.invite === "sending";

  const [selectedPlatform, setSelectedPlatform] =
    useState<WorkAIPlatform>("claude_enterprise");
  const [mcpData, setMcpData] = useState<{
    mcpEndpointUrl: string;
    portableInstructionsPack: string;
  } | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [requestedConnIds, setRequestedConnIds] = useState<string[]>([]);

  const loadCard = async () => {
    dispatchCardView({ type: "load" });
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
      dispatchCardView({
        type: "deny",
        message: data.error || "Unable to view this Skill Card.",
        stub: data.stub || null,
      });
      return;
    }

    dispatchCardView({ type: "ready", data });
    if (data.myInvitation?.selectedPlatform) {
      setSelectedPlatform(data.myInvitation.selectedPlatform);
    }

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
    dispatchCardView({ type: "invite-start" });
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
      dispatchCardView({ type: "invite-end" });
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
        <div className="h-64 animate-pulse rounded-xl border border-line bg-surface-subtle" />
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-lg font-bold text-ink">
          {forbiddenStub ? forbiddenStub.title : "Private Skill Card"}
        </h1>
        <p className="mt-1.5 text-xs text-ink-secondary">{errorMsg}</p>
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
              dispatchCardView({ type: "request-sent" });
            }}
            className="mt-4 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:bg-brand-700"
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
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6">
      {/* Crisp Attio Record Header */}
      <div className="attio-surface overflow-hidden">
        <div className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 font-semibold text-brand-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
                  {card.teamName || card.department}
                </span>
                <span className="text-ink-muted">
                  Maintained by{" "}
                  <strong className="font-semibold text-ink">
                    {card.ownerName}
                  </strong>{" "}
                  ({card.ownerRole})
                </span>
              </div>
              <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-ink">
                {card.title}
              </h1>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-secondary sm:text-sm">
                {card.summary}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isOwner && (
                <button
                  type="button"
                  onClick={() => setActiveTab("sharing")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
                >
                  <UserPlus className="h-3.5 w-3.5 text-brand-600" />
                  Share with Teammate
                </button>
              )}
              <Link
                href={`/ask?cardId=${card.id}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-brand-700"
              >
                Ask with Card
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>

        <div className="flex gap-1 border-t border-line bg-surface-subtle/70 px-4 py-2">
          <button
            type="button"
            onClick={() => setActiveTab("card")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "card"
                ? "border border-line bg-surface text-ink shadow-2xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            Skill Card
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setActiveTab("sharing")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "sharing"
                  ? "border border-line bg-surface text-ink shadow-2xs"
                  : "text-ink-secondary hover:text-ink"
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
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "updates"
                ? "border border-line bg-surface text-ink shadow-2xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            History (v{card.version})
            {isOwner && pendingSuggestions.length > 0 && (
              <span className="rounded-full bg-clay-500 px-1.5 text-[10px] font-bold text-white">
                {pendingSuggestions.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {activeTab === "card" && (
        <div className="space-y-5">
          {/* 1. Add to Claude / ChatGPT / Copilot + Connectors */}
          <section className="attio-surface overflow-hidden">
            <div className="attio-header-strip flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="flex items-center gap-2">
                <Plug className="h-4 w-4 text-brand-600" />
                <h2 className="text-xs font-semibold text-ink">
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
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                        selectedPlatform === p.key
                          ? "border-brand-600 bg-brand-600 text-white"
                          : "border-line bg-surface text-ink-secondary hover:bg-surface-subtle"
                      }`}
                    >
                      {p.shortLabel}
                    </button>
                  ),
                )}
              </div>
            </div>

            <div className="p-5">
              <div className="grid gap-3 md:grid-cols-2">
                {card.toolConnectors.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No external connectors required. Everything is in the notes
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
                        className="rounded-xl border border-line bg-surface-subtle/60 p-4 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-ink">
                            {conn.name}
                          </span>
                          <span className="rounded border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold uppercase text-ink-secondary">
                            {conn.requirement}
                          </span>
                        </div>
                        <p className="mt-1 text-ink-secondary">
                          {conn.whyNeeded}
                        </p>
                        {steps[0] && (
                          <p className="mt-2 border-t border-line pt-2 text-[11px] text-ink-muted">
                            {steps[0]}
                          </p>
                        )}
                        {!isOwner && (
                          <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-[11px]">
                            <span className="text-ink-muted">
                              Don&apos;t have {conn.name} read access yet?
                            </span>
                            {requestedConnIds.includes(conn.id) ? (
                              <span className="font-semibold text-brand-700">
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
                                className="font-semibold text-brand-700 hover:underline"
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
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/50 px-4 py-3 text-xs">
                  <div className="text-ink-secondary">
                    <strong className="font-semibold text-ink">
                      Sync this Skill Card into Claude / ChatGPT:
                    </strong>{" "}
                    Copy your MCP link or paste the card notes into a Project.
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyValue("mcp", mcpData.mcpEndpointUrl)}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 font-semibold text-white hover:bg-brand-700"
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
                      className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-semibold text-ink hover:bg-surface-subtle"
                    >
                      {copiedId === "pack" ? (
                        <Check className="h-3.5 w-3.5 text-brand-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedId === "pack" ? "Copied Notes" : "Copy Card Notes"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 2. Bookmarks + 3. Owner Notes side-by-side */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="attio-surface overflow-hidden">
              <div className="attio-header-strip flex items-center gap-2 px-5 py-3">
                <Bookmark className="h-4 w-4 text-brand-600" />
                <h2 className="text-xs font-semibold text-ink">
                  2. Bookmarks (What Lives Where)
                </h2>
              </div>

              <div className="p-5">
                {bookmarks.length === 0 &&
                card.toolConnectors.every((c) => c.resources.length === 0) ? (
                  <p className="text-xs text-ink-muted">
                    No specific repo or folder bookmarks listed.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {bookmarks.map((bm) => (
                      <div
                        key={bm.id}
                        className="rounded-lg border border-line bg-surface-subtle/60 p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-ink">
                            {bm.label}
                          </span>
                          <code className="rounded border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-brand-700">
                            {bm.target}
                          </code>
                        </div>
                        <p className="mt-1 text-ink-secondary">{bm.note}</p>
                      </div>
                    ))}

                    {bookmarks.length === 0 &&
                      card.toolConnectors
                        .filter((c) => c.resources.length > 0)
                        .map((c) =>
                          c.resources.map((resName) => (
                            <div
                              key={`${c.id}-${resName}`}
                              className="rounded-lg border border-line bg-surface-subtle/60 p-3.5 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-ink">
                                  {c.name}
                                </span>
                                <code className="rounded border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-brand-700">
                                  {resName}
                                </code>
                              </div>
                              <p className="mt-1 text-ink-secondary">
                                {c.whyNeeded}
                              </p>
                            </div>
                          )),
                        )}
                  </div>
                )}
              </div>
            </section>

            <section className="attio-surface overflow-hidden">
              <div className="attio-header-strip flex items-center gap-2 px-5 py-3">
                <StickyNote className="h-4 w-4 text-brand-600" />
                <h2 className="text-xs font-semibold text-ink">
                  3. Notes from {card.ownerName}
                </h2>
              </div>

              <div className="space-y-2.5 p-5">
                {card.rules.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-lg border border-line bg-surface-subtle/60 p-3.5 text-xs"
                  >
                    <div className="font-semibold text-ink">{r.title}</div>
                    <p className="mt-1 leading-relaxed text-ink-secondary">
                      {r.instruction}
                    </p>
                  </div>
                ))}

                {card.concepts.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border border-line p-3.5 text-xs"
                  >
                    <div className="font-semibold text-ink">{c.name}</div>
                    <p className="mt-1 leading-relaxed text-ink-secondary">
                      {c.summary}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Starter Questions */}
          {card.exampleQuestions.length > 0 && (
            <section className="attio-surface overflow-hidden">
              <div className="attio-header-strip px-5 py-2.5 text-xs font-semibold text-ink">
                Try Asking With This Skill Card
              </div>
              <div className="grid gap-2.5 p-5 sm:grid-cols-2">
                {card.exampleQuestions.map((eq) => (
                  <Link
                    key={eq.id}
                    href={`/ask?cardId=${card.id}&q=${encodeURIComponent(eq.question)}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-subtle/60 px-3.5 py-2.5 text-xs font-medium text-ink transition hover:border-brand-500 hover:bg-brand-50/40"
                  >
                    <span>“{eq.question}”</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {activeTab === "sharing" && isOwner && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="attio-surface p-6 lg:col-span-5">
            <h2 className="text-sm font-bold text-ink">
              Send Skill Card to a Teammate
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Creates a private link for their work email.
            </p>

            <form onSubmit={handleSendInvite} className="mt-4 space-y-3">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@company.com"
                className="w-full rounded-lg border border-line-strong px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Name (optional)"
                className="w-full rounded-lg border border-line-strong px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={inviting}
                className="w-full rounded-lg bg-brand-600 py-2.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {inviting ? "Creating Link..." : "Create Share Link"}
              </button>
            </form>
          </div>

          <div className="attio-surface p-6 lg:col-span-7">
            <h2 className="text-sm font-bold text-ink">
              Shared Teammates ({invitations.length})
            </h2>
            <div className="mt-4 space-y-2.5">
              {invitations.length === 0 ? (
                <p className="text-xs text-ink-muted">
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
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3.5 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-ink">
                          {inv.invitedName || inv.invitedEmail}
                        </span>{" "}
                        <span className="text-ink-muted">({inv.status})</span>
                      </div>
                      {inv.status !== "revoked" && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyValue(inv.id, inviteUrl)}
                            className="inline-flex items-center gap-1 rounded-lg border border-line-strong px-2.5 py-1 font-medium text-ink hover:bg-surface-subtle"
                          >
                            {copiedId === inv.id ? (
                              <Check className="h-3.5 w-3.5 text-brand-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedId === inv.id ? "Copied" : "Copy Link"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokeInvite(inv.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-clay-200 bg-clay-50 px-2.5 py-1 font-medium text-clay-700"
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
        <div className="grid gap-5 lg:grid-cols-12">
          {isOwner && (
            <div className="attio-surface p-6 lg:col-span-7">
              <h2 className="text-sm font-bold text-ink">
                Suggested Card Additions ({pendingSuggestions.length})
              </h2>
              <div className="mt-3 space-y-2.5">
                {pendingSuggestions.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No pending suggestions.
                  </p>
                ) : (
                  pendingSuggestions.map((sug) => (
                    <div
                      key={sug.id}
                      className="rounded-lg border border-amber-200 bg-amber-50/50 p-3.5 text-xs"
                    >
                      <div className="font-semibold text-ink">{sug.title}</div>
                      <p className="mt-1 text-ink-secondary">{sug.reason}</p>
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleReviewSuggestion(sug.id, "approve")
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1 font-semibold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleReviewSuggestion(sug.id, "dismiss")
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1 font-medium text-ink-secondary"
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
            className={`attio-surface p-6 ${
              isOwner ? "lg:col-span-5" : "lg:col-span-12"
            }`}
          >
            <h2 className="text-sm font-bold text-ink">
              Versions ({versions.length})
            </h2>
            <div className="mt-3 space-y-2">
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className="rounded-lg border border-line bg-surface-subtle/60 p-3 text-xs"
                >
                  <div className="flex justify-between font-semibold text-ink">
                    <span>v{ver.version}</span>
                    <span className="font-normal text-ink-muted">
                      {new Date(ver.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-1 text-ink-secondary">{ver.changeSummary}</p>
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
