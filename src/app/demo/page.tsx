/**
 * @title Product Walkthrough & Demo Page
 * @notice Plain-English, 5-second scannable overview of the problem and solution with Attio-inspired structured UI.
 */
"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  ArrowRight,
  KeyRound,
  Bookmark,
  StickyNote,
  Mic,
  CheckCircle2,
  MessageSquareWarning,
  Sparkles,
  GitBranch,
  Clock,
  Zap,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";

const TEAM_EXAMPLES = [
  {
    team: "Engineering",
    dot: "bg-brand-600",
    pill: "border-brand-200 bg-brand-50 text-brand-700",
    tools: "GitHub + Architecture Notes",
    outcome:
      "Partnerships and Security get plain-English answers on how systems and upgrades work without reading code.",
  },
  {
    team: "Legal",
    dot: "bg-amber-600",
    pill: "border-amber-200 bg-amber-50 text-amber-800",
    tools: "Google Drive + Redline Rules",
    outcome:
      "Sales checks standard NDA/MSA terms and sees which clauses are flexible before escalating to Counsel.",
  },
  {
    team: "Finance",
    dot: "bg-sky-600",
    pill: "border-sky-200 bg-sky-50 text-sky-800",
    tools: "Policy Sheets + Spend Limits",
    outcome:
      "Managers check approval tiers, vendor rules, and monthly close cutoffs without pinging Finance.",
  },
  {
    team: "Sales & BD",
    dot: "bg-clay-500",
    pill: "border-clay-200 bg-clay-50 text-clay-700",
    tools: "HubSpot + Go-Live Checklist",
    outcome:
      "Product and Ops see live partner deal status and launch requirements without chasing account owners.",
  },
];

