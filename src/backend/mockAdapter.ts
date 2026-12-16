import { DEFAULT_THEME_ID } from "../theme/presets";
import type { DeskTheme } from "../theme/schema";
import type { DeskBackend } from "./adapter";
import type {
  AppSettings,
  DeskMetadata,
  DeskSnapshot,
  FileEntry,
  PinnedCabinet,
  RenameResult,
  ShellMenuSnapshot,
  TransferRecord,
  TransferResult,
} from "./types";

const DEFAULT_MOCK_CABINETS: PinnedCabinet[] = [
  {
    id: "cab-taxes",
    label: "Taxes 2026",
    path: "C:\\Users\\Frank\\OneDrive\\Documents\\Taxes 2026",
    color: "#C4633E",
  },
  {
    id: "cab-gdrive",
    label: "Shared Projects",
    path: "G:\\My Drive\\Projects",
    color: "#3B6FD8",
  },
  {
    id: "cab-wsl",
    label: "WSL Dev Data",
    path: "\\\\wsl.localhost\\Ubuntu\\home\\frank\\data",
    color: "#3D8B68",
  },
];

const META_STORAGE_KEY = "teamremco.desktop.mock.meta.v2";
const THEMES_STORAGE_KEY = "teamremco.desktop.mock.themes.v1";
const SETTINGS_STORAGE_KEY = "teamremco.desktop.mock.settings.v2";

const NOW = Date.now();
const HOUR = 3_600_000;
const DAY = 86_400_000;

