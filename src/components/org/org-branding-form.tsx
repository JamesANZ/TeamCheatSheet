"use client";

import { useMemo, useState } from "react";
import {
  CARD_DENSITIES,
  CARD_HEADER_STYLES,
  CARD_LAYOUTS,
  DEFAULT_CARD_APPEARANCE,
  resolveCardAppearance,
} from "@/lib/cards/appearance";
import type {
  CardDensity,
  CardHeaderStyle,
  CardLayout,
  OrgBranding,
} from "@/lib/types";
import { SkillCardBrand } from "@/components/cards/skill-card-brand";
import { appearanceCssVars } from "@/lib/cards/appearance";

const PRESETS: Array<{ label: string; branding: OrgBranding }> = [
  {
    label: "Teal",
    branding: {
      enabled: true,
      accentColor: "#0b6e66",
      canvasColor: "#fbfbfc",
      surfaceColor: "#ffffff",
      inkColor: "#111418",
      defaultLayout: "classic",
      defaultHeaderStyle: "standard",
    },
  },
  {
    label: "Navy",
    branding: {
      enabled: true,
      accentColor: "#1d4e89",
      canvasColor: "#f4f7fb",
      surfaceColor: "#ffffff",
      inkColor: "#122033",
      defaultLayout: "magazine",
      defaultHeaderStyle: "branded",
    },
  },
  {
    label: "Copper",
    branding: {
      enabled: true,
      accentColor: "#9a3412",
      canvasColor: "#fbf6f1",
      surfaceColor: "#fffdfb",
      inkColor: "#2a1a12",
      defaultLayout: "split",
      defaultHeaderStyle: "banner",
    },
  },
  {
    label: "Midnight",
    branding: {
      enabled: true,
      accentColor: "#7c9cff",
      canvasColor: "#12151c",
      surfaceColor: "#1b2030",
      inkColor: "#eef2ff",
      defaultLayout: "compact",
      defaultHeaderStyle: "branded",
      defaultDensity: "compact",
    },
  },
];

export function OrgBrandingForm({
  orgId,
  orgName,
  initialBranding,
  onSaved,
}: {
  orgId: string;
  orgName: string;
  initialBranding?: OrgBranding;
  onSaved: () => Promise<void> | void;
}) {
  const [draft, setDraft] = useState<OrgBranding>({
    enabled: initialBranding?.enabled ?? false,
    wordmark: initialBranding?.wordmark || orgName,
    defaultLayout: initialBranding?.defaultLayout || "classic",
    defaultHeaderStyle: initialBranding?.defaultHeaderStyle || "standard",
    defaultDensity: initialBranding?.defaultDensity || "comfortable",
    accentColor:
      initialBranding?.accentColor || DEFAULT_CARD_APPEARANCE.accentColor,
    canvasColor:
      initialBranding?.canvasColor || DEFAULT_CARD_APPEARANCE.canvasColor,
    surfaceColor:
      initialBranding?.surfaceColor || DEFAULT_CARD_APPEARANCE.surfaceColor,
    inkColor: initialBranding?.inkColor || DEFAULT_CARD_APPEARANCE.inkColor,
    logoUrl: initialBranding?.logoUrl || "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview = useMemo(
    () =>
      resolveCardAppearance(
        { orgId, appearance: { inheritOrgBranding: true } },
        { name: orgName, branding: { ...draft, enabled: true } },
      ),
    [draft, orgId, orgName],
  );

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/orgs/${orgId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branding: draft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save organisation branding.");
        return;
      }
      await onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void save(event)}
      className="grid gap-6 lg:grid-cols-12"
    >
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs min-w-0 lg:col-span-7">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Skill Card branding
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Set the default look for organisation cards. Owners can still
            customise a single card.
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={Boolean(draft.enabled)}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                enabled: event.target.checked,
              }))
            }
          />
          Apply this branding to organisation Skill Cards
        </label>

        <div className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  ...preset.branding,
                  wordmark: current.wordmark || orgName,
                  logoUrl: current.logoUrl,
                }))
              }
            >
              {preset.label}
            </button>
          ))}
        </div>

        <label className="block text-xs font-semibold text-slate-700">
          Wordmark
          <input
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            value={draft.wordmark || ""}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                wordmark: event.target.value,
              }))
            }
          />
        </label>

        <label className="block text-xs font-semibold text-slate-700">
          Logo URL
          <input
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            placeholder="https://cdn.example.com/logo.svg"
            value={draft.logoUrl || ""}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                logoUrl: event.target.value,
              }))
            }
          />
          <span className="mt-1 block text-[11px] font-normal text-slate-500">
            Use an https image, or leave blank to show a monogram.
          </span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-700">
            Default layout
            <select
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
              value={draft.defaultLayout}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  defaultLayout: event.target.value as CardLayout,
                }))
              }
            >
              {CARD_LAYOUTS.map((layout) => (
                <option key={layout} value={layout}>
                  {layout}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Header
            <select
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
              value={draft.defaultHeaderStyle}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  defaultHeaderStyle: event.target.value as CardHeaderStyle,
                }))
              }
            >
              {CARD_HEADER_STYLES.map((style) => (
                <option key={style} value={style}>
                  {style}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Density
            <select
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
              value={draft.defaultDensity}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  defaultDensity: event.target.value as CardDensity,
                }))
              }
            >
              {CARD_DENSITIES.map((density) => (
                <option key={density} value={density}>
                  {density}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              ["accentColor", "Accent"],
              ["canvasColor", "Page"],
              ["surfaceColor", "Cards"],
              ["inkColor", "Text"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="text-xs font-semibold text-slate-700">
              {label}
              <input
                type="color"
                className="mt-1.5 h-10 w-full cursor-pointer rounded-lg border border-slate-200"
                value={draft[key] || DEFAULT_CARD_APPEARANCE.accentColor}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
              />
            </label>
          ))}
        </div>

        {error && <p className="text-xs text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-brand-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-brand-700"
        >
          {saving ? "Saving..." : "Save branding"}
        </button>
      </div>

      <div className="min-w-0 lg:col-span-5">
        <div
          className="skill-card-theme overflow-hidden rounded-2xl ring-1 ring-black/[0.06]"
          data-layout={preview.layout}
          data-header={preview.headerStyle}
          data-density={preview.density}
          style={appearanceCssVars(preview)}
        >
          <div className="skill-card-header p-5">
            <SkillCardBrand appearance={preview} />
            <div className="mt-3 text-[11px] font-semibold uppercase tracking-wide opacity-80">
              Preview
            </div>
            <h3 className="mt-1 text-xl font-bold">Partner onboarding</h3>
            <p className="mt-1 text-xs opacity-80">
              How {orgName} cards look with this branding.
            </p>
          </div>
          <div className="space-y-3 p-5">
            <div className="float-card p-4 text-xs">
              Connected sources and notes follow the chosen layout and colours.
            </div>
            <div
              className="inline-flex rounded-full px-3 py-1.5 text-xs font-semibold"
              style={{
                background: preview.accentColor,
                color: preview.accentInk,
              }}
            >
              Ask with Card
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