export default function DemoWireframePage() {
  const { data: session } = useSession();
  const signedIn = Boolean(session?.user?.id && session?.user?.email);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {!signedIn && (
        <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
            <Link href="/login" className="flex items-center">
              <BrandLogo size="sm" badge="Product Tour" />
            </Link>
            <div className="flex items-center gap-2 text-xs">
              <Link
                href="/login"
                className="rounded-lg px-3 py-1.5 font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-1.5 font-semibold text-white shadow-2xs hover:bg-brand-700"
              >
                Get started
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </header>
      )}

      <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 sm:py-12">
        {/* HERO: 5-Second Plain-English Gist */}
        <section className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-3xl space-y-3">
              <span className="inline-flex items-center gap-2 rounded-md border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
                The Gist in 10 Seconds
              </span>

              <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
                Stop answering the same Slack questions. Help coworkers&apos; AI
                check the real source.
              </h1>

              <p className="max-w-2xl text-[15px] leading-relaxed text-ink-secondary">
                Your coworkers already have Claude or ChatGPT at work, but their
                AI isn&apos;t connected to your tools and doesn&apos;t know
                which repo or folder holds the truth. Pass them a{" "}
                <strong className="font-semibold text-ink">Skill Card</strong>{" "}
                once so their AI can look up accurate answers on its own.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <Link
                href={signedIn ? "/cards/new" : "/signup"}
                className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-brand-700"
              >
                {signedIn ? "Create My Skill Card" : "Create Free Skill Card"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* 3-Box Glance Strip (Problem -> Fix -> Result) */}
          <div className="grid overflow-hidden rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgba(20,26,23,0.035)] sm:grid-cols-3 sm:divide-x sm:divide-line">
            <div className="p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-clay-200 bg-clay-50 px-2 py-0.5 text-[11px] font-semibold text-clay-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-clay-500" />
                  1. The Problem
                </span>
                <span className="font-mono text-[11px] text-ink-muted">
                  Today
                </span>
              </div>
              <div className="mt-2.5 text-sm font-semibold text-ink">
                Coworkers&apos; AI is flying blind
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                People in Sales, Legal, or Ops can&apos;t see your repos or
                folders in their AI, so they interrupt your team on Slack for
                basic explanations.
              </p>
            </div>

            <div className="border-t border-line p-4 sm:p-5 sm:border-t-0">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
                  2. The Solution
                </span>
                <span className="font-mono text-[11px] text-ink-muted">
                  2-min setup
                </span>
              </div>
              <div className="mt-2.5 text-sm font-semibold text-ink">
                Send a Skill Card once
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                One clean card shows teammates which tool connector to turn on,
                exact links to check, and short plain-English rules from you.
              </p>
            </div>

            <div className="border-t border-line p-4 sm:p-5 sm:border-t-0">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                  3. The Result
                </span>
                <span className="font-mono text-[11px] text-ink-muted">
                  Self-serve
                </span>
              </div>
              <div className="mt-2.5 text-sm font-semibold text-ink">
                Their AI answers the next 20 questions
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Coworkers ask in plain English, their AI checks the live repo or
                folder using your rules, and nobody waits hours on a DM.
              </p>
            </div>
          </div>
        </section>

        {/* SECTION 1: REAL-WORLD PROBLEM */}
        <section className="attio-surface overflow-hidden">
          <div className="attio-header-strip flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            <div className="flex items-center gap-2">
              <MessageSquareWarning className="h-4 w-4 text-clay-600" />
              <span className="text-xs font-semibold text-ink">
                The Problem in Real Life
              </span>
              <span className="rounded border border-clay-200 bg-clay-50 px-1.5 py-0.5 text-[10px] font-medium text-clay-700">
                Actual Slack message
              </span>
            </div>
            <span className="text-[11px] text-ink-muted">
              Partnerships asking Engineering how bank smart contracts work
            </span>
          </div>

          <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-12 lg:items-center">
            <div className="space-y-3 lg:col-span-7">
              <div className="overflow-hidden rounded-xl border border-[#262928] bg-[#191B1F] p-2.5 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/inspiration-slack-question.png"
                  alt="Jeanne asking on Slack whether all bank smart contracts use one shared contract or separate contracts, how it works, and how upgrades are secured"
                  className="w-full rounded-lg"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <span className="rounded-md border border-line bg-surface-subtle px-2 py-1 text-[11px] text-ink-secondary">
                  Asks: &ldquo;One contract or one per bank?&rdquo;
                </span>
                <span className="rounded-md border border-line bg-surface-subtle px-2 py-1 text-[11px] text-ink-secondary">
                  Asks: &ldquo;Is this a dumb question?&rdquo;
                </span>
                <span className="rounded-md border border-line bg-surface-subtle px-2 py-1 text-[11px] text-ink-secondary">
                  Asks: &ldquo;How are upgrades secured?&rdquo;
                </span>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-5">
              <h2 className="text-lg font-bold text-ink">
                Why Jeanne had to ping an engineer instead of asking her AI:
              </h2>

              <div className="space-y-3">
                <div className="rounded-lg border border-line bg-surface-subtle/60 p-3">
                  <div className="text-xs font-semibold text-ink">
                    1. She didn&apos;t know she could connect GitHub to Claude
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                    Non-engineers rarely know that Claude and ChatGPT have a
                    built-in GitHub connector that can read code and translate
                    it into plain English.
                  </p>
                </div>

                <div className="rounded-lg border border-line bg-surface-subtle/60 p-3">
                  <div className="text-xs font-semibold text-ink">
                    2. She wouldn&apos;t know which of 50 repos to check
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                    Without a map, AI guesses across outdated repos and test
                    folders instead of looking at the real production code.
                  </p>
                </div>

                <div className="rounded-lg border border-line bg-surface-subtle/60 p-3">
                  <div className="text-xs font-semibold text-ink">
                    3. Both sides lose time every week
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                    Jeanne waits on a reply to unblock a partner call, and an
                    engineer stops coding to write another one-off explanation.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: THE SOLUTION (ATTIO-STYLE SKILL CARD RECORD VIEW) */}
        <section className="attio-surface overflow-hidden">
          <div className="attio-header-strip flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-brand-600" />
              <span className="text-xs font-semibold text-ink">
                The Solution: What a Skill Card Gives Her
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-700">
              <Mic className="h-3 w-3" />
              Captured in 2 mins via Voice or Text Interview
            </span>
          </div>

          <div className="p-5 sm:p-6">
            <div className="max-w-2xl">
              <h2 className="text-xl font-bold text-ink">
                Not a static wiki. It hooks up her AI with three simple things:
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Instead of writing a long doc nobody updates, you talk or type
                for two minutes. TeamCheatSheet packages your answers into a
                shareable card you send to Jeanne:
              </p>
            </div>

            {/* Simulated Attio Object Record Card */}
            <div className="mt-5 overflow-hidden rounded-xl border border-line bg-canvas">
              {/* Record Metadata Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
                    Engineering Skill Card
                  </span>
                  <span className="text-xs font-semibold text-ink">
                    Smart Contracts &amp; Bank Architecture
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                  <span>Owner: Staff Engineer</span>
                  <span>•</span>
                  <span className="text-brand-700 font-medium">
                    Synced via MCP / Claude / ChatGPT
                  </span>
                </div>
              </div>

              {/* Three Structured Columns */}
              <div className="grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
                {/* Column 1 */}
                <div className="bg-surface p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <div className="flex h-6 w-6 items-center justify-center rounded-md border border-brand-200 bg-brand-50 text-brand-700">
                      <KeyRound className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                        Part 1
                      </div>
                      <div className="text-xs font-bold text-ink">
                        Tool to Turn On
                      </div>
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
                    Shows Jeanne in plain steps:{" "}
                    <strong className="font-semibold text-ink">
                      &ldquo;Turn on the GitHub connector in Claude so your AI
                      can read our code.&rdquo;
                    </strong>
                  </p>

                  <div className="mt-3 rounded-lg border border-line bg-surface-subtle p-2.5 text-[11px]">
                    <div className="flex items-center justify-between font-medium text-ink">
                      <span className="inline-flex items-center gap-1.5">
                        <GitBranch className="h-3.5 w-3.5 text-brand-600" />
                        GitHub (Read-only)
                      </span>
                      <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">
                        1-click request
                      </span>
                    </div>
                    <p className="mt-1 text-ink-muted">
                      Missing repo access? She clicks once on the card to
                      request read permission.
                    </p>
                  </div>
                </div>

                {/* Column 2 */}
                <div className="bg-surface p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <div className="flex h-6 w-6 items-center justify-center rounded-md border border-brand-200 bg-brand-50 text-brand-700">
                      <Bookmark className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                        Part 2
                      </div>
                      <div className="text-xs font-bold text-ink">
                        Exact Links to Check
                      </div>
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
                    Points her AI straight to the right repositories and tells
                    it which old folders to skip:
                  </p>

                  <div className="mt-3 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between rounded-lg border border-line bg-surface-subtle px-2.5 py-1.5">
                      <code className="font-semibold text-brand-700">
                        org/smart-contracts
                      </code>
                      <span className="text-ink-secondary">Bank vaults</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-line bg-surface-subtle px-2.5 py-1.5">
                      <code className="font-semibold text-brand-700">
                        org/settlement-api
                      </code>
                      <span className="text-ink-secondary">Webhooks</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-line bg-surface-subtle/60 px-2.5 py-1.5 text-ink-muted">
                      <code className="line-through">org/legacy-v1</code>
                      <span>Ignore (retired)</span>
                    </div>
                  </div>
                </div>

                {/* Column 3 */}
                <div className="bg-surface p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <div className="flex h-6 w-6 items-center justify-center rounded-md border border-brand-200 bg-brand-50 text-brand-700">
                      <StickyNote className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                        Part 3
                      </div>
                      <div className="text-xs font-bold text-ink">
                        Short Expert Rules
                      </div>
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
                    Gives her AI the big-picture context that isn&apos;t obvious
                    from raw code files alone:
                  </p>

                  <ul className="mt-3 space-y-1.5 text-[11px] text-ink-secondary">
                    <li className="flex items-start gap-1.5 rounded-lg border border-line bg-surface-subtle px-2.5 py-1.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                      <span>
                        Each bank gets its own isolated contract deployed from
                        one audited blueprint.
                      </span>
                    </li>
                    <li className="flex items-start gap-1.5 rounded-lg border border-line bg-surface-subtle px-2.5 py-1.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                      <span>
                        Upgrades require 3-of-5 signers plus a 48-hour safety
                        timelock.
                      </span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: BEFORE VS AFTER AT A GLANCE */}
        <section className="grid gap-4 md:grid-cols-2">
          <div className="attio-surface overflow-hidden">
            <div className="attio-header-strip flex items-center gap-2 px-4 py-2.5">
              <Clock className="h-3.5 w-3.5 text-clay-600" />
              <span className="text-xs font-semibold text-ink">
                Before Skill Cards
              </span>
            </div>
            <div className="divide-y divide-line px-4 text-xs">
              <div className="flex justify-between gap-4 py-3">
                <span className="text-ink-muted">How questions get asked</span>
                <span className="text-right font-medium text-ink">
                  Slack DM interrupting a busy teammate
                </span>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <span className="text-ink-muted">
                  What coworker&apos;s AI sees
                </span>
                <span className="text-right font-medium text-ink">
                  Nothing internal, so it guesses
                </span>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <span className="text-ink-muted">Time to get an answer</span>
                <span className="text-right font-medium text-clay-700">
                  Hours waiting on a thread
                </span>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <span className="text-ink-muted">
                  Next week&apos;s question
                </span>
                <span className="text-right font-medium text-ink">
                  Starts the Slack ping loop all over again
                </span>
              </div>
            </div>
          </div>

          <div className="attio-surface overflow-hidden border-brand-200">
            <div className="flex items-center gap-2 border-b border-brand-200 bg-brand-50/70 px-4 py-2.5">
              <Zap className="h-3.5 w-3.5 text-brand-600" />
              <span className="text-xs font-semibold text-brand-900">
                With a Skill Card
              </span>
            </div>
            <div className="divide-y divide-line px-4 text-xs">
              <div className="flex justify-between gap-4 py-3">
                <span className="text-ink-muted">How questions get asked</span>
                <span className="text-right font-medium text-ink">
                  Asked directly in Claude, ChatGPT, or here
                </span>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <span className="text-ink-muted">
                  What coworker&apos;s AI sees
                </span>
                <span className="text-right font-medium text-ink">
                  Live repos/folders + your short rules
                </span>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <span className="text-ink-muted">Time to get an answer</span>
                <span className="text-right font-semibold text-brand-700">
                  10 seconds, in plain English
                </span>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <span className="text-ink-muted">
                  Next week&apos;s question
                </span>
                <span className="text-right font-medium text-ink">
                  Answered automatically from live sources
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: WORKS FOR EVERY TEAM (ATTIO TABLE) */}
        <section className="attio-surface overflow-hidden">
          <div className="attio-header-strip flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            <span className="text-xs font-semibold text-ink">
              Works Across Every Team, Not Just Engineering
            </span>
            <span className="text-[11px] text-ink-muted">
              Same 3-part card format for Docs, Drive, CRM, and Repos
            </span>
          </div>

          <div className="divide-y divide-line">
            {TEAM_EXAMPLES.map((row) => (
              <div
                key={row.team}
                className="grid gap-2 px-5 py-3.5 text-xs sm:grid-cols-12 sm:items-center sm:gap-4"
              >
                <div className="sm:col-span-3">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${row.pill}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${row.dot}`} />
                    {row.team}
                  </span>
                </div>
                <div className="font-medium text-ink sm:col-span-3">
                  {row.tools}
                </div>
                <div className="text-ink-secondary sm:col-span-6">
                  {row.outcome}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-subtle/60 px-5 py-4">
            <div className="text-xs text-ink-secondary">
              Takes 2 minutes to build your first Skill Card by voice or text.
            </div>
            <Link
              href={signedIn ? "/cards/new" : "/signup"}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-brand-700"
            >
              {signedIn ? "Build My Skill Card" : "Sign Up & Create Your Card"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