function buildInitialEntries(): FileEntry[] {
  return [
    {
      id: "entry-contractor-photos",
      fileName: "Contractor Photos",
      relativePath: "Contractor Photos",
      kind: "folder",
      extension: "DIR",
      sizeBytes: 0,
      modifiedAtMs: NOW - 3 * DAY,
      isCloudOnly: false,
      itemCount: 18,
      fullText:
        "Real subfolder on Desktop (C:\\Users\\Frank\\Desktop\\Contractor Photos).\nDouble-clicking opens Windows File Explorer.",
    },
    {
      id: "entry-kitchen-quote",
      fileName: "Kitchen_Quote_v2.pdf",
      relativePath: "Kitchen_Quote_v2.pdf",
      kind: "file",
      extension: "PDF",
      sizeBytes: 254_120,
      modifiedAtMs: NOW - 2 * DAY,
      isCloudOnly: false,
      previewHeading: "Oak & Stone Remodeling",
      previewText: "Cabinets: $8,400\nQuartz counter: $3,250\nPlumbing rough-in: $1,150",
      fullText:
        "OAK & STONE REMODELING — ESTIMATE #408\n\n1. Custom shaker cabinets: $8,400\n2. Honed quartz countertop: $3,250\n3. Plumbing rough-in: $1,150\n\nTotal Estimate: $12,800",
    },
    {
      id: "entry-plumber-note",
      fileName: "note-plumber.md",
      relativePath: "note-plumber.md",
      kind: "note",
      extension: "MD",
      sizeBytes: 94,
      modifiedAtMs: NOW - 6 * HOUR,
      isCloudOnly: false,
      previewText: "Call plumber Tue 2pm\n• Shutoff valve\n• Dishwasher line",
      fullText: "Call plumber Tue 2pm\n• Shutoff valve\n• Dishwasher line",
    },
    {
      id: "entry-gear-checklist",
      fileName: "Gear_Checklist.md",
      relativePath: "Gear_Checklist.md",
      kind: "file",
      extension: "MD",
      sizeBytes: 1_024,
      modifiedAtMs: NOW - 5 * DAY,
      isCloudOnly: false,
      previewHeading: "Tournament Bag",
      previewText: "✓ 2 epees + body cords\n✓ Mask & lame\n□ Extra glove",
      fullText:
        "# Tournament Bag Checklist\n\n- [x] 2 epees (tested weight)\n- [x] 2 body cords\n- [x] Mask & knickers\n- [ ] Pack spare left glove",
    },
    {
      id: "entry-regional-schedule",
      fileName: "Regional_Schedule.pdf",
      relativePath: "Regional_Schedule.pdf",
      kind: "file",
      extension: "PDF",
      sizeBytes: 421_880,
      modifiedAtMs: NOW - 1 * DAY,
      isCloudOnly: false,
      previewHeading: "Winter Youth Open",
      previewText: "Sat Dec 6 · Check-in 8:30 AM\nY12 Mixed Foil · Strips 4–7",
      fullText:
        "WINTER YOUTH OPEN — SCHEDULE\n\nVenue: Metro Athletic Center\nDate: Saturday, Dec 6\nCheck-in closes: 8:30 AM\nEvent: Y12 Mixed Foil (Strips 4–7)",
    },
    {
      id: "entry-nursery-receipt",
      fileName: "Nursery_Receipt.pdf",
      relativePath: "Nursery_Receipt.pdf",
      kind: "file",
      extension: "PDF",
      sizeBytes: 122_400,
      modifiedAtMs: NOW - 9 * DAY,
      isCloudOnly: true,
      previewHeading: "Greenway Nursery",
      previewText: "6x Boxwood shrubs\n3x Hydrangea\nMulch delivery: Fri",
      fullText:
        "GREENWAY NURSERY — RECEIPT #9182\n\n6x Winter Gem Boxwood — $210\n3x Limelight Hydrangea — $165\nHardwood mulch (3 yards) — $180",
    },
    {
      id: "entry-backyard-plan",
      fileName: "Backyard_Plan.png",
      relativePath: "Backyard_Plan.png",
      kind: "file",
      extension: "PNG",
      sizeBytes: 1_842_000,
      modifiedAtMs: NOW - 3 * DAY,
      isCloudOnly: false,
      thumbnailKind: "garden",
      fullText: "Backyard_Plan.png — 1920×1080 patio and north fence planting layout.",
    },
    {
      id: "entry-screenshot",
      fileName: "Screenshot_2026_11_30.png",
      relativePath: "Screenshot_2026_11_30.png",
      kind: "file",
      extension: "PNG",
      sizeBytes: 512_000,
      modifiedAtMs: NOW - 20 * 60_000,
      isCloudOnly: false,
      thumbnailKind: "ui",
      fullText: "Screenshot_2026_11_30.png — Landed near the center of your Desk.",
    },
    {
      id: "entry-electric-bill",
      fileName: "Electric_Bill_November.pdf",
      relativePath: "Electric_Bill_November.pdf",
      kind: "file",
      extension: "PDF",
      sizeBytes: 188_900,
      modifiedAtMs: NOW - 2 * HOUR,
      isCloudOnly: false,
      previewHeading: "Monthly Statement",
      previewText: "Amount due: $118.40\nAuto-pay: Dec 12",
      fullText:
        "CITY POWER & LIGHT — NOVEMBER STATEMENT\n\nUsage: 742 kWh\nAmount Due: $118.40\nScheduled Auto-Pay: December 12",
    },
    {
      id: "entry-spotify-lnk",
      fileName: "Spotify.lnk",
      relativePath: "Spotify.lnk",
      kind: "shortcut",
      extension: "LNK",
      sizeBytes: 2_144,
      modifiedAtMs: NOW - 30 * DAY,
      isCloudOnly: false,
      fullText: "Spotify.lnk\nTarget: C:\\Users\\Frank\\AppData\\Roaming\\Spotify\\Spotify.exe",
    },
    {
      id: "entry-tax-1099",
      fileName: "1099_Draft.pdf",
      relativePath: "1099_Draft.pdf",
      kind: "file",
      extension: "PDF",
      sizeBytes: 98_200,
      modifiedAtMs: NOW - 14 * DAY,
      isCloudOnly: false,
      previewHeading: "Tax Prep — 1099",
      previewText: "Estimated Q4 payment\nCPA meeting notes",
      fullText: "2026 Tax Prep — Gather 1099s and charitable receipts before Feb 1.",
    },
  ];
}

