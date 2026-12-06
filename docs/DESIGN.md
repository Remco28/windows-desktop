# Desktop by Teamremco — Product & Interface Design

> **Status:** Design locked for visual mockup & v1 build  
> **App Name:** Desktop *(by Teamremco)*  
> **Target OS:** Windows 11 (primary)  
> **Tech Stack:** Tauri v2 (Rust backend + TypeScript / React frontend)

---

## 1. Core Thesis

The default desktop in Windows (and macOS/GNOME/etc.) fails because it conflates three incompatible jobs—wallpaper display, app launcher, and literal filesystem folder—and then hides the entire surface behind open windows.

**Desktop by Teamremco** reimagines the desktop as a **dedicated, taskbar-accessible spatial workbench**:
- Calm, legible, and free of decorative clutter.
- Modeled on how people actually use a physical desk: new items land in the middle, organized piles sit around the desk with personally offset peeking edges, quick paper notes live right inside piles, and non-urgent piles can be snoozed until they matter.
- Grounded directly in the real filesystem (`~/Desktop`) with zero proprietary lock-in.

---

## 2. Vocabulary ("One Word Per Thing")

Use these exact terms consistently in UI labels, tooltips, menus, code, and docs:

| Term | Meaning |
| :--- | :--- |
| **Desk** | The home workspace canvas representing `Desktop`. |
| **Card** | A single file, subfolder, shortcut, or note placed on the Desk or inside a Stack. |
| **Stack** | A user-created virtual group of Cards with a label, optional colored tab edge, and 3 switchable view modes (`Stacked`, `Loose`, `Fanned`). |
| **Note** | A lightweight sticky-note / scratchpad Card saved as a real `.md` / `.txt` file on disk. |
| **Tab** | A dedicated workspace view opened for a Stack (alongside the pinned `Desk` home tab). |
| **Peek** | The frameless `Space`-triggered preview overlay for any selected Card. |
| **Snooze** | Temporarily hiding a Stack (or Card) until a chosen duration or date, when it wakes toward the center of the Desk. |
| **Stack Views** | Per-Stack Desk layouts: **Stacked** (default compact paper pile), **Loose** (organic askew pile with peeking/stuck-out cards), and **Fanned** (classic diagonal cascade). |

---

## 3. Window, Display & Guiding Principles

