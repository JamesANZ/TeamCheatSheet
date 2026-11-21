"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  PlusCircle,
  MessageSquareText,
  MailCheck,
  Shield,
  Wrench,
  Sparkles,
  ArrowRight,
  Lock,
  Bell,
  CheckCircle2,
} from "lucide-react";
import {
  AccessRequestItem,
  CapabilityCard,
  CardInvitation,
  Department,
} from "@/lib/types";

const DEPT_COLORS: Record<Department, string> = {
  Engineering: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Legal: "bg-amber-50 text-amber-800 border-amber-200",
  "Business Development": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Accounting & Finance": "bg-sky-50 text-sky-700 border-sky-200",
  Marketing: "bg-pink-50 text-pink-700 border-pink-200",
  Executive: "bg-purple-50 text-purple-700 border-purple-200",
  Operations: "bg-teal-50 text-teal-700 border-teal-200",
  Custom: "bg-slate-100 text-slate-700 border-slate-200",
};

interface OverviewResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    department: Department;
    githubConnected: boolean;
    githubUsername: string | null;
    personalMcpToken: string;
  };
  ownedCards: CapabilityCard[];
  sharedCards: Array<{ card: CapabilityCard; invitation: CardInvitation }>;
  pendingInvitations: CardInvitation[];
  discoverableStubs: Array<{
    id: string;
    title: string;
    department: Department;
    tagline: string;
    ownerName: string;
    ownerEmail: string;
  }>;
  pendingSuggestionCount: number;
  openAccessRequests: AccessRequestItem[];
}

