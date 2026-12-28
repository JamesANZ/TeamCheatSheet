/**
 * @title Workspace Dashboard Page
 * @notice Attio-style tabular list view for Skill Cards, invitations, and org card requests.
 */
"use client";

import { useEffect, useReducer, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Plus,
  MailCheck,
  Plug,
  Bookmark,
  ArrowRight,
  Lock,
  CheckCircle2,
  Building2,
  FileText,
  Globe,
} from "lucide-react";
import { getDepartmentBadgeClasses } from "@/lib/catalog/templates-and-tools";
import {
  CapabilityCard,
  CardInvitation,
  Department,
  Organization,
  OrgInvitation,
  Team,
} from "@/lib/types";
import { remoteDataReducer } from "@/lib/state/machines";

interface OverviewResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    department: Department;
    onboardingCompleted: boolean;
    activeOrgId: string | null;
  };
  activeOrg: Organization | null;
  teams: Team[];
  pendingOrgInvitations: OrgInvitation[];
  ownedCards: CapabilityCard[];
  sharedCards: Array<{ card: CapabilityCard; invitation: CardInvitation }>;
  pendingInvitations: CardInvitation[];
  discoverableStubs: Array<{
    id: string;
    title: string;
    department: Department;
    tagline: string;
    ownerName: string;
  }>;
  ownedPublicCards?: CapabilityCard[];
  recentPublicCards?: CapabilityCard[];
}

