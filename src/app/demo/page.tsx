/**
 * @title Product Walkthrough Page
 * @notice Minimal, premium walkthrough: one story told with generous whitespace,
 *         soft floating surfaces, and gentle load-in motion.
 */
"use client";

import Link from "next/link";
import { useState } from "react";
import { useSession } from "next-auth/react";
import {
  ArrowRight,
  Plug,
  Bookmark,
  FileText,
  GitBranch,
  User,
  Ban,
  Share2,
  Sparkles,
  Rocket,
  AlertTriangle,
  Scale,
  UserPlus,
  Target,
  Landmark,
  BadgeDollarSign,
  Handshake,
  Megaphone,
  Receipt,
  ScrollText,
  Map,
  LifeBuoy,
  Shield,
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
    dot: "bg-rose-400",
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
    dot: "bg-emerald-400",
    connector: "Linear · Notion",
    bookmarks: "Product Roadmap, Active Specs",
    answers: "Release scope, roadmap priorities, what is live vs. planned",
  },
  {
    team: "Legal",
    dot: "bg-amber-400",
    connector: "Google Drive",
    bookmarks: "Legal / Standard Templates",
    answers: "Standard NDA and MSA terms, clauses needing Counsel review",
  },
  {
    team: "Finance",
    dot: "bg-sky-400",
    connector: "SharePoint",
    bookmarks: "Finance / Spend Policy",
    answers: "Spend approval limits, vendor intake, monthly close cutoffs",
  },
  {
    team: "People",
    dot: "bg-violet-400",
    connector: "Notion · Drive",
    bookmarks: "Conduct Guide, New-hire Access",
    answers: "Conduct escalations, week-one access, which handbook is current",
  },
  {
    team: "Leadership",
    dot: "bg-stone-400",
    connector: "Notion · Drive",
    bookmarks: "Q2 Initiative Tracker, Board / Sent",
    answers: "Committed initiatives, owners, which board draft was sent",
  },
];

const USE_GROUPS = [
  "All",
  "Engineering",
  "People",
  "Leadership",
  "Go-to-market",
  "Finance & Legal",
  "Product",
] as const;

type UseGroup = (typeof USE_GROUPS)[number];

