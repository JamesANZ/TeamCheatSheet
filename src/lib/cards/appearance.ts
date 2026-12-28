/**
 * @title Skill Card appearance
 * @notice Sanitises organisation branding and per-card layout overrides, then
 *         resolves the look a viewer should see.
 */
import type {
  CapabilityCard,
  CardAppearance,
  CardDensity,
  CardHeaderStyle,
  CardLayout,
  CardSectionId,
  OrgBranding,
  Organization,
  ResolvedCardAppearance,
} from "@/lib/types";

export const CARD_LAYOUTS: CardLayout[] = [
  "classic",
  "compact",
  "magazine",
  "split",
];

export const CARD_HEADER_STYLES: CardHeaderStyle[] = [
  "standard",
  "banner",
  "branded",
];

export const CARD_DENSITIES: CardDensity[] = ["comfortable", "compact"];

export const CARD_SECTIONS: CardSectionId[] = [
  "sources",
  "skills",
  "mcp",
  "bookmarks",
  "notes",
  "questions",
];

export const DEFAULT_CARD_APPEARANCE: ResolvedCardAppearance = {
  layout: "classic",
  headerStyle: "standard",
  density: "comfortable",
  accentColor: "#0b6e66",
  canvasColor: "#fbfbfc",
  surfaceColor: "#ffffff",
  inkColor: "#111418",
  accentInk: "#ffffff",
  showOrgLogo: true,
  hiddenSections: [],
  sectionOrder: [...CARD_SECTIONS],
  source: "default",
};

const HEX_COLOR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function sanitizeHexColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!HEX_COLOR.test(trimmed)) return undefined;
  if (trimmed.length === 4) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

export function sanitizeLogoUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    if (trimmed.includes("\\") || trimmed.includes("..")) return undefined;
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:") return undefined;
    if (url.username || url.password) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function sanitizeWordmark(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, 48);
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

function sanitizeSections(value: unknown): CardSectionId[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<CardSectionId>();
  const next: CardSectionId[] = [];
  for (const item of value) {
    const section = oneOf(item, CARD_SECTIONS);
    if (!section || seen.has(section)) continue;
    seen.add(section);
    next.push(section);
  }
  return next;
}

function completeSectionOrder(order: CardSectionId[] | undefined): CardSectionId[] {
  const next = [...(order || [])];
  for (const section of CARD_SECTIONS) {
    if (!next.includes(section)) next.push(section);
  }
  return next;
}

