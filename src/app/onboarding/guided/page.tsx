/**
 * @title Guided onboarding page
 * @notice Department, interview, source confirmation, and the knowledge card.
 */
"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { GuidedIntakeFlow } from "@/components/onboarding/guided-intake-flow";

function GuidedOnboardingPage() {
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next") || "/";
  const nextUrl =
    nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";
  return (
    <GuidedIntakeFlow
      preview={searchParams.get("preview") === "1"}
      nextUrl={nextUrl}
    />
  );
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-ink-muted">
          Loading the intake...
        </div>
      }
    >
      <GuidedOnboardingPage />
    </Suspense>
  );
}
