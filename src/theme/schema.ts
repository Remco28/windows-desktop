export type DeskPattern = "none" | "dots" | "grid" | "grain";
export type CardElevation = "flat" | "soft" | "crisp";
export type CornerStyle = "sharp" | "rounded" | "soft";
export type FontStyle = "sans" | "editorial" | "mono";
export type DeskStylePreset = "studio" | "blotter" | "blocks" | "fluent";
export type ThemeAppearance = "light" | "dark";

export interface DeskThemeColors {
  deskBg: string;
  chromeBg: string;
  surface: string;
  cardBg: string;
  noteBg: string;
  ink: string;
  muted: string;
  noteInk: string;
  border: string;
  accent: string;
  danger: string;
}

export interface DeskTheme {
  id: string;
  name: string;
  colors: DeskThemeColors;
  stackPalette: string[];
  deskPattern: DeskPattern;
  cardElevation: CardElevation;
  cornerStyle: CornerStyle;
  fontStyle: FontStyle;
  stylePreset?: DeskStylePreset;
  appearance?: ThemeAppearance;
  tagline?: string;
  builtIn?: boolean;
}

export interface ThemeValidationResult {
  ok: boolean;
  theme?: DeskTheme;
  errors: string[];
  warnings: string[];
}

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const REQUIRED_COLOR_KEYS: (keyof DeskThemeColors)[] = [
  "deskBg",
  "chromeBg",
  "surface",
  "cardBg",
  "noteBg",
  "ink",
  "muted",
  "noteInk",
  "border",
  "accent",
  "danger",
];

const VALID_PATTERNS: DeskPattern[] = ["none", "dots", "grid", "grain"];
const VALID_ELEVATIONS: CardElevation[] = ["flat", "soft", "crisp"];
const VALID_CORNERS: CornerStyle[] = ["sharp", "rounded", "soft"];
const VALID_FONTS: FontStyle[] = ["sans", "editorial", "mono"];
const VALID_STYLE_PRESETS: DeskStylePreset[] = [
  "studio",
  "blotter",
  "blocks",
  "fluent",
];