- **Dedicated App, Not a Shell Hack:** Pinned to the Windows taskbar, with a **customizable global hotkey** to summon or dismiss from anywhere.
- **Work-Area Full Display (Non-Resizable):** Fills the display work area **above the Windows taskbar** so the taskbar stays always visible and clickable for managing open files/apps. Window is non-resizable so spatial coordinates stay stable.
- **Single Display Only:** Opens on one display (no separate desktop surfaces per monitor).
- **Filesystem-First:** Operates directly on the real `Desktop` folder. Files stay normal files on disk; layout coordinates, virtual Stacks, labels, colors, snooze schedules, and themes live in `%APPDATA%\Teamremco\Desktop\`.
- **Not a File Manager:** Double-clicking a real subfolder Card opens **Windows File Explorer**.
- **No Feature Bloat:** Every control earns its place.

### Explicit Non-Goals
- **No decorative wallpaper:** Surface aesthetics come from calm, legible theme tokens—never background photos.
- **No hiding `.lnk` shortcuts:** Shortcuts appear as regular Cards so unused ones remind you to remove them, and needed ones can be managed or stacked like anything else.

---

## 4. Core Features & Interaction Model

### A. Spatial Canvas & Offset Stacks
- **Uniform Card Proportions:** File/folder Cards share a clean uniform proportion by default so users never have to micromanage icon sizes. Notes use a compact square note proportion.
- **Overlap-to-Group (Hover-Hold + Lasso):**
  - Drag Card A onto Card B and **hover-hold (~400 ms)** → target highlights → release to form a Stack.
  - Dragging a Card onto an **existing Stack** adds it immediately at the dropped offset.
  - Drag a **lasso selection box** across multiple Cards → press `G` (or choose **Group into Stack**).
- **Option A — Move Stack vs. Nudge Individual Card:**
  - Dragging an **unselected Stack** (or dragging a Stack's **label bar** at any time) moves the **entire Stack** together.
  - Clicking a Stack once **focuses** it → switch between **Stacked** (default compact paper pile), **Loose** (organic askew pile where you can drag peeking cards or pop buried cards out via the card-list popover), and **Fanned** (classic diagonal cascade). Dragging a Card past the Stack's pull-out threshold removes it from the Stack; nudging a card inside a `Stacked` pile naturally switches it to `Loose` mode.
  - Clicking a Stack's count pill opens a compact, filterable card-list popover with 1-click **Set as Top**, **Stick Out / Tuck In**, and **Peek**; focused Stacks also offer prev/next riffle buttons (`Alt+↑`/`↓` or arrow keys) to leaf through the pile right on the Desk.
  - Inside a **Stack Tab**, full cursor navigation (`↑`/`↓`/`←`/`→`, `Shift+Arrow`, `Home`/`End`, `Enter` to open, `Space` to Peek) works alongside **Set as Top of Stack** (right-click menu, subbar button, or `Ctrl+]`) and a subtle `"Top"` badge on the active cover card.
- **Z-Order (Bringing Forward & Back):**
  - On the Desk, clicking or dragging any loose Card or Stack brings it to the front.
  - Inside a focused Stack, clicking/nudging a peeking Card **preserves its current layer** so bottom papers don't accidentally bury top Notes.
  - Explicit layer ordering via right-click menu (*Bring to Front*, *Bring Forward*, *Send Backward*, *Send to Back*) and keyboard shortcuts (`]` / `[` one step, `Ctrl+]` / `Ctrl+[` front/back).
- **Stack Labels & Colored Tab Edge:** Every Stack has an editable label and an optional thin colored tab edge for fast peripheral scanning.
- **Virtual by Default, Optional Real Subfolder:** Stacks are virtual metadata groups by default. Users can explicitly run **Move Stack to Subfolder…** to consolidate all items in a Stack into a real folder on disk.
- **Real Subfolders:** Existing subfolders on `Desktop` are regular Cards—never auto-converted into Stacks—and can be placed *inside* a Stack.

### B. Double-Click & Keyboard Actions
- **Double-click File Card:** Open in default Windows app.
- **Double-click Subfolder Card:** Open in Windows File Explorer.
- **Double-click Stack:** Open the Stack in its own **Tab**.
- **Select Card + `Space`:** Toggle **Peek** overlay (`Space` or `Esc` closes).
- **`Esc`:** Predictable single-job back-out (close Peek/popover → unfocus Stack → clear selection).

### C. Stacks as Spaces (Tab Bar)
- Top bar holds the pinned **Desk** tab plus open Stack tabs (browser-tab model).
- Inside a Stack's tab, its Cards spread out on their own canvas with an independent expanded layout.
- Creating a Note or dropping a file inside a Stack tab automatically adds it to that Stack.

### D. Center Landing Zone ("Tossed on the Desk")
- Newly detected files (downloads, screenshots, files dropped from other apps) land **in the center of the Desk** with slight natural offsets so you immediately see them and slide them to the right Stack.

### E. Lightweight Notes Inside Stacks
- Quick paper/sticky Notes can live on the Desk or tucked directly inside a Stack, backed by real `.md` / `.txt` files on disk.

### F. Snoozing Stacks
- Snooze a Stack (or Card) for **hours, days, a week, or a specific date**.
- Snoozed items leave the Desk cleanly; a quiet **Snoozed** pill in the top bar lets you inspect or wake them early.
- **Wake-up behavior:** When a snooze expires, the Stack resurfaces **toward the center of the Desk** so it naturally grabs attention.

### G. Live Previews & Privacy Toggle
- Cards render actual content previews (images, Shell thumbnails via `IShellItemImageFactory`, readable text/note snippets).
- Easy to disable previews **globally** (privacy / screen sharing / calm mode) or **per-Stack / per-Card**.

### H. Token-Driven Theme Engine & Copy-Paste AI Themer
- Driven by a compact, strictly-typed **JSON theme schema (~16 semantic keys)** so AI models generate reliable, high-contrast themes on the first try:
  - **11 hex color roles:** `deskBg`, `chromeBg`, `surface`, `cardBg`, `noteBg`, `ink`, `muted`, `noteInk`, `border`, `accent`, `danger` (the app derives hover surfaces, `accentSoft`, dot opacity, and shadows automatically).
  - **5 style knobs:** `stackPalette` (5–6 hex colors), `deskPattern` (`none | dots | grid | grain`), `cardElevation` (`flat | soft | crisp`), `cornerStyle` (`sharp | rounded | soft`), `fontStyle` (`sans | editorial | mono` — all bundled locally).
- **Import Guardrails:** Schema validation with safe fallbacks, live preview before saving, and a WCAG text-contrast check so AI output can never render unreadable text.
- Starter themes serve different tastes (*Warm Desk Mat*, *Matte Dark*, *Crisp Paper*, *Drafting Slate*).
- **AI-Assisted Themer:** Settings includes a **"Copy AI Theme Prompt"** button that copies a concise prompt + JSON schema to clipboard; users paste it into ChatGPT/Claude/Gemini, describe their vibe, and paste/import the resulting JSON directly.

### I. Folder-Agnostic Engine, Desktop-First v1
- Under the hood, a **Desk** is parameterized by any root directory path mapped to its own metadata file in `%APPDATA%\Teamremco\Desktop\desks\<hash>.json`.
- **v1 UX stays narrowly focused on `Desktop`** (opens straight to Windows `Desktop`, zero directory trees or file-manager chrome).
- This leaves a clean future unlock (e.g., a quiet `Desk` tab switcher to open long-term project folders as independent Desks) without rewriting storage or backend code.

### J. Object Age & Freshness *(Deferred / Exploring)*
- Explore an unobtrusive toggleable **Age Lens** only after core desk interactions feel rock-solid.

---

## 5. Design Tokens & Interface Discipline (`desktop-polish`)

- **Typography:** Bundled neutral sans (`Inter` or system fallback in mockup); 4 sizes: `11px` (caption), `13px` (body), `15px` (title), `20px` (display). Two weights: `400` and `600`.
- **Spacing:** Strictly 4 px grid (`4, 8, 12, 16, 24, 32`).
- **Radii:** `4px` (small controls), `8px` (cards/menus/dialogs), `999px` (pills).
- **Controls:** Uniform `30px` control height; outline icons from one family (`16px` menus/bar, `20px` prominent triggers).
- **Motion:** **Short** — crisp `120ms ease` transitions everywhere (no sluggish animations).
- **Color Roles (Theme JSON Schema):**
  - `deskBg`, `deskPattern` (subtle matte grain/dot or none), `chromeBg`, `chromeBorder`
  - `cardBg`, `cardBorder`, `cardShadow`, `noteBg`, `noteBorder`
  - `ink`, `muted`, `accent`, `accentSoft`, `danger`

---

## 6. Exploratory / Future Ideas *(Not in v1)*
- **Virtual Smartphone on the Desk:** Playful optional desk widget holding pinned `.lnk` app shortcuts in a scrollable phone UI.
