"use client";

import type { ResolvedCardAppearance } from "@/lib/types";

function initials(label: string): string {
  const parts = label
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return "SC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

export function SkillCardBrand({
  appearance,
}: {
  appearance: ResolvedCardAppearance;
}) {
  if (!appearance.showOrgLogo || !appearance.wordmark) return null;
  return (
    <div className="skill-card-brand-mark">
      {appearance.logoUrl ? (
        // Organisation logos are https or same-origin paths chosen by an admin.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={appearance.logoUrl} alt="" />
      ) : (
        <span className="skill-card-brand-monogram" aria-hidden="true">
          {initials(appearance.wordmark)}
        </span>
      )}
      <span className="text-xs font-semibold tracking-wide">
        {appearance.wordmark}
      </span>
    </div>
  );
}
