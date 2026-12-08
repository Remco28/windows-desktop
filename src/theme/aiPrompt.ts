export function buildAiThemePrompt(): string {
  return `Create a custom JSON theme for "Desktop by Team Remco", a calm spatial Windows desktop workbench.

Describe the vibe I want here: [REPLACE THIS WITH YOUR VIBE, e.g. "warm Japanese stationery desk with cedar and cream paper" or "midnight studio desk with muted amber accents"]

Return ONLY valid JSON matching this exact schema (no extra keys, all colors 6-digit hex):
{
  "name": "Short Theme Name",
  "colors": {
    "deskBg": "#F8F5EE",
    "chromeBg": "#EFEAE0",
    "surface": "#FFFDF9",
    "cardBg": "#FFFFFF",
    "noteBg": "#FFE8C0",
    "ink": "#1F2937",
    "muted": "#5B626D",
    "noteInk": "#4D3704",
    "border": "#E4DDD0",
    "accent": "#2C6DD7",
    "danger": "#C14749"
  },
  "stackPalette": ["#FF6B6B", "#3B82F6", "#10B981", "#F4B400", "#8B5CF6"],
  "stylePreset": "studio",
  "deskPattern": "dots",
  "cardElevation": "soft",
  "cornerStyle": "soft",
  "fontStyle": "sans"
}

Rules:
- Keep WCAG contrast >= 4.5:1 for ink on cardBg, ink on surface, and noteInk on noteBg.
- stylePreset: one of "studio" (cut-paper Team Remco), "blotter" (crisp architectural), "blocks" (playful geometric), "fluent" (Windows 11 native).
- deskPattern: one of "none", "dots", "grid", "grain".
- cardElevation: one of "flat", "soft", "crisp".
- cornerStyle: one of "sharp", "rounded", "soft".
- fontStyle: one of "sans", "editorial", "mono".
- Keep the desk surface calm and legible for reading file titles and document previews.`;
}
