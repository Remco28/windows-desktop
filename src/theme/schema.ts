export type DeskPattern = "none" | "dots" | "grid" | "grain";
export type CardElevation = "flat" | "soft" | "crisp";
export type CornerStyle = "sharp" | "rounded" | "soft";
export type FontStyle = "sans" | "editorial" | "mono";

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

export const DEFAULT_STACK_PALETTE = [
  "#C4633E",
  "#3B6FD8",
  "#3D8B68",
  "#8E5EC2",
  "#C9922B",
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
      errors.push(`colors.${key} must be a 6-digit hex color (e.g. "#EFECE6").`);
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
      builtIn: false,
    },
    errors,
    warnings,
  };
}

export function deriveCssVariables(theme: DeskTheme): Record<string, string> {
  const { colors, cardElevation, cornerStyle, fontStyle } = theme;
  const isDarkDesk = relativeLuminance(colors.deskBg) < 0.25;

  const surfaceHover = mixHex(colors.surface, colors.ink, isDarkDesk ? 0.08 : 0.05);
  const noteBorder = mixHex(colors.noteBg, colors.noteInk, 0.22);
  const deskPatternColor = hexWithAlpha(colors.ink, isDarkDesk ? 0.09 : 0.08);
  const accentSoft = hexWithAlpha(colors.accent, isDarkDesk ? 0.2 : 0.13);
  const dangerSoft = hexWithAlpha(colors.danger, isDarkDesk ? 0.2 : 0.12);

  const shadows: Record<CardElevation, { rest: string; lift: string }> = {
    flat: {
      rest: "none",
      lift: isDarkDesk
        ? "0 6px 18px rgba(0, 0, 0, 0.45)"
        : "0 6px 16px rgba(15, 20, 30, 0.12)",
    },
    soft: {
      rest: isDarkDesk
        ? "0 3px 10px rgba(0, 0, 0, 0.34)"
        : "0 2px 6px rgba(24, 20, 14, 0.08), 0 1px 2px rgba(24, 20, 14, 0.05)",
      lift: isDarkDesk
        ? "0 12px 28px rgba(0, 0, 0, 0.52)"
        : "0 10px 24px rgba(24, 20, 14, 0.16), 0 2px 6px rgba(24, 20, 14, 0.08)",
    },
    crisp: {
      rest: isDarkDesk
        ? "0 2px 0 rgba(0, 0, 0, 0.45), 0 4px 10px rgba(0, 0, 0, 0.28)"
        : "0 2px 0 rgba(24, 20, 14, 0.09), 0 3px 8px rgba(24, 20, 14, 0.08)",
      lift: isDarkDesk
        ? "0 14px 30px rgba(0, 0, 0, 0.6)"
        : "0 12px 26px rgba(24, 20, 14, 0.2)",
    },
  };

  const radii: Record<CornerStyle, { sm: string; md: string }> = {
    sharp: { sm: "2px", md: "4px" },
    rounded: { sm: "4px", md: "8px" },
    soft: { sm: "6px", md: "12px" },
  };

  const fonts: Record<FontStyle, string> = {
    sans: "var(--font-sans)",
    editorial: "var(--font-editorial)",
    mono: "var(--font-mono)",
  };

  return {
    "--desk-bg": colors.deskBg,
    "--desk-pattern-color": deskPatternColor,
    "--chrome-bg": colors.chromeBg,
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
    "--accent-soft": accentSoft,
    "--danger": colors.danger,
    "--danger-soft": dangerSoft,
    "--card-shadow": shadows[cardElevation].rest,
    "--card-shadow-lift": shadows[cardElevation].lift,
    "--radius-sm": radii[cornerStyle].sm,
    "--radius-md": radii[cornerStyle].md,
    "--font-ui": fonts[fontStyle],
  };
}

export function applyThemeToDocument(theme: DeskTheme): void {
  const vars = deriveCssVariables(theme);
  const root = document.documentElement;
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
}