function buildInitialMetadata(): DeskMetadata {
  return {
    version: 2,
    deskPath: "C:\\Users\\Frank\\OneDrive\\Desktop",
    activeThemeId: DEFAULT_THEME_ID,
    showPreviews: true,
    cards: {
      "entry-screenshot": { x: 0.44, y: 0.42, zIndex: 10 },
      "entry-electric-bill": { x: 0.54, y: 0.47, zIndex: 11 },
      "entry-spotify-lnk": { x: 0.04, y: 0.82, zIndex: 5 },
    },
    stacks: [
      {
        id: "stack-reno",
        label: "Apartment Renovation",
        color: "#C4633E",
        x: 0.04,
        y: 0.06,
        zIndex: 20,
        hidePreviews: false,
        snoozedUntilMs: null,
        subfolderBackedPath: null,
        members: [
          { cardId: "entry-contractor-photos", dx: 0, dy: 0, zIndex: 1, tabX: 40, tabY: 76 },
          { cardId: "entry-kitchen-quote", dx: 22, dy: 28, zIndex: 2, tabX: 170, tabY: 76 },
          { cardId: "entry-plumber-note", dx: 48, dy: 60, zIndex: 3, tabX: 300, tabY: 76 },
        ],
      },
      {
        id: "stack-fencing",
        label: "Kids' Fencing",
        color: "#3B6FD8",
        x: 0.82,
        y: 0.06,
        zIndex: 21,
        hidePreviews: false,
        snoozedUntilMs: null,
        subfolderBackedPath: null,
        members: [
          { cardId: "entry-gear-checklist", dx: 0, dy: 0, zIndex: 1, tabX: 40, tabY: 76 },
          { cardId: "entry-regional-schedule", dx: 24, dy: 24, zIndex: 2, tabX: 170, tabY: 76 },
        ],
      },
      {
        id: "stack-landscaping",
        label: "Landscaping",
        color: "#3D8B68",
        x: 0.80,
        y: 0.64,
        zIndex: 22,
        hidePreviews: false,
        snoozedUntilMs: null,
        subfolderBackedPath: null,
        members: [
          { cardId: "entry-nursery-receipt", dx: 0, dy: 0, zIndex: 1, tabX: 40, tabY: 76 },
          { cardId: "entry-backyard-plan", dx: 24, dy: 24, zIndex: 2, tabX: 170, tabY: 76 },
        ],
      },
      {
        id: "stack-taxes",
        label: "2026 Taxes",
        color: "#8E5EC2",
        x: 0.48,
        y: 0.45,
        zIndex: 15,
        hidePreviews: false,
        snoozedUntilMs: NOW + 7 * DAY,
        subfolderBackedPath: null,
        members: [
          { cardId: "entry-tax-1099", dx: 0, dy: 0, zIndex: 1, tabX: 40, tabY: 76 },
        ],
      },
    ],
  };
}

export class MockDeskBackend implements DeskBackend {
  readonly mode = "mock" as const;
  private entries: FileEntry[] = buildInitialEntries();
  private clipboard: { entries: FileEntry[]; cut: boolean } = {
    entries: [],
    cut: false,
  };
  private archivedByDest: Map<string, FileEntry> = new Map();

  async loadDefaultDesk(): Promise<DeskSnapshot> {
    let metadata: DeskMetadata = buildInitialMetadata();
    try {
      const saved = window.localStorage.getItem(META_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as DeskMetadata;
        if (parsed && parsed.version === 2) {
          metadata = parsed;
        }
      }
    } catch {
      // Fall back to fresh mock metadata.
    }

    return {
      deskId: "desktop",
      rootPath: metadata.deskPath,
      label: "Desk",
      entries: [...this.entries],
      metadata,
    };
  }