export default function HomePage() {
  const { status } = useSession();
  const router = useRouter();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [requestedStubIds, setRequestedStubIds] = useState<string[]>([]);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (status === "authenticated") {
      fetch("/api/cards")
        .then((r) => r.json())
        .then((d) => {
          setData(d);
          setLoading(false);
        })
        .catch(() => setLoading(false));
    }
  }, [status, router]);

  const handleRequestCardInvite = async (cardId: string) => {
    await fetch("/api/access-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cardId,
        requestType: "card_invite",
      }),
    });
    setRequestedStubIds((prev) => [...prev, cardId]);
  };

  if (status === "loading" || loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-64 rounded-lg bg-slate-200" />
          <div className="h-32 rounded-2xl bg-slate-200" />
          <div className="grid gap-4 md:grid-cols-2">
            <div className="h-48 rounded-2xl bg-slate-200" />
            <div className="h-48 rounded-2xl bg-slate-200" />
          </div>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const totalActiveCards = data.ownedCards.length + data.sharedCards.length;

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      {/* Top Hero Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600">
            <Shield className="h-4 w-4" />
            Private Workspace • Signed in as {data.user.name} ({data.user.role})
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Your AI Capability Cards
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Package what your team knows and which tool connectors to turn on—or
            use cards shared by colleagues across Engineering, Legal, Business
            Development, Marketing, and Finance inside{" "}
            <strong>Claude Enterprise, ChatGPT, Microsoft Copilot</strong>, or
            right here.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {totalActiveCards > 0 && (
            <Link
              href="/ask"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              <MessageSquareText className="h-4 w-4 text-indigo-600" />
              Ask Across {totalActiveCards} Active{" "}
              {totalActiveCards === 1 ? "Card" : "Cards"}
            </Link>
          )}
          <Link
            href="/cards/new"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <PlusCircle className="h-4 w-4" />
            Create a Capability Card
          </Link>
        </div>
      </div>

      {/* Pending Private Invitations */}
      {data.pendingInvitations.length > 0 && (
        <section className="rounded-3xl border-2 border-indigo-300 bg-indigo-50/70 p-6">
          <div className="flex items-center gap-2 text-sm font-bold text-indigo-950">
            <MailCheck className="h-5 w-5 text-indigo-600" />
            You have {data.pendingInvitations.length} private card{" "}
            {data.pendingInvitations.length === 1
              ? "invitation"
              : "invitations"}{" "}
            waiting
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {data.pendingInvitations.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm"
              >
                <div>
                  <span
                    className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      DEPT_COLORS[inv.cardDepartment] || DEPT_COLORS.Custom
                    }`}
                  >
                    {inv.cardDepartment}
                  </span>
                  <h3 className="mt-1.5 font-bold text-slate-900">
                    {inv.cardTitle}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Invited privately by {inv.invitedByName}
                  </p>
                </div>
                <Link
                  href={`/invite/${inv.token}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Start Guided Setup
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Owner Review Alerts (Suggestions & Access Requests) */}
      {(data.pendingSuggestionCount > 0 ||
        data.openAccessRequests.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900">
          <div className="flex items-center gap-2.5">
            <Bell className="h-4 w-4 text-amber-600" />
            <span>
              <strong>Maintainer Inbox:</strong>{" "}
              {data.pendingSuggestionCount > 0 &&
                `${data.pendingSuggestionCount} AI-suggested card improvement${data.pendingSuggestionCount > 1 ? "s" : ""} ready for your review. `}
              {data.openAccessRequests.length > 0 &&
                `${data.openAccessRequests.length} coworker access request${data.openAccessRequests.length > 1 ? "s" : ""}.`}
            </span>
          </div>
          {data.ownedCards[0] && (
            <Link
              href={`/cards/${data.ownedCards[0].id}?tab=updates`}
              className="text-xs font-bold text-amber-900 underline hover:text-amber-700"
            >
              Review on your card →
            </Link>
          )}
        </div>
      )}

      {/* Cards Shared With Me */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Cards Shared With Me ({data.sharedCards.length})
            </h2>
            <p className="text-xs text-slate-500">
              Private departmental expertise you are authorized to activate and
              query.
            </p>
          </div>
          {data.sharedCards.length > 1 && (
            <Link
              href="/ask"
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Combine multiple cards in Q&A →
            </Link>
          )}
        </div>

        {data.sharedCards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            No shared cards accepted yet. Check pending invitations above or
            create your own card to invite colleagues.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {data.sharedCards.map(({ card, invitation }) => (
              <div
                key={card.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        DEPT_COLORS[card.department] || DEPT_COLORS.Custom
                      }`}
                    >
                      {card.department}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      v{card.version} • by {card.ownerName}
                    </span>
                  </div>

                  <Link href={`/cards/${card.id}`} className="group block mt-3">
                    <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-600">
                      {card.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {card.tagline || card.summary}
                    </p>
                  </Link>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {card.toolConnectors.map((conn) => (
                      <span
                        key={conn.id}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        <Wrench className="h-3 w-3 text-slate-400" />
                        {conn.name}
                      </span>
                    ))}
                  </div>

                  {card.exampleQuestions[0] && (
                    <Link
                      href={`/ask?cardId=${card.id}&q=${encodeURIComponent(card.exampleQuestions[0].question)}`}
                      className="mt-4 block rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50/50"
                    >
                      <span className="font-semibold text-indigo-600">
                        Try asking:{" "}
                      </span>
                      “{card.exampleQuestions[0].question}”
                    </Link>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3">
                  <Link
                    href={`/invite/${invitation.token}`}
                    className="text-xs font-medium text-slate-600 hover:text-indigo-600"
                  >
                    Setup Checklist (
                    {invitation.selectedPlatform.replace("_", " ")})
                  </Link>
                  <Link
                    href={`/cards/${card.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    Open Card
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Cards I Maintain */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Cards I Maintain ({data.ownedCards.length})
            </h2>
            <p className="text-xs text-slate-500">
              Expertise you packaged—manage private invitations, tool
              connectors, and updates.
            </p>
          </div>
          <Link
            href="/cards/new"
            className="text-xs font-semibold text-indigo-600 hover:underline"
          >
            + Create another card
          </Link>
        </div>

        {data.ownedCards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-indigo-500" />
            <h3 className="mt-2 text-sm font-bold text-slate-900">
              Turn what you know into your first Capability Card
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Our plain-English AI interviewer helps you capture common coworker
              questions, unwritten rules, and which tool connectors colleagues
              should turn on—in about 3 minutes.
            </p>
            <Link
              href="/cards/new"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Start AI Interview
            </Link>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {data.ownedCards.map((card) => (
              <div
                key={card.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      DEPT_COLORS[card.department] || DEPT_COLORS.Custom
                    }`}
                  >
                    {card.department} • Owner
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    Version {card.version} • {card.concepts.length} Neo4j
                    concepts
                  </span>
                </div>

                <Link href={`/cards/${card.id}`} className="group block mt-3">
                  <h3 className="text-lg font-bold text-slate-900 group-hover:text-indigo-600">
                    {card.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {card.summary}
                  </p>
                </Link>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                  <Link
                    href={`/cards/${card.id}`}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    View Card
                  </Link>
                  <Link
                    href={`/cards/${card.id}?tab=sharing`}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Invite Coworkers
                  </Link>
                  <Link
                    href={`/cards/${card.id}?tab=updates`}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Suggestions & History
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Safe Discoverable Card Stubs (Titles & Maintainers Only) */}
      {data.discoverableStubs.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-slate-500" />
            <h2 className="text-base font-bold text-slate-900">
              Other Departmental Cards You Can Request Access To
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Card contents remain strictly private until the maintainer invites
            you—only safe card titles and owners are shown here.
          </p>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {data.discoverableStubs.map((stub) => {
              const requested = requestedStubIds.includes(stub.id);
              return (
                <div
                  key={stub.id}
                  className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
                >
                  <div>
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        DEPT_COLORS[stub.department] || DEPT_COLORS.Custom
                      }`}
                    >
                      {stub.department}
                    </span>
                    <div className="mt-1 text-sm font-bold text-slate-900">
                      {stub.title}
                    </div>
                    <div className="text-xs text-slate-500">
                      Maintained by {stub.ownerName} • {stub.tagline}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={requested}
                    onClick={() => handleRequestCardInvite(stub.id)}
                    className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      requested
                        ? "bg-emerald-100 text-emerald-800"
                        : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                    }`}
                  >
                    {requested ? (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Requested
                      </span>
                    ) : (
                      "Request Invite"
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
