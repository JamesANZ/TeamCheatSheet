/**
 * @title TeamCheatSheet Geometric Brand Mark & Wordmark
 * @notice Minimalist geometric lattice emblem paired with understated Attio-style typography.
 */
import React from "react";

interface BrandMarkProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  sm: "h-6 w-6",
  md: "h-7 w-7",
  lg: "h-9 w-9",
};

/**
 * @notice Renders the standalone geometric prism mark (Petrol Teal, Crisp White, Ice Cyan, Vermilion bar).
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
      <rect width="32" height="32" rx="7" fill="#083D3A" />
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="6.5"
        stroke="#FFFFFF"
        strokeOpacity="0.12"
      />
      {/* Top architectural crossbar */}
      <rect x="7" y="7.5" width="18" height="4.5" rx="1.25" fill="#FFFFFF" />
      {/* Left vertical pillar (Ice Cyan) */}
      <rect x="7" y="14" width="7.5" height="10.5" rx="1.25" fill="#6BE2D8" />
      {/* Right signal block (Vermilion) */}
      <rect x="16.5" y="14" width="8.5" height="4.5" rx="1.25" fill="#F05A3B" />
      {/* Right lower block (Crisp White) */}
      <rect
        x="16.5"
        y="20"
        width="8.5"
        height="4.5"
        rx="1.25"
        fill="#FFFFFF"
        fillOpacity="0.9"
      />
    </svg>
  );
}

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  badge?: string | null;
}

/**
 * @notice Renders the BrandMark alongside tight, understated wordmark typography.
 */
export function BrandLogo({ size = "md", badge }: BrandLogoProps) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <BrandMark size={size} />
      <span className="inline-flex min-w-0 items-center gap-2">
        <span
          className={`truncate font-semibold tracking-[-0.02em] text-ink ${
            size === "lg" ? "text-base" : "text-sm"
          }`}
        >
          TeamCheatSheet
        </span>
        {badge && (
          <span className="hidden rounded border border-black/[0.06] bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary sm:inline-block">
            {badge}
          </span>
        )}
      </span>
    </span>
  );
}