export const DEFAULT_STACK_PALETTE = [
  "#FF6B6B",
  "#3B82F6",
  "#10B981",
  "#F4B400",
  "#8B5CF6",
];

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  const r = Math.round(r1 * (1 - w) + r2 * w);
  const g = Math.round(g1 * (1 - w) + g2 * w);
  const b = Math.round(b1 * (1 - w) + b2 * w);
  return (
    "#" +
    [r, g, b]
      .map((c) => c.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function stripMarkdownCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function slugifyThemeId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `custom-${slug || "theme"}-${Date.now().toString(36)}`;
}

export function parseAndValidateTheme(rawInput: string): ThemeValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const cleaned = stripMarkdownCodeFence(rawInput);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return {
      ok: false,
      errors: [
        `Invalid JSON: ${err instanceof Error ? err.message : "Could not parse input"}`,
      ],
      warnings,
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, errors: ["Theme JSON must be an object."], warnings };
  }

  const obj = parsed as Record<string, unknown>;
  const name =
    typeof obj.name === "string" && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 48)
      : "";
  if (!name) {
    errors.push('Missing required string "name".');
  }

  if (!obj.colors || typeof obj.colors !== "object" || Array.isArray(obj.colors)) {
    errors.push('Missing required "colors" object.');
    return { ok: false, errors, warnings };
  }

  const rawColors = obj.colors as Record<string, unknown>;
  const colors = {} as DeskThemeColors;
  for (const key of REQUIRED_COLOR_KEYS) {
    const val = rawColors[key];
    if (typeof val !== "string" || !HEX_RE.test(val.trim())) {
      errors.push(`colors.${key} must be a 6-digit hex color (e.g. "#F8F5EE").`);
    } else {
      colors[key] = val.trim().toUpperCase();
    }
  }

  let stackPalette = [...DEFAULT_STACK_PALETTE];
  if (obj.stackPalette !== undefined) {
    if (
      Array.isArray(obj.stackPalette) &&
      obj.stackPalette.length >= 3 &&
      obj.stackPalette.every((c) => typeof c === "string" && HEX_RE.test(c.trim()))
    ) {
      stackPalette = obj.stackPalette.slice(0, 8).map((c) => c.trim().toUpperCase());
    } else {
      warnings.push("stackPalette was invalid; fell back to default stack colors.");
    }
  }

  const deskPattern = VALID_PATTERNS.includes(obj.deskPattern as DeskPattern)
    ? (obj.deskPattern as DeskPattern)
    : (() => {
        if (obj.deskPattern !== undefined) {
          warnings.push(`Unknown deskPattern "${String(obj.deskPattern)}"; defaulted to "dots".`);
        }
        return "dots" as DeskPattern;
      })();

  const cardElevation = VALID_ELEVATIONS.includes(obj.cardElevation as CardElevation)
    ? (obj.cardElevation as CardElevation)
    : (() => {
        if (obj.cardElevation !== undefined) {
          warnings.push(`Unknown cardElevation "${String(obj.cardElevation)}"; defaulted to "soft".`);
        }
        return "soft" as CardElevation;
      })();

  const cornerStyle = VALID_CORNERS.includes(obj.cornerStyle as CornerStyle)
    ? (obj.cornerStyle as CornerStyle)
    : (() => {
        if (obj.cornerStyle !== undefined) {
          warnings.push(`Unknown cornerStyle "${String(obj.cornerStyle)}"; defaulted to "rounded".`);
        }
        return "rounded" as CornerStyle;
      })();

  const fontStyle = VALID_FONTS.includes(obj.fontStyle as FontStyle)
    ? (obj.fontStyle as FontStyle)
    : (() => {
        if (obj.fontStyle !== undefined) {
          warnings.push(`Unknown fontStyle "${String(obj.fontStyle)}"; defaulted to "sans".`);
        }
        return "sans" as FontStyle;
      })();

  let stylePreset: DeskStylePreset | undefined;
  if (obj.stylePreset !== undefined) {
    if (VALID_STYLE_PRESETS.includes(obj.stylePreset as DeskStylePreset)) {
      stylePreset = obj.stylePreset as DeskStylePreset;
    } else {
      warnings.push(`Unknown stylePreset "${String(obj.stylePreset)}"; defaulted to "studio".`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  // WCAG contrast checks on readable text pairs
  const cardContrast = contrastRatio(colors.ink, colors.cardBg);
  if (cardContrast < 4.5) {
    warnings.push(
      `Low text contrast on cards (${cardContrast.toFixed(1)}:1 between ink and cardBg; aim for >= 4.5:1).`
    );
  }
  const surfaceContrast = contrastRatio(colors.ink, colors.surface);
  if (surfaceContrast < 4.5) {
    warnings.push(
      `Low text contrast on panels (${surfaceContrast.toFixed(1)}:1 between ink and surface; aim for >= 4.5:1).`
    );
  }
  const noteContrast = contrastRatio(colors.noteInk, colors.noteBg);
  if (noteContrast < 4.5) {
    warnings.push(
      `Low text contrast on notes (${noteContrast.toFixed(1)}:1 between noteInk and noteBg; aim for >= 4.5:1).`
    );
  }
  const mutedContrast = contrastRatio(colors.muted, colors.surface);
  if (mutedContrast < 3.0) {
    warnings.push(
      `Muted labels may be hard to read (${mutedContrast.toFixed(1)}:1 on surface; aim for >= 3.0:1).`
    );
  }

  return {
    ok: true,
    theme: {
      id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : slugifyThemeId(name),
      name,
      colors,
      stackPalette,
      deskPattern,
      cardElevation,
      cornerStyle,
      fontStyle,
      stylePreset,
      builtIn: false,
    },
    errors,
    warnings,
  };
}

export function deriveCssVariables(theme: DeskTheme): Record<string, string> {
  const { colors, cardElevation, cornerStyle, fontStyle } = theme;
  const stylePreset: DeskStylePreset = theme.stylePreset ?? "studio";
  const isDarkDesk = relativeLuminance(colors.deskBg) < 0.25;
  const isDarkChrome = relativeLuminance(colors.chromeBg) < 0.25;
  const onAccent =
    relativeLuminance(colors.accent) > 0.42 ? "#141B26" : "#FFFFFF";

  const surfaceHover = mixHex(colors.surface, colors.ink, isDarkDesk ? 0.08 : 0.05);
  const noteBorder = mixHex(colors.noteBg, colors.noteInk, 0.22);
  const deskPatternColor = hexWithAlpha(colors.ink, isDarkDesk ? 0.1 : 0.085);
  const accentSoft = hexWithAlpha(colors.accent, isDarkDesk ? 0.2 : 0.13);
  const dangerSoft = hexWithAlpha(colors.danger, isDarkDesk ? 0.2 : 0.12);

  // Chrome-aware tokens so a dark command bar (e.g. Architect's Blotter Light)
  // always gets high-contrast labels, counts, and button surfaces.
  const chromeInk = isDarkChrome ? "#F1F5F9" : colors.ink;
  const chromeMuted = isDarkChrome ? "#9BA8BC" : colors.muted;
  const chromeBorder = isDarkChrome
    ? "rgba(255, 255, 255, 0.14)"
    : mixHex(colors.chromeBg, colors.ink, 0.14);
  const chromeHover = isDarkChrome
    ? "rgba(255, 255, 255, 0.09)"
    : hexWithAlpha(colors.ink, 0.06);
  const chromeBtnBg = isDarkChrome
    ? mixHex(colors.chromeBg, "#FFFFFF", 0.08)
    : colors.cardBg;
  const chromeAccent =
    isDarkChrome && relativeLuminance(colors.accent) < 0.25
      ? "#7BA7F0"
      : colors.accent;
  const chromeAccentSoft = hexWithAlpha(chromeAccent, isDarkChrome ? 0.24 : 0.14);

  const shadows: Record<CardElevation, { rest: string; lift: string }> = {
    flat: {
      rest: "none",
      lift: isDarkDesk
        ? "0 8px 22px rgba(0, 0, 0, 0.48)"
        : "0 6px 16px rgba(15, 23, 42, 0.12)",
    },
    soft: {
      rest: isDarkDesk
        ? "0 2px 4px rgba(0, 0, 0, 0.36), 0 8px 18px -6px rgba(0, 0, 0, 0.48)"
        : stylePreset === "studio"
          ? "0 1px 1px rgba(70, 50, 30, 0.14), 0 6px 14px -4px rgba(70, 50, 30, 0.16)"
          : "0 2px 6px rgba(15, 23, 42, 0.07), 0 1px 2px rgba(15, 23, 42, 0.05)",
      lift: isDarkDesk
        ? "0 14px 30px rgba(0, 0, 0, 0.56)"
        : stylePreset === "studio"
          ? "0 2px 4px rgba(70, 50, 30, 0.16), 0 14px 28px -6px rgba(70, 50, 30, 0.22)"
          : "0 12px 24px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.07)",
    },
    crisp: {
      rest:
        stylePreset === "blocks"
          ? isDarkDesk
            ? "0 3px 0 rgba(0, 0, 0, 0.48), 0 6px 14px rgba(0, 0, 0, 0.32)"
            : "0 3px 0 rgba(31, 41, 55, 0.12), 0 4px 10px rgba(31, 41, 55, 0.06)"
          : isDarkDesk
            ? "0 2px 0 rgba(0, 0, 0, 0.45), 0 4px 10px rgba(0, 0, 0, 0.28)"
            : "0 2px 6px rgba(15, 23, 42, 0.08), 0 1px 2px rgba(15, 23, 42, 0.05)",
      lift: isDarkDesk
        ? "0 14px 30px rgba(0, 0, 0, 0.6)"
        : "0 12px 26px rgba(15, 23, 42, 0.18)",
    },
  };

  const radii: Record<CornerStyle, { sm: string; md: string }> = {
    sharp: { sm: "4px", md: "5px" },
    rounded: { sm: "6px", md: "8px" },
    soft: { sm: "8px", md: "12px" },
  };

  const fonts: Record<FontStyle, string> = {
    sans: stylePreset === "fluent" ? "var(--font-fluent)" : "var(--font-sans)",
    editorial: "var(--font-editorial)",
    mono: "var(--font-mono)",
  };

  const displayFont =
    stylePreset === "studio" || stylePreset === "blocks"
      ? "var(--font-display)"
      : fonts[fontStyle];

  const motionEase =
    stylePreset === "studio" || stylePreset === "blocks"
      ? "cubic-bezier(0.34, 1.4, 0.64, 1)"
      : "cubic-bezier(0.22, 1, 0.36, 1)";

  // Theme-adaptive artwork tokens (v1.6 settled design: v15 Soft Pocket + bespoke SVG family)
  const artPalettes: Record<
    DeskStylePreset,
    {
      light: {
        folderBack: string;
        folderTop: string;
        folderBot: string;
        folderStroke: string;
        zipTop: string;
        zipBot: string;
        zipStroke: string;
        zipMetal: string;
      };
      dark: {
        folderBack: string;
        folderTop: string;
        folderBot: string;
        folderStroke: string;
        zipTop: string;
        zipBot: string;
        zipStroke: string;
        zipMetal: string;
      };
    }
  > = {
    studio: {
      light: {
        folderBack: "#7A9E84",
        folderTop: "#E8C69C",
        folderBot: "#D4A974",
        folderStroke: "#9E7A4D",
        zipTop: "#6A7585",
        zipBot: "#4F5866",
        zipStroke: "#3B424D",
        zipMetal: "#E6C07B",
      },
      dark: {
        folderBack: "#5B7D65",
        folderTop: "#C7A47B",
        folderBot: "#A88459",
        folderStroke: "#7E603C",
        zipTop: "#5C687A",
        zipBot: "#424C5C",
        zipStroke: "#2E3642",
        zipMetal: "#E6C07B",
      },
    },
    blotter: {
      light: {
        folderBack: "#64748B",
        folderTop: "#DDD6C9",
        folderBot: "#C6BCAE",
        folderStroke: "#8F8577",
        zipTop: "#526075",
        zipBot: "#3B4657",
        zipStroke: "#2A3340",
        zipMetal: "#E2E8F0",
      },
      dark: {
        folderBack: "#526278",
        folderTop: "#9AA4B2",
        folderBot: "#7D8796",
        folderStroke: "#5A6370",
        zipTop: "#4B586B",
        zipBot: "#364050",
        zipStroke: "#252C38",
        zipMetal: "#CBD5E1",
      },
    },
    blocks: {
      light: {
        folderBack: "#D99B00",
        folderTop: "#FFD14D",
        folderBot: "#F4B400",
        folderStroke: "#B88100",
        zipTop: "#FF8585",
        zipBot: "#E85B5B",
        zipStroke: "#C94444",
        zipMetal: "#FFF5F5",
      },
      dark: {
        folderBack: "#B88400",
        folderTop: "#E5B940",
        folderBot: "#C9981A",
        folderStroke: "#946D0D",
        zipTop: "#E37474",
        zipBot: "#C44E4E",
        zipStroke: "#9E3B3B",
        zipMetal: "#FFE8E8",
      },
    },
    fluent: {
      light: {
        folderBack: "#D4A13F",
        folderTop: "#F8D88A",
        folderBot: "#E6B959",
        folderStroke: "#B88B32",
        zipTop: "#689FD9",
        zipBot: "#4980BD",
        zipStroke: "#366499",
        zipMetal: "#F0F6FC",
      },
      dark: {
        folderBack: "#AF8432",
        folderTop: "#D9B664",
        folderBot: "#BC9440",
        folderStroke: "#8C6B28",
        zipTop: "#5587BE",
        zipBot: "#3D6A9E",
        zipStroke: "#2C4F78",
        zipMetal: "#DCEAF7",
      },
    },
  };

  const art = artPalettes[stylePreset][isDarkDesk ? "dark" : "light"];
  const cardArtBg = mixHex(colors.cardBg, colors.deskBg, isDarkDesk ? 0.35 : 0.48);
  const cardFolderSheet = isDarkDesk ? "#E6E1D8" : "#FFFDF9";
  const cardGenericTop = mixHex(colors.cardBg, colors.border, isDarkDesk ? 0.28 : 0.22);
  const cardGenericBot = mixHex(colors.cardBg, colors.border, isDarkDesk ? 0.45 : 0.42);

  return {
    "--desk-bg": colors.deskBg,
    "--desk-pattern-color": deskPatternColor,
    "--chrome-bg": colors.chromeBg,
    "--chrome-ink": chromeInk,
    "--chrome-muted": chromeMuted,
    "--chrome-border": chromeBorder,
    "--chrome-hover": chromeHover,
    "--chrome-btn-bg": chromeBtnBg,
    "--chrome-accent": chromeAccent,
    "--chrome-accent-soft": chromeAccentSoft,
    "--surface": colors.surface,
    "--surface-hover": surfaceHover,
    "--card-bg": colors.cardBg,
    "--note-bg": colors.noteBg,
    "--note-border": noteBorder,
    "--ink": colors.ink,
    "--muted": colors.muted,
    "--note-ink": colors.noteInk,
    "--border": colors.border,
    "--accent": colors.accent,
    "--on-accent": onAccent,
    "--accent-soft": accentSoft,
    "--danger": colors.danger,
    "--danger-soft": dangerSoft,
    "--card-shadow": shadows[cardElevation].rest,
    "--card-shadow-lift": shadows[cardElevation].lift,
    "--radius-sm": radii[cornerStyle].sm,
    "--radius-md": radii[cornerStyle].md,
    "--font-ui": fonts[fontStyle],
    "--font-heading": displayFont,
    "--motion-ease": motionEase,
    "--card-art-bg": cardArtBg,
    "--card-folder-back": art.folderBack,
    "--card-folder-top": art.folderTop,
    "--card-folder-bot": art.folderBot,
    "--card-folder-stroke": art.folderStroke,
    "--card-folder-sheet": cardFolderSheet,
    "--card-zip-top": art.zipTop,
    "--card-zip-bot": art.zipBot,
    "--card-zip-stroke": art.zipStroke,
    "--card-zip-metal": art.zipMetal,
    "--card-audio-top": isDarkDesk ? "#6E5EA8" : "#8070BF",
    "--card-audio-bot": isDarkDesk ? "#544687" : "#6253A1",
    "--card-audio-stroke": isDarkDesk ? "#3F3369" : "#4D3F85",
    "--card-video-top": isDarkDesk ? "#B55D6E" : "#CC6B7D",
    "--card-video-bot": isDarkDesk ? "#944656" : "#AD5264",
    "--card-video-stroke": isDarkDesk ? "#733441" : "#8C3E4E",
    "--card-sheet-top": isDarkDesk ? "#3C8567" : "#4AA37F",
    "--card-sheet-bot": isDarkDesk ? "#2C6950" : "#358464",
    "--card-sheet-stroke": isDarkDesk ? "#204F3C" : "#27664C",
    "--card-slide-top": isDarkDesk ? "#BF764B" : "#D98A5B",
    "--card-slide-bot": isDarkDesk ? "#9E5C35" : "#BA6E42",
    "--card-slide-stroke": isDarkDesk ? "#7D4728" : "#965630",
    "--card-doc-top": isDarkDesk ? "#4C73AD" : "#5D89C9",
    "--card-doc-bot": isDarkDesk ? "#395A8C" : "#446EAD",
    "--card-doc-stroke": isDarkDesk ? "#2A446B" : "#33558A",
    "--card-generic-top": cardGenericTop,
    "--card-generic-bot": cardGenericBot,
    "--card-generic-stroke": colors.border,
  };
}

export function applyThemeToDocument(theme: DeskTheme): void {
  const vars = deriveCssVariables(theme);
  const root = document.documentElement;
  const isDarkDesk = relativeLuminance(theme.colors.deskBg) < 0.25;
  root.dataset.deskStyle = theme.stylePreset ?? "studio";
  root.dataset.deskAppearance = theme.appearance ?? (isDarkDesk ? "dark" : "light");
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
}
