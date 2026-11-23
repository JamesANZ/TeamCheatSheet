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
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";

const TEAM_ROWS = [
  {
    team: "Engineering",
    dot: "bg-brand-500",
    connector: "GitHub",
    bookmarks: "org/core-platform, docs/architecture.md",
    answers:
      "Tenant isolation, service architecture, API behavior, deploy security",
  },
  {
    team: "Marketing",
    dot: "bg-rose-500",
    connector: "Notion · Drive",
    bookmarks: "Brand & Messaging Hub, Launch Playbooks",
    answers:
      "Current positioning, approved customer claims, latest launch assets",
  },
  {
    team: "Business Development",
    dot: "bg-clay-500",
    connector: "HubSpot · Slack",
    bookmarks: "Enterprise Partner Pipeline, #partner-launches",
    answers: "Deal stages, pricing guardrails, partner onboarding status",
  },
  {
    team: "Product & Design",
    dot: "bg-emerald-500",
    connector: "Linear · Notion",
    bookmarks: "Product Roadmap, Active Specs",
    answers: "Release scope, roadmap priorities, what is live vs. planned",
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
                Skill Cards for Enterprise Claude, ChatGPT &amp; Copilot
              </div>

              <h1 className="mt-4 text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-[40px] sm:leading-[1.12]">
                Connect coworkers&apos; AI to where your team&apos;s knowledge
                actually lives.
              </h1>

              <p className="mt-3.5 max-w-xl text-[15px] leading-relaxed text-ink-secondary">
                Most cross-team Slack questions can already be answered
                accurately by your coworkers&apos; own Enterprise Claude,
                ChatGPT, or Copilot. They only ask you because they lack the
                right tool connector and don&apos;t know where the live repos,
                docs, pipelines, and context live—across Engineering, Marketing,
                BD, Legal, and Finance.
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
                  Problem · Engineering example
                </div>
                <h2 className="mt-2 text-lg font-semibold text-ink">
                  Her Enterprise AI could have answered this from the codebase.
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-secondary">
                  Jeanne (Partnerships) asks Engineering whether customer
                  deployments share one system or get isolated instances, how
                  the architecture works, and how production upgrades are
                  secured. Every part of that answer already lives in GitHub and
                  could have been derived accurately by her own Enterprise
                  Claude or ChatGPT.
                </p>

                <div className="mt-5 overflow-hidden rounded-lg border border-[#25282E] bg-[#1A1D21] p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/inspiration-slack-question.png"
                    alt="Slack message from Jeanne Bardin asking whether all bank smart contracts use one shared contract or separate contracts, how it works, and how upgrades are secured"
                    className="w-full rounded"
                  />
                </div>
              </div>

              <div className="mt-5 overflow-hidden rounded-lg border border-line bg-surface">
                <div className="flex items-center gap-1.5 border-b border-line bg-surface-subtle px-3.5 py-2 text-xs font-semibold text-ink">
                  <AlertCircle className="h-3.5 w-3.5 text-clay-600" />
                  Why Jeanne still had to ask on Slack
                </div>
                <div className="divide-y divide-line text-xs">
                  <div className="px-3.5 py-2.5">
                    <div className="font-medium text-ink">
                      1. No GitHub connector enabled
                    </div>
                    <p className="mt-0.5 leading-relaxed text-ink-secondary">
                      Her Claude or ChatGPT wasn&apos;t connected to GitHub with
                      read access, so her AI couldn&apos;t inspect the codebase
                      directly.
                    </p>
                  </div>
                  <div className="px-3.5 py-2.5">
                    <div className="font-medium text-ink">
                      2. Didn&apos;t know where the context &amp; knowledge
                      lived
                    </div>
                    <p className="mt-0.5 leading-relaxed text-ink-secondary">
                      Even with GitHub connected, she wouldn&apos;t know which
                      repositories hold the live production services or which
                      legacy code to skip.
                    </p>
                  </div>
                  <div className="bg-surface-subtle/60 px-3.5 py-2 text-[11px] leading-relaxed text-ink-secondary">
                    If Jeanne had the GitHub connector and knew which repos
                    mattered, she wouldn&apos;t need to ask at all—her AI would
                    derive the answer straight from the source.
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Solution (Attio Record Inspector) */}
            <div className="flex flex-col justify-between p-6 sm:p-8">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                  Solution · Engineering Skill Card
                </div>
                <h2 className="mt-2 text-lg font-semibold text-ink">
                  Give her AI the GitHub connector and where to look.
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-secondary">
                  Instead of typing another one-off Slack reply, send one Skill
                  Card. It gets teammates connected to GitHub, points their
                  Enterprise Claude or ChatGPT to the active production repos
                  and architecture context, and lets their AI derive the answer
                  from the source.
                </p>

                {/* Crisp Attio Object Record Table */}
                <div className="mt-5 overflow-hidden rounded-lg border border-line bg-surface">
                  <div className="flex items-center justify-between border-b border-line bg-surface-subtle px-3.5 py-2">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-xs bg-brand-600" />
                      <span className="text-xs font-semibold text-ink">
                        Platform Architecture &amp; Security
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
                          1-click read request + AI setup
                        </span>
                      </span>
                    </div>

                    <div className="grid grid-cols-12 items-center px-3.5 py-2">
                      <span className="col-span-4 flex items-center gap-1.5 text-ink-muted">
                        <Bookmark className="h-3 w-3" />
                        Where to look
                      </span>
                      <span className="col-span-8 flex flex-wrap gap-1">
                        <code className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink">
                          org/core-platform
                        </code>
                        <code className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink">
                          docs/architecture.md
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
                        Context
                      </span>
                      <span className="col-span-8 leading-snug text-ink-secondary">
                        Tenant isolation lives in{" "}
                        <code className="font-mono text-[11px] text-ink">
                          services/tenancy/
                        </code>
                        ; production deploy approvals and rollout gates live in{" "}
                        <code className="font-mono text-[11px] text-ink">
                          infra/releases/
                        </code>
                        .
                      </span>
                    </div>

                    <div className="grid grid-cols-12 items-center px-3.5 py-2">
                      <span className="col-span-4 flex items-center gap-1.5 text-ink-muted">
                        <Share2 className="h-3 w-3" />
                        Sync
                      </span>
                      <span className="col-span-8 text-[11px] text-ink-secondary">
                        Enterprise Claude · ChatGPT · Copilot · MCP
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-5 overflow-hidden rounded-lg border border-brand-200 bg-brand-50/40">
                <div className="flex items-center justify-between border-b border-brand-200/70 bg-brand-50/80 px-3.5 py-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Sparkles className="h-3.5 w-3.5 text-brand-600" />
                    Derived by Jeanne&apos;s Enterprise Claude
                  </span>
                  <span className="font-mono text-[10px] text-brand-700">
                    from org/core-platform
                  </span>
                </div>
                <div className="px-3.5 py-2.5 text-xs leading-relaxed text-ink-secondary">
                  &ldquo;Each enterprise customer gets its own isolated
                  environment provisioned via{" "}
                  <code className="font-mono text-[11px] text-ink">
                    TenantProvisioner.ts
                  </code>
                  . Production upgrades require 2-of-3 code-owner approvals, CI
                  verification, and staged rollout gates in{" "}
                  <code className="font-mono text-[11px] text-ink">
                    release-policy.yaml
                  </code>
                  .&rdquo;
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
                Shows teammates how to connect GitHub, Notion, HubSpot, Drive,
                or SharePoint in Enterprise Claude or ChatGPT, or request read
                access in one click.
              </p>
            </div>

            <div className="p-6">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Bookmark className="h-3.5 w-3.5 text-brand-600" />
                2. Bookmarks
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">
                Points their AI to the exact repos, brand hubs, CRM pipelines,
                and folders where live knowledge lives, while marking outdated
                files to ignore.
              </p>
            </div>

            <div className="p-6">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <FileText className="h-3.5 w-3.5 text-brand-600" />
                3. Context
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">
                Adds brief orientation, domain terms, and non-obvious guardrails
                from the owner so coworkers&apos; AI reads the source accurately
                across any function.
              </p>
            </div>
          </section>

          {/* 4. Attio Data Table: Examples Across Teams */}
          <section className="border-b border-line">
            <div className="border-b border-line px-6 py-5 sm:px-8">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                Across the company
              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-ink">
                  Built for every team—Marketing, BD, Legal, Finance, and
                  Engineering alike.
                </h2>
                <span className="text-[11px] text-ink-muted">
                  Same 3-field format across tools
                </span>
              </div>
              <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-secondary">
                Engineering is just one example. Marketing shares live
                positioning and approved claims from Notion and Drive; Business
                Development shares partner pipelines and pricing guardrails from
                HubSpot; Legal and Finance share approved templates and spend
                rules.
              </p>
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