export default function HomePage() {
  const { status } = useSession();
  const router = useRouter();
  const [overview, dispatchOverview] = useReducer(
    remoteDataReducer<OverviewResponse>,
    { status: "loading" },
  );
  const loading = overview.status === "loading";
  const data = overview.status === "ready" ? overview.data : null;
  const [requestedStubIds, setRequestedStubIds] = useState<string[]>([]);
  const [teamFilter, setTeamFilter] = useState<string>("all");

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (status === "authenticated") {
      fetch("/api/cards")
        .then(async (r) => {
          if (r.status === 401) {
            router.replace("/login");
            return null;
          }
          return r.json();
        })
        .then((d) => {
          if (d) dispatchOverview({ type: "ready", data: d });
          else dispatchOverview({ type: "missing" });
        })
        .catch(() => dispatchOverview({ type: "missing" }));
    }
  }, [status, router]);

  if (status === "loading" || loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="h-44 animate-pulse rounded-2xl bg-surface-subtle ring-1 ring-black/[0.04]" />
      </div>
    );
  }

  if (!data) return null;

  const matchesTeam = (card: CapabilityCard) =>
    teamFilter === "all" ||
    card.teamId === teamFilter ||
    card.department === teamFilter;

  const filteredOwned = data.ownedCards.filter(matchesTeam);
  const filteredShared = data.sharedCards.filter(({ card }) =>
    matchesTeam(card),
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink">
              Skill Cards
            </h1>
            <span className="rounded-full bg-surface-subtle px-2 py-0.5 font-mono text-[11px] text-ink-muted">
              {data.ownedCards.length + data.sharedCards.length}
            </span>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            {data.activeOrg ? `${data.activeOrg.name} · ` : ""}
            {data.user.name} · {data.user.role}
          </p>
        </div>

        <Link href="/cards/new" className="btn-primary">
          <Plus className="h-3.5 w-3.5" />
          New card
        </Link>
      </div>

      {/* Setup Banner */}
      {(!data.user.onboardingCompleted || !data.activeOrg) && (
        <div className="float-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-[13px]">
          <div className="flex items-center gap-2.5 text-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-brand-100">
              <Building2 className="h-3.5 w-3.5" />
            </span>
            <span>
              {!data.user.onboardingCompleted
                ? "Finish the guided intake. It is slow on purpose, so the context stays if you leave."
                : "Connect or create your organisation to share cards with teammates."}
            </span>
          </div>
          <Link
            href={
              !data.user.onboardingCompleted
                ? "/onboarding/guided"
                : "/onboarding"
            }
            className="font-medium text-brand-700 transition hover:text-brand-600"
          >
            {!data.user.onboardingCompleted
              ? "Start the intake →"
              : "Complete setup →"}
          </Link>
        </div>
      )}

      {/* Pending Org Invites */}
      {data.pendingOrgInvitations.map((inv) => (
        <div
          key={inv.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-50/70 px-4 py-3.5 text-[13px] ring-1 ring-brand-100 sm:px-5"
        >
          <div className="min-w-0">
            <strong>{inv.invitedByName}</strong> invited you to{" "}
            <strong>{inv.orgName}</strong>.
          </div>
          <Link
            href={`/invite/org/${inv.token}`}
            className="btn-primary h-8 text-xs"
          >
            Join
          </Link>
        </div>
      ))}

      {/* Pending Card Invites */}
      {data.pendingInvitations.length > 0 && (
        <div className="space-y-2.5">
          {data.pendingInvitations.map((inv) => (
            <div
              key={inv.id}
              className="float-card flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                  <MailCheck className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold break-words text-ink">
                    {inv.cardTitle}
                  </div>
                  <div className="text-xs text-ink-muted">
                    Invited by {inv.invitedByName}
                  </div>
                </div>
              </div>
              <Link
                href={`/invite/${inv.token}`}
                className="btn-primary h-8 gap-1 text-xs"
              >
                Open
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* Team Filter */}
      {data.teams.length > 0 &&
        data.ownedCards.length + data.sharedCards.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTeamFilter("all")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                teamFilter === "all"
                  ? "bg-ink text-white"
                  : "bg-surface text-ink-secondary ring-1 ring-black/[0.08] hover:bg-surface-subtle"
              }`}
            >
              All
            </button>
            {data.teams.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTeamFilter(t.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  teamFilter === t.id
                    ? "bg-ink text-white"
                    : "bg-surface text-ink-secondary ring-1 ring-black/[0.08] hover:bg-surface-subtle"
                }`}
              >
                {t.name}
              </button>
            ))}
          </div>
        )}

      {/* My Cards Table */}
      <section className="float-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-black/[0.04] px-5 py-3">
          <span className="text-sm font-semibold text-ink">My cards</span>
          <span className="font-mono text-[11px] text-ink-muted">
            {filteredOwned.length}
          </span>
        </div>

        {filteredOwned.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="text-sm font-semibold text-ink">
              No Skill Cards yet
            </div>
            <p className="mx-auto mt-1.5 max-w-sm text-[13px] text-ink-muted">
              Two minutes by voice or text. Share your tools, links, and
              know-how once, not twice.
            </p>
            <Link href="/cards/new" className="btn-primary mt-5">
              <Plus className="h-3.5 w-3.5" />
              Create card
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-black/[0.04]">
            {filteredOwned.map((card) => (
              <div
                key={card.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 transition hover:bg-surface-subtle/50"
                style={
                  card.orgId && data.activeOrg?.branding?.enabled
                    ? {
                        boxShadow: `inset 3px 0 0 ${
                          data.activeOrg.branding.accentColor || "#0b6e66"
                        }`,
                      }
                    : undefined
                }
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${getDepartmentBadgeClasses(
                        card.teamName || card.department,
                      )}`}
                    >
                      {card.teamName || card.department}
                    </span>
                    {!card.orgId && (
                      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                        Personal
                      </span>
                    )}
                    {card.visibility === "public" && (
                      <span className="inline-flex items-center gap-0.5 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                        <Globe className="h-2.5 w-2.5" />
                        Public
                      </span>
                    )}
                    <Link
                      href={`/cards/${card.id}`}
                      className="text-xs font-semibold text-ink hover:underline"
                    >
                      {card.title}
                    </Link>
                    {(card.selfTest?.changedCount || 0) > 0 && (
                      <Link
                        href={`/cards/${card.id}?selfTest=1`}
                        className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900"
                      >
                        {card.selfTest?.changedCount === 1
                          ? `1 answer changed${
                              card.selfTest.baselineVersion
                                ? ` since v${card.selfTest.baselineVersion}`
                                : ""
                            }`
                          : `${card.selfTest?.changedCount} answers changed${
                              card.selfTest?.baselineVersion
                                ? ` since v${card.selfTest.baselineVersion}`
                                : ""
                            }`}
                      </Link>
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-ink-secondary">
                    {card.summary}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <div className="hidden items-center gap-2 font-mono text-[11px] text-ink-muted sm:flex">
                    <span className="inline-flex items-center gap-1">
                      <Plug className="h-3 w-3" />
                      {card.toolConnectors.length}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Bookmark className="h-3 w-3" />
                      {(card.bookmarks || []).length}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <FileText className="h-3 w-3" />
                      {card.rules.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/cards/${card.id}?tab=sharing`}
                      className="rounded-full bg-surface px-3 py-1 text-xs font-medium text-ink ring-1 ring-black/[0.08] transition hover:bg-surface-subtle"
                    >
                      Share
                    </Link>
                    <Link
                      href={`/cards/${card.id}`}
                      className="rounded-full bg-ink px-3 py-1 text-xs font-medium text-white transition hover:bg-ink/85"
                    >
                      Open
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Shared With Me */}
      <section className="float-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-black/[0.04] px-5 py-3">
          <span className="text-sm font-semibold text-ink">Shared with me</span>
          <span className="font-mono text-[11px] text-ink-muted">
            {filteredShared.length}
          </span>
        </div>

        {filteredShared.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-ink-muted">
            Cards shared with you appear here.
          </div>
        ) : (
          <div className="divide-y divide-black/[0.04]">
            {filteredShared.map(({ card }) => (
              <Link
                key={card.id}
                href={`/cards/${card.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-surface-subtle/50"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${getDepartmentBadgeClasses(
                        card.teamName || card.department,
                      )}`}
                    >
                      {card.teamName || card.department}
                    </span>
                    {!card.orgId && (
                      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                        Personal
                      </span>
                    )}
                    <span className="min-w-0 text-sm font-semibold break-words text-ink">
                      {card.title}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-ink-secondary">
                    {card.tagline || card.summary}
                  </p>
                </div>
                <span className="text-xs text-ink-muted">{card.ownerName}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Public Skill Cards */}
      {((data.recentPublicCards && data.recentPublicCards.length > 0) ||
        (data.ownedPublicCards && data.ownedPublicCards.length > 0)) && (
        <section className="float-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-black/[0.04] px-5 py-3">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
              <Globe className="h-3.5 w-3.5 text-emerald-600" />
              Public cards
            </span>
            <span className="font-mono text-[11px] text-ink-muted">
              {(data.ownedPublicCards?.length || 0) +
                (data.recentPublicCards?.length || 0)}
            </span>
          </div>
          <div className="divide-y divide-black/[0.04]">
            {(data.ownedPublicCards || []).map((card) => (
              <Link
                key={`owned-public-${card.id}`}
                href={`/cards/${card.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-surface-subtle/50"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-0.5 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                      Yours · Public
                    </span>
                    <span className="text-sm font-semibold text-ink">
                      {card.title}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-ink-secondary">
                    {card.tagline || card.summary}
                  </p>
                </div>
                <span className="text-xs text-ink-muted">
                  Copy link from card
                </span>
              </Link>
            ))}
            {(data.recentPublicCards || []).map((card) => (
              <Link
                key={`recent-public-${card.id}`}
                href={`/cards/${card.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-surface-subtle/50"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${getDepartmentBadgeClasses(
                        card.teamName || card.department,
                      )}`}
                    >
                      {card.teamName || card.department}
                    </span>
                    <span className="text-sm font-semibold text-ink">
                      {card.title}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-ink-secondary">
                    {card.tagline || card.summary}
                  </p>
                </div>
                <span className="text-xs text-ink-muted">{card.ownerName}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Requestable Org Cards */}
      {data.discoverableStubs.length > 0 && (
        <section className="float-card overflow-hidden">
          <div className="flex items-center gap-1.5 border-b border-black/[0.04] px-5 py-3 text-sm font-semibold text-ink">
            <Lock className="h-3 w-3 text-ink-muted" />
            Other cards in {data.activeOrg?.name || "org"}
          </div>
          <div className="divide-y divide-black/[0.04]">
            {data.discoverableStubs.map((stub) => {
              const requested = requestedStubIds.includes(stub.id);
              return (
                <div
                  key={stub.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink">
                      {stub.title}
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      {stub.ownerName} · {stub.department}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={requested}
                    onClick={async () => {
                      await fetch("/api/access-requests", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          cardId: stub.id,
                          requestType: "card_invite",
                        }),
                      });
                      setRequestedStubIds((prev) => [...prev, stub.id]);
                    }}
                    className="shrink-0 rounded-full bg-surface px-3 py-1 text-xs font-medium text-ink ring-1 ring-black/[0.08] transition hover:bg-surface-subtle disabled:bg-brand-50 disabled:text-brand-700 disabled:ring-brand-100"
                  >
                    {requested ? (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" />
                        Requested
                      </span>
                    ) : (
                      "Request"
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