const USE_CASES: Array<{
  group: Exclude<UseGroup, "All">;
  title: string;
  icon: typeof Rocket;
  dot: string;
  gap: string;
  knowhow: string;
  ask: string;
}> = [
  {
    group: "Engineering",
    title: "Deployment instructions",
    icon: Rocket,
    dot: "bg-brand-500",
    gap: "The production path is a GitHub workflow and a release channel. With GitHub unhooked, and no note about which workflow is current, the agent describes a generic pipeline or tells the person to ping the release engineer.",
    knowhow: "The release engineer pins the live repo and production workflow, marks the old Jenkins doc as ignore, and writes the rule the README never states: production needs two code-owner approvals and a staged rollout.",
    ask: "How do I deploy the billing service, and who has to approve it?",
  },
  {
    group: "Engineering",
    title: "Incident runbooks",
    icon: AlertTriangle,
    dot: "bg-brand-500",
    gap: "The on-call doc, the status dashboard, and last quarter’s postmortems sit in different tools. Unhooked, the agent guesses severity and names the wrong person to page.",
    knowhow: "The on-call lead bookmarks the current runbook, ignores the archived one, and writes the severity scale the team actually uses, including which alerts are noise.",
    ask: "Checkout is erroring. What do I check first, and when do I page payments?",
  },
  {
    group: "Engineering",
    title: "Security review",
    icon: Shield,
    dot: "bg-brand-500",
    gap: "The vendor questionnaire and the control list live in a private repo the agent cannot open. It either waves a tool through or invents controls the company does not run.",
    knowhow: "Security names the review checklist and the evidence folder, and writes that a vendor touching production data does not go live until those controls are checked.",
    ask: "Does this vendor meet our bar to touch customer data?",
  },
  {
    group: "People",
    title: "Employee conduct guides",
    icon: Scale,
    dot: "bg-violet-400",
    gap: "The handbook PDF in Drive is a year old. Current norms live in a People page and in the People lead’s head. An unhooked agent quotes the stale PDF or gives generic HR advice.",
    knowhow: "The People lead bookmarks the current conduct guide, ignores the archived handbook, and writes how this company handles a sharp Slack message: manager first, People when it repeats, and what never belongs in a public channel.",
    ask: "A teammate posted something sharp in #general. What should I do?",
  },
  {
    group: "People",
    title: "New-hire access",
    icon: UserPlus,
    dot: "bg-violet-400",
    gap: "Day-one access is a private checklist plus a set of tool admins. With those unhooked, the agent lists a generic laptop setup that does not match this company.",
    knowhow: "Ops records which systems a new engineer gets in week one, who approves GitHub admin, and which welcome doc is already out of date.",
    ask: "What access does a new backend engineer get, and who approves it?",
  },
  {
    group: "Leadership",
    title: "Business plan initiatives",
    icon: Target,
    dot: "bg-stone-400",
    gap: "The annual plan is a deck in Drive and a tracker in Notion. Neither is hooked up, so the agent recites last year’s goals or invents this quarter’s priorities.",
    knowhow: "The operator pins this quarter’s initiative tracker, ignores the brainstorm doc, and writes what committed means here: an owner, a metric, and a date leadership already agreed.",
    ask: "Is partner expansion still committed this quarter, and who owns the number?",
  },
  {
    group: "Leadership",
    title: "Board and investor updates",
    icon: Landmark,
    dot: "bg-stone-400",
    gap: "The board folder holds six drafts. Without a bookmark for the deck that was actually sent, the agent briefs from the wrong version.",
    knowhow: "The chief of staff marks the sent deck and the metrics sheet, and writes that forward-looking numbers come from Finance, not the footnotes on an old slide.",
    ask: "What did we tell the board about retention, and which sheet is the source?",
  },
  {
    group: "Go-to-market",
    title: "Pricing and deal guardrails",
    icon: BadgeDollarSign,
    dot: "bg-clay-500",
    gap: "The discount matrix is a spreadsheet the agent cannot open. Reps ask a manager the same floor question every week.",
    knowhow: "The sales lead connects the sheet, bookmarks the current matrix, and writes what a rep can offer, what needs a director, and what Legal never allows in an email.",
    ask: "Can I offer 20% off a two-year enterprise deal, or does that need approval?",
  },
  {
    group: "Go-to-market",
    title: "Partner onboarding",
    icon: Handshake,
    dot: "bg-clay-500",
    gap: "HubSpot stages, the onboarding page, and the security questionnaire are separate. Unhooked, the agent describes a partnership process it learned from the internet.",
    knowhow: "BD names the live pipeline and the security packet, and writes the moment Legal has to see the agreement before anyone sends a countersign link.",
    ask: "Where is the Acme partnership, and what is blocking go-live?",
  },
  {
    group: "Go-to-market",
    title: "Approved customer claims",
    icon: Megaphone,
    dot: "bg-rose-400",
    gap: "The agent drafts from old blog posts because the claims doc and the legal review folder are not in its tools. A sentence killed last month comes back.",
    knowhow: "Marketing bookmarks current positioning, ignores last year’s site copy, and lists the claims that are approved and the ones that are not.",
    ask: "Can we say we cut onboarding time in half in this customer email?",
  },
  {
    group: "Finance & Legal",
    title: "Spend and vendor intake",
    icon: Receipt,
    dot: "bg-sky-400",
    gap: "The spend policy is a PDF, and the intake form sits in a tool the agent was never given. Managers guess the approval limit.",
    knowhow: "Finance pins the current policy, ignores the pre-merger version, and writes the limits, the close-week freeze, and which vendors are already approved.",
    ask: "I need a $12k analytics tool. Who signs, and can I buy it this week?",
  },
  {
    group: "Finance & Legal",
    title: "Standard contracts",
    icon: ScrollText,
    dot: "bg-amber-400",
    gap: "Ten MSA drafts sit in Drive. Unhooked, the agent redlines from a generic template and misses the clause this company always changes.",
    knowhow: "Counsel bookmarks the standard templates, ignores legacy paper, and writes which clauses Sales may explain and which ones stop for Counsel.",
    ask: "Can we accept the customer’s limitation of liability, or does that need Legal?",
  },
  {
    group: "Product",
    title: "Release scope",
    icon: Map,
    dot: "bg-emerald-400",
    gap: "Linear and the spec are not connected, so the agent describes the roadmap from a quarter-old page.",
    knowhow: "The PM pins the active spec and the current cycle, and writes what was cut, what is customer-facing, and what is still only a proposal.",
    ask: "Is audit export in this release, or did we cut it?",
  },
  {
    group: "Product",
    title: "Known customer issues",
    icon: LifeBuoy,
    dot: "bg-emerald-400",
    gap: "Macros, the status page, and engineering’s bug list live apart. The agent apologizes with a fix that already shipped, or one that does not exist.",
    knowhow: "Support bookmarks the macro library and the known-issues board, and writes which symptoms are a known bug, what to tell the customer, and when to pull in Engineering.",
    ask: "A customer can’t export CSV. Is this known, and what do we tell them?",
  },
];

