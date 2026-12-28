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
  Sparkles,
  Download,
  Plus,
  Globe,
  Lock as LockIcon,
  Link2,
  Pencil,
  Palette,
} from "lucide-react";
import {
  ConnectionDrawer,
  googleDriveOAuthReturnPending,
} from "@/components/connectors/connection-drawer";
import { CardContributorPanel } from "@/components/connectors/card-contributor-panel";
import { CardEditor } from "@/components/cards/card-editor";
import { CardAppearanceEditor } from "@/components/cards/card-appearance-editor";
import { SkillCardBrand } from "@/components/cards/skill-card-brand";
import {
  appearanceCssVars,
  DEFAULT_CARD_APPEARANCE,
  sectionIsVisible,
} from "@/lib/cards/appearance";
import { McpServerSummary } from "@/components/cards/mcp-server-fields";
import { CardVersionHistory } from "@/components/cards/card-history";
import {
  SelfTestPanel,
  SelfTestRunList,
} from "@/components/cards/self-test-panel";
import {
  GapReviewPanel,
  QualityStatusBadge,
} from "@/components/cards/gap-review-panel";
import { McpQuickConnect } from "@/components/connectors/mcp-quick-connect";
import {
  TOOL_CONNECTOR_CATALOG,
  WORK_AI_PLATFORMS,
} from "@/lib/catalog/templates-and-tools";
import {
  AccessRequestItem,
  CapabilityCard,
  CardAppearance,
  CardInvitation,
  CardSectionId,
  CardSkill,
  CardSystemPrompt,
  CardVersion,
  CardVisibility,
  ConnectionProviderKey,
  OrgBranding,
  ResolvedCardAppearance,
  UpdateSuggestion,
  WorkAIPlatform,
} from "@/lib/types";
import { guardedResourceReducer } from "@/lib/state/machines";

