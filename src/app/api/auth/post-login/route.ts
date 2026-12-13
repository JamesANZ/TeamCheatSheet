/**
 * @title Post-Login Router
 * @notice Routes new accounts through the guided intake, then on to their destination.
 */
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCurrentWorkUser } from "@/lib/auth/session";
import {
  onboardingCompletedFromStep,
  onboardingStepFromRecord,
} from "@/lib/state/machines";

function sanitizeNextPath(raw: string | null): string {
  if (!raw) return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/";
  }
  return trimmed;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const nextPath = sanitizeNextPath(url.searchParams.get("next"));

  try {
    const cookieStore = await cookies();
    cookieStore.delete("tcs_signup_pref");
  } catch {
    // Ignore cookie cleanup failure
  }

  const user = await getCurrentWorkUser();
  if (!user) {
    const loginUrl = new URL("/login", url.origin);
    if (nextPath !== "/") {
      loginUrl.searchParams.set("callbackUrl", nextPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  if (
    !onboardingCompletedFromStep(onboardingStepFromRecord(user))
  ) {
    const onboardingUrl = new URL("/onboarding/guided", url.origin);
    if (
      nextPath &&
      nextPath !== "/" &&
      nextPath !== "/onboarding" &&
      !nextPath.startsWith("/onboarding/guided")
    ) {
      onboardingUrl.searchParams.set("next", nextPath);
    }
    return NextResponse.redirect(onboardingUrl);
  }

  return NextResponse.redirect(new URL(nextPath, url.origin));
}
