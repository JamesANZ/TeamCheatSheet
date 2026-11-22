/**
 * @title TeamCheatSheet Brand Mark & Wordmark
 * @notice Custom geometric index-card + live connector node emblem used across navigation and auth headers.
 */
import React from "react";

interface BrandMarkProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  sm: "h-7 w-7",
  md: "h-8 w-8",
  lg: "h-10 w-10",
};

/**
 * @notice Renders the standalone notched Skill Card emblem with Veridian & Terracotta accents.
 */
export function BrandMark({ size = "md", className = "" }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`${SIZE_MAP[size]} shrink-0 ${className}`}
    >
      {/* Squircle Veridian base */}
      <rect width="32" height="32" rx="8" fill="#0F5243" />
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="7.5"
        stroke="#FFFFFF"
        strokeOpacity="0.14"
      />

      {/* Stepped back card */}
      <rect
        x="6.5"
        y="6.5"
        width="14"
        height="17"
        rx="2.5"
        fill="#7CE0C3"
        fillOpacity="0.32"
      />

      {/* Front notched Skill Card */}
      <path
        d="M11.5 9.5H19.5L23.5 13.5V23.5C23.5 24.6046 22.6046 25.5 21.5 25.5H11.5C10.3954 25.5 9.5 24.6046 9.5 23.5V11.5C9.5 10.3954 10.3954 9.5 11.5 9.5Z"
        fill="#FAF9F6"
      />

      {/* Dog-ear fold accent */}
      <path
        d="M19.5 9.5V12.5C19.5 13.0523 19.9477 13.5 20.5 13.5H23.5L19.5 9.5Z"
        fill="#CFE8E0"
      />

      {/* Structured attribute lines inside card */}
      <rect x="12" y="15.5" width="8.5" height="2" rx="1" fill="#0F5243" />
      <rect
        x="12"
        y="19.5"
        width="6"
        height="2"
        rx="1"
        fill="#0F5243"
        fillOpacity="0.55"
      />

      {/* Warm terracotta live-connector spark */}
      <circle
        cx="23.5"
        cy="8.5"
        r="3.25"
        fill="#E06338"
        stroke="#0F5243"
        strokeWidth="1.5"
      />
    </svg>
  );
}

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  badge?: string | null;
}

/**
 * @notice Renders the BrandMark alongside crisp Attio-style wordmark typography.
 */
export function BrandLogo({ size = "md", badge }: BrandLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandMark size={size} />
      <span className="inline-flex items-center gap-2">
        <span
          className={`font-semibold tracking-tight text-ink ${
            size === "lg" ? "text-lg" : "text-[15px]"
          }`}
        >
          TeamCheatSheet
        </span>
        {badge && (
          <span className="hidden rounded-md border border-line bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary sm:inline-block">
            {badge}
          </span>
        )}
      </span>
    </span>
  );
}
