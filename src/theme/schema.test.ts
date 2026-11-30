import { describe, expect, it } from "vitest";
import { STARTER_THEMES } from "./presets";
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

  it("validates all starter themes cleanly with >= 4.5:1 text contrast", () => {
    for (const preset of STARTER_THEMES) {
      const result = parseAndValidateTheme(JSON.stringify(preset));
      expect(result.ok).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
      expect(contrastRatio(preset.colors.ink, preset.colors.cardBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(preset.colors.noteInk, preset.colors.noteBg)).toBeGreaterThanOrEqual(4.5);
    }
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

  it("derives complete CSS variables from a validated theme", () => {
    const vars = deriveCssVariables(STARTER_THEMES[1]);
    expect(vars["--desk-bg"]).toBe("#181A1E");
    expect(vars["--accent-soft"]).toContain("rgba(");
    expect(vars["--font-ui"]).toBe("var(--font-sans)");
    expect(vars["--radius-md"]).toBe("8px");
  });
});
