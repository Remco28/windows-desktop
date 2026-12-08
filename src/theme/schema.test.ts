import { describe, expect, it } from "vitest";
import { DEFAULT_THEME_ID, resolveThemeId, STARTER_THEMES, STYLE_FAMILIES } from "./presets";
import {
  contrastRatio,
  deriveCssVariables,
  parseAndValidateTheme,
  stripMarkdownCodeFence,
} from "./schema";

describe("Theme Engine schema & contrast validation", () => {
  it("strips markdown code fences from pasted AI output", () => {
    const fenced = "```json\n{\"name\": \"Test\"}\n```";
    expect(stripMarkdownCodeFence(fenced)).toBe('{"name": "Test"}');
  });

  it("validates all 8 starter themes cleanly with >= 4.5:1 text contrast", () => {
    expect(STARTER_THEMES).toHaveLength(8);
    expect(STYLE_FAMILIES).toHaveLength(4);
    for (const preset of STARTER_THEMES) {
      const result = parseAndValidateTheme(JSON.stringify(preset));
      expect(result.ok).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
      expect(contrastRatio(preset.colors.ink, preset.colors.cardBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(preset.colors.ink, preset.colors.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(preset.colors.noteInk, preset.colors.noteBg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("migrates legacy starter theme IDs while preserving custom themes", () => {
    expect(resolveThemeId("warm-desk-mat")).toBe("studio-light");
    expect(resolveThemeId("matte-dark")).toBe("studio-dark");
    expect(resolveThemeId("crisp-paper")).toBe("fluent-light");
    expect(resolveThemeId("drafting-slate")).toBe("blotter-dark");
    expect(resolveThemeId(undefined)).toBe(DEFAULT_THEME_ID);
    const custom = { ...STARTER_THEMES[0], id: "custom-cedar", builtIn: false };
    expect(resolveThemeId("custom-cedar", [...STARTER_THEMES, custom])).toBe("custom-cedar");
  });

  it("warns on low-contrast AI themes while still allowing preview", () => {
    const lowContrast = {
      name: "Washed Out",
      colors: {
        deskBg: "#EEEEEE",
        chromeBg: "#E5E5E5",
        surface: "#F5F5F5",
        cardBg: "#FFFFFF",
        noteBg: "#FFF9E0",
        ink: "#CCCCCC",
        muted: "#DDDDDD",
        noteInk: "#EFE6B0",
        border: "#D4D4D4",
        accent: "#3B6FD8",
        danger: "#C23B2B",
      },
      deskPattern: "dots",
      cardElevation: "soft",
      cornerStyle: "rounded",
      fontStyle: "sans",
    };

    const result = parseAndValidateTheme(JSON.stringify(lowContrast));
    expect(result.ok).toBe(true);
    expect(result.warnings.length).toBeGreaterThanOrEqual(3);
  });

  it("rejects invalid hex values and missing fields", () => {
    const bad = {
      name: "Broken",
      colors: {
        deskBg: "rgb(0,0,0)",
      },
    };
    const result = parseAndValidateTheme(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("derives complete chrome-aware CSS variables from starter themes", () => {
    const studioDark = STARTER_THEMES.find((t) => t.id === "studio-dark")!;
    const vars = deriveCssVariables(studioDark);
    expect(vars["--desk-bg"]).toBe("#161D29");
    expect(vars["--accent-soft"]).toContain("rgba(");
    expect(vars["--font-ui"]).toBe("var(--font-sans)");
    expect(vars["--font-heading"]).toBe("var(--font-display)");
    expect(vars["--radius-md"]).toBe("12px");

    // Architect's Blotter Light uses a dark Ink command bar on a light stone desk
    const blotterLight = STARTER_THEMES.find((t) => t.id === "blotter-light")!;
    const blotterVars = deriveCssVariables(blotterLight);
    expect(blotterVars["--chrome-bg"]).toBe("#141B26");
    expect(blotterVars["--chrome-ink"]).toBe("#F1F5F9");
    expect(blotterVars["--radius-md"]).toBe("5px");
  });
});