interface CardBundleResponse {
  card: CapabilityCard;
  creatorConnections?: Record<
    string,
    { creatorConnected: boolean; accountLabel: string | null }
  >;
  isOwner: boolean;
  canContribute: boolean;
  myInvitation: CardInvitation | null;
  invitations: CardInvitation[];
  versions: CardVersion[];
  suggestions: UpdateSuggestion[];
  accessRequests: AccessRequestItem[];
  isPublicView?: boolean;
  appearance?: ResolvedCardAppearance;
  cardAppearance?: CardAppearance;
  orgBranding?: OrgBranding | null;
  orgName?: string | null;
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
    cleanMcpUrl?: string;
    mcpEndpointUrl: string;
    cursorDeepLinkUrl?: string;
    claudeCodeCommand?: string;
    portableInstructionsPack: string;
  } | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const savingVisibility =
    cardView.status === "ready" && cardView.visibility === "saving";
  const [editing, setEditing] = useState(false);
  const [customising, setCustomising] = useState(false);
  const [openDrawerProvider, setOpenDrawerProvider] =
    useState<ConnectionProviderKey | null>(null);

  useEffect(() => {
    if (!googleDriveOAuthReturnPending()) return;
    setOpenDrawerProvider("google_drive");
  }, []);

  const downloadSkillMarkdown = (skill: CardSkill) => {
    const slugName =
      skill.name
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-")
        .replace(/^-|-$/g, "") || "skill";
    const md = `---\nname: ${slugName}\ndescription: ${skill.description.replace(/\r?\n/g, " ")}\n---\n\n${skill.instructions}\n`;
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugName}.SKILL.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const loadCard = async (attempt = 0) => {
    dispatchCardView({ type: "load" });
    const res = await fetch(`/api/cards/${id}`);
    if (res.status === 401) {
      router.replace(
        `/login?callbackUrl=${encodeURIComponent(`/cards/${id}`)}`,
      );
      return;
    }
    const data = await res.json();

    if (res.status === 403 && data.pendingInviteToken) {
      router.replace(`/invite/${data.pendingInviteToken}`);
      return;
    }

    // Freshly published cards can 404 for ~1s on a different serverless
    // instance before Neo4j hydration catches up — retry briefly.
    if (res.status === 404 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      return loadCard(attempt + 1);
    }

    if (!res.ok) {
      dispatchCardView({
        type: "deny",
        message: data.error || "Unable to view this Skill Card.",
        stub: data.stub || null,
        accessRequest: data.accessRequest === "sent" ? "sent" : "idle",
      });
      return;
    }

    dispatchCardView({ type: "ready", data });
    if (data.myInvitation?.selectedPlatform) {
      setSelectedPlatform(data.myInvitation.selectedPlatform);
    }

    if (authStatus === "authenticated") {
      fetch("/api/mcp")
        .then((r) => (r.ok ? r.json() : null))
        .then((m) => {
          if (m) setMcpData(m);
        })
        .catch(() => {});
    }
  };

  useEffect(() => {
    if (authStatus === "loading") return;
    // Public cards load for anonymous viewers; private cards 401 → login.
    void loadCard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authStatus, id]);

  const copyValue = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleVisibilityChange = async (visibility: CardVisibility) => {
    if (cardView.status !== "ready" || !cardView.data.isOwner) return;
    const cardId = cardView.data.card.id;
    dispatchCardView({ type: "visibility-start" });
    try {
      const res = await fetch(`/api/cards/${cardId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          changeSummary: `Set visibility to ${visibility}`,
          patch: { visibility },
        }),
      });
      if (res.ok) {
        await loadCard();
      }
    } finally {
      dispatchCardView({ type: "visibility-end" });
    }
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
        <div className="h-64 animate-pulse rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle" />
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
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void loadCard(0)}
            className="rounded-full border border-black/[0.08] bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-full border border-black/[0.08] bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
          >
            Back to cards
          </Link>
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
              className="rounded-full bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:bg-brand-700"
            >
              {requestSent
                ? "Access Requested"
                : `Request Card from ${forbiddenStub.ownerName}`}
            </button>
          )}
        </div>
      </div>
    );
  }

  const {
    card,
    isOwner,
    canContribute,
    invitations,
    versions,
    suggestions,
    isPublicView,
    appearance: resolvedAppearance,
    cardAppearance,
    orgBranding,
    orgName,
  } = bundle;
  const appearance = resolvedAppearance || DEFAULT_CARD_APPEARANCE;
  const sectionOrder = appearance.sectionOrder;
  const pendingSuggestions = suggestions.filter((s) => s.status === "pending");
  const bookmarks = card.bookmarks || [];
  const isAnonymousPublic = Boolean(
    isPublicView && authStatus !== "authenticated",
  );
  const cardPublicUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/cards/${card.id}`
      : `/cards/${card.id}`;
  const cardPublicAskUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/cards/${card.id}/ask`
      : `/cards/${card.id}/ask`;

  const sectionStyle = (section: CardSectionId) => ({
    order: sectionOrder.indexOf(section),
  });

  return (
    <div
      className="skill-card-theme"
      data-layout={appearance.layout}
      data-header={appearance.headerStyle}
      data-density={appearance.density}
      style={appearanceCssVars(appearance)}
    >
    <div className="skill-card-page space-y-5 px-4 py-8 sm:px-6">
      {/* Crisp Attio Record Header */}
      <div className="skill-card-header-shell float-card overflow-hidden">
        <div className="skill-card-header p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <SkillCardBrand appearance={appearance} />
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 font-semibold text-brand-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
                  {card.teamName || card.department}
                </span>
                {!card.orgId && (
                  <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-600">
                    Personal
                  </span>
                )}
                {card.visibility === "public" ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                    <Globe className="h-3 w-3" />
                    Public
                  </span>
                ) : card.visibility === "private" ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-black/[0.08] bg-surface-subtle px-2 py-0.5 font-semibold text-ink-muted">
                    <LockIcon className="h-3 w-3" />
                    Private
                  </span>
                ) : null}
                <QualityStatusBadge quality={card.quality} />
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
              {isOwner && card.visibility === "public" && (
                <button
                  type="button"
                  onClick={() => copyValue("public-ask-link", cardPublicAskUrl)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  {copiedId === "public-ask-link" ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  {copiedId === "public-ask-link"
                    ? "Ask link copied"
                    : "Copy public Ask link"}
                </button>
              )}
              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(true);
                    setCustomising(false);
                    setActiveTab("card");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-brand-300 bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit card
                </button>
              )}
              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setCustomising(true);
                    setActiveTab("card");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.12] bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
                >
                  <Palette className="h-3.5 w-3.5" />
                  Customise look
                </button>
              )}
              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setActiveTab("sharing");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.12] bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
                >
                  <UserPlus className="h-3.5 w-3.5 text-brand-600" />
                  Share
                </button>
              )}
              {!isAnonymousPublic && (
                <Link
                  href={
                    card.visibility === "public"
                      ? `/cards/${card.id}/ask`
                      : `/ask?cardId=${card.id}`
                  }
                  className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-brand-700"
                >
                  Ask with Card
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
              {isAnonymousPublic && (
                <Link
                  href={`/cards/${card.id}/ask`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-brand-700"
                >
                  Ask this card
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>
        </div>

        <div className="skill-card-tabs flex flex-wrap gap-1 border-t border-black/[0.06] bg-surface-subtle/70 px-3 py-2 sm:px-4">
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              setCustomising(false);
              setActiveTab("card");
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "card"
                ? "border border-black/[0.06] bg-surface text-ink shadow-2xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            Skill Card
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setCustomising(false);
                setActiveTab("sharing");
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "sharing"
                  ? "border border-black/[0.06] bg-surface text-ink shadow-2xs"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Sharing
              {card.visibility !== "public" && (
                <span>
                  ({invitations.filter((i) => i.status !== "revoked").length})
                </span>
              )}
            </button>
          )}
          {!isAnonymousPublic && (
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setCustomising(false);
                setActiveTab("updates");
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "updates"
                  ? "border border-black/[0.06] bg-surface text-ink shadow-2xs"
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
          )}
        </div>
      </div>

      {isOwner && !editing && (
        <GapReviewPanel
          cardId={card.id}
          cardVersion={card.version}
          onCardUpdated={loadCard}
        />
      )}

      {isOwner && !editing && (
        <SelfTestPanel
          cardId={card.id}
          cardVersion={card.version}
          autoStart={
            searchParams.get("selfTest") === "1" ||
            card.selfTest?.offer === "pending"
          }
          changedCount={card.selfTest?.changedCount || 0}
          baselineVersion={card.selfTest?.baselineVersion}
          onCardUpdated={loadCard}
        />
      )}

      {editing && isOwner ? (
        <CardEditor
          key={`${card.id}:${card.version}:${card.updatedAt}`}
          card={card}
          onCancel={() => setEditing(false)}
          onSaved={async () => {
            setEditing(false);
            setActiveTab("card");
            await loadCard();
            router.replace(`/cards/${id}?selfTest=1`);
          }}
        />
      ) : null}

      {customising && isOwner && !editing ? (
        <CardAppearanceEditor
          cardId={card.id}
          orgId={card.orgId}
          orgName={orgName}
          orgBranding={orgBranding}
          initialAppearance={cardAppearance}
          onCancel={() => setCustomising(false)}
          onSaved={async () => {
            setCustomising(false);
            await loadCard();
          }}
        />
      ) : null}

      {activeTab === "card" && !editing && !customising && (
        <div className="skill-card-sections">
          {/* 1. Creator-Powered Connected Sources + MCP Sync */}
          {sectionIsVisible(appearance, "sources") && (
          <section className="float-card overflow-hidden" style={sectionStyle("sources")}>
            <div className="border-b border-black/[0.04] flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="flex min-w-0 items-start gap-2">
                <Plug className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                <h2 className="text-xs font-semibold text-ink">
                  1. Connected Sources (Configured by {card.ownerName})
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {isOwner ? (
                  <>
                    {(
                      ["github", "slack", "notion", "google_drive"] as const
                    ).map((prov) => (
                      <button
                        key={prov}
                        type="button"
                        onClick={() => setOpenDrawerProvider(prov)}
                        className="inline-flex items-center gap-1 rounded-full ring-1 ring-black/[0.08] bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-subtle"
                      >
                        <Plus className="h-3 w-3" />
                        {prov === "google_drive"
                          ? "Drive"
                          : prov.charAt(0).toUpperCase() + prov.slice(1)}
                      </button>
                    ))}
                  </>
                ) : (
                  WORK_AI_PLATFORMS.filter((p) => p.key !== "builtin").map(
                    (p) => (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => setSelectedPlatform(p.key)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                          selectedPlatform === p.key
                            ? "border-brand-600 bg-brand-600 text-white"
                            : "border-black/[0.06] bg-surface text-ink-secondary hover:bg-surface-subtle"
                        }`}
                      >
                        {p.shortLabel}
                      </button>
                    ),
                  )
                )}
              </div>
            </div>

            <div className="p-5">
              <div className="grid gap-3 md:grid-cols-2">
                {card.toolConnectors.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No external tool sources needed. Everything is included on
                    this card.
                  </p>
                ) : (
                  card.toolConnectors.map((conn) => {
                    const creatorConn = bundle.creatorConnections?.[conn.id];
                    const isLive = Boolean(creatorConn?.creatorConnected);
                    return (
                      <div
                        key={conn.id}
                        className="rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/60 p-4 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-ink">
                            {conn.name}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              isLive
                                ? "bg-sage-100 text-sage-700"
                                : "border border-black/[0.06] bg-surface text-ink-secondary"
                            }`}
                          >
                            {isLive ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                Connected by {card.ownerName}
                              </>
                            ) : (
                              "Included Context"
                            )}
                          </span>
                        </div>
                        {conn.resources.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {conn.resources.map((res, rIdx) => (
                              <code
                                key={rIdx}
                                className="rounded border border-black/[0.06] bg-surface px-1.5 py-0.5 text-[11px] text-brand-700"
                              >
                                {res}
                              </code>
                            ))}
                          </div>
                        )}
                        <p className="mt-1.5 text-ink-secondary">
                          {conn.whyNeeded}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              {mcpData && !isAnonymousPublic && (
                <div className="mt-4">
                  <McpQuickConnect
                    cleanMcpUrl={
                      mcpData.cleanMcpUrl ||
                      mcpData.mcpEndpointUrl.split("?")[0]
                    }
                    mcpEndpointUrl={mcpData.mcpEndpointUrl}
                    cursorDeepLinkUrl={mcpData.cursorDeepLinkUrl}
                    claudeCodeCommand={mcpData.claudeCodeCommand}
                    portableInstructionsPack={mcpData.portableInstructionsPack}
                    downloadFileName={`${card.slug || "skill-card"}.md`}
                    compact
                  />
                </div>
              )}
            </div>
          </section>
          )}

          {/* AI Skills & System Prompts Section */}
          {sectionIsVisible(appearance, "skills") &&
            (isOwner ||
            (card.skills && card.skills.length > 0) ||
            (card.systemPrompts && card.systemPrompts.length > 0)) && (
            <section
              className="float-card overflow-hidden"
              style={sectionStyle("skills")}
            >
              <div className="border-b border-black/[0.04] flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-brand-600" />
                  <h2 className="text-xs font-semibold text-ink">
                    AI Skills &amp; System Prompts (
                    {(card.skills?.length || 0) +
                      (card.systemPrompts?.length || 0)}
                    )
                  </h2>
                </div>

                {isOwner && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setOpenDrawerProvider("claude")}
                      className="inline-flex items-center gap-1 rounded-full ring-1 ring-black/[0.08] bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-subtle"
                    >
                      <Plus className="h-3 w-3" />
                      Import from Claude
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpenDrawerProvider("chatgpt")}
                      className="inline-flex items-center gap-1 rounded-full ring-1 ring-black/[0.08] bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-subtle"
                    >
                      <Plus className="h-3 w-3" />
                      Import from ChatGPT
                    </button>
                  </div>
                )}
              </div>

              <div className="p-5">
                {(card.skills?.length || 0) === 0 &&
                (card.systemPrompts?.length || 0) === 0 ? (
                  <p className="text-xs text-ink-muted">
                    Import your Claude Skills (SKILL.md), Claude Project
                    instructions, or ChatGPT Custom Instructions so recipients
                    get them automatically.
                  </p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {(card.skills || []).map((skill) => (
                      <div
                        key={skill.id}
                        className="flex flex-col justify-between rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/50 p-4 text-xs"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-ink">
                              {skill.name}
                            </span>
                            <span className="rounded bg-brand-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-brand-700">
                              {skill.sourceTool} skill
                            </span>
                          </div>
                          <p className="mt-1 text-ink-secondary">
                            {skill.description}
                          </p>
                          <pre className="mt-2.5 max-h-32 overflow-y-auto whitespace-pre-wrap rounded-xl ring-1 ring-black/[0.06] bg-surface p-2.5 font-mono text-[11px] text-ink-secondary">
                            {skill.instructions}
                          </pre>
                        </div>

                        <div className="mt-3 flex items-center gap-2 border-t border-black/[0.06] pt-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              copyValue(
                                `skill-${skill.id}`,
                                `# ${skill.name}\n${skill.description}\n\n${skill.instructions}`,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-full ring-1 ring-black/[0.08] bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-subtle"
                          >
                            {copiedId === `skill-${skill.id}` ? (
                              <>
                                <Check className="h-3 w-3 text-sage-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copy Skill
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadSkillMarkdown(skill)}
                            className="inline-flex items-center gap-1 rounded-full ring-1 ring-black/[0.08] bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-subtle"
                          >
                            <Download className="h-3 w-3" />
                            SKILL.md
                          </button>
                        </div>
                      </div>
                    ))}

                    {(card.systemPrompts || []).map((sp: CardSystemPrompt) => (
                      <div
                        key={sp.id}
                        className="flex flex-col justify-between rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/50 p-4 text-xs"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-ink">
                              {sp.title}
                            </span>
                            <span className="rounded bg-surface px-2 py-0.5 text-[10px] font-semibold uppercase text-ink-secondary">
                              {sp.sourceTool} prompt
                            </span>
                          </div>
                          <pre className="mt-2 max-h-36 overflow-y-auto whitespace-pre-wrap rounded-xl ring-1 ring-black/[0.06] bg-surface p-2.5 font-mono text-[11px] text-ink-secondary">
                            {sp.promptText}
                          </pre>
                        </div>

                        <div className="mt-3 flex items-center gap-2 border-t border-black/[0.06] pt-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              copyValue(`sp-${sp.id}`, sp.promptText)
                            }
                            className="inline-flex items-center gap-1 rounded-full ring-1 ring-black/[0.08] bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-subtle"
                          >
                            {copiedId === `sp-${sp.id}` ? (
                              <>
                                <Check className="h-3 w-3 text-sage-600" />
                                Copied Prompt
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copy System Prompt
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {sectionIsVisible(appearance, "mcp") && (
            <div style={sectionStyle("mcp")}>
              <McpServerSummary servers={card.mcpServers || []} />
            </div>
          )}

          {/* 2. Bookmarks + 3. Owner Notes side-by-side */}
          {(sectionIsVisible(appearance, "bookmarks") ||
            sectionIsVisible(appearance, "notes")) && (
          <div
            className={`grid gap-5 ${
              sectionIsVisible(appearance, "bookmarks") &&
              sectionIsVisible(appearance, "notes")
                ? "lg:grid-cols-2"
                : ""
            }`}
            style={{
              order: Math.min(
                sectionOrder.indexOf("bookmarks"),
                sectionOrder.indexOf("notes"),
              ),
            }}
          >
            {sectionIsVisible(appearance, "bookmarks") && (
            <section className="float-card overflow-hidden">
              <div className="border-b border-black/[0.04] flex items-center gap-2 px-5 py-3">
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
                        className="rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/60 p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-ink">
                            {bm.label}
                          </span>
                          <code className="rounded border border-black/[0.06] bg-surface px-2 py-0.5 text-[11px] font-medium text-brand-700">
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
                              className="rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/60 p-3.5 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-ink">
                                  {c.name}
                                </span>
                                <code className="rounded border border-black/[0.06] bg-surface px-2 py-0.5 text-[11px] font-medium text-brand-700">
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
            )}

            {sectionIsVisible(appearance, "notes") && (
            <section className="float-card overflow-hidden">
              <div className="border-b border-black/[0.04] flex items-center gap-2 px-5 py-3">
                <StickyNote className="h-4 w-4 text-brand-600" />
                <h2 className="text-xs font-semibold text-ink">
                  3. Notes from {card.ownerName}
                </h2>
              </div>

              <div className="space-y-2.5 p-5">
                {card.rules.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/60 p-3.5 text-xs"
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
                    className="rounded-xl ring-1 ring-black/[0.06] p-3.5 text-xs"
                  >
                    <div className="font-semibold text-ink">{c.name}</div>
                    <p className="mt-1 leading-relaxed text-ink-secondary">
                      {c.summary}
                    </p>
                  </div>
                ))}

                {(card.referenceDocs || []).map((doc) => (
                  <div
                    key={doc.id}
                    className="rounded-xl ring-1 ring-black/[0.06] p-3.5 text-xs"
                  >
                    <div className="font-semibold text-ink">{doc.title}</div>
                    <p className="mt-1 leading-relaxed whitespace-pre-wrap text-ink-secondary">
                      {doc.content}
                    </p>
                  </div>
                ))}
              </div>
            </section>
            )}
          </div>
          )}

          {canContribute && !isAnonymousPublic && (
            <CardContributorPanel
              card={card}
              isOwner={isOwner}
              onAdded={loadCard}
              onOpenProvider={setOpenDrawerProvider}
            />
          )}

          {/* Starter Questions */}
          {sectionIsVisible(appearance, "questions") &&
            card.exampleQuestions.length > 0 && (
            <section
              className="float-card overflow-hidden"
              style={sectionStyle("questions")}
            >
              <div className="border-b border-black/[0.04] px-5 py-2.5 text-xs font-semibold text-ink">
                {isAnonymousPublic
                  ? "Example Questions"
                  : "Try Asking With This Skill Card"}
              </div>
              <div className="grid gap-2.5 p-5 sm:grid-cols-2">
                {card.exampleQuestions.map((eq) => (
                  <Link
                    key={eq.id}
                    href={
                      card.visibility === "public" || isAnonymousPublic
                        ? `/cards/${card.id}/ask?q=${encodeURIComponent(eq.question)}`
                        : `/ask?cardId=${card.id}&q=${encodeURIComponent(eq.question)}`
                    }
                    className="flex items-center justify-between gap-2 rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle/60 px-3.5 py-2.5 text-xs font-medium text-ink transition hover:border-brand-500 hover:bg-brand-50/40"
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
          <div className="float-card space-y-5 p-6 min-w-0 lg:col-span-5">
            <div>
              <h2 className="text-sm font-bold text-ink">Visibility</h2>
              <p className="mt-1 text-xs text-ink-muted">
                Public cards open with a link — no invite required. Workplace
                cards can stay private or org-discoverable.
              </p>
              <div className="mt-3 grid gap-1.5">
                {(
                  [
                    {
                      value: "private" as const,
                      label: "Private",
                      hint: "Invite only",
                    },
                    {
                      value: "org_stub_requestable" as const,
                      label: "Org discoverable",
                      hint: "Teammates can request access",
                    },
                    {
                      value: "public" as const,
                      label: "Public",
                      hint: "Anyone with the link",
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={savingVisibility}
                    onClick={() => void handleVisibilityChange(opt.value)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                      card.visibility === opt.value
                        ? "border-brand-400 bg-brand-50 ring-1 ring-brand-200"
                        : "border-black/[0.08] bg-surface hover:bg-surface-subtle"
                    }`}
                  >
                    <span className="font-semibold text-ink">{opt.label}</span>
                    <span className="text-ink-muted">{opt.hint}</span>
                  </button>
                ))}
              </div>
              {card.visibility === "public" && (
                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyValue("public-ask-link-share", cardPublicAskUrl)
                    }
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    {copiedId === "public-ask-link-share" ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    {copiedId === "public-ask-link-share"
                      ? "Public Ask link copied"
                      : "Copy public Ask chat link"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyValue("public-link-share", cardPublicUrl)
                    }
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-black/[0.08] bg-surface py-2.5 text-xs font-semibold text-ink hover:bg-surface-subtle"
                  >
                    {copiedId === "public-link-share" ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    {copiedId === "public-link-share"
                      ? "Card link copied"
                      : "Copy public card link"}
                  </button>
                </div>
              )}
            </div>

            <div>
              <h2 className="text-sm font-bold text-ink">
                Send Skill Card to a Teammate
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                {card.visibility === "public"
                  ? "Optional email invite for teammates who should also get setup checklists."
                  : "Creates a private link for their work email."}
              </p>

              <form onSubmit={handleSendInvite} className="mt-4 space-y-3">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@company.com"
                  className="w-full rounded-lg border border-black/[0.12] px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Name (optional)"
                  className="w-full rounded-lg border border-black/[0.12] px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={inviting}
                  className="w-full rounded-full bg-brand-600 py-2.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {inviting ? "Creating Link..." : "Create Share Link"}
                </button>
              </form>
            </div>
          </div>

          <div className="float-card p-6 min-w-0 lg:col-span-7">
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
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl ring-1 ring-black/[0.06] p-3.5 text-xs"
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
                            className="inline-flex items-center gap-1 rounded-lg border border-black/[0.12] px-2.5 py-1 font-medium text-ink hover:bg-surface-subtle"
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

      {activeTab === "updates" && !editing && (
        <div className="grid gap-5 lg:grid-cols-12">
          {isOwner && (
            <div className="float-card p-6 min-w-0 lg:col-span-12">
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
                          className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-3 py-1 font-semibold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleReviewSuggestion(sug.id, "dismiss")
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-black/[0.12] bg-surface px-3 py-1 font-medium text-ink-secondary"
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

          <div className="float-card p-6 min-w-0 lg:col-span-12">
            <CardVersionHistory
              card={card}
              versions={versions}
              isOwner={isOwner}
              onRestored={async () => {
                setActiveTab("updates");
                await loadCard();
              }}
            />
            {isOwner && <SelfTestRunList cardId={card.id} />}
          </div>
        </div>
      )}

      {(isOwner || canContribute) && (
        <ConnectionDrawer
          openProvider={openDrawerProvider}
          onClose={() => setOpenDrawerProvider(null)}
          returnToPath={`/cards/${card.id}`}
          onImportAIItems={async ({ skills, systemPrompts, notes }) => {
            if (!isOwner) {
              for (const note of notes) {
                await fetch(`/api/cards/${card.id}/contribute`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    title: note.title,
                    content: note.content,
                  }),
                });
              }
              await loadCard();
              return;
            }
            const nextSkills = [
              ...(card.skills || []),
              ...skills.map((s, idx) => ({
                id: `skill-${Date.now()}-${idx}`,
                ...s,
              })),
            ];
            const nextPrompts = [
              ...(card.systemPrompts || []),
              ...systemPrompts.map((p, idx) => ({
                id: `sp-${Date.now()}-${idx}`,
                ...p,
              })),
            ];
            const nextDocs = [
              ...(card.referenceDocs || []),
              ...notes.map((n, idx) => ({
                id: `doc-${Date.now()}-${idx}`,
                title: n.title,
                content: n.content,
                docType: n.docType,
                addedAt: new Date().toISOString(),
              })),
            ];
            await fetch(`/api/cards/${card.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                changeSummary: `Imported ${skills.length} skill(s) and ${systemPrompts.length} system prompt(s)`,
                patch: {
                  skills: nextSkills,
                  systemPrompts: nextPrompts,
                  referenceDocs: nextDocs,
                },
              }),
            });
            await loadCard();
          }}
          onSelectScopedResources={
            isOwner
              ? async ({ toolKey, providerName, resources }) => {
                  const existingIdx = card.toolConnectors.findIndex(
                    (c) => c.toolKey === toolKey,
                  );
                  const nextConnectors = [...card.toolConnectors];
                  if (existingIdx >= 0) {
                    nextConnectors[existingIdx] = {
                      ...nextConnectors[existingIdx],
                      resources,
                    };
                  } else {
                    nextConnectors.push({
                      id: `conn-${Date.now()}`,
                      toolKey,
                      name: providerName,
                      requirement: "optional",
                      resources,
                      whyNeeded: `Live access configured by ${card.ownerName}`,
                      accessContactEmail: card.ownerEmail,
                    });
                  }
                  await fetch(`/api/cards/${card.id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      changeSummary: `Updated scoped ${providerName} connection`,
                      patch: { toolConnectors: nextConnectors },
                    }),
                  });
                  await loadCard();
                }
              : undefined
          }
        />
      )}
    </div>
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