function expandHex(color: string): [number, number, number] {
  const hex = sanitizeHexColor(color) || "#000000";
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

export function relativeLuminance(color: string): number {
  const [r, g, b] = expandHex(color).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastingInk(background: string): string {
  return relativeLuminance(background) > 0.45 ? "#111418" : "#ffffff";
}

export function sanitizeOrgBranding(value: unknown): OrgBranding | undefined {
  if (!isRecord(value)) return undefined;
  const branding: OrgBranding = {};
  if (typeof value.enabled === "boolean") branding.enabled = value.enabled;
  const logoUrl = sanitizeLogoUrl(value.logoUrl);
  if (logoUrl) branding.logoUrl = logoUrl;
  const wordmark = sanitizeWordmark(value.wordmark);
  if (wordmark) branding.wordmark = wordmark;
  const accentColor = sanitizeHexColor(value.accentColor);
  if (accentColor) branding.accentColor = accentColor;
  const canvasColor = sanitizeHexColor(value.canvasColor);
  if (canvasColor) branding.canvasColor = canvasColor;
  const surfaceColor = sanitizeHexColor(value.surfaceColor);
  if (surfaceColor) branding.surfaceColor = surfaceColor;
  const inkColor = sanitizeHexColor(value.inkColor);
  if (inkColor) branding.inkColor = inkColor;
  const defaultLayout = oneOf(value.defaultLayout, CARD_LAYOUTS);
  if (defaultLayout) branding.defaultLayout = defaultLayout;
  const defaultHeaderStyle = oneOf(value.defaultHeaderStyle, CARD_HEADER_STYLES);
  if (defaultHeaderStyle) branding.defaultHeaderStyle = defaultHeaderStyle;
  const defaultDensity = oneOf(value.defaultDensity, CARD_DENSITIES);
  if (defaultDensity) branding.defaultDensity = defaultDensity;
  return branding;
}

export function sanitizeCardAppearance(value: unknown): CardAppearance | undefined {
  if (value === null) return {};
  if (!isRecord(value)) return undefined;
  const appearance: CardAppearance = {};
  if (typeof value.inheritOrgBranding === "boolean") {
    appearance.inheritOrgBranding = value.inheritOrgBranding;
  }
  const layout = oneOf(value.layout, CARD_LAYOUTS);
  if (layout) appearance.layout = layout;
  const headerStyle = oneOf(value.headerStyle, CARD_HEADER_STYLES);
  if (headerStyle) appearance.headerStyle = headerStyle;
  const density = oneOf(value.density, CARD_DENSITIES);
  if (density) appearance.density = density;
  const accentColor = sanitizeHexColor(value.accentColor);
  if (accentColor) appearance.accentColor = accentColor;
  const canvasColor = sanitizeHexColor(value.canvasColor);
  if (canvasColor) appearance.canvasColor = canvasColor;
  const surfaceColor = sanitizeHexColor(value.surfaceColor);
  if (surfaceColor) appearance.surfaceColor = surfaceColor;
  const inkColor = sanitizeHexColor(value.inkColor);
  if (inkColor) appearance.inkColor = inkColor;
  if (typeof value.showOrgLogo === "boolean") {
    appearance.showOrgLogo = value.showOrgLogo;
  }
  const hiddenSections = sanitizeSections(value.hiddenSections);
  if (hiddenSections) appearance.hiddenSections = hiddenSections;
  const sectionOrder = sanitizeSections(value.sectionOrder);
  if (sectionOrder) appearance.sectionOrder = completeSectionOrder(sectionOrder);
  return appearance;
}

function orgBrandingActive(
  branding: OrgBranding | undefined,
  appearance: CardAppearance | undefined,
  orgId: string | undefined,
): branding is OrgBranding {
  if (!orgId || !branding?.enabled) return false;
  return appearance?.inheritOrgBranding !== false;
}

/**
 * @notice Merge product defaults, organisation branding, and card overrides.
 */
export function resolveCardAppearance(
  card: Pick<CapabilityCard, "orgId" | "appearance">,
  organization?: Pick<Organization, "name" | "branding"> | null,
): ResolvedCardAppearance {
  const appearance = sanitizeCardAppearance(card.appearance) || {};
  const branding = sanitizeOrgBranding(organization?.branding);
  const inherit = orgBrandingActive(branding, appearance, card.orgId);

  const canvasColor =
    appearance.canvasColor ||
    (inherit ? branding.canvasColor : undefined) ||
    DEFAULT_CARD_APPEARANCE.canvasColor;
  const surfaceColor =
    appearance.surfaceColor ||
    (inherit ? branding.surfaceColor : undefined) ||
    DEFAULT_CARD_APPEARANCE.surfaceColor;
  const accentColor =
    appearance.accentColor ||
    (inherit ? branding.accentColor : undefined) ||
    DEFAULT_CARD_APPEARANCE.accentColor;
  const inkColor =
    appearance.inkColor ||
    (inherit ? branding.inkColor : undefined) ||
    (relativeLuminance(canvasColor) < 0.35
      ? "#f4f5f7"
      : DEFAULT_CARD_APPEARANCE.inkColor);

  const layout =
    appearance.layout ||
    (inherit ? branding.defaultLayout : undefined) ||
    DEFAULT_CARD_APPEARANCE.layout;
  const headerStyle =
    appearance.headerStyle ||
    (inherit ? branding.defaultHeaderStyle : undefined) ||
    DEFAULT_CARD_APPEARANCE.headerStyle;
  const density =
    appearance.density ||
    (inherit ? branding.defaultDensity : undefined) ||
    (layout === "compact" ? "compact" : DEFAULT_CARD_APPEARANCE.density);

  const source: ResolvedCardAppearance["source"] = appearance.layout ||
    appearance.headerStyle ||
    appearance.density ||
    appearance.accentColor ||
    appearance.canvasColor ||
    appearance.surfaceColor ||
    appearance.inkColor ||
    appearance.hiddenSections ||
    appearance.sectionOrder ||
    appearance.showOrgLogo === false ||
    appearance.inheritOrgBranding === false
    ? "card"
    : inherit
      ? "organisation"
      : "default";

  return {
    layout,
    headerStyle,
    density,
    accentColor,
    canvasColor,
    surfaceColor,
    inkColor,
    accentInk: contrastingInk(accentColor),
    logoUrl: inherit ? branding.logoUrl : undefined,
    wordmark: inherit
      ? branding.wordmark || organization?.name
      : undefined,
    showOrgLogo:
      appearance.showOrgLogo !== false &&
      Boolean(inherit && (branding.logoUrl || branding.wordmark || organization?.name)),
    hiddenSections: appearance.hiddenSections || [],
    sectionOrder: completeSectionOrder(appearance.sectionOrder),
    source,
  };
}

export function sectionIsVisible(
  appearance: ResolvedCardAppearance,
  section: CardSectionId,
): boolean {
  return !appearance.hiddenSections.includes(section);
}

export function appearanceCssVars(
  appearance: ResolvedCardAppearance,
): Record<string, string> {
  return {
    "--card-accent": appearance.accentColor,
    "--card-accent-ink": appearance.accentInk,
    "--card-canvas": appearance.canvasColor,
    "--card-surface": appearance.surfaceColor,
    "--card-ink": appearance.inkColor,
  };
}
