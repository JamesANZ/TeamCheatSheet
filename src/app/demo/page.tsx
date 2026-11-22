/**
 * @title Product Walkthrough Page
 * @notice Direct, plain-English overview built on an Attio-style 1px architectural grid.
 */
"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  ArrowRight,
  Plug,
  Bookmark,
  FileText,
  Users,
  GitBranch,
  User,
  Ban,
  Share2,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";

const TEAM_ROWS = [
  {
    team: "Engineering",
    dot: "bg-brand-500",
    connector: "GitHub",
    bookmarks: "org/smart-contracts, org/api",
    answers: "Contract isolation, upgrade security, webhook behavior",
  },
  {
    team: "Legal",
    dot: "bg-amber-500",
    connector: "Google Drive",
    bookmarks: "Legal / Standard Templates",
    answers: "Standard NDA and MSA terms, clauses needing Counsel review",
  },
  {
    team: "Finance",
    dot: "bg-sky-500",
    connector: "SharePoint",
    bookmarks: "Finance / Spend Policy",
    answers: "Spend approval limits, vendor intake, monthly close cutoffs",
  },
  {
    team: "Sales & BD",
    dot: "bg-clay-500",
    connector: "HubSpot",
    bookmarks: "Enterprise Partner Pipeline",
    answers: "Deal stage, pricing guardrails, partner launch status",
  },
];

