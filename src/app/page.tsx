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
        <div className="h-44 animate-pulse rounded-lg border border-line bg-surface-subtle" />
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
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-7 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight text-ink">
              Skill Cards
            </h1>
            <span className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
              {data.ownedCards.length + data.sharedCards.length}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            {data.activeOrg ? `${data.activeOrg.name} · ` : ""}
            {data.user.name} · {data.user.role}
          </p>
        </div>

        <Link
          href="/cards/new"
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-medium text-white transition hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" />
          New card
        </Link>
      </div>

      {/* Setup Banner */}
      {(!data.user.onboardingCompleted || !data.activeOrg) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-ink">
            <Building2 className="h-3.5 w-3.5 text-brand-600" />
            <span>
              {!data.activeOrg
                ? "Connect or create your organisation to share cards with teammates."
                : "Finish adding your role and tools."}
            </span>
          </div>
          <Link
            href="/onboarding"
            className="font-medium text-brand-700 hover:underline"
          >
            Complete setup →
          </Link>
        </div>
      )}

      {/* Pending Org Invites */}
      {data.pendingOrgInvitations.map((inv) => (
        <div
          key={inv.id}
          className="flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50 px-4 py-2.5 text-xs"
        >
          <div>
            <strong>{inv.invitedByName}</strong> invited you to{" "}
            <strong>{inv.orgName}</strong>.
          </div>
          <Link
            href={`/invite/org/${inv.token}`}
            className="rounded-md bg-ink px-3 py-1.5 font-medium text-white"
          >
            Join
          </Link>
        </div>
      ))}

      {/* Pending Card Invites */}
      {data.pendingInvitations.length > 0 && (
        <div className="space-y-2">
          {data.pendingInvitations.map((inv) => (
            <div
              key={inv.id}
              className="attio-surface flex items-center justify-between px-4 py-3"
            >
              <div className="flex items-center gap-2.5">
                <MailCheck className="h-4 w-4 text-brand-600" />
                <div>
                  <div className="text-xs font-semibold text-ink">
                    {inv.cardTitle}
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    Invited by {inv.invitedByName}
                  </div>
                </div>
              </div>
              <Link
                href={`/invite/${inv.token}`}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-ink px-2.5 text-xs font-medium text-white"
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
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setTeamFilter("all")}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                teamFilter === "all"
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-surface text-ink-secondary hover:bg-surface-subtle"
              }`}
            >
              All
            </button>
            {data.teams.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTeamFilter(t.id)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                  teamFilter === t.id
                    ? "border-ink bg-ink text-white"
                    : "border-line bg-surface text-ink-secondary hover:bg-surface-subtle"
                }`}
              >
                {t.name}
              </button>
            ))}
          </div>
        )}

      {/* My Cards Table */}
      <section className="attio-surface overflow-hidden">
        <div className="attio-header-strip flex items-center justify-between px-4 py-2">
          <span className="text-xs font-semibold text-ink">My cards</span>
          <span className="font-mono text-[11px] text-ink-muted">
            {filteredOwned.length}
          </span>
        </div>

        {filteredOwned.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <div className="text-xs font-semibold text-ink">
              No Skill Cards yet
            </div>
            <p className="mx-auto mt-1 max-w-sm text-xs text-ink-muted">
              Build a card in two minutes by voice or text to share your
              connectors, links, and rules.
            </p>
            <Link
              href="/cards/new"
              className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-medium text-white hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              Create card
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filteredOwned.map((card) => (
              <div
                key={card.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 transition hover:bg-surface-subtle/50"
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
                    <Link
                      href={`/cards/${card.id}`}
                      className="text-xs font-semibold text-ink hover:underline"
                    >
                      {card.title}
                    </Link>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-ink-secondary">
                    {card.summary}
                  </p>
                </div>

                <div className="flex items-center gap-3">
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
                      className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-subtle"
                    >
                      Share
                    </Link>
                    <Link
                      href={`/cards/${card.id}`}
                      className="rounded-md bg-ink px-2.5 py-1 text-xs font-medium text-white hover:opacity-90"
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
      <section className="attio-surface overflow-hidden">
        <div className="attio-header-strip flex items-center justify-between px-4 py-2">
          <span className="text-xs font-semibold text-ink">Shared with me</span>
          <span className="font-mono text-[11px] text-ink-muted">
            {filteredShared.length}
          </span>
        </div>

        {filteredShared.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-ink-muted">
            Cards shared with you appear here.
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filteredShared.map(({ card }) => (
              <Link
                key={card.id}
                href={`/cards/${card.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-surface-subtle/50"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${getDepartmentBadgeClasses(
                        card.teamName || card.department,
                      )}`}
                    >
                      {card.teamName || card.department}
                    </span>
                    <span className="text-xs font-semibold text-ink">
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

      {/* Requestable Org Cards */}
      {data.discoverableStubs.length > 0 && (
        <section className="attio-surface overflow-hidden">
          <div className="attio-header-strip flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-ink">
            <Lock className="h-3 w-3 text-ink-muted" />
            Other cards in {data.activeOrg?.name || "org"}
          </div>
          <div className="divide-y divide-line">
            {data.discoverableStubs.map((stub) => {
              const requested = requestedStubIds.includes(stub.id);
              return (
                <div
                  key={stub.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5"
                >
                  <div>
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
                    className="shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-subtle disabled:border-brand-200 disabled:bg-brand-50 disabled:text-brand-700"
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
