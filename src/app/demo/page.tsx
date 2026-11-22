/**
 * @title Example Walkthrough Page
 * @notice Explains clearly how giving a teammate the right connector access + repo map + expert context lets their AI answer their own questions.
 */
"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  Layers,
  ArrowRight,
  KeyRound,
  Bookmark,
  BrainCircuit,
  Mic,
  Sparkles,
} from "lucide-react";

export default function DemoWireframePage() {
  const { data: session } = useSession();
  const signedIn = Boolean(session?.user?.id && session?.user?.email);

  return (
    <div className="min-h-screen bg-slate-50">
      {!signedIn && (
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
            <Link href="/login" className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <Layers className="h-4 w-4" />
              </div>
              <span className="text-base font-bold text-slate-900">
                TeamCheatSheet
              </span>
            </Link>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Link
                href="/login"
                className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-white hover:bg-indigo-700"
              >
                Sign up
              </Link>
            </div>
          </div>
        </header>
      )}

      <div className="mx-auto max-w-4xl space-y-7 px-4 py-10 sm:px-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <span className="text-xs font-bold tracking-wider text-indigo-600 uppercase">
              Why Skill Cards Exist
            </span>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Give teammates the access, repo map, and context so their AI can
              answer for them
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Most non-technical teammates have no idea they can connect tools
              like <strong>GitHub</strong> to <strong>Claude or ChatGPT</strong>{" "}
              and ask questions directly against your codebase. A Skill Card
              shows them it&apos;s possible, helps them get access, and gives
              their AI your mental model.
            </p>
          </div>
          <Link
            href={signedIn ? "/cards/new" : "/signup"}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
          >
            {signedIn ? "Create My Skill Card" : "Get Started"}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* 1. The Slack Message */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-800">
              1. The Problem: Jeanne has Claude at work, but doesn&apos;t know
              she can point it at Engineering&apos;s repos
            </div>
            <span className="text-[11px] text-slate-400">
              Real Slack message from Partnerships to Engineering
            </span>
          </div>
          <div className="mt-3 overflow-hidden rounded-xl border border-slate-800 bg-slate-900 p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/inspiration-slack-question.png"
              alt="Jeanne asking on Slack whether all bank smart contracts are one contract or separate contracts and how upgrades are secured"
              className="w-full rounded-lg"
            />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-600">
            Without access or pointers, Jeanne feels like she&apos;s asking a
            &ldquo;dumb question&rdquo; — and an engineer has to stop and write
            one-off explanations every time Partnerships, Legal, or Ops needs to
            know how the system works.
          </p>
        </div>

        {/* 2. Passing the Skill Card */}
        <div className="rounded-2xl border-2 border-indigo-200 bg-white p-6 shadow-2xs">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="text-xs font-bold text-indigo-600">
                2. The Fix: Pass Jeanne Your Engineering Skill Card
              </div>
              <h2 className="mt-0.5 text-lg font-extrabold text-slate-900">
                Not a static FAQ — it unlocks her AI with the right access +
                your expert context
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Captured in 2 minutes by talking or typing with our AI
                interviewer:
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <Mic className="h-3.5 w-3.5" />
              Voice + Text Interview
            </span>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {/* Pillar 1: Access & What's Possible */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <KeyRound className="h-4 w-4 text-indigo-600" />
                1. Right Access &amp; Connector
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                Explains to Jeanne:{" "}
                <em>
                  &ldquo;You can ask Claude or ChatGPT directly about our
                  contracts and systems!&rdquo;
                </em>
              </p>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Walks her through getting read-only <strong>GitHub</strong>{" "}
                access (or requesting it in 1 click) and turning on the GitHub
                Connector in Claude.
              </p>
            </div>

            {/* Pillar 2: Repo Map & Bookmarks */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Bookmark className="h-4 w-4 text-indigo-600" />
                2. Repo Map &amp; Bookmarks
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                Tells her (and her AI) where to look so it doesn&apos;t guess
                blindly across 100 repos:
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                <li>
                  <code className="font-semibold text-indigo-700">
                    org/smart-contracts
                  </code>{" "}
                  → Smart contract architecture, factory &amp; upgrade rules
                </li>
                <li>
                  <code className="font-semibold text-indigo-700">
                    org/settlement-api
                  </code>{" "}
                  → Backend services &amp; bank webhooks
                </li>
              </ul>
            </div>

            {/* Pillar 3: Expert Context + Educated Reasoning */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <BrainCircuit className="h-4 w-4 text-indigo-600" />
                3. Expert Context for the LLM
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                Shares the engineer&apos;s mental model — how proxies, multisig
                timelocks, and bank isolation fit together, and which legacy
                folders to ignore.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                With live repo access <strong>plus</strong> this context, her
                LLM can inspect the code or make a smart, educated deduction on{" "}
                <em>any</em> new question.
              </p>
            </div>
          </div>
        </div>

        {/* 3. What Happens Next */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="flex-1">
              <div className="text-sm font-bold text-slate-900">
                3. Now Jeanne is unblocked on today&apos;s question — and the
                next 20 questions
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Once Jeanne connects GitHub in Claude and attaches the
                Engineering Skill Card, her AI reads{" "}
                <code>org/smart-contracts</code> using the engineer&apos;s notes
                to explain per-bank vaults and upgrade security in plain English
                — and when a question isn&apos;t spelled out verbatim, it makes
                an informed, transparent inference from the live repos and
                expert context she was given.
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <span className="text-xs text-slate-500">
              Works the same way for Legal Drive folders, BD HubSpot pipelines,
              Finance policies, and Product specs.
            </span>
            <Link
              href={signedIn ? "/cards/new" : "/signup"}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              {signedIn ? "Build My Skill Card" : "Sign Up & Create Your Card"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