export default function DemoWireframePage() {
  const { data: session } = useSession();
  const signedIn = Boolean(session?.user?.id && session?.user?.email);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {!signedIn && (
        <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-sm">
          <div className="mx-auto flex h-12 max-w-5xl items-center justify-between px-4 sm:px-6">
            <Link href="/login" className="flex items-center">
              <BrandLogo size="sm" />
            </Link>
            <div className="flex items-center gap-2 text-xs">
              <Link
                href="/login"
                className="rounded-md px-2.5 py-1.5 font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="inline-flex items-center gap-1 rounded-md bg-ink px-3 py-1.5 font-medium text-white hover:opacity-90"
              >
                Start free
              </Link>
            </div>
          </div>
        </header>
      )}

      {/* Continuous 1px Attio Architectural Grid */}
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="border-x border-line bg-surface">
          {/* 1. Hero */}
          <section className="border-b border-line px-6 py-12 sm:px-10 sm:py-16">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded border border-line bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                Skill Cards for Claude, ChatGPT &amp; Copilot
              </div>

              <h1 className="mt-4 text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-[40px] sm:leading-[1.12]">
                Let coworkers&apos; AI check your team&apos;s real sources.
              </h1>

              <p className="mt-3.5 max-w-xl text-[15px] leading-relaxed text-ink-secondary">
                People ask on Slack when their AI isn&apos;t connected to your
                tools and doesn&apos;t know where to look. Share a Skill Card
                with the right connector, exact links, and key rules.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <Link
                  href={signedIn ? "/cards/new" : "/signup"}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-3.5 text-[13px] font-medium text-white transition hover:opacity-90"
                >
                  {signedIn ? "New Skill Card" : "Create a Skill Card"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                {!signedIn && (
                  <Link
                    href="/login"
                    className="inline-flex h-9 items-center rounded-md border border-line bg-surface px-3.5 text-[13px] font-medium text-ink transition hover:bg-surface-subtle"
                  >
                    Sign in
                  </Link>
                )}
              </div>
            </div>
          </section>

          {/* 2. Side-by-Side Problem vs. Solution */}
          <section className="grid divide-y divide-line border-b border-line lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            {/* Left: Problem */}
            <div className="flex flex-col justify-between p-6 sm:p-8">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-clay-500" />
                  Problem
                </div>
                <h2 className="mt-2 text-lg font-semibold text-ink">
                  Coworkers have AI, but not your access or repo map.
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-secondary">
                  Partnerships needs to know how bank smart contracts work.
                  Without GitHub connected in Claude or a list of live repos,
                  they have to interrupt Engineering on Slack.
                </p>
              </div>

              <div className="mt-6 overflow-hidden rounded-lg border border-[#25282E] bg-[#1A1D21] p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/inspiration-slack-question.png"
                  alt="Slack message from Partnerships asking Engineering whether bank smart contracts are shared or isolated and how upgrades are secured"
                  className="w-full rounded"
                />
              </div>
            </div>

            {/* Right: Solution (Attio Record Inspector) */}
            <div className="flex flex-col justify-between p-6 sm:p-8">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                  Solution
                </div>
                <h2 className="mt-2 text-lg font-semibold text-ink">
                  Send one Skill Card instead of another Slack reply.
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-secondary">
                  Record a two-minute voice or text note. Jeanne gets a card
                  that connects her Claude to the right repo, skips retired
                  folders, and answers follow-ups automatically.
                </p>
              </div>

              {/* Crisp Attio Object Record Table */}
              <div className="mt-6 overflow-hidden rounded-lg border border-line bg-surface">
                <div className="flex items-center justify-between border-b border-line bg-surface-subtle px-3.5 py-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-xs bg-brand-600" />
                    <span className="text-xs font-semibold text-ink">
                      Bank Smart Contracts
                    </span>
                  </div>
                  <span className="rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">
                    Engineering
                  </span>
                </div>

                <div className="divide-y divide-line text-xs">
                  <div className="grid grid-cols-12 items-center px-3.5 py-2">
                    <span className="col-span-4 flex items-center gap-1.5 text-ink-muted">
                      <User className="h-3 w-3" />
                      Owner
                    </span>
                    <span className="col-span-8 font-medium text-ink">
                      Staff Engineer
                    </span>
                  </div>

                  <div className="grid grid-cols-12 items-center px-3.5 py-2">
                    <span className="col-span-4 flex items-center gap-1.5 text-ink-muted">
                      <Plug className="h-3 w-3" />
                      Connector
                    </span>
                    <span className="col-span-8 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink">
                        <GitBranch className="h-3 w-3 text-brand-600" />
                        GitHub
                      </span>
                      <span className="text-[11px] text-brand-700">
                        1-click read request
                      </span>
                    </span>
                  </div>

                  <div className="grid grid-cols-12 items-center px-3.5 py-2">
                    <span className="col-span-4 flex items-center gap-1.5 text-ink-muted">
                      <Bookmark className="h-3 w-3" />
                      Check
                    </span>
                    <span className="col-span-8 flex flex-wrap gap-1">
                      <code className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink">
                        org/smart-contracts
                      </code>
                      <code className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink">
                        org/api
                      </code>
                    </span>
                  </div>

                  <div className="grid grid-cols-12 items-center px-3.5 py-2">
                    <span className="col-span-4 flex items-center gap-1.5 text-ink-muted">
                      <Ban className="h-3 w-3" />
                      Ignore
                    </span>
                    <span className="col-span-8">
                      <code className="font-mono text-[11px] text-ink-muted line-through">
                        org/legacy-v1
                      </code>
                    </span>
                  </div>

                  <div className="grid grid-cols-12 items-start px-3.5 py-2">
                    <span className="col-span-4 flex items-center gap-1.5 pt-0.5 text-ink-muted">
                      <FileText className="h-3 w-3" />
                      Rules
                    </span>
                    <span className="col-span-8 leading-snug text-ink-secondary">
                      One isolated contract per bank. Upgrades require 3-of-5
                      signers and a 48h timelock.
                    </span>
                  </div>

                  <div className="grid grid-cols-12 items-center px-3.5 py-2">
                    <span className="col-span-4 flex items-center gap-1.5 text-ink-muted">
                      <Share2 className="h-3 w-3" />
                      Sync
                    </span>
                    <span className="col-span-8 text-[11px] text-ink-secondary">
                      Claude · ChatGPT · Copilot · MCP
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 3. Three Fields on Every Card */}
          <section className="grid divide-y divide-line border-b border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="p-6">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Plug className="h-3.5 w-3.5 text-brand-600" />
                1. Connectors
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">
                Shows teammates how to enable GitHub, Drive, HubSpot, or Notion
                in their AI, or request read access in one click.
              </p>
            </div>

            <div className="p-6">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Bookmark className="h-3.5 w-3.5 text-brand-600" />
                2. Bookmarks
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">
                Lists the exact repos, folders, and pipelines that hold live
                data so AI doesn&apos;t guess across outdated files.
              </p>
            </div>

            <div className="p-6">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <FileText className="h-3.5 w-3.5 text-brand-600" />
                3. Rules
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">
                Plain-English facts, architecture notes, and approval limits
                captured straight from the person who owns the work.
              </p>
            </div>
          </section>

          {/* 4. Attio Data Table: Examples Across Teams */}
          <section className="border-b border-line">
            <div className="flex items-center justify-between border-b border-line px-6 py-3">
              <span className="text-xs font-semibold text-ink">
                Examples by team
              </span>
              <span className="text-[11px] text-ink-muted">
                Same 3-field format across tools
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-subtle text-[11px] font-medium text-ink-muted">
                    <th className="border-r border-line px-6 py-2 font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-3 w-3" />
                        Team
                      </span>
                    </th>
                    <th className="border-r border-line px-4 py-2 font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <Plug className="h-3 w-3" />
                        Connector
                      </span>
                    </th>
                    <th className="border-r border-line px-4 py-2 font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <Bookmark className="h-3 w-3" />
                        Bookmarks
                      </span>
                    </th>
                    <th className="px-4 py-2 font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="h-3 w-3" />
                        Questions answered
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {TEAM_ROWS.map((row) => (
                    <tr
                      key={row.team}
                      className="transition hover:bg-surface-subtle/50"
                    >
                      <td className="border-r border-line px-6 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2 font-medium text-ink">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${row.dot}`}
                          />
                          {row.team}
                        </span>
                      </td>
                      <td className="border-r border-line px-4 py-2.5 whitespace-nowrap">
                        <span className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink">
                          {row.connector}
                        </span>
                      </td>
                      <td className="border-r border-line px-4 py-2.5 font-mono text-[11px] text-ink-secondary whitespace-nowrap">
                        {row.bookmarks}
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary">
                        {row.answers}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 5. Footer CTA */}
          <section className="flex flex-wrap items-center justify-between gap-4 bg-surface-subtle/40 px-6 py-5 sm:px-10">
            <span className="text-[13px] text-ink-secondary">
              Create your first Skill Card in two minutes by voice or text.
            </span>
            <Link
              href={signedIn ? "/cards/new" : "/signup"}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-medium text-white transition hover:opacity-90"
            >
              {signedIn ? "New Skill Card" : "Get started"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
