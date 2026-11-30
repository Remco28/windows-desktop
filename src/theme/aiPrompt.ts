export function buildAiThemePrompt(): string {
  return `Create a custom JSON theme for "Desktop by Teamremco", a calm spatial Windows desktop workbench.

Describe the vibe I want here: [REPLACE THIS WITH YOUR VIBE, e.g. "warm Japanese stationery desk with cedar and cream paper" or "midnight studio desk with muted amber accents"]

Return ONLY valid JSON matching this exact schema (no extra keys, all colors 6-digit hex):
{
  "name": "Short Theme Name",
  "colors": {
    "deskBg": "#EFECE6",
    "chromeBg": "#E6E2DA",
    "surface": "#FAF8F4",
    "cardBg": "#FFFFFF",
    "noteBg": "#FDF5D7",
    "ink": "#221F1A",
    "muted": "#6B645A",
    "noteInk": "#3B3318",
    "border": "#D4CEC3",
    "accent": "#2D66C8",
    "danger": "#C23B2B"
  },
  "stackPalette": ["#C4633E", "#3B6FD8", "#3D8B68", "#8E5EC2", "#C9922B"],
  "deskPattern": "dots",
  "cardElevation": "soft",
  "cornerStyle": "rounded",
  "fontStyle": "sans"
}

Rules:
- Keep WCAG contrast >= 4.5:1 for ink on cardBg, ink on surface, and noteInk on noteBg.
- deskPattern: one of "none", "dots", "grid", "grain".
- cardElevation: one of "flat", "soft", "crisp".
- cornerStyle: one of "sharp", "rounded", "soft".
- fontStyle: one of "sans", "editorial", "mono".
- Keep the desk surface calm and legible for reading file titles and document previews.`;
}