  async saveDeskMetadata(_deskId: string, metadata: DeskMetadata): Promise<void> {
    try {
      window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(metadata));
    } catch {
      // Ignore storage errors in mock mode.
    }
  }

  async loadCustomThemes(): Promise<DeskTheme[]> {
    try {
      const raw = window.localStorage.getItem(THEMES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as DeskTheme[]) : [];
    } catch {
      return [];
    }
  }

  async saveCustomThemes(themes: DeskTheme[]): Promise<void> {
    try {
      window.localStorage.setItem(THEMES_STORAGE_KEY, JSON.stringify(themes));
    } catch {
      // Ignore storage errors in mock mode.
    }
  }

  async loadSettings(): Promise<AppSettings> {
    try {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AppSettings;
        return {
          globalHotkey: parsed.globalHotkey ?? "Alt+Space",
          customDeskPath: parsed.customDeskPath ?? null,
          cardDensity: parsed.cardDensity || "compact",
          windowBounds: parsed.windowBounds ?? null,
          pinnedCabinets: Array.isArray(parsed.pinnedCabinets)
            ? parsed.pinnedCabinets
            : DEFAULT_MOCK_CABINETS,
          contextMenuMode: parsed.contextMenuMode === "desk" ? "desk" : "unified",
        };
      }
    } catch {
      // Ignore read errors.
    }
    return {
      globalHotkey: "Alt+Space",
      customDeskPath: null,
      cardDensity: "compact",
      windowBounds: null,
      pinnedCabinets: DEFAULT_MOCK_CABINETS,
      contextMenuMode: "unified",
    };
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota errors.
    }
  }

  async openEntry(entry: FileEntry): Promise<string> {
    if (entry.kind === "folder") {
      return `Opened "${entry.fileName}" in Windows File Explorer`;
    }
    return `Opened "${entry.fileName}" in default Windows app`;
  }

  async revealInExplorer(entry: FileEntry): Promise<string> {
    return `Revealed "${entry.fileName}" in Windows File Explorer`;
  }

  async openFolderPath(folderPath: string): Promise<string> {
    return `Opened "${folderPath}" in Windows File Explorer`;
  }

  async scanFolder(relativePath: string): Promise<FileEntry[]> {
    const clean = relativePath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    const folderName = clean.split("/").pop() || "Folder";
    return [
      {
        id: `mock-${clean}-summary`,
        fileName: `${folderName} Notes.md`,
        relativePath: `${clean}/${folderName} Notes.md`,
        kind: "file",
        extension: "MD",
        sizeBytes: 2480,
        modifiedAtMs: Date.now() - 3_600_000,
        isCloudOnly: false,
        previewHeading: `${folderName} Overview`,
        previewText: "- Review deliverables\n- Share final budget sheet\n- Archive drafts",
        fullText: `# ${folderName} Overview\n\n- Review deliverables\n- Share final budget sheet\n- Archive drafts`,
      },
      {
        id: `mock-${clean}-sheet`,
        fileName: `${folderName} Expenses.xlsx`,
        relativePath: `${clean}/${folderName} Expenses.xlsx`,
        kind: "file",
        extension: "XLSX",
        sizeBytes: 48_120,
        modifiedAtMs: Date.now() - 86_400_000,
        isCloudOnly: false,
      },
      {
        id: `mock-${clean}-archive`,
        fileName: `Archive`,
        relativePath: `${clean}/Archive`,
        kind: "folder",
        extension: "DIR",
        sizeBytes: 0,
        modifiedAtMs: Date.now() - 172_800_000,
        isCloudOnly: false,
        itemCount: 3,
      },
    ];
  }

  async pickFolder(title = "Choose a folder"): Promise<string | null> {
    const picked = window.prompt(
      `${title} (example: C:\\Users\\Frank\\OneDrive\\Documents\\Archive or G:\\My Drive\\Inbox):`,
      "C:\\Users\\Frank\\OneDrive\\Documents\\Archive"
    );
    return picked && picked.trim() ? picked.trim() : null;
  }

  async renameEntry(entry: FileEntry, newName: string): Promise<RenameResult> {
    const cleaned = newName.trim().replace(/[<>:"/\\|?*]/g, "-");
    if (!cleaned) {
      throw new Error("Filename cannot be empty");
    }
    const target = this.entries.find((e) => e.id === entry.id);
    if (!target && !entry.relativePath.includes("/")) {
      throw new Error(`"${entry.fileName}" no longer exists`);
    }
    const parent = entry.relativePath.includes("/")
      ? entry.relativePath.slice(0, entry.relativePath.lastIndexOf("/"))
      : "";
    const nextRel = parent ? `${parent}/${cleaned}` : cleaned;
    const newId = `entry-${nextRel.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    if (target) {
      target.fileName = cleaned;
      target.relativePath = nextRel;
      target.id = newId;
      const dot = cleaned.lastIndexOf(".");
      if (target.kind !== "folder" && dot > 0) {
        target.extension = cleaned.slice(dot + 1).toUpperCase();
      }
    }
    return { fileName: cleaned, relativePath: nextRel, newId };
  }

  async readFileBase64(_entry: FileEntry): Promise<string | null> {
    return null;
  }

  async createNote(_deskId: string, initialText = ""): Promise<FileEntry> {
    const stamp = Date.now().toString(36);
    const note: FileEntry = {
      id: `entry-note-${stamp}`,
      fileName: `note-${stamp}.md`,
      relativePath: `note-${stamp}.md`,
      kind: "note",
      extension: "MD",
      sizeBytes: initialText.length,
      modifiedAtMs: Date.now(),
      isCloudOnly: false,
      previewText: initialText,
      fullText: initialText,
    };
    this.entries.push(note);
    return note;
  }

  async updateNote(entry: FileEntry, content: string): Promise<void> {
    const target = this.entries.find((e) => e.id === entry.id);
    if (target) {
      target.previewText = content;
      target.fullText = content;
      target.sizeBytes = content.length;
      target.modifiedAtMs = Date.now();
    }
  }

  async moveStackToSubfolder(
    _deskId: string,
    stackName: string,
    fileNames: string[]
  ): Promise<string> {
    return `Moved ${fileNames.length} items into Desktop\\${stackName}\\`;
  }

  async moveFileToFolder(
    _deskId: string,
    entry: FileEntry,
    folderName: string
  ): Promise<string> {
    this.entries = this.entries.filter((e) => e.id !== entry.id);
    return `Moved "${entry.fileName}" into ${folderName}\\`;
  }

  async transferToDestination(
    entries: FileEntry[],
    destPath: string,
    mode: "move" | "copy",
    asSubfolder?: string | null
  ): Promise<TransferResult> {
    const cleanDest = destPath.replace(/[\\/]+$/, "");
    const effective = asSubfolder?.trim()
      ? `${cleanDest}\\${asSubfolder.trim()}`
      : cleanDest;
    const destLabel = effective.split(/[\\/]/).filter(Boolean).pop() || effective;

    const transferred: TransferRecord[] = entries.map((e) => {
      const destFile = `${effective}\\${e.fileName}`;
      if (mode === "move") {
        this.archivedByDest.set(destFile, { ...e });
      }
      return {
        sourcePath: `C:\\Users\\Frank\\OneDrive\\Desktop\\${e.fileName}`,
        destPath: destFile,
      };
    });

    if (mode === "move") {
      const movedIds = new Set(entries.map((e) => e.id));
      this.entries = this.entries.filter((e) => !movedIds.has(e.id));
    }

    const verb = mode === "copy" ? "Copied" : "Moved";
    const message =
      entries.length === 1
        ? `${verb} "${entries[0].fileName}" to ${destLabel}`
        : `${verb} ${entries.length} items to ${destLabel}`;
    return { transferred, message };
  }

  async importExternalPaths(
    sourcePaths: string[],
    mode: "move" | "copy"
  ): Promise<TransferResult> {
    const transferred: TransferRecord[] = [];
    for (const src of sourcePaths) {
      const base = src.split(/[\\/]/).filter(Boolean).pop() || "Imported_File.txt";
      const stamp = Date.now().toString(36);
      const ext = base.includes(".") ? base.split(".").pop()!.toUpperCase() : "FILE";
      this.entries.push({
        id: `entry-import-${stamp}-${transferred.length}`,
        fileName: base,
        relativePath: base,
        kind: "file",
        extension: ext,
        sizeBytes: 4096,
        modifiedAtMs: Date.now(),
        isCloudOnly: false,
      });
      transferred.push({
        sourcePath: src,
        destPath: `C:\\Users\\Frank\\OneDrive\\Desktop\\${base}`,
      });
    }
    const verb = mode === "copy" ? "Copied" : "Moved";
    return {
      transferred,
      message: `${verb} ${transferred.length} item(s) onto Desktop`,
    };
  }

  async undoFileTransfer(records: TransferRecord[]): Promise<number> {
    let restored = 0;
    for (const rec of records) {
      const entry = this.archivedByDest.get(rec.destPath);
      if (entry && !this.entries.some((e) => e.id === entry.id)) {
        this.entries.push(entry);
        this.archivedByDest.delete(rec.destPath);
        restored += 1;
      }
    }
    return restored;
  }

  async clipboardSetFiles(entries: FileEntry[], cut: boolean): Promise<void> {
    this.clipboard = {
      entries: entries.map((e) => ({ ...e })),
      cut,
    };
  }

  async clipboardPasteFiles(): Promise<TransferResult> {
    if (this.clipboard.entries.length === 0) {
      throw new Error("No files on clipboard to paste");
    }
    const transferred: TransferRecord[] = [];
    for (const item of this.clipboard.entries) {
      if (this.clipboard.cut) {
        transferred.push({
          sourcePath: item.fileName,
          destPath: item.fileName,
        });
      } else {
        const dot = item.fileName.lastIndexOf(".");
        const copyName =
          dot > 0
            ? `${item.fileName.slice(0, dot)} (2)${item.fileName.slice(dot)}`
            : `${item.fileName} (2)`;
        const copyId = `${item.id}-copy-${Date.now().toString(36)}`;
        this.entries.push({
          ...item,
          id: copyId,
          fileName: copyName,
          relativePath: copyName,
          modifiedAtMs: Date.now(),
        });
        transferred.push({
          sourcePath: item.fileName,
          destPath: copyName,
        });
      }
    }
    const verb = this.clipboard.cut ? "Moved" : "Copied";
    if (this.clipboard.cut) {
      this.clipboard = { entries: [], cut: false };
    }
    return {
      transferred,
      message: `${verb} ${transferred.length} item(s) onto Desktop`,
    };
  }

  async queryShellMenu(entries: FileEntry[]): Promise<ShellMenuSnapshot> {
    const first = entries[0];
    if (!first) return { sessionId: 0, items: [] };
    return {
      sessionId: Date.now(),
      items: [
        {
          id: 101,
          label: "Open",
          verb: "open",
          isSeparator: false,
          disabled: false,
          isDefault: true,
          iconDataUrl: null,
          children: [],
        },
        {
          id: 102,
          label: "Open with",
          verb: null,
          isSeparator: false,
          disabled: false,
          isDefault: false,
          iconDataUrl: null,
          children: [
            {
              id: 1021,
              label: "Microsoft Edge",
              verb: null,
              isSeparator: false,
              disabled: false,
              isDefault: false,
              iconDataUrl: null,
              children: [],
            },
            {
              id: 1022,
              label: "Notepad",
              verb: null,
              isSeparator: false,
              disabled: false,
              isDefault: false,
              iconDataUrl: null,
              children: [],
            },
            {
              id: 1023,
              label: "Choose another app",
              verb: null,
              isSeparator: false,
              disabled: false,
              isDefault: false,
              iconDataUrl: null,
              children: [],
            },
          ],
        },
        {
          id: 103,
          label: "OneDrive · Always keep on this device",
          verb: null,
          isSeparator: false,
          disabled: false,
          isDefault: false,
          iconDataUrl: null,
          children: [],
        },
        {
          id: 104,
          label: "Send to",
          verb: null,
          isSeparator: false,
          disabled: false,
          isDefault: false,
          iconDataUrl: null,
          children: [
            {
              id: 1041,
              label: "Compressed (zipped) folder",
              verb: null,
              isSeparator: false,
              disabled: false,
              isDefault: false,
              iconDataUrl: null,
              children: [],
            },
            {
              id: 1042,
              label: "Desktop (create shortcut)",
              verb: null,
              isSeparator: false,
              disabled: false,
              isDefault: false,
              iconDataUrl: null,
              children: [],
            },
          ],
        },
        {
          id: 0,
          label: "",
          verb: null,
          isSeparator: true,
          disabled: false,
          isDefault: false,
          iconDataUrl: null,
          children: [],
        },
        {
          id: 105,
          label: "Copy as path",
          verb: "copyaspath",
          isSeparator: false,
          disabled: false,
          isDefault: false,
          iconDataUrl: null,
          children: [],
        },
        {
          id: 106,
          label: "Properties",
          verb: "properties",
          isSeparator: false,
          disabled: false,
          isDefault: false,
          iconDataUrl: null,
          children: [],
        },
      ],
    };
  }

  async invokeShellMenuItem(_sessionId: number, commandId: number): Promise<string> {
    return `Invoked Windows Shell command #${commandId} (preview mode)`;
  }

  async closeShellMenu(_sessionId: number): Promise<void> {}

  async showClassicShellMenu(entries: FileEntry[]): Promise<string | null> {
    return `Classic Windows menu for ${entries.length} item(s) (Windows only)`;
  }

  async trashEntry(entry: FileEntry): Promise<void> {
    this.entries = this.entries.filter((e) => e.id !== entry.id);
  }

  async subscribeFsChanges(_onChange: () => void): Promise<() => void> {
    return () => {};
  }

  async subscribeExternalFileDrop(
    _onDrop: (paths: string[], position: { x: number; y: number }) => void
  ): Promise<() => void> {
    return () => {};
  }
}
