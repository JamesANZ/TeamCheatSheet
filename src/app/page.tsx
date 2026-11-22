/**
 * @title Workspace Dashboard Page
 * @notice Attio-inspired workspace view for creating, filtering, and sharing Skill Cards with teammates.
 */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Plus,
  MailCheck,
  Plug,
  Bookmark,
  Mic,
  ArrowRight,
  Lock,
  CheckCircle2,
  Building2,
  StickyNote,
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
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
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
          if (d) setData(d);
          setLoading(false);
        })
        .catch(() => setLoading(false));
    }
  }, [status, router]);

  if (status === "loading" || loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="h-48 animate-pulse rounded-xl border border-line bg-surface-subtle" />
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
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      {/* Crisp Attio Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
              Skill Cards
            </h1>
            <span className="rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-ink-muted">
              {data.ownedCards.length + data.sharedCards.length} total
            </span>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            {data.activeOrg ? `${data.activeOrg.name} · ` : ""}
            {data.user.name} ({data.user.role})
          </p>
        </div>

        <Link
          href="/cards/new"
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-brand-700"
        >
          <Plus className="h-3.5 w-3.5" />
          New Skill Card
        </Link>
      </div>

      {/* Incomplete Org / Onboarding Prompt */}
      {(!data.user.onboardingCompleted || !data.activeOrg) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5 text-ink">
            <Building2 className="h-4 w-4 text-brand-600" />
            <span>
              <strong className="font-semibold">
                {!data.activeOrg
                  ? "Set up your organisation & teams"
                  : "Finish adding your role & tools"}
              </strong>{" "}
              so you can invite teammates and share cards.
            </span>
          </div>
          <Link
            href="/onboarding"
            className="font-semibold text-brand-700 hover:underline"
          >
            Finish setup →
          </Link>
        </div>
      )}

      {/* Pending Org Invites */}
      {data.pendingOrgInvitations.map((inv) => (
        <div
          key={inv.id}
          className="flex items-center justify-between rounded-xl border border-brand-200 bg-brand-50/80 p-4 text-xs"
        >
          <div>
            <strong>{inv.invitedByName}</strong> invited you to join{" "}
            <strong>{inv.orgName}</strong>.
          </div>
          <Link
            href={`/invite/org/${inv.token}`}
            className="rounded-lg bg-brand-600 px-3.5 py-1.5 font-semibold text-white hover:bg-brand-700"
          >
            Join Org
          </Link>
        </div>
      ))}

      {/* Pending Card Invites */}
      {data.pendingInvitations.length > 0 && (
        <div className="space-y-2">
          {data.pendingInvitations.map((inv) => (
            <div
              key={inv.id}
              className="attio-surface flex items-center justify-between border-brand-200 p-4"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-brand-200 bg-brand-50 text-brand-700">
                  <MailCheck className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-ink">
                    {inv.cardTitle}
                  </div>
                  <div className="text-xs text-ink-muted">
                    Shared by {inv.invitedByName}
                  </div>
                </div>
              </div>
              <Link
                href={`/invite/${inv.token}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
              >
                Open Card
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* Team Filter Bar */}
      {data.teams.length > 0 &&
        data.ownedCards.length + data.sharedCards.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-ink-muted">
              View:
            </span>
            <button
              type="button"
              onClick={() => setTeamFilter("all")}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                teamFilter === "all"
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-surface text-ink-secondary hover:bg-surface-subtle"
              }`}
            >
              All Teams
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

      {/* My Skill Cards */}
      <section className="attio-surface overflow-hidden">
        <div className="attio-header-strip flex items-center justify-between px-4 py-2.5">
          <span className="text-xs font-semibold text-ink">My Skill Cards</span>
          <span className="font-mono text-[11px] text-ink-muted">
            {filteredOwned.length}
          </span>
        </div>

        {filteredOwned.length === 0 ? (
          <div className="p-8 text-center">
            <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-brand-200 bg-brand-50 text-brand-700">
              <Mic className="h-4 w-4" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-ink">
              Create your Skill Card in 2 minutes
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-ink-secondary">
              Do a quick voice or text interview to package your tool
              connectors, exact bookmarks, and plain-English rules for
              teammates.
            </p>
            <Link
              href="/cards/new"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-brand-700"
            >
              Start Voice / Text Interview
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filteredOwned.map((card) => (
              <div
                key={card.id}
                className="flex flex-wrap items-center justify-between gap-4 p-4 transition hover:bg-surface-subtle/40 sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${getDepartmentBadgeClasses(
                        card.teamName || card.department,
                      )}`}
                    >
                      {card.teamName || card.department}
                    </span>
                    <Link
                      href={`/cards/${card.id}`}
                      className="text-sm font-semibold text-ink hover:text-brand-700"
                    >
                      {card.title}
                    </Link>
                  </div>
                  <p className="mt-1 line-clamp-1 text-xs text-ink-secondary">
                    {card.summary}
                  </p>
                </div>

                <div className="flex items-center gap-4">
                  <div className="hidden items-center gap-3 text-[11px] text-ink-muted sm:flex">
                    <span
                      title="Connectors"
                      className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-1.5 py-0.5"
                    >
                      <Plug className="h-3 w-3 text-brand-600" />
                      {card.toolConnectors.length}
                    </span>
                    <span
                      title="Bookmarks"
                      className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-1.5 py-0.5"
                    >
                      <Bookmark className="h-3 w-3 text-brand-600" />
                      {(card.bookmarks || []).length}
                    </span>
                    <span
                      title="Notes"
                      className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-1.5 py-0.5"
                    >
                      <StickyNote className="h-3 w-3 text-brand-600" />
                      {card.rules.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href={`/cards/${card.id}?tab=sharing`}
                      className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle"
                    >
                      Share
                    </Link>
                    <Link
                      href={`/cards/${card.id}`}
                      className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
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
        <div className="attio-header-strip flex items-center justify-between px-4 py-2.5">
          <span className="text-xs font-semibold text-ink">Shared With Me</span>
          <span className="font-mono text-[11px] text-ink-muted">
            {filteredShared.length}
          </span>
        </div>

        {filteredShared.length === 0 ? (
          <div className="p-6 text-center text-xs text-ink-muted">
            Skill Cards teammates share with you will appear here.
          </div>
        ) : (
          <div className="grid divide-y divide-line md:grid-cols-2 md:divide-x md:divide-y-0">
            {filteredShared.map(({ card }) => (
              <Link
                key={card.id}
                href={`/cards/${card.id}`}
                className="group block p-4 transition hover:bg-surface-subtle/50 sm:p-5"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${getDepartmentBadgeClasses(
                      card.teamName || card.department,
                    )}`}
                  >
                    {card.teamName || card.department}
                  </span>
                  <span className="text-[11px] text-ink-muted">
                    {card.ownerName}
                  </span>
                </div>
                <h3 className="mt-2.5 text-sm font-semibold text-ink group-hover:text-brand-700">
                  {card.title}
                </h3>
                <p className="mt-1 line-clamp-2 text-xs text-ink-secondary">
                  {card.tagline || card.summary}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Requestable Org Cards */}
      {data.discoverableStubs.length > 0 && (
        <section className="attio-surface overflow-hidden">
          <div className="attio-header-strip flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-ink">
            <Lock className="h-3.5 w-3.5 text-ink-muted" />
            Other Cards in {data.activeOrg?.name || "Your Org"}
          </div>
          <div className="divide-y divide-line">
            {data.discoverableStubs.map((stub) => {
              const requested = requestedStubIds.includes(stub.id);
              return (
                <div
                  key={stub.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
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
                    className="shrink-0 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle disabled:border-brand-200 disabled:bg-brand-50 disabled:text-brand-700"
                  >
                    {requested ? (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Requested
                      </span>
                    ) : (
                      "Request Access"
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
