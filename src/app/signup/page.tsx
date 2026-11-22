/**
 * @title Account Sign-Up Page
 * @notice Registers a real account and captures the user's role in the organisation via multiple-choice + "Other".
 */
"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Layers,
  CheckCircle2,
  ArrowRight,
  Loader2,
  LayoutTemplate,
} from "lucide-react";
import { SIGNUP_ROLE_OPTIONS } from "@/lib/catalog/templates-and-tools";
import { PresetRoleCategory } from "@/lib/types";

function SignUpContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") || "";
  const callbackUrl = searchParams.get("callbackUrl") || "";

  const [name, setName] = useState("");
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [selectedRoleOption, setSelectedRoleOption] = useState<
    PresetRoleCategory | "other"
  >("Engineering");
  const [customRole, setCustomRole] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeOption =
    SIGNUP_ROLE_OPTIONS.find((opt) => opt.id === selectedRoleOption) ||
    SIGNUP_ROLE_OPTIONS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (selectedRoleOption === "other" && !customRole.trim()) {
      setErrorMsg("Please enter your role in the 'Other' field.");
      return;
    }

    setSubmitting(true);
    try {
      const regRes = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          department: selectedRoleOption,
          customRole: customRole.trim(),
          jobTitle: jobTitle.trim(),
        }),
      });

      const regData = await regRes.json();
      if (!regRes.ok) {
        setErrorMsg(regData.error || "Could not create your account.");
        setSubmitting(false);
        return;
      }

      const signInRes = await signIn("credentials", {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
      });

      if (signInRes?.error) {
        setErrorMsg("Account created, please sign in on the login page.");
        setSubmitting(false);
        return;
      }

      const nextUrl = callbackUrl
        ? `/onboarding?next=${encodeURIComponent(callbackUrl)}`
        : "/onboarding";
      router.push(nextUrl);
    } catch {
      setErrorMsg("Network error while creating your account.");
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:py-14">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <Link href="/login" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Layers className="h-5 w-5" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900">
            TeamCheatSheet
          </span>
        </Link>

        <div className="flex items-center gap-4 text-xs font-semibold">
          <Link
            href="/demo"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50"
          >
            <LayoutTemplate className="h-3.5 w-3.5 text-indigo-600" />
            View Example Wireframes
          </Link>
          <Link href="/login" className="text-indigo-600 hover:underline">
            Already have an account? Sign in
          </Link>
        </div>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Create your account
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Set up your profile, share your role and tools, and create or join
            your organisation.
          </p>
        </div>

        {errorMsg && (
          <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-7">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Work Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-6">
            <label className="block text-sm font-bold text-slate-900">
              What role do you have in this organisation?
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              Pick the option that best matches your function, or choose{" "}
              <strong>Other</strong> to enter your own.
            </p>

            <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {SIGNUP_ROLE_OPTIONS.map((option) => {
                const selected = selectedRoleOption === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setSelectedRoleOption(option.id)}
                    className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                      selected
                        ? "border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {option.label}
                      </span>
                      {selected && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600" />
                      )}
                    </div>
                    <span className="mt-1 text-xs leading-snug text-slate-500">
                      {option.shortHint}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedRoleOption === "other" && (
              <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4">
                <label className="block text-xs font-bold text-slate-900">
                  Specify your role or function
                </label>
                <input
                  type="text"
                  required
                  value={customRole}
                  onChange={(e) => setCustomRole(e.target.value)}
                  placeholder="e.g. Security & Risk, Data Science, Customer Success"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            <div className="mt-4 max-w-md">
              <label className="block text-xs font-semibold text-slate-700">
                Specific Job Title{" "}
                <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder={activeOption.titlePlaceholder}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-6">
            <p className="text-xs text-slate-500">
              Next: set up your organisation, tools, and initial context.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating Account...
                </>
              ) : (
                <>
                  Continue to Setup
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function SignUpPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-slate-500">
          Loading sign-up...
        </div>
      }
    >
      <SignUpContent />
    </Suspense>
  );
}
