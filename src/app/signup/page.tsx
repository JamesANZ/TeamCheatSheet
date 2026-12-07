/**
 * @title Account Sign-Up Page
 * @notice Crisp Attio-style sign-up with 1-click Google & GitHub registration or Email + Password.
 */
"use client";

import { Suspense, useEffect, useReducer, useState } from "react";
import Link from "next/link";
import { getProviders, signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, ArrowRight, Loader2 } from "lucide-react";
import { SIGNUP_ROLE_OPTIONS } from "@/lib/catalog/templates-and-tools";
import { PresetRoleCategory } from "@/lib/types";
import { BrandLogo } from "@/components/ui/brand-logo";
import { submitReducer } from "@/lib/state/machines";

function GoogleLogoIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v2.98h3.86c2.26-2.09 3.56-5.17 3.56-8.8Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-2.98c-1.08.72-2.45 1.16-4.07 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.31c-.24-.72-.38-1.49-.38-2.31s.14-1.59.38-2.31V6.6H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.4l3.99-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.6l3.99 3.09c.95-2.85 3.6-4.94 6.72-4.94Z"
      />
    </svg>
  );
}

function GitHubLogoIcon() {
  return (
    <svg
      className="h-4 w-4 shrink-0 fill-current"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11.02 11.02 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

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
  const [whatYouDo, setWhatYouDo] = useState("");
  const [submit, dispatchSubmit] = useReducer(submitReducer, {
    status: "idle",
  });
  const submitting = submit.status === "submitting";
  const errorMsg = submit.status === "error" ? submit.message : null;

  const [oauthLoading, setOauthLoading] = useState<"google" | "github" | null>(
    null,
  );
  const [configuredProviders, setConfiguredProviders] = useState<{
    google: boolean;
    github: boolean;
    loaded: boolean;
  }>({ google: false, github: false, loaded: false });

  useEffect(() => {
    getProviders()
      .then((res) => {
        setConfiguredProviders({
          google: Boolean(res?.google),
          github: Boolean(res?.github),
          loaded: true,
        });
      })
      .catch(() => {
        setConfiguredProviders((prev) => ({ ...prev, loaded: true }));
      });
  }, []);

  const activeOption =
    SIGNUP_ROLE_OPTIONS.find((opt) => opt.id === selectedRoleOption) ||
    SIGNUP_ROLE_OPTIONS[0];

  const handleOAuthSignUp = async (provider: "google" | "github") => {
    if (configuredProviders.loaded && !configuredProviders[provider]) {
      dispatchSubmit({
        type: "fail",
        message:
          provider === "google"
            ? "Google sign-up requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your environment."
            : "GitHub sign-up requires GITHUB_ID and GITHUB_SECRET in your environment.",
      });
      return;
    }

    dispatchSubmit({ type: "succeed" });

    const resolvedDept =
      selectedRoleOption === "other"
        ? customRole.trim() || "Operations"
        : selectedRoleOption;

    try {
      const payload = encodeURIComponent(
        JSON.stringify({
          department: resolvedDept,
          jobTitle: jobTitle.trim(),
          whatYouDo: whatYouDo.trim(),
        }),
      );
      document.cookie = `tcs_signup_pref=${payload}; path=/; max-age=600; SameSite=Lax`;
    } catch {
      // Ignore cookie write failure
    }

    setOauthLoading(provider);
    const dest = callbackUrl || "/";
    const postLoginTarget = `/api/auth/post-login?next=${encodeURIComponent(dest)}`;
    await signIn(provider, { callbackUrl: postLoginTarget });
  };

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
          whatYouDo: whatYouDo.trim(),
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
        ? `/onboarding/guided?next=${encodeURIComponent(callbackUrl)}`
        : "/onboarding/guided";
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
      <header className="border-b border-black/[0.04] bg-canvas/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/login" className="flex items-center">
            <BrandLogo size="sm" />
          </Link>

          <div className="flex items-center gap-3 text-[13px]">
            <Link
              href="/demo"
              className="font-medium text-ink-secondary transition hover:text-ink"
            >
              How it works
            </Link>
            <Link href="/login" className="btn-secondary h-8 px-3.5 text-xs">
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="float-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-black/[0.04] px-6 py-4 sm:px-8">
            <span className="text-sm font-semibold text-ink">
              Create account
            </span>
            <span className="font-mono text-[11px] text-ink-muted">1 / 2</span>
          </div>

          <div className="p-6 sm:p-8">
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink">
              Create your TeamCheatSheet account
            </h1>
            <p className="mt-1.5 text-sm text-ink-secondary">
              Your function and what you work on decide which tools we ask you
              to connect next.
            </p>

            {errorMsg && (
              <div className="mt-4 rounded-xl bg-clay-50 px-3.5 py-2.5 text-[13px] font-medium text-clay-700 ring-1 ring-clay-100">
                {errorMsg}
              </div>
            )}

            <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={Boolean(oauthLoading) || submitting}
                onClick={() => handleOAuthSignUp("google")}
                className="btn-secondary h-10"
              >
                {oauthLoading === "google" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <GoogleLogoIcon />
                )}
                Sign up with Google
              </button>

              <button
                type="button"
                disabled={Boolean(oauthLoading) || submitting}
                onClick={() => handleOAuthSignUp("github")}
                className="btn-secondary h-10"
              >
                {oauthLoading === "github" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <GitHubLogoIcon />
                )}
                Sign up with GitHub
                <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[10px] text-ink-muted">
                  Auto-links repos
                </span>
              </button>
            </div>

            <div className="relative my-6 flex items-center">
              <div className="flex-grow border-t border-black/[0.05]" />
              <span className="mx-3 shrink-0 text-[11px] font-medium text-ink-muted">
                or sign up with work email
              </span>
              <div className="flex-grow border-t border-black/[0.05]" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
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
                    className="input mt-1.5"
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
                    className="input mt-1.5"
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
                    className="input mt-1.5"
                  />
                </div>
              </div>

              <div className="border-t border-black/[0.05] pt-6">
                <label className="block text-xs font-semibold text-ink">
                  Function{" "}
                  <span className="font-normal text-ink-muted">
                    (also saved if you click Google or GitHub above)
                  </span>
                </label>

                <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {SIGNUP_ROLE_OPTIONS.map((option) => {
                    const selected = selectedRoleOption === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setSelectedRoleOption(option.id)}
                        className={`flex flex-col items-start rounded-xl p-3.5 text-left transition ${
                          selected
                            ? "bg-brand-50/60 ring-2 ring-brand-600"
                            : "bg-surface ring-1 ring-black/[0.08] hover:bg-surface-subtle/60"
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
                      className="input mt-1.5"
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
                    className="input mt-1.5"
                  />
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-medium text-ink">
                    What do you work on?{" "}
                    <span className="font-normal text-ink-muted">
                      This chooses the connectors we ask for
                    </span>
                  </label>
                  <textarea
                    rows={3}
                    value={whatYouDo}
                    onChange={(e) => setWhatYouDo(e.target.value)}
                    placeholder={
                      selectedRoleOption === "Engineering"
                        ? "e.g. I own the bank smart contracts and the deploy repos other teams ask about."
                        : selectedRoleOption === "Business Development"
                          ? "e.g. Partner playbooks live in Notion and deal status is in HubSpot."
                          : "e.g. Where the source of truth lives and what teammates ask you."
                    }
                    className="input mt-1.5"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-black/[0.05] pt-6">
                <span className="text-xs text-ink-muted">
                  Next: connect the sources this role needs
                </span>
                <button
                  type="submit"
                  disabled={submitting || Boolean(oauthLoading)}
                  className="btn-primary"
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
