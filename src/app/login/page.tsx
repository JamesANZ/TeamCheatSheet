"use client";

import { Suspense, useState } from "react";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Layers, Lock, ArrowRight, Sparkles, ShieldCheck } from "lucide-react";
import { Department } from "@/lib/types";

const DEMO_TEAMMATES: Array<{
  name: string;
  email: string;
  role: string;
  department: Department;
  storyHint: string;
}> = [
  {
    name: "Jeanne Bardin",
    email: "jeanne@workbase.io",
    role: "Banking Partnerships & Operations Lead",
    department: "Business Development",
    storyHint:
      "Asked the original smart-contract Slack question — has Engineering, Legal & BD cards ready to use.",
  },
  {
    name: "James Sangalli",
    email: "james@workbase.io",
    role: "Staff Smart Contract & Platform Engineer",
    department: "Engineering",
    storyHint:
      "Maintains the Bank Smart Contracts Card — can review suggestions, invite teammates & scan GitHub.",
  },
  {
    name: "Alex Rivera",
    email: "alex@workbase.io",
    role: "Chief Executive Officer",
    department: "Executive",
    storyHint:
      "Has a new private invitation waiting from Engineering to walk through the Guided Setup Checklist.",
  },
  {
    name: "Sarah Chen",
    email: "sarah@workbase.io",
    role: "General Counsel",
    department: "Legal",
    storyHint:
      "Maintains the Banking Partner Legal Card covering MCSA clauses and reserve segregation rules.",
  },
  {
    name: "Marcus Vance",
    email: "marcus@workbase.io",
    role: "VP Finance & Controller",
    department: "Accounting & Finance",
    storyHint:
      "Maintains the Spend Approvals & Treasury Controls Card ($5k / $25k / $100k approval tiers).",
  },
];

const DEPARTMENTS: Department[] = [
  "Engineering",
  "Legal",
  "Business Development",
  "Accounting & Finance",
  "Marketing",
  "Executive",
  "Operations",
  "Custom",
];

function LoginContent() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/";

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [department, setDepartment] = useState<Department>(
    "Business Development",
  );
  const [loadingEmail, setLoadingEmail] = useState<string | null>(null);

  const handleQuickSignIn = async (person: (typeof DEMO_TEAMMATES)[number]) => {
    setLoadingEmail(person.email);
    await signIn("work-identity", {
      email: person.email,
      name: person.name,
      role: person.role,
      department: person.department,
      callbackUrl,
    });
  };

  const handleCustomSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoadingEmail("custom");
    await signIn("work-identity", {
      email: email.trim(),
      name: name.trim(),
      role: role.trim() || `${department} Team Member`,
      department,
      callbackUrl,
    });
  };

  return (
    <div className="mx-auto grid min-h-screen max-w-6xl items-center gap-10 px-4 py-10 lg:grid-cols-12 lg:px-8">
      {/* Left: Product Story & Real Slack Inspiration */}
      <div className="space-y-6 lg:col-span-7">
        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-700">
          <Sparkles className="h-3.5 w-3.5" />
          Workbase — AI Capability Cards
        </div>

        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          One teammate teaches the AI what they know. Everyone else gets
          reliable answers.
        </h1>

        <p className="text-base leading-relaxed text-slate-600">
          Companies already give employees <strong>Claude Enterprise</strong>,{" "}
          <strong>ChatGPT</strong>, and <strong>Microsoft Copilot</strong>—yet
          coworkers still ping experts on Slack all day because they do not know{" "}
          <em>which tool connectors to turn on</em>,{" "}
          <em>which repos or folders matter</em>, or{" "}
          <em>what unwritten rules apply</em>.
        </p>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 p-4 shadow-lg">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium text-indigo-300">
              The real Slack question that sparked Workbase
            </span>
            <span>Engineering ↔ Partnerships</span>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/inspiration-slack-question.png"
            alt="Jeanne Bardin asking on Slack whether each bank uses one smart contract or separate contracts and how upgrades are secured"
            className="w-full rounded-xl border border-slate-800"
          />
          <p className="mt-3 text-xs leading-relaxed text-slate-300">
            Our work AI could have answered this in 5 seconds—if an engineer had
            packaged the right GitHub repo pointers and plain-English
            architecture context into a shareable{" "}
            <strong>Engineering Capability Card</strong>.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Lock className="h-4 w-4 text-indigo-600" />
              Private & Permission-Safe
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Invite-only by default. Cards never bypass GitHub, Google Drive,
              or SharePoint permissions.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Works Across Every Department
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Built for Legal, Marketing, Business Development, Accounting,
              Leadership, and Engineering alike.
            </p>
          </div>
        </div>
      </div>

      {/* Right: NextAuth Sign-In Card */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8 lg:col-span-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Sign in with Work Identity
            </h2>
            <p className="text-xs text-slate-500">
              Secured by NextAuth + Neo4j Graph Access Control
            </p>
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-2 text-xs font-semibold tracking-wider text-slate-400 uppercase">
            Instant Demo Sign-In (Pick a Teammate)
          </div>
          <div className="space-y-2">
            {DEMO_TEAMMATES.map((person) => (
              <button
                key={person.email}
                type="button"
                disabled={loadingEmail !== null}
                onClick={() => handleQuickSignIn(person)}
                className="group flex w-full items-start justify-between rounded-xl border border-slate-200 p-3 text-left transition hover:border-indigo-400 hover:bg-indigo-50/50 disabled:opacity-60"
              >
                <div className="pr-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {person.name}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 group-hover:bg-white">
                      {person.department}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {person.storyHint}
                  </p>
                </div>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-indigo-600" />
              </button>
            ))}
          </div>
        </div>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs text-slate-400">
            or sign in with any work email
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <form onSubmit={handleCustomSignIn} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Work Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jordan Lee"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Department
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value as Department)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Role / Title (Optional)
            </label>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="e.g. Product Marketing Manager"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loadingEmail !== null}
            className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            {loadingEmail === "custom"
              ? "Signing in..."
              : "Continue with Work Email"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
