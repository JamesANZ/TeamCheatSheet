/**
 * @title Sign-In Page
 * @notice Crisp Attio-inspired sign-in page with custom brand mark and quick link to the plain-English walkthrough.
 */
"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Loader2, Compass } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-logo";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/";
  const initialEmail = searchParams.get("email") || "";

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    setErrorMsg(null);

    const res = await signIn("credentials", {
      email: email.trim().toLowerCase(),
      password,
      redirect: false,
    });

    if (res?.error) {
      setErrorMsg("Invalid email or password. Need an account? Sign up below.");
      setLoading(false);
      return;
    }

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
      <div className="w-full max-w-[400px] space-y-6">
        <div className="text-center">
          <div className="mx-auto inline-flex">
            <BrandMark size="lg" />
          </div>
          <h1 className="mt-3.5 text-2xl font-bold tracking-tight text-ink">
            Sign in to TeamCheatSheet
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
            Share your Skill Card (connectors, bookmarks, and plain-English
            notes) so teammates&apos; AI can answer on its own.
          </p>
        </div>

        <div className="attio-surface overflow-hidden">
          <div className="p-6">
            {errorMsg && (
              <div className="mb-4 rounded-lg border border-clay-200 bg-clay-50 px-3.5 py-2.5 text-xs font-medium text-clay-700">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSignIn} className="space-y-4">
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-brand-700 disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Continue
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="flex items-center justify-between border-t border-line bg-surface-subtle/70 px-6 py-3 text-xs">
            <Link
              href={signupHref}
              className="font-semibold text-brand-700 hover:underline"
            >
              Create account →
            </Link>
            <Link
              href="/demo"
              className="inline-flex items-center gap-1.5 font-medium text-ink-secondary hover:text-ink"
            >
              <Compass className="h-3.5 w-3.5 text-brand-600" />
              How it works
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
        <div className="p-10 text-center text-sm text-ink-muted">
          Loading...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
