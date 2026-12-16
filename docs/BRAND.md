# Desktop by Team Remco — Brand & Style System

Recorded decisions for Desktop's visual identity and multi-style theme system, born from the parent `teamremco-style` brand kit while tailored for a spatial Windows 11 desktop workbench.

---

## Parent Brand DNA

Desktop inherits its foundational materials, typography, and color discipline from `teamremco-style` (*"making things from simple parts: playful but grown-up, structured but soft, calm, and a little handmade"*):

- **Shared Fonts (bundled SIL OFL variable `.woff2` in `src/assets/fonts/`):**
  - Display: **Baloo 2** (SemiBold 600–700)
  - Interface & Body: **Figtree** (Regular 400, SemiBold 600, `tabular-nums`)
  - Code / Technical metadata: **JetBrains Mono** (Regular 400–600)
- **Shared UI Icons:** [Lucide](https://lucide.dev) (clean rounded stroke geometry, `currentColor`).
- **Shared Core Palette:**
  - Light canvas: Sand `#F8F5EE`, Paper `#FFFDF9`, Ink `#1F2937`, Mist `#DCE7F3`
  - Dark canvas ("workshop at night"): Night `#161D29`, Surface `#1F2937`, Paper `#EDE8DE`
  - Accents: Sun `#F4B400` (`#F2C35B` dark), Sky `#3B82F6` (`#7BA7F0` dark), Coral `#FF6B6B` (`#F2908A` dark), Leaf `#10B981` (`#5CC9A0` dark)

---

## App Icon — Desk Mat & Cards (I-4)

- **Source of truth:** `src-tauri/icons/icon.svg` (also copied to `public/favicon.svg`).
- **Design rationale:** Replaced the original low-contrast pale-on-pale framed icon that disappeared at 24px in the Windows 11 taskbar. **Desk Mat & Cards (I-4)** combines a grounded dark isometric desk mat (Team Remco Night `#253145` → `#141B27` with crisp slate rim `#7387A6`) beneath two offset floating cards: Coral (`#FF7D7D` → `#DE4C4C`) and Warm Paper (`#FFFFFF` → `#EFE9DA`) carrying a Sky spine bar (`#5395FF` → `#2563EB`) and Sun dot (`#F4B400`).
- **Why it works at 24px:** Unmistakable free-form diamond silhouette, strong luminance contrast on both dark and light Windows 11 taskbars, and zero tiny strokes or text lines.
- **Generated outputs:**
  - `src-tauri/icons/icon.ico` — 7 native vector-rendered PNG-in-ICO frames (`16, 24, 32, 48, 64, 128, 256px`)
  - `src-tauri/icons/32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.png` (`512x512`)

---

## 4 Built-in Style Families (Light + Dark Pairs)

All 8 starter themes live in `src/theme/presets.ts`, drive `data-desk-style` + chrome-aware CSS variables via `src/theme/schema.ts`, and are automatically checked for `>= 4.5:1` WCAG text contrast in `src/theme/schema.test.ts`.

| Style Family | `data-desk-style` | Intent | Key Visual Decisions |
| :--- | :--- | :--- | :--- |
| **Studio Table** *(Default)* | `studio` | Very Team Remco | Crisp Sand (`#F8F5EE`) / Night (`#161D29`), pure white cards (no sleepy browns), connected folder tabs in Baloo 2, warm cut-paper shadows, coral/accent bookplate left-rule on Stack labels. |
| **Architect's Blotter** | `blotter` | Serious Person | Cool architectural stone grid (`#EAEFF5`) / Obsidian (`#0E131C`), full-bleed Ink command rail (`#141B26`) with active underline, sharp 4px corners, top-ruled stacked cards, dark flush stack index bars, enamel drawer fronts. |
| **Sunlit Blocks** | `blocks` | Playful & Fun | Mist (`#DCE7F3`) / Night-Cobalt interlocking folder tabs, tactile 3px bottom-ledge block depth, soft color-dipped shape-sorter tray behind Stacks, bold Sun sticky notes (`#F4B400`), painted drawers. |
| **Windows 11 Crisp** | `fluent` | Safe Native | Clean neutral Mica canvas (`#F3F5F9` / `#1C1F24`), Windows Fluent blue (`#0067C0` / `#60CDFF`), connected Mica tabs, understated stack captions. |

### Interface Guardrails (Do Not Reopen Without Asking)

1. **Workspace triggers stay clear and informative:** `Cabinets`, `Drawer`, and `Snoozed` in the top bar keep their icon, label, and live counter across all 4 styles.
2. **No decorative pill clutter:** Avoid turning file extensions, plain captions, or every topbar control into rounded pill badges; let typography, surface contrast, and structure do the work.
3. **Full-bleed card previews:** Document and image previews sit edge-to-edge inside cards without nested inner card borders.
4. **Three-tier card visual hierarchy (v1.6):**
   - **Content-bearing cards** (`.md`, `.txt`, `.csv`/`.tsv`, code/config): Clean padded paper surface with a quiet mono corner type mark (`MD`, `CSV`, `TXT`, etc.), stripped raw Markdown syntax, real miniature tables for CSV/TSV, and a soft bottom fade — never corner-clipped raw text or noisy colored stripes.
   - **Info-bearing cards without visual content** (Folders): **Soft Pocket** curved thumb-notch silhouette with peeking white paper sheet and quiet `tabular-nums` item count, using a **theme-adaptive palette** (Sage & Oak in *Studio Table*, Slate & Linen in *Architect's Blotter*, Sun-Gold in *Sunlit Blocks*, Soft Fluent Gold in *Windows 11 Crisp*, with dark-adapted tones).
   - **Icon-only cards** (Archives, Audio, Video/Office/Code fallbacks, unknown files): Cohesive bespoke SVG icon family on a softly tinted stage with quiet file-size metadata underneath.
5. **Legacy migration:** Saved layouts using older starter IDs (`warm-desk-mat`, `matte-dark`, `crisp-paper`, `drafting-slate`) automatically resolve to their new counterparts via `resolveThemeId()` while custom AI themes remain untouched.
