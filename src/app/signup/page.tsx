/**
 * @title Account Sign-Up Page
 * @notice Crisp Attio-style sign-up and role selection screen.
 */
"use client";

import { Suspense, useReducer, useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, ArrowRight, Loader2 } from "lucide-react";
import { SIGNUP_ROLE_OPTIONS } from "@/lib/catalog/templates-and-tools";
import { PresetRoleCategory } from "@/lib/types";
import { BrandLogo } from "@/components/ui/brand-logo";
import { submitReducer } from "@/lib/state/machines";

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
  const [submit, dispatchSubmit] = useReducer(submitReducer, {
    status: "idle",
  });
  const submitting = submit.status === "submitting";
  const errorMsg = submit.status === "error" ? submit.message : null;

  const activeOption =
    SIGNUP_ROLE_OPTIONS.find((opt) => opt.id === selectedRoleOption) ||
    SIGNUP_ROLE_OPTIONS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submit.status === "submitting") return;

    if (selectedRoleOption === "other" && !customRole.trim()) {
      dispatchSubmit({
        type: "fail",
        message: "Enter your role in the 'Other' field.",
      });
      return;
    }

    dispatchSubmit({ type: "submit" });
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
        dispatchSubmit({
          type: "fail",
          message: regData.error || "Could not create account.",
        });
        return;
      }

      const signInRes = await signIn("credentials", {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
      });

      if (signInRes?.error) {
        dispatchSubmit({
          type: "fail",
          message: "Account created. Please sign in.",
        });
        return;
      }

      dispatchSubmit({ type: "succeed" });
      const nextUrl = callbackUrl
        ? `/onboarding?next=${encodeURIComponent(callbackUrl)}`
        : "/onboarding";
      router.push(nextUrl);
    } catch {
      dispatchSubmit({
        type: "fail",
        message: "Network error while creating account.",
      });
    }
  };

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-12 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/login" className="flex items-center">
            <BrandLogo size="sm" />
          </Link>

          <div className="flex items-center gap-3 text-xs">
            <Link
              href="/demo"
              className="font-medium text-ink-secondary hover:text-ink"
            >
              How it works
            </Link>
            <Link
              href="/login"
              className="rounded-md border border-line bg-surface px-2.5 py-1 font-medium text-ink hover:bg-surface-subtle"
            >
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="attio-surface overflow-hidden">
          <div className="attio-header-strip flex items-center justify-between px-6 py-2.5">
            <span className="text-xs font-semibold text-ink">
              Create account
            </span>
            <span className="font-mono text-[11px] text-ink-muted">1 / 2</span>
          </div>

          <div className="p-6 sm:p-8">
            <h1 className="text-xl font-semibold tracking-tight text-ink">
              Your profile and role
            </h1>
            <p className="mt-1 text-xs text-ink-secondary">
              Used to pre-fill your workspace tools and starter card fields.
            </p>

            {errorMsg && (
              <div className="mt-4 rounded-md border border-clay-200 bg-clay-50 px-3.5 py-2 text-xs font-medium text-clay-700">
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
                    className="mt-1 w-full rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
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
                    placeholder="name@company.com"
                    className="mt-1 w-full rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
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
                    placeholder="Min. 6 characters"
                    className="mt-1 w-full rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="border-t border-line pt-5">
                <label className="block text-xs font-semibold text-ink">
                  Function
                </label>

                <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {SIGNUP_ROLE_OPTIONS.map((option) => {
                    const selected = selectedRoleOption === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setSelectedRoleOption(option.id)}
                        className={`flex flex-col items-start rounded-lg border p-3 text-left transition ${
                          selected
                            ? "border-brand-600 bg-brand-50/60"
                            : "border-line bg-surface hover:bg-surface-subtle/60"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink">
                            {option.label}
                          </span>
                          {selected && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                          )}
                        </div>
                        <span className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                          {option.shortHint}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedRoleOption === "other" && (
                  <div className="mt-3 max-w-md">
                    <label className="block text-xs font-medium text-ink">
                      Role or function
                    </label>
                    <input
                      type="text"
                      required
                      value={customRole}
                      onChange={(e) => setCustomRole(e.target.value)}
                      placeholder="Security, Data, Customer Success"
                      className="mt-1 w-full rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm focus:border-brand-600 focus:outline-none"
                    />
                  </div>
                )}

                <div className="mt-4 max-w-md">
                  <label className="block text-xs font-medium text-ink">
                    Job title{" "}
                    <span className="font-normal text-ink-muted">
                      (optional)
                    </span>
                  </label>
                  <input
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder={activeOption.titlePlaceholder}
                    className="mt-1 w-full rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm focus:border-brand-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
                <span className="text-xs text-ink-muted">
                  Next: organisation and tools
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-4 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    <>
                      Continue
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
        <div className="p-10 text-center text-xs text-ink-muted">
          Loading...
        </div>
      }
    >
      <SignUpContent />
    </Suspense>
  );
}
