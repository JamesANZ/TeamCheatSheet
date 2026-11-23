/**
 * @title Sign-In Page
 * @notice Minimal Attio-style sign-in screen with Google, GitHub, and Email + Password options.
 */
"use client";

import { Suspense, useEffect, useReducer, useState } from "react";
import Link from "next/link";
import { getProviders, signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-logo";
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

const OAUTH_ERROR_LABELS: Record<string, string> = {
  OAuthSignin: "Could not start OAuth sign-in. Check your provider settings.",
  OAuthCallback: "Sign-in was canceled or failed during callback.",
  OAuthAccountNotLinked:
    "An account already exists with this email. Sign in with your connected provider.",
  AccessDenied: "Access denied by provider.",
  CredentialsSignin: "Invalid email or password.",
};

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/";
  const initialEmail = searchParams.get("email") || "";
  const urlError = searchParams.get("error");

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [submit, dispatchSubmit] = useReducer(
    submitReducer,
    urlError
      ? {
          status: "error",
          message:
            OAUTH_ERROR_LABELS[urlError] || "Sign-in failed. Please try again.",
        }
      : { status: "idle" },
  );
  const loading = submit.status === "submitting";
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

  const handleOAuthSignIn = async (provider: "google" | "github") => {
    if (configuredProviders.loaded && !configuredProviders[provider]) {
      dispatchSubmit({
        type: "fail",
        message:
          provider === "google"
            ? "Google sign-in requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your environment."
            : "GitHub sign-in requires GITHUB_ID and GITHUB_SECRET in your environment.",
      });
      return;
    }

    dispatchSubmit({ type: "succeed" });
    setOauthLoading(provider);
    const postLoginTarget = `/api/auth/post-login?next=${encodeURIComponent(callbackUrl)}`;
    await signIn(provider, { callbackUrl: postLoginTarget });
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    if (submit.status === "submitting") return;
    dispatchSubmit({ type: "submit" });

    const res = await signIn("credentials", {
      email: email.trim().toLowerCase(),
      password,
      redirect: false,
    });

    if (res?.error) {
      dispatchSubmit({
        type: "fail",
        message: "Invalid email or password.",
      });
      return;
    }

    dispatchSubmit({ type: "succeed" });
    router.push(callbackUrl);
    router.refresh();
  };

  const signupHref =
    callbackUrl && callbackUrl !== "/"
      ? `/signup?callbackUrl=${encodeURIComponent(callbackUrl)}${email ? `&email=${encodeURIComponent(email)}` : ""}`
      : email
        ? `/signup?email=${encodeURIComponent(email)}`
        : "/signup";

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-[380px] space-y-5">
        <div>
          <BrandMark size="md" />
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-ink">
            Sign in to TeamCheatSheet
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Skill Cards for your team&apos;s tools, skills, and rules.
          </p>
        </div>

        <div className="attio-surface overflow-hidden">
          <div className="p-5">
            {errorMsg && (
              <div className="mb-4 rounded-md border border-clay-200 bg-clay-50 px-3 py-2 text-xs font-medium text-clay-700">
                {errorMsg}
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                disabled={Boolean(oauthLoading) || loading}
                onClick={() => handleOAuthSignIn("google")}
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink transition hover:bg-surface-subtle disabled:opacity-60"
              >
                {oauthLoading === "google" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <GoogleLogoIcon />
                )}
                Continue with Google
              </button>

              <button
                type="button"
                disabled={Boolean(oauthLoading) || loading}
                onClick={() => handleOAuthSignIn("github")}
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink transition hover:bg-surface-subtle disabled:opacity-60"
              >
                {oauthLoading === "github" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <GitHubLogoIcon />
                )}
                Continue with GitHub
              </button>
            </div>

            <div className="relative my-4 flex items-center">
              <div className="flex-grow border-t border-line" />
              <span className="mx-2.5 shrink-0 text-[11px] font-medium text-ink-muted">
                or email
              </span>
              <div className="flex-grow border-t border-line" />
            </div>

            <form onSubmit={handleSignIn} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-ink">
                  Email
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="mt-1 w-full rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading || Boolean(oauthLoading)}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-ink px-4 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign in
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="flex items-center justify-between border-t border-line bg-surface-subtle px-5 py-2.5 text-xs">
            <Link
              href={signupHref}
              className="font-medium text-ink hover:underline"
            >
              Create account
            </Link>
            <Link
              href="/demo"
              className="font-medium text-ink-secondary hover:text-ink"
            >
              How it works →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-xs text-ink-muted">
          Loading...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
