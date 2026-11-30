# Desktop by Teamremco

A calm, tactile, spatial Windows 11 desktop workbench backed directly by your real `Desktop` folder.

Built with **Tauri v2 (Rust)** + **React + TypeScript + Vite**.

---

## Core Ideas

- **Dedicated Taskbar App:** Fills the primary display work area cleanly *above* the Windows taskbar (non-resizable so your spatial memory never scrambles; taskbar stays always visible). Summon or tuck away from anywhere via a customizable global hotkey (default `Alt+Space`).
- **Filesystem-First:** Operates directly on `C:\Users\<you>\Desktop` without moving files or dropping dotfiles inside `Desktop`. Double-clicking a real subfolder opens Windows File Explorer; double-clicking a file opens its default Windows app.
- **Offset Stacks (Manual Nudging + Tidy):** Drag one Card onto another and pause ~0.4 s (or lasso-select + `G`) to create a virtual Stack with a label and thin colored tab edge. Dragging an unfocused Stack or its label bar moves the whole pile; clicking once focuses the Stack so you can manually nudge peeking cards (or pull one out to detach) without disturbing their layer order.
- **Stacks as Spaces (Tabs):** Double-click any Stack to open it in its own Chrome-style tab with an independent expanded canvas.
- **Center Landing Zone:** New files saved to `Desktop` (and waking snoozed stacks) land right in the middle of the Desk so you notice them and slide them where they belong.
- **Snoozing Stacks:** Put a Stack away for hours, days, a week, or until a specific date/time. When time is up, it wakes back toward the center of the Desk.
- **Inline Notes:** Drop quick plain-text/Markdown Notes onto the Desk or right inside a Stack—saved as real `note-*.md` files on disk.
- **Live Previews & Spacebar Peek:** Real Win32 Shell thumbnails (`IShellItemImageFactory`) and text snippets on cards, a one-click global or per-Stack/Card **Previews** privacy toggle, and instant `Space` **Peek** modal.
- **Token-Driven Theme Engine + AI Theme Creator:** 4 starter themes (*Warm Desk Mat*, *Matte Dark*, *Crisp Paper*, *Drafting Slate*) plus a zero-API-key **Copy AI Prompt → Paste JSON** live-preview theme importer with WCAG contrast checks.

---

## Keyboard Shortcuts

| Action | Shortcut |
| :--- | :--- |
| Peek selected Card | `Space` |
| Close Peek / Popover / Unfocus / Clear Selection | `Esc` |
| Group lasso-selected Cards into Stack | `G` |
| Bring Forward / Send Backward (inside Stack or on Desk) | `]` / `[` |
| Bring to Front / Send to Back | `Ctrl+]` / `Ctrl+[` |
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
- Architecture & Build Plan: [`docs/PLAN.md`](./docs/PLAN.md)
- Standalone Concept Mockup: [`docs/mockup.html`](./docs/mockup.html)
