import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  resolveCardAppearance,
  sanitizeCardAppearance,
  sanitizeHexColor,
  sanitizeLogoUrl,
  sanitizeOrgBranding,
} from "./appearance.ts";

describe("skill card appearance", () => {
  it("accepts short and long hex colours and rejects unsafe values", () => {
    assert.equal(sanitizeHexColor("#0B6"), "#00bb66");
    assert.equal(sanitizeHexColor("#0B6E66"), "#0b6e66");
    assert.equal(sanitizeHexColor("red"), undefined);
    assert.equal(sanitizeHexColor("javascript:alert(1)"), undefined);
  });

  it("allows https logos and same-origin paths only", () => {
    assert.equal(
      sanitizeLogoUrl("https://cdn.example.com/logo.png"),
      "https://cdn.example.com/logo.png",
    );
    assert.equal(sanitizeLogoUrl("/brand/logo.svg"), "/brand/logo.svg");
    assert.equal(sanitizeLogoUrl("http://cdn.example.com/logo.png"), undefined);
    assert.equal(sanitizeLogoUrl("javascript:alert(1)"), undefined);
    assert.equal(sanitizeLogoUrl("//evil.example/logo.png"), undefined);
  });

  it("drops unknown branding fields and keeps a usable palette", () => {
    const branding = sanitizeOrgBranding({
      enabled: true,
      accentColor: "#1d4e89",
      canvasColor: "navy",
      logoUrl: "https://cdn.example.com/mark.svg",
      defaultLayout: "magazine",
      extra: "nope",
    });
    assert.deepEqual(branding, {
      enabled: true,
      accentColor: "#1d4e89",
      logoUrl: "https://cdn.example.com/mark.svg",
      defaultLayout: "magazine",
    });
  });

  it("lets a card inherit organisation branding until the owner overrides it", () => {
    const inherited = resolveCardAppearance(
      { orgId: "org-1", appearance: { inheritOrgBranding: true } },
      {
        name: "Northwind",
        branding: {
          enabled: true,
          accentColor: "#1d4e89",
          defaultLayout: "split",
          wordmark: "Northwind",
        },
      },
    );
    assert.equal(inherited.source, "organisation");
    assert.equal(inherited.layout, "split");
    assert.equal(inherited.accentColor, "#1d4e89");
    assert.equal(inherited.wordmark, "Northwind");
    assert.equal(inherited.showOrgLogo, true);

    const overridden = resolveCardAppearance(
      {
        orgId: "org-1",
        appearance: {
          inheritOrgBranding: true,
          layout: "magazine",
          accentColor: "#9a3412",
        },
      },
      {
        name: "Northwind",
        branding: {
          enabled: true,
          accentColor: "#1d4e89",
          defaultLayout: "split",
        },
      },
    );
    assert.equal(overridden.source, "card");
    assert.equal(overridden.layout, "magazine");
    assert.equal(overridden.accentColor, "#9a3412");
  });

  it("ignores organisation branding when inheritance is off", () => {
    const resolved = resolveCardAppearance(
      {
        orgId: "org-1",
        appearance: { inheritOrgBranding: false, layout: "compact" },
      },
      {
        name: "Northwind",
        branding: {
          enabled: true,
          accentColor: "#1d4e89",
          defaultLayout: "magazine",
        },
      },
    );
    assert.equal(resolved.layout, "compact");
    assert.equal(resolved.accentColor, "#0b6e66");
    assert.equal(resolved.showOrgLogo, false);
  });

  it("fills missing section order entries and drops unknown sections", () => {
    const appearance = sanitizeCardAppearance({
      hiddenSections: ["mcp", "unknown", "mcp"],
      sectionOrder: ["questions", "notes"],
    });
    assert.deepEqual(appearance?.hiddenSections, ["mcp"]);
    assert.deepEqual(appearance?.sectionOrder, [
      "questions",
      "notes",
      "sources",
      "skills",
      "mcp",
      "bookmarks",
    ]);
  });
});
