import type { DeskStylePreset, DeskTheme } from "./schema";

export interface StyleFamilyInfo {
  id: DeskStylePreset;
  name: string;
  tagline: string;
  lightId: string;
  darkId: string;
}

export const STYLE_FAMILIES: StyleFamilyInfo[] = [
  {
    id: "studio",
    name: "Studio Table",
    tagline: "Warm Team Remco craft, cut-paper depth, Baloo 2 + Figtree",
    lightId: "studio-light",
    darkId: "studio-dark",
  },
  {
    id: "blotter",
    name: "Architect's Blotter",
    tagline: "Ink command rail, stone drafting grid, crisp 4px precision",
    lightId: "blotter-light",
    darkId: "blotter-dark",
  },
  {
    id: "blocks",
    name: "Sunlit Blocks",
    tagline: "Mist folder tabs, shape-sorter stack trays, tactile ledges",
    lightId: "blocks-light",
    darkId: "blocks-dark",
  },
  {
    id: "fluent",
    name: "Windows 11 Crisp",
    tagline: "Clean Mica neutrals and native Fluent clarity",
    lightId: "fluent-light",
    darkId: "fluent-dark",
  },
];

export const STARTER_THEMES: DeskTheme[] = [
  /* 1. Very Team Remco — Studio Table (Default) */
  {
    id: "studio-light",
    name: "Studio Table",
    tagline: "Warm Sand & crisp white paper",
    stylePreset: "studio",
    appearance: "light",
    builtIn: true,
    colors: {
      deskBg: "#F8F5EE",
      chromeBg: "#EFEAE0",
      surface: "#FFFDF9",
      cardBg: "#FFFFFF",
      noteBg: "#FFE8C0",
      ink: "#1F2937",
      muted: "#5B626D",
      noteInk: "#4D3704",
      border: "#E4DDD0",
      accent: "#2C6DD7",
      danger: "#C14749",
    },
    stackPalette: ["#FF6B6B", "#3B82F6", "#10B981", "#F4B400", "#8B5CF6"],
    deskPattern: "dots",
    cardElevation: "soft",
    cornerStyle: "soft",
    fontStyle: "sans",
  },
  {
    id: "studio-dark",
    name: "Studio Table (Night)",
    tagline: "Workshop at night with softened Team Remco accents",
    stylePreset: "studio",
    appearance: "dark",
    builtIn: true,
    colors: {
      deskBg: "#161D29",
      chromeBg: "#111722",
      surface: "#1F2937",
      cardBg: "#232E3F",
      noteBg: "#43330A",
      ink: "#EDE8DE",
      muted: "#9CA3AF",
      noteInk: "#F7D783",
      border: "#323D50",
      accent: "#7BA7F0",
      danger: "#F2908A",
    },
    stackPalette: ["#F2908A", "#7BA7F0", "#5CC9A0", "#F2C35B", "#B39DDB"],
    deskPattern: "dots",
    cardElevation: "soft",
    cornerStyle: "soft",
    fontStyle: "sans",
  },

  /* 2. Serious Person — Architect's Blotter */
  {
    id: "blotter-light",
    name: "Architect's Blotter",
    tagline: "Cool stone grid grounded by an Ink command rail",
    stylePreset: "blotter",
    appearance: "light",
    builtIn: true,
    colors: {
      deskBg: "#EAEFF5",
      chromeBg: "#141B26",
      surface: "#F8FAFC",
      cardBg: "#FFFFFF",
      noteBg: "#FFFBEB",
      ink: "#0F172A",
      muted: "#475569",
      noteInk: "#422F06",
      border: "#CBD5E1",
      accent: "#2563EB",
      danger: "#C14749",
    },
    stackPalette: ["#E05252", "#2563EB", "#0E9F6E", "#D99B00", "#6366F1"],
    deskPattern: "grid",
    cardElevation: "crisp",
    cornerStyle: "sharp",
    fontStyle: "sans",
  },
  {
    id: "blotter-dark",
    name: "Architect's Blotter (Dark)",
    tagline: "Obsidian drafting grid with crisp hairline edges",
    stylePreset: "blotter",
    appearance: "dark",
    builtIn: true,
    colors: {
      deskBg: "#0E131C",
      chromeBg: "#080C12",
      surface: "#161F2E",
      cardBg: "#1B2536",
      noteBg: "#2B2514",
      ink: "#F1F5F9",
      muted: "#94A3B8",
      noteInk: "#F5D98B",
      border: "#2A384F",
      accent: "#7BA7F0",
      danger: "#F2908A",
    },
    stackPalette: ["#F2908A", "#7BA7F0", "#5CC9A0", "#F2C35B", "#A5B4FC"],
    deskPattern: "grid",
    cardElevation: "flat",
    cornerStyle: "sharp",
    fontStyle: "sans",
  },

  /* 3. Playful & Fun — Sunlit Blocks */
  {
    id: "blocks-light",
    name: "Sunlit Blocks",
    tagline: "Mist folder bar, tactile block ledges & color-dipped trays",
    stylePreset: "blocks",
    appearance: "light",
    builtIn: true,
    colors: {
      deskBg: "#FAF7F0",
      chromeBg: "#DCE7F3",
      surface: "#FFFDF9",
      cardBg: "#FFFFFF",
      noteBg: "#F4B400",
      ink: "#1F2937",
      muted: "#526071",
      noteInk: "#1F2937",
      border: "#D8D1C2",
      accent: "#068058",
      danger: "#C14749",
    },
    stackPalette: ["#FF6B6B", "#3B82F6", "#10B981", "#F4B400", "#9333EA"],
    deskPattern: "dots",
    cardElevation: "crisp",
    cornerStyle: "soft",
    fontStyle: "sans",
  },
  {
    id: "blocks-dark",
    name: "Sunlit Blocks (Night)",
    tagline: "Night-sky header with luminous wooden-block accents",
    stylePreset: "blocks",
    appearance: "dark",
    builtIn: true,
    colors: {
      deskBg: "#161D29",
      chromeBg: "#24334C",
      surface: "#1F2937",
      cardBg: "#243042",
      noteBg: "#F2C35B",
      ink: "#EDE8DE",
      muted: "#A3B1C6",
      noteInk: "#161D29",
      border: "#384862",
      accent: "#5CC9A0",
      danger: "#F2908A",
    },
    stackPalette: ["#F2908A", "#7BA7F0", "#5CC9A0", "#F2C35B", "#C084FC"],
    deskPattern: "dots",
    cardElevation: "crisp",
    cornerStyle: "soft",
    fontStyle: "sans",
  },

  /* 4. Safe Native — Windows 11 Crisp */
  {
    id: "fluent-light",
    name: "Windows 11 Crisp",
    tagline: "Clean Mica neutral canvas with native Fluent blue",
    stylePreset: "fluent",
    appearance: "light",
    builtIn: true,
    colors: {
      deskBg: "#F3F5F9",
      chromeBg: "#E7ECF3",
      surface: "#FFFFFF",
      cardBg: "#FFFFFF",
      noteBg: "#FFF8D6",
      ink: "#1A1C1E",
      muted: "#545D69",
      noteInk: "#3A320C",
      border: "#D8DFE9",
      accent: "#0067C0",
      danger: "#C42B1C",
    },
    stackPalette: ["#0067C0", "#0F7B0F", "#C42B1C", "#881798", "#9D5D00"],
    deskPattern: "none",
    cardElevation: "soft",
    cornerStyle: "rounded",
    fontStyle: "sans",
  },
  {
    id: "fluent-dark",
    name: "Windows 11 Crisp (Dark)",
    tagline: "Native Windows 11 dark Mica with crisp Fluent contrast",
    stylePreset: "fluent",
    appearance: "dark",
    builtIn: true,
    colors: {
      deskBg: "#1C1F24",
      chromeBg: "#15181C",
      surface: "#262A32",
      cardBg: "#2B303A",
      noteBg: "#3A341C",
      ink: "#F3F5F8",
      muted: "#9BA3B0",
      noteInk: "#F6E9B2",
      border: "#383F4C",
      accent: "#60CDFF",
      danger: "#FF99A4",
    },
    stackPalette: ["#60CDFF", "#6CCB5F", "#FF99A4", "#D09CFA", "#FCE100"],
    deskPattern: "none",
    cardElevation: "soft",
    cornerStyle: "rounded",
    fontStyle: "sans",
  },
];

export const DEFAULT_THEME_ID = STARTER_THEMES[0].id;

const LEGACY_THEME_MAP: Record<string, string> = {
  "warm-desk-mat": "studio-light",
  "matte-dark": "studio-dark",
  "crisp-paper": "fluent-light",
  "drafting-slate": "blotter-dark",
};

/** Maps legacy starter theme IDs seamlessly to the new 4-family presets while preserving custom themes. */
export function resolveThemeId(
  themeId: string | undefined | null,
  availableThemes: DeskTheme[] = STARTER_THEMES
): string {
  if (!themeId) return DEFAULT_THEME_ID;
  const mapped = LEGACY_THEME_MAP[themeId] ?? themeId;
  if (availableThemes.some((t) => t.id === mapped)) {
    return mapped;
  }
  return DEFAULT_THEME_ID;
}
