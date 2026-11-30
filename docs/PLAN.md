# Desktop by Teamremco — v1 Architecture & Build Plan

> **Stack:** Tauri v2 (Rust) + React + TypeScript + Vite  
> **Primary Target:** Windows 11  
> **Design Spec:** [DESIGN.md](./DESIGN.md)

---

## 1. Repository Structure

```text
windows-desktop/
├── docs/
│   ├── DESIGN.md                  # Product & interface specification
│   ├── PLAN.md                    # This build plan
│   └── mockup.html                # Interactive concept prototype
├── src/                           # Frontend (React + TypeScript + Vite)
│   ├── styles/
│   │   └── tokens.css             # Single source of truth for design values & theme vars
│   ├── theme/
│   │   ├── schema.ts              # 16-key Theme JSON schema, validator & contrast checker
│   │   ├── presets.ts             # 4 starter themes (Warm Desk Mat, Matte Dark, Crisp Paper, Drafting Slate)
│   │   └── aiPrompt.ts            # Copy-paste AI Theme Prompt generator
│   ├── backend/
│   │   ├── types.ts               # Shared DeskState, Card, Stack, Snooze, FileEntry types
│   │   ├── adapter.ts             # DeskBackend interface (Tauri IPC or DevMockBackend)
│   │   ├── tauriAdapter.ts        # Calls Rust Tauri commands + listens for fs events
│   │   └── mockAdapter.ts         # Browser-runnable mock filesystem for fast UI dev & testing
│   ├── state/
│   │   └── deskStore.ts           # Deterministic state reducer (stacks, z-order, undo, tabs, snooze)
│   ├── components/
│   │   ├── TabBar.tsx             # Pinned Desk tab + Stack tabs + toolbar controls
│   │   ├── DeskCanvas.tsx         # Spatial canvas, center landing zone, lasso, drag/hover-hold
│   │   ├── StackGroup.tsx         # Option A focus+nudge, label bar, colored tab edge, focus actions
│   │   ├── CardItem.tsx           # Uniform file/folder/shortcut cards + compact sticky Notes
│   │   ├── ContextMenu.tsx        # Right-click menu (Z-order, Stack actions, Peek, Subfolder, Recycle Bin)
│   │   ├── PeekModal.tsx          # Frameless Spacebar Peek preview (text/md/image/PDF)
│   │   ├── SnoozePopover.tsx      # Snooze duration/date picker & Snoozed stacks drawer
│   │   └── ThemePopover.tsx       # Theme switcher, JSON importer (live preview), AI prompt copier
│   └── App.tsx
├── src-tauri/                     # Rust Tauri v2 backend
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   └── src/
│       ├── main.rs / lib.rs       # Tauri app setup, commands, tray/taskbar, global shortcut
│       ├── desk_fs.rs             # Folder-agnostic directory scan, notify watcher, Move to Subfolder
│       ├── persistence.rs         # Atomic JSON read/write in %APPDATA%\Teamremco\Desktop\desks\<hash>.json
│       ├── thumbnails.rs          # Win32 IShellItemImageFactory + disk thumbnail cache (Linux fallback)
│       ├── shell_ops.rs           # Default app open, Explorer open, Recycle Bin delete, native drag-out
│       └── window_win.rs          # Fixed single-display work-area sizing above Windows taskbar
└── .github/workflows/
    └── build-windows.yml          # Automated Windows 11 Tauri build (.msi / .exe)
```

### Key Architectural Choices
- **Folder-Agnostic Persistence:** Every Desk is identified by its canonical directory path (`desks/<sha256-prefix>.json`), defaulting to `Desktop` in v1. Nothing is written into the user's `Desktop` folder except real files/notes/subfolders they explicitly create.
- **Adapter Split (`TauriAdapter` vs. `MockAdapter`):** Lets us build, test, and polish 100% of the spatial canvas and theme engine right away in Vite even before compiling Windows native binaries, while keeping Tauri IPC contracts identical.
- **Bundled Fonts:** Ship `Inter`, `Newsreader` (editorial), and `JetBrains Mono` locally so all 3 `fontStyle` theme options render identically on every Windows machine.

---

## 2. v1 Milestones

### Milestone 1 — Scaffold, Design Tokens & Theme Engine
- Initialize Vite + React + TypeScript + Tauri v2 project skeleton.
- Implement `src/styles/tokens.css` (strict `desktop-polish` scale) and the 16-key Theme JSON schema with:
  - Auto-derived hover/soft-accent/shadow/pattern tokens.
  - Strict validation + WCAG text contrast check on import.
  - 4 starter themes + live-preview JSON import + **Copy AI Theme Prompt** (verified clipboard copy).
- Set up `DeskBackend` adapter + `DevMockBackend` with realistic sample Desktop items.

### Milestone 2 — Spatial Desk, Offset Stacks & Z-Order
- Full spatial canvas with freeform placement, center landing zone, and uniform Cards (plus compact Notes).
- **Option A Stack Interaction:** Unselected/label drag moves whole stack; click once to focus → drag peeking cards to nudge personal offsets or pull out beyond threshold.
- **Grouping:** Hover-hold (~400 ms) overlap-to-group, immediate drop onto existing stack at dropped offset, and lasso selection + `G`.
- **Stack Controls:** Editable label, thin colored tab edge (using theme's `stackPalette`), **Tidy** fan action, and right-click + keyboard **Z-order** (`[`/`]`, `Ctrl+[`/`]`).
- Undo (`Ctrl+Z`) for spatial/stack operations.

### Milestone 3 — Tabs, Notes, Snooze & Peek
- Browser-style **Tab Bar** (`Desk` pinned + open Stack tabs with independent expanded layouts; dropping/creating inside a Stack tab adds to that Stack).
- Real inline-editable **Notes** (saved as `.md` files).
- **Snooze** workflow (hours / tomorrow / next week / specific date picker) + quiet **Snoozed** drawer + automatic wake-up moving the stack toward the center of the Desk.
- **Spacebar Peek** frameless preview modal (images, text/Markdown, PDF pages, folder summary) + global and per-Stack/Card **Previews** privacy toggle.

### Milestone 4 — Rust Backend & Windows 11 Native Integration
- Directory scanner + `notify` live watcher (new files arrive in center landing zone; external renames/deletes reconcile gracefully).
- Atomic JSON persistence in `%APPDATA%\Teamremco\Desktop\`.
- Win32 `IShellItemImageFactory` thumbnail extractor + cache for PDFs, Office docs, images, videos, and `.lnk` shortcuts.
- Native actions: open file in default app, open subfolder in Windows File Explorer, **Move Stack to Subfolder…**, Recycle Bin delete (`trash`), native drag-in and drag-out (`tauri-plugin-drag`).
- Single-display, non-resizable **work-area window sizing** above the Windows taskbar + customizable **global hotkey** (`tauri-plugin-global-shortcut`).

### Milestone 5 — Polish, Clean Installer & Windows 11 Packaging
- Run `desktop-polish` review (`measure.py`, keyboard walkthrough, zero overlap/clipping check, verified clipboard/save feedback).
- Apply `clean-install` checklist to Windows installer (NSIS/MSI): clean install, upgrade, and uninstall that removes app data cleanly while never touching user files on `Desktop`.
- Set up Windows 11 CI build workflow (`.github/workflows/build-windows.yml`) so every push produces a ready-to-run Windows installer.