const FLOAT_CARD =
  "rounded-2xl bg-surface ring-1 ring-black/[0.05] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_16px_40px_-16px_rgba(16,24,40,0.12)]";

export default function DemoPage() {
  const { data: session } = useSession();
  const signedIn = Boolean(session?.user?.id && session?.user?.email);
  const [useGroup, setUseGroup] = useState<UseGroup>("All");
  const visibleUses =
    useGroup === "All"
      ? USE_CASES
      : USE_CASES.filter((item) => item.group === useGroup);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {!signedIn && (
        <header className="sticky top-0 z-40 border-b border-black/[0.04] bg-canvas/80 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-5 sm:px-8">
            <Link href="/login" className="flex items-center">
              <BrandLogo size="sm" />
            </Link>
            <div className="flex items-center gap-1 text-[13px]">
              <Link
                href="/login"
                className="rounded-full px-3.5 py-1.5 font-medium text-ink-secondary transition hover:text-ink"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-ink px-4 py-1.5 font-medium text-white transition hover:bg-ink/85"
              >
                Start free
              </Link>
            </div>
          </div>
        </header>
      )}

      {/* 1. Hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[480px] bg-[radial-gradient(60%_100%_at_50%_0%,rgba(20,136,126,0.07),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-3xl px-5 pt-24 pb-20 text-center sm:pt-32 sm:pb-28">
          <div
            className="demo-rise inline-flex items-center gap-2 rounded-full bg-brand-50 px-3.5 py-1 text-xs font-medium text-brand-700 ring-1 ring-brand-100"
            style={{ animationDelay: "0ms" }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Skill Cards for Enterprise Claude, ChatGPT &amp; Copilot
          </div>

          <h1
            className="demo-rise mt-6 text-4xl font-semibold tracking-[-0.04em] text-ink sm:text-6xl sm:leading-[1.06]"
            style={{ animationDelay: "80ms" }}
          >
            Stop answering the{" "}
            <span className="text-brand-600">same question twice.</span>
          </h1>

          <p
            className="demo-rise mx-auto mt-6 max-w-xl text-base leading-relaxed text-ink-secondary sm:text-lg"
            style={{ animationDelay: "160ms" }}
          >
            A Skill Card captures how someone who knows the work would look
            it up, then hooks a coworker&apos;s AI to those exact tools. They
            ask their AI, not you.
          </p>

          <div
            className="demo-rise mt-9 flex items-center justify-center gap-3"
            style={{ animationDelay: "240ms" }}
          >
            <Link
              href={signedIn ? "/cards/new" : "/signup"}
              className="group inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 text-sm font-medium text-white shadow-[0_8px_20px_-8px_rgba(17,20,24,0.4)] transition hover:-translate-y-0.5 hover:bg-ink/90"
            >
              {signedIn ? "New Skill Card" : "Create a Skill Card"}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            {!signedIn && (
              <Link
                href="/login"
                className="inline-flex h-11 items-center rounded-full px-6 text-sm font-medium text-ink-secondary transition hover:text-ink"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* 1b. Promo video */}
      <section className="mx-auto max-w-4xl px-5 pb-24 sm:px-8">
        <div className="demo-rise" style={{ animationDelay: "320ms" }}>
          <div className="overflow-hidden rounded-3xl shadow-[0_2px_4px_rgba(16,24,40,0.04),0_32px_80px_-32px_rgba(16,24,40,0.18)] ring-1 ring-black/[0.06]">
            <video
              src="/promo-video.mp4"
              autoPlay
              muted
              loop
              playsInline
              controls
              className="block w-full"
            />
          </div>
          <p className="mt-4 text-center text-[13px] text-ink-muted">
            The whole idea in 22 seconds.
          </p>
        </div>
      </section>

      {/* 2. Problem → Solution */}
      <section className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">
        <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
          {/* Problem */}
          <div className="demo-rise" style={{ animationDelay: "120ms" }}>
            <div className="mb-4 flex items-center gap-2 text-xs font-medium tracking-wide text-ink-muted uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-clay-500" />
              The problem
            </div>
            <h2 className="text-2xl font-semibold tracking-[-0.02em] text-ink">
              Her AI already had the answer.
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-secondary">
              A teammate asks Engineering how deployments are isolated and how
              upgrades are secured. Every part of that answer lives in GitHub,
              and her own Claude or ChatGPT could have found it in seconds.
            </p>

            <div className="mt-6 overflow-hidden rounded-2xl bg-[#1A1D21] p-2 shadow-[0_16px_40px_-16px_rgba(16,24,40,0.35)] ring-1 ring-black/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/inspiration-slack-question.png"
                alt="Slack message from a teammate asking whether all bank smart contracts use one shared contract or separate contracts, how it works, and how upgrades are secured"
                className="w-full rounded-xl"
              />
            </div>

            <div className="mt-6 space-y-4">
              {[
                {
                  title: "No GitHub connector",
                  body: "Her AI wasn't connected to the codebase, so it couldn't look.",
                },
                {
                  title: "No map of the knowledge",
                  body: "Even connected, it wouldn't know which repos are live and which to skip.",
                },
              ].map((item, i) => (
                <div key={item.title} className="flex gap-3.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-clay-50 text-[11px] font-semibold text-clay-600 ring-1 ring-clay-100">
                    {i + 1}
                  </span>
                  <div>
                    <div className="text-sm font-medium text-ink">
                      {item.title}
                    </div>
                    <p className="mt-0.5 text-sm leading-relaxed text-ink-secondary">
                      {item.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Solution */}
          <div
            className="demo-rise lg:mt-14"
            style={{ animationDelay: "220ms" }}
          >
            <div className="mb-4 flex items-center gap-2 text-xs font-medium tracking-wide text-ink-muted uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
              The Skill Card
            </div>
            <h2 className="text-2xl font-semibold tracking-[-0.02em] text-ink">
              One card fixes both.
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-secondary">
              Send a Skill Card instead of another Slack reply. It connects her
              AI to GitHub and points it at the repos and docs that matter. Next
              time, she asks her AI, not you.
            </p>

            <div className={`${FLOAT_CARD} mt-6 overflow-hidden`}>
              <div className="flex items-center justify-between border-b border-black/[0.04] px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand-600 text-[10px] font-bold text-white">
                    E
                  </span>
                  <span className="text-sm font-semibold text-ink">
                    Platform Architecture &amp; Security
                  </span>
                </div>
                <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary">
                  Engineering
                </span>
              </div>

              <div className="divide-y divide-black/[0.04] px-5 text-sm">
                <div className="grid grid-cols-12 items-center py-3">
                  <span className="col-span-4 flex items-center gap-1.5 text-[13px] text-ink-muted">
                    <User className="h-3.5 w-3.5" />
                    Owner
                  </span>
                  <span className="col-span-8 font-medium text-ink">
                    Staff Engineer
                  </span>
                </div>

                <div className="grid grid-cols-12 items-center py-3">
                  <span className="col-span-4 flex items-center gap-1.5 text-[13px] text-ink-muted">
                    <Plug className="h-3.5 w-3.5" />
                    Connector
                  </span>
                  <span className="col-span-8 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-ink">
                      <GitBranch className="h-3 w-3 text-brand-600" />
                      GitHub
                    </span>
                    <span className="text-xs text-brand-700">
                      1-click read request + AI setup
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-12 items-center py-3">
                  <span className="col-span-4 flex items-center gap-1.5 text-[13px] text-ink-muted">
                    <Bookmark className="h-3.5 w-3.5" />
                    Where to look
                  </span>
                  <span className="col-span-8 flex flex-wrap gap-1.5">
                    <code className="rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-xs text-ink">
                      org/core-platform
                    </code>
                    <code className="rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-xs text-ink">
                      docs/architecture.md
                    </code>
                  </span>
                </div>

                <div className="grid grid-cols-12 items-center py-3">
                  <span className="col-span-4 flex items-center gap-1.5 text-[13px] text-ink-muted">
                    <Ban className="h-3.5 w-3.5" />
                    Ignore
                  </span>
                  <span className="col-span-8">
                    <code className="font-mono text-xs text-ink-muted line-through">
                      org/legacy-v1
                    </code>
                  </span>
                </div>

                <div className="grid grid-cols-12 items-start py-3">
                  <span className="col-span-4 flex items-center gap-1.5 pt-0.5 text-[13px] text-ink-muted">
                    <FileText className="h-3.5 w-3.5" />
                    Context
                  </span>
                  <span className="col-span-8 text-[13px] leading-relaxed text-ink-secondary">
                    Tenant isolation lives in{" "}
                    <code className="font-mono text-xs text-ink">
                      services/tenancy/
                    </code>
                    ; deploy approvals and rollout gates live in{" "}
                    <code className="font-mono text-xs text-ink">
                      infra/releases/
                    </code>
                    .
                  </span>
                </div>

                <div className="grid grid-cols-12 items-center py-3">
                  <span className="col-span-4 flex items-center gap-1.5 text-[13px] text-ink-muted">
                    <Share2 className="h-3.5 w-3.5" />
                    Sync
                  </span>
                  <span className="col-span-8 text-xs text-ink-secondary">
                    Enterprise Claude · ChatGPT · Copilot · MCP
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-5 rounded-2xl bg-gradient-to-b from-brand-50/80 to-brand-50/30 p-5 ring-1 ring-brand-100/60">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                  <Sparkles className="h-3.5 w-3.5 text-brand-600" />
                  Derived by her Enterprise Claude
                </span>
                <span className="font-mono text-[11px] text-brand-700">
                  from org/core-platform
                </span>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
                &ldquo;Each enterprise customer gets its own isolated
                environment provisioned via{" "}
                <code className="font-mono text-xs text-ink">
                  TenantProvisioner.ts
                </code>
                . Production upgrades require 2-of-3 code-owner approvals, CI
                verification, and staged rollout gates in{" "}
                <code className="font-mono text-xs text-ink">
                  release-policy.yaml
                </code>
                .&rdquo;
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Three fields */}
      <section className="border-y border-black/[0.04] bg-surface">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:grid-cols-3 sm:gap-8 sm:px-8 sm:py-24">
          {[
            {
              icon: Plug,
              title: "Connectors",
              body: "One-click setup for GitHub, Notion, HubSpot, Drive, or SharePoint in Claude, ChatGPT, or Copilot.",
            },
            {
              icon: Bookmark,
              title: "Bookmarks",
              body: "The exact repos, folders, and pipelines worth reading, and the outdated ones to skip.",
            },
            {
              icon: FileText,
              title: "Context",
              body: "Your guardrails and domain terms, so their AI reads the source the way you would.",
            },
          ].map((f) => (
            <div key={f.title} className="text-center sm:text-left">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                <f.icon className="h-4.5 w-4.5" />
              </span>
              <h3 className="mt-4 text-base font-semibold text-ink">
                {f.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                {f.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Use cases */}
      <section id="uses" className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="mx-auto max-w-2xl text-center">
          <div className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-ink-muted uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            What you can use it for
          </div>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
            Human know-how, hooked up to the agent.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-ink-secondary">
            A deploy runbook, a conduct guide, and this quarter&apos;s business
            plan all exist. They sit in GitHub, Notion, Drive, or in the person
            who runs that work. When that place is not connected, the agent
            answers from general training and the teammate goes back to Slack.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {[
            {
              title: "The source is unhooked",
              body: "The agent cannot open the workflow, the handbook, or the initiative tracker, so it fills the gap with a generic answer.",
            },
            {
              title: "Someone still has to point",
              body: "With the tool turned on, a person still has to say which file they trust, which draft to skip, and which rule was never written down.",
            },
            {
              title: "The card holds the experience",
              body: "Someone who has done the job records where to look, what to ignore, and how they would decide. The next question goes to the agent.",
            },
          ].map((point) => (
            <div key={point.title} className={`${FLOAT_CARD} p-5`}>
              <h3 className="text-sm font-semibold text-ink">{point.title}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">
                {point.body}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap justify-center gap-2">
          {USE_GROUPS.map((group) => {
            const count =
              group === "All"
                ? USE_CASES.length
                : USE_CASES.filter((item) => item.group === group).length;
            const active = useGroup === group;
            return (
              <button
                key={group}
                type="button"
                aria-pressed={active}
                onClick={() => setUseGroup(group)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                  active
                    ? "bg-ink text-white"
                    : "bg-surface text-ink-secondary ring-1 ring-black/[0.06] hover:text-ink"
                }`}
              >
                {group}
                <span
                  className={`font-mono text-[11px] ${active ? "text-white/70" : "text-ink-muted"}`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {visibleUses.map((item) => (
            <article
              key={item.title}
              className={`${FLOAT_CARD} flex flex-col p-5 sm:p-6`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-muted">
                  <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} />
                  {item.group}
                </span>
                <item.icon className="h-4 w-4 text-ink-muted" aria-hidden />
              </div>
              <h3 className="mt-3 text-lg font-semibold tracking-[-0.02em] text-ink">
                {item.title}
              </h3>
              <div className="mt-4 space-y-3 text-[13px] leading-relaxed">
                <p>
                  <span className="font-medium text-ink">
                    When it isn&apos;t hooked up.{" "}
                  </span>
                  <span className="text-ink-secondary">{item.gap}</span>
                </p>
                <p>
                  <span className="font-medium text-ink">
                    What the person captures.{" "}
                  </span>
                  <span className="text-ink-secondary">{item.knowhow}</span>
                </p>
              </div>
              <p className="mt-auto pt-5">
                <span className="block rounded-xl bg-brand-50/70 px-3.5 py-3 text-[13px] leading-relaxed ring-1 ring-brand-100/80">
                <span className="font-medium text-brand-800">
                  Their agent can answer
                </span>
                <span className="mt-1 block text-ink-secondary">
                  &ldquo;{item.ask}&rdquo;
                </span>
                </span>
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* 5. Across teams */}
      <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="mx-auto max-w-2xl text-center">
          <div className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-ink-muted uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Across the company
          </div>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
            Built for every team.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-ink-secondary">
            Deployment steps, conduct guides, and quarterly initiatives use
            the same three fields. Marketing shares positioning from Notion. BD
            shares pipelines from HubSpot. People and Leadership share the
            guide and the plan the agent was never pointed at.
          </p>
        </div>

        <div className="mt-12 space-y-3 md:hidden">
          {TEAM_ROWS.map((row) => (
            <div key={row.team} className={`${FLOAT_CARD} p-4`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2.5 text-sm font-medium text-ink">
                  <span className={`h-1.5 w-1.5 rounded-full ${row.dot}`} />
                  {row.team}
                </span>
                <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-ink">
                  {row.connector}
                </span>
              </div>
              <p className="mt-2 font-mono text-xs break-words text-ink-secondary">
                {row.bookmarks}
              </p>
              <p className="mt-1 text-[13px] text-ink-secondary">{row.answers}</p>
            </div>
          ))}
        </div>

        <div className={`${FLOAT_CARD} mt-12 hidden overflow-hidden md:block`}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-black/[0.04] text-xs font-medium text-ink-muted">
                  <th className="px-6 py-3.5 font-medium">Team</th>
                  <th className="px-4 py-3.5 font-medium">Connector</th>
                  <th className="px-4 py-3.5 font-medium">Bookmarks</th>
                  <th className="px-4 py-3.5 font-medium">
                    Questions answered
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04]">
                {TEAM_ROWS.map((row) => (
                  <tr
                    key={row.team}
                    className="transition-colors hover:bg-surface-subtle/60"
                  >
                    <td className="px-6 py-3.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2.5 font-medium text-ink">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${row.dot}`}
                        />
                        {row.team}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-ink">
                        {row.connector}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-ink-secondary whitespace-nowrap">
                      {row.bookmarks}
                    </td>
                    <td className="px-4 py-3.5 text-ink-secondary">
                      {row.answers}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 6. Footer CTA */}
      <section className="relative overflow-hidden border-t border-black/[0.04]">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[360px] bg-[radial-gradient(60%_100%_at_50%_100%,rgba(20,136,126,0.08),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-2xl px-5 py-24 text-center sm:py-32">
          <h2 className="text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
            Two minutes. Voice or text.
          </h2>
          <p className="mt-4 text-[15px] text-ink-secondary">
            Make the card once. Never answer that question again.
          </p>
          <Link
            href={signedIn ? "/cards/new" : "/signup"}
            className="group mt-8 inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 text-sm font-medium text-white shadow-[0_8px_20px_-8px_rgba(17,20,24,0.4)] transition hover:-translate-y-0.5 hover:bg-ink/90"
          >
            {signedIn ? "New Skill Card" : "Get started"}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </section>
    </div>
  );
}
