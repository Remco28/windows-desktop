# Desktop by Teamremco

A calm, tactile, spatial Windows 11 desktop workbench backed directly by your real `Desktop` folder.

Built with **Tauri v2 (Rust)** + **React + TypeScript + Vite**.

---

## Core Ideas

- **Dedicated Taskbar App (Ultrawide & Snap Friendly):** Resizable window that remembers its exact size and position, works cleanly with Windows 11 Snap Layouts (`Win+Z`) and ultrawide monitors while keeping the taskbar visible, and summons/minimizes from anywhere via a customizable global hotkey (default `Alt+Space`).
- **Resolution-Independent Spatial Layout:** Stores Desk positions as normalized `(0..1)` coordinates while keeping card sizes and personally nudged stack offsets in exact pixels—so layouts adapt cleanly across laptops, Snap halves, and ultrawides with zero scrolling and zero off-screen loss.
- **Filesystem-First & OneDrive Safe:** Operates directly on your Windows `Desktop` (including OneDrive Desktop) without triggering unwanted downloads of online-only cloud placeholders (`FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS`). Double-clicking a real subfolder opens Windows File Explorer; double-clicking a file opens its default Windows app.
- **Offset Stacks & Multi-Select:** Select multiple files with `Ctrl+Click`, `Shift+Click`, or lasso-drag, move them together, drop them straight onto an existing Stack, or press `G` to bundle them into a new Stack. Clicking once focuses a Stack so you can manually nudge peeking cards (or pull one out to detach) without disturbing their layer order.
- **Stacks as Spaces (Tabs):** Double-click any Stack to open it in its own Chrome-style tab with an independent expanded canvas.
- **Auto-Reveal Filing Cabinets (OneDrive, Google Drive & WSL):** Pin any frequently visited destination folder (local NTFS, OneDrive, Google Drive `G:\`, or WSL `\\wsl.localhost\...`) via the top-bar **Cabinets** popover. While idle, your Desk stays 100% unobstructed; the instant you drag a card, multi-selection, or Stack, tactile Filing Cabinets with labels above each drawer peek up from the bottom edge. Drop to move files flat (default), hold `Ctrl` to copy, or hold `Shift` on a Stack to move it wrapped in a subfolder named after the Stack—with cross-volume safety and 1-click **Undo Move**.
- **Clean Scannable Desk Right-Click Menus & Windows Shell Access:** Right-clicking any Card or Stack opens a fast, theme-matched Desk menu with a 5-icon top Quick Bar (`Peek | Copy | Cut | Rename | Delete` for cards; `Tab | Copy | Cut | Rename | Ungroup` for stacks), quiet text rows grouped under uppercase micro-sections, a lean de-duplicated Stack menu, and a **Send to Folder…** flyout with 1-click access to your Pinned Filing Cabinets. Need standard Windows Shell options (OneDrive, Tailscale, 7-Zip, Defender, Properties)? Hold `Shift+Right-Click` or click the subtle **Windows Menu…** row at the bottom. Real Windows `CF_HDROP` clipboard (`Ctrl+C`, `Ctrl+X`, `Ctrl+V`) works bidirectionally with Windows File Explorer, plus inline `F2` rename, **Show in File Explorer**, and native drag-in from File Explorer onto the Desk.
- **Unsorted Drawer & Zero-Overlap Tabletop:** On cluttered desktops (30–100+ files), recent items stay neatly spaced on your Desk with zero overlap while older backlog tucks quietly into the off-table **Unsorted Drawer** (nothing moves on disk). Includes 1-click **Sweep >30d to Drawer**, age/type sorting, and automatic pileup recovery.
- **Rapid Triage Mode ("Inbox Zero" for Desktop):** Step through cluttered files one crisp preview at a time (including PDF pages) with instant hotkeys (`1`–`9` to assign to a Stack, 1-click filing into real Desktop folders, `K` Keep on Desk, `S` Skip, `Del` Recycle Bin).
- **Zero-API-Key AI Stack Organizer:** Copies only filenames, types, and ages into a prompt for ChatGPT or Claude, previews the proposed virtual Stacks, and applies them with full `Ctrl+Z` undo.
- **Calm Center Arrival:** New files saved to `Desktop` (and waking snoozed stacks) quietly land in an open non-overlapping slot near the center of the Desk so you notice them and slide them where they belong.
- **Snoozing Stacks:** Put a Stack away for hours, days, a week, or until a specific date/time. When time is up, it wakes back toward the center of the Desk.
- **Inline Notes:** Drop quick plain-text/Markdown Notes onto the Desk or right inside a Stack—saved as real `note-*.md` files on disk.
- **Universal Spacebar Peek & Crafted Card Previews:** Tactile **Soft Pocket** folder cards with theme-adaptive palettes (Sage & Oak, Sun-Gold, Slate Linen, Fluent Gold) and item counts; **Clean Paper + Quiet Mono Corner Mark** card previews for Markdown (raw `#`/`**` stripped, soft bottom fade), CSV/TSV miniature tables, and code/text files; bespoke SVG card artwork for ZIP/7Z/RAR archives, audio files, and generic fallbacks; bundled PDF.js renders page-1 thumbnails on local PDF cards and scrollable multi-page previews in `Space` **Peek**; crisp native Peek previews for Word (`.docx`), Excel (`.xlsx` with sheet tabs), CSV/TSV tables, formatted Markdown (`.md`), sandboxed HTML (`.html`), PowerPoint (`.pptx`), ZIP archive listings (`.zip`), inline video/audio playback (`.mp4`, `.webm`, `.mp3`, `.wav`), and full-res images (`.png`, `.jpg`, `.svg`); real Win32 Shell icons render on `.lnk` shortcuts; one-click global or per-Stack/Card **Previews** privacy toggle.
- **Token-Driven Theme Engine + AI Theme Creator:** 4 Team Remco–derived Style Families in Light & Dark (*Studio Table*, *Architect's Blotter*, *Sunlit Blocks*, *Windows 11 Crisp*), 3 card size presets (*Compact / Standard / Roomy*), and a zero-API-key **Copy AI Prompt → Paste JSON** live-preview theme importer with WCAG contrast checks.

---

## Keyboard Shortcuts

| Action | Shortcut |
| :--- | :--- |
| Peek selected Card / top Card of focused Stack | `Space` |
| Open focused Stack in Tab / open selected File | `Enter` |
| Move selected Card(s) to Recycle Bin | `Delete` |
| Toggle Drawer / Snoozed / Cabinets | `D` / `S` / `C` |
| Close Peek / Popover / Unfocus / Clear Selection | `Esc` |
| Multi-select Cards | `Ctrl+Click` / `Shift+Click` / Lasso / `Ctrl+A` |
| Copy / Cut / Paste Files (Windows Explorer clipboard) | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` |
| Rename selected Card or focused Stack | `F2` |
| Open Classic Win32 Shell Right-Click Menu | `Shift+Right-Click` |
| Drop onto Filing Cabinet: Move flat / Copy / Stack as Subfolder | Drop / `Ctrl`+Drop / `Shift`+Drop |
| Group selected Cards into Stack | `G` |
| Move selection in Stack Tab (or loose Desk) / Extend | `↑` `↓` `←` `→` / `Shift+Arrow` / `Home` / `End` |
| Open selected Card | `Enter` |
| Cycle (riffle) top Card of focused Stack | `Alt+↑` / `Alt+↓` (or `↑`/`↓`/`←`/`→`, `PageUp`/`PageDown`) |
| Set selected Card as Top of Stack / Send to Back | `Ctrl+]` / `Ctrl+[` |
| Bring Forward / Send Backward (inside Stack or on Desk) | `]` / `[` |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`) |
| Close active Stack Tab | `Ctrl+W` |
| Global Summon / Minimize (Windows) | `Alt+Space` *(customizable in Settings)* |

---

## Development

```bash
# Install frontend dependencies
npm install

# Run browser preview mode (uses MockDeskBackend with localStorage persistence)
npm run dev

# Run TypeScript checks, unit tests, and production bundle
npm run typecheck
npm test
npm run build

# Run native Tauri v2 desktop app (requires Rust + Windows 11 WebView2)
npm run tauri dev

# Build Windows 11 NSIS (.exe) & MSI installers
npm run tauri build
```

Automated Windows 11 installer builds run on every push to `main` via [`.github/workflows/build-windows.yml`](./.github/workflows/build-windows.yml).

---

## What the Installer Changes (Clean-Install Footprint)

Desktop by Teamremco uses a per-user Windows installer (`currentUser` NSIS / MSI) that requires no system-wide modifications and **never alters or deletes your files on `Desktop` during install, upgrade, or uninstall**.

| Change | Location | Category | Removed on Uninstall |
| :--- | :--- | :--- | :--- |
| Application binaries | `%LOCALAPPDATA%\Desktop\` (or MSI `Program Files\Desktop\`) | App files | Yes — removed automatically by installer |
| Start Menu & Uninstall entry | Per-user Start Menu & `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\...` | Registration | Yes — removed automatically by uninstaller |
| WebView2 runtime cache | `%LOCALAPPDATA%\com.teamremco.desktop\EBWebView\` | Cache | Yes — safe to remove; regenerated on launch |
| Desk layout, stacks, snoozes, settings, custom themes & thumbnail cache | `%APPDATA%\Teamremco\Desktop\` (`desks\`, `themes\`, `settings.json`, `cache\thumbs\`) | User app data | Kept by default on upgrade; delete `%APPDATA%\Teamremco\Desktop\` to remove all saved layouts and themes |
| User's `Desktop` files, folders & `.md` Notes | `C:\Users\<you>\Desktop\` | User data | **Never touched** by installer or uninstaller |

---

## Docs

- Product & Interface Spec: [`docs/DESIGN.md`](./docs/DESIGN.md)
- Brand & Style System: [`docs/BRAND.md`](./docs/BRAND.md)
- Architecture & Build Plan: [`docs/PLAN.md`](./docs/PLAN.md)
- Standalone Concept Mockup: [`docs/mockup.html`](./docs/mockup.html)
