"use client";

import { useMemo, useState } from "react";
import {
  CARD_DENSITIES,
  CARD_HEADER_STYLES,
  CARD_LAYOUTS,
  CARD_SECTIONS,
  DEFAULT_CARD_APPEARANCE,
  resolveCardAppearance,
} from "@/lib/cards/appearance";
import type {
  CardAppearance,
  CardDensity,
  CardHeaderStyle,
  CardLayout,
  CardSectionId,
  OrgBranding,
} from "@/lib/types";

const LAYOUT_COPY: Record<CardLayout, { label: string; hint: string }> = {
  classic: { label: "Classic", hint: "Stacked sections, current default" },
  compact: { label: "Compact", hint: "Tighter spacing for dense notes" },
  magazine: { label: "Magazine", hint: "Wide editorial header and body" },
  split: { label: "Split", hint: "Identity rail beside the card body" },
};

const HEADER_COPY: Record<CardHeaderStyle, string> = {
  standard: "Standard",
  banner: "Colour banner",
  branded: "Branded banner",
};

const SECTION_COPY: Record<CardSectionId, string> = {
  sources: "Connected sources",
  skills: "Skills and prompts",
  mcp: "MCP servers",
  bookmarks: "Bookmarks",
  notes: "Owner notes",
  questions: "Example questions",
};

export function CardAppearanceEditor({
  cardId,
  orgId,
  orgName,
  orgBranding,
  initialAppearance,
  onCancel,
  onSaved,
}: {
  cardId: string;
  orgId?: string;
  orgName?: string | null;
  orgBranding?: OrgBranding | null;
  initialAppearance?: CardAppearance;
  onCancel: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const [draft, setDraft] = useState<CardAppearance>({
    inheritOrgBranding: initialAppearance?.inheritOrgBranding ?? Boolean(orgId),
    ...initialAppearance,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview = useMemo(
    () =>
      resolveCardAppearance(
        { orgId, appearance: draft },
        orgName ? { name: orgName, branding: orgBranding || undefined } : null,
      ),
    [draft, orgBranding, orgId, orgName],
  );

  const setField = <K extends keyof CardAppearance>(
    key: K,
    value: CardAppearance[K],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const moveSection = (section: CardSectionId, direction: -1 | 1) => {
    const order = [...(draft.sectionOrder || CARD_SECTIONS)];
    const index = order.indexOf(section);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= order.length) return;
    const swap = order[nextIndex];
    order[nextIndex] = section;
    order[index] = swap;
    setField("sectionOrder", order);
  };

  const toggleSection = (section: CardSectionId) => {
    const hidden = new Set(draft.hiddenSections || []);
    if (hidden.has(section)) hidden.delete(section);
    else hidden.add(section);
    setField("hiddenSections", [...hidden]);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/cards/${cardId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          changeSummary: "Updated Skill Card look and layout",
          patch: { appearance: draft },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save the card look.");
        return;
      }
      await onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="float-card space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Customise look</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Change this card’s layout, colours, and section order. Organisation
            branding applies unless you turn inheritance off.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary h-8 text-xs" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary h-8 text-xs"
            disabled={saving}
            onClick={() => void save()}
          >
            {saving ? "Saving..." : "Save look"}
          </button>
        </div>
      </div>

      {orgId && (
        <label className="flex items-center gap-2 text-xs font-medium text-ink">
          <input
            type="checkbox"
            checked={draft.inheritOrgBranding !== false}
            onChange={(event) =>
              setField("inheritOrgBranding", event.target.checked)
            }
          />
          Use {orgName || "organisation"} branding
        </label>
      )}

      <div>
        <div className="text-xs font-semibold text-ink">Layout</div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {CARD_LAYOUTS.map((layout) => (
            <button
              key={layout}
              type="button"
              onClick={() => setField("layout", layout)}
              className={`rounded-xl border px-3 py-2 text-left text-xs ${
                (draft.layout || preview.layout) === layout
                  ? "border-brand-400 bg-brand-50"
                  : "border-black/[0.08] bg-surface"
              }`}
            >
              <div className="font-semibold text-ink">{LAYOUT_COPY[layout].label}</div>
              <div className="mt-0.5 text-ink-muted">{LAYOUT_COPY[layout].hint}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-xs font-semibold text-ink">
          Header
          <select
            className="input mt-1.5"
            value={draft.headerStyle || preview.headerStyle}
            onChange={(event) =>
              setField("headerStyle", event.target.value as CardHeaderStyle)
            }
          >
            {CARD_HEADER_STYLES.map((style) => (
              <option key={style} value={style}>
                {HEADER_COPY[style]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-ink">
          Density
          <select
            className="input mt-1.5"
            value={draft.density || preview.density}
            onChange={(event) =>
              setField("density", event.target.value as CardDensity)
            }
          >
            {CARD_DENSITIES.map((density) => (
              <option key={density} value={density}>
                {density === "compact" ? "Compact" : "Comfortable"}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            ["accentColor", "Accent", preview.accentColor],
            ["canvasColor", "Page", preview.canvasColor],
            ["surfaceColor", "Cards", preview.surfaceColor],
            ["inkColor", "Text", preview.inkColor],
          ] as const
        ).map(([key, label, fallback]) => (
          <label key={key} className="text-xs font-semibold text-ink">
            {label}
            <input
              type="color"
              className="mt-1.5 h-10 w-full cursor-pointer rounded-lg border border-black/[0.08] bg-surface"
              value={draft[key] || fallback || DEFAULT_CARD_APPEARANCE.accentColor}
              onChange={(event) => setField(key, event.target.value)}
            />
          </label>
        ))}
      </div>

      {orgId && (
        <label className="flex items-center gap-2 text-xs font-medium text-ink">
          <input
            type="checkbox"
            checked={draft.showOrgLogo !== false}
            onChange={(event) => setField("showOrgLogo", event.target.checked)}
          />
          Show organisation logo and name
        </label>
      )}

      <div>
        <div className="text-xs font-semibold text-ink">Sections</div>
        <div className="mt-2 space-y-1.5">
          {(draft.sectionOrder || CARD_SECTIONS).map((section, index, list) => (
            <div
              key={section}
              className="flex items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-surface px-3 py-2 text-xs"
            >
              <label className="flex items-center gap-2 font-medium text-ink">
                <input
                  type="checkbox"
                  checked={!(draft.hiddenSections || []).includes(section)}
                  onChange={() => toggleSection(section)}
                />
                {SECTION_COPY[section]}
              </label>
              <div className="flex gap-1">
                <button
                  type="button"
                  className="rounded-md px-2 py-1 text-ink-muted hover:bg-surface-subtle"
                  disabled={index === 0}
                  onClick={() => moveSection(section, -1)}
                >
                  Up
                </button>
                <button
                  type="button"
                  className="rounded-md px-2 py-1 text-ink-muted hover:bg-surface-subtle"
                  disabled={index === list.length - 1}
                  onClick={() => moveSection(section, 1)}
                >
                  Down
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {error && <p className="text-xs text-clay-600">{error}</p>}
    </section>
  );
}
