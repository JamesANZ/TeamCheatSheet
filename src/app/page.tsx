/**
 * @title Workspace Dashboard Page
 * @notice Minimal, clean dashboard for creating and sharing Skill Cards with teammates.
 */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  PlusCircle,
  MailCheck,
  Plug,
  Bookmark,
  Mic,
  ArrowRight,
  Lock,
  CheckCircle2,
  Building2,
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
        <div className="h-48 animate-pulse rounded-2xl bg-slate-200" />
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
    <div className="mx-auto max-w-6xl space-y-7 px-4 py-8 sm:px-6">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Skill Cards
          </h1>
          <p className="text-xs text-slate-500">
            {data.activeOrg ? `${data.activeOrg.name} • ` : ""}
            {data.user.name} ({data.user.role})
          </p>
        </div>

        <Link
          href="/cards/new"
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
        >
          <PlusCircle className="h-4 w-4" />
          New Skill Card
        </Link>
      </div>

      {/* Incomplete Org / Onboarding Prompt */}
      {(!data.user.onboardingCompleted || !data.activeOrg) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/60 px-5 py-3.5 text-xs">
          <div className="flex items-center gap-2.5 text-slate-800">
            <Building2 className="h-4 w-4 text-indigo-600" />
            <span>
              <strong>
                {!data.activeOrg
                  ? "Set up your organisation & teams"
                  : "Finish adding your role & tools"}
              </strong>{" "}
              so you can invite teammates and share cards.
            </span>
          </div>
          <Link
            href="/onboarding"
            className="font-bold text-indigo-700 hover:underline"
          >
            Finish setup →
          </Link>
        </div>
      )}

      {/* Pending Org Invites */}
      {data.pendingOrgInvitations.map((inv) => (
        <div
          key={inv.id}
          className="flex items-center justify-between rounded-2xl border-2 border-indigo-200 bg-indigo-50/70 p-4 text-xs"
        >
          <div>
            <strong>{inv.invitedByName}</strong> invited you to join{" "}
            <strong>{inv.orgName}</strong>.
          </div>
          <Link
            href={`/invite/org/${inv.token}`}
            className="rounded-xl bg-indigo-600 px-3.5 py-2 font-bold text-white"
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
              className="flex items-center justify-between rounded-2xl border-2 border-indigo-200 bg-white p-4 shadow-2xs"
            >
              <div className="flex items-center gap-3">
                <MailCheck className="h-5 w-5 text-indigo-600" />
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {inv.cardTitle}
                  </div>
                  <div className="text-xs text-slate-500">
                    Shared by {inv.invitedByName}
                  </div>
                </div>
              </div>
              <Link
                href={`/invite/${inv.token}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white"
              >
                Open Card
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* Team Filter */}
      {data.teams.length > 0 &&
        data.ownedCards.length + data.sharedCards.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setTeamFilter("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                teamFilter === "all"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-600"
              }`}
            >
              All Teams
            </button>
            {data.teams.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTeamFilter(t.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  teamFilter === t.id
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600"
                }`}
              >
                {t.name}
              </button>
            ))}
          </div>
        )}

      {/* My Skill Cards */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          My Skill Cards ({filteredOwned.length})
        </h2>

        {filteredOwned.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <Mic className="mx-auto h-6 w-6 text-indigo-600" />
            <h3 className="mt-2 text-sm font-bold text-slate-900">
              Create your Skill Card in 2 minutes
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Do a quick voice or text interview to package your connectors,
              bookmarks, and notes for teammates.
            </p>
            <Link
              href="/cards/new"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
            >
              Start Voice / Text Interview
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredOwned.map((card) => (
              <div
                key={card.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getDepartmentBadgeClasses(
                        card.teamName || card.department,
                      )}`}
                    >
                      {card.teamName || card.department}
                    </span>
                    <div className="flex items-center gap-3 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Plug className="h-3 w-3" />
                        {card.toolConnectors.length}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Bookmark className="h-3 w-3" />
                        {(card.bookmarks || []).length}
                      </span>
                    </div>
                  </div>

                  <Link
                    href={`/cards/${card.id}`}
                    className="group mt-2.5 block"
                  >
                    <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-600">
                      {card.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                      {card.summary}
                    </p>
                  </Link>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <Link
                    href={`/cards/${card.id}?tab=sharing`}
                    className="text-xs font-bold text-indigo-600 hover:underline"
                  >
                    Share Card →
                  </Link>
                  <Link
                    href={`/cards/${card.id}`}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    Open
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Shared With Me */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Shared With Me ({filteredShared.length})
        </h2>

        {filteredShared.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
            Skill Cards teammates share with you will appear here.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredShared.map(({ card }) => (
              <Link
                key={card.id}
                href={`/cards/${card.id}`}
                className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:border-indigo-300"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getDepartmentBadgeClasses(
                      card.teamName || card.department,
                    )}`}
                  >
                    {card.teamName || card.department}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {card.ownerName}
                  </span>
                </div>
                <h3 className="mt-2.5 text-sm font-bold text-slate-900 group-hover:text-indigo-600">
                  {card.title}
                </h3>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                  {card.tagline || card.summary}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Requestable Org Cards */}
      {data.discoverableStubs.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Lock className="h-3.5 w-3.5 text-slate-400" />
            Other Cards in {data.activeOrg?.name || "Your Org"}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {data.discoverableStubs.map((stub) => {
              const requested = requestedStubIds.includes(stub.id);
              return (
                <div
                  key={stub.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {stub.title}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {stub.ownerName} • {stub.department}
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
                    className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:border-emerald-200 disabled:bg-emerald-50 disabled:text-emerald-700"
                  >
                    {requested ? (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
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
