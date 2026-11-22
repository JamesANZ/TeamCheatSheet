/**
 * @title Account Sign-Up Page
 * @notice Registers a real account and captures the user's role in the organisation with Attio-style structured selection.
 */
"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, ArrowRight, Loader2, Compass } from "lucide-react";
import { SIGNUP_ROLE_OPTIONS } from "@/lib/catalog/templates-and-tools";
import { PresetRoleCategory } from "@/lib/types";
import { BrandLogo } from "@/components/ui/brand-logo";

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
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/login" className="flex items-center">
            <BrandLogo size="sm" />
          </Link>

          <div className="flex items-center gap-3 text-xs">
            <Link
              href="/demo"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
            >
              <Compass className="h-3.5 w-3.5 text-brand-600" />
              How It Works
            </Link>
            <Link
              href="/login"
              className="font-semibold text-brand-700 hover:underline"
            >
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="attio-surface overflow-hidden">
          <div className="attio-header-strip flex flex-wrap items-center justify-between gap-2 px-6 py-3">
            <span className="text-xs font-semibold text-ink">
              New Workspace Account
            </span>
            <span className="text-[11px] text-ink-muted">
              Step 1 of 2 · Account &amp; Role
            </span>
          </div>

          <div className="p-6 sm:p-8">
            <div className="max-w-2xl">
              <h1 className="text-2xl font-bold tracking-tight text-ink">
                Create your account
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Set up your profile, pick your team function, and create or join
                your company workspace.
              </p>
            </div>

            {errorMsg && (
              <div className="mt-5 rounded-lg border border-clay-200 bg-clay-50 px-4 py-2.5 text-xs font-medium text-clay-700">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-6">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-ink">
                    Full name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink">
                    Work email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="border-t border-line pt-6">
                <label className="block text-sm font-semibold text-ink">
                  What role do you have in this organisation?
                </label>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Pick the option that best matches your function, or choose{" "}
                  <strong className="font-medium text-ink">Other</strong> to
                  enter your own.
                </p>

                <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {SIGNUP_ROLE_OPTIONS.map((option) => {
                    const selected = selectedRoleOption === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setSelectedRoleOption(option.id)}
                        className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                          selected
                            ? "border-brand-600 bg-brand-50/70 ring-1 ring-brand-600"
                            : "border-line bg-surface hover:border-line-strong hover:bg-surface-subtle/60"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink">
                            {option.label}
                          </span>
                          {selected && (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-600" />
                          )}
                        </div>
                        <span className="mt-1 text-[11px] leading-snug text-ink-muted">
                          {option.shortHint}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedRoleOption === "other" && (
                  <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50/50 p-4">
                    <label className="block text-xs font-semibold text-ink">
                      Specify your role or function
                    </label>
                    <input
                      type="text"
                      required
                      value={customRole}
                      onChange={(e) => setCustomRole(e.target.value)}
                      placeholder="e.g. Security & Risk, Data Science, Customer Success"
                      className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
                    />
                  </div>
                )}

                <div className="mt-4 max-w-md">
                  <label className="block text-xs font-medium text-ink">
                    Specific job title{" "}
                    <span className="font-normal text-ink-muted">
                      (Optional)
                    </span>
                  </label>
                  <input
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder={activeOption.titlePlaceholder}
                    className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
                <p className="text-xs text-ink-muted">
                  Next: connect your organisation, tools, and starter context.
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-brand-700 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Creating Account...
                    </>
                  ) : (
                    <>
                      Continue to Setup
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SignUpPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-ink-muted">
          Loading sign-up...
        </div>
      }
    >
      <SignUpContent />
    </Suspense>
  );
}
