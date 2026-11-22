/**
 * @title Sign-In Page
 * @notice Minimal Attio-style sign-in screen.
 */
"use client";

import { Suspense, useReducer, useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-logo";
import { submitReducer } from "@/lib/state/machines";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/";
  const initialEmail = searchParams.get("email") || "";

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [submit, dispatchSubmit] = useReducer(submitReducer, { status: "idle" });
  const loading = submit.status === "submitting";
  const errorMsg = submit.status === "error" ? submit.message : null;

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
      <div className="w-full max-w-[360px] space-y-5">
        <div>
          <BrandMark size="md" />
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-ink">
            Sign in to TeamCheatSheet
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Skill Cards for your team&apos;s tools, links, and rules.
          </p>
        </div>

        <div className="attio-surface overflow-hidden">
          <div className="p-5">
            {errorMsg && (
              <div className="mb-4 rounded-md border border-clay-200 bg-clay-50 px-3 py-2 text-xs font-medium text-clay-700">
                {errorMsg}
              </div>
            )}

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
                disabled={loading}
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
