export type CardKind = "file" | "folder" | "shortcut" | "note";
export type CardDensity = "compact" | "standard" | "roomy";

export interface CardDimensions {
  width: number;
  height: number;
  noteWidth: number;
  noteHeight: number;
  shortcutWidth: number;
  shortcutHeight: number;
}

export const CARD_DENSITY_DIMENSIONS: Record<CardDensity, CardDimensions> = {
  compact: {
    width: 96,
    height: 112,
    noteWidth: 96,
    noteHeight: 96,
    shortcutWidth: 88,
    shortcutHeight: 96,
  },
  standard: {
    width: 116,
    height: 132,
    noteWidth: 112,
    noteHeight: 112,
    shortcutWidth: 100,
    shortcutHeight: 108,
  },
  roomy: {
    width: 136,
    height: 152,
    noteWidth: 128,
    noteHeight: 128,
    shortcutWidth: 112,
    shortcutHeight: 116,
  },
};

export interface FileEntry {
  id: string;
  fileName: string;
  relativePath: string;
  kind: CardKind;
  extension: string;
  sizeBytes: number;
  modifiedAtMs: number;
  isCloudOnly?: boolean;
  previewHeading?: string;
  previewText?: string;
  fullText?: string;
  thumbnailKind?: "garden" | "ui";
  thumbnailUrl?: string;
  itemCount?: number | null;
}

/** Normalized 0..1 Desk position (maps cleanly across ultrawides and window resizes). */
export interface CardLayout {
  x: number;
  y: number;
  zIndex: number;
  hidePreview?: boolean;
}

export interface StackMemberLayout {
  cardId: string;
  /** Exact pixel offset inside the Stack so peeking edges never distort on resize. */
  dx: number;
  dy: number;
  zIndex: number;
  tabX: number;
  tabY: number;
}

export type StackViewMode = "stacked" | "loose" | "fanned";

export interface StackData {
  id: string;
  label: string;
  color: string;
  /** Visual arrangement of cards on the Desk: compact paper pile, organic loose pile, or diagonal fan. */
  viewMode?: StackViewMode;
  /** Normalized 0..1 Desk anchor position. */
  x: number;
  y: number;
  zIndex: number;
  hidePreviews: boolean;
  snoozedUntilMs: number | null;
  subfolderBackedPath: string | null;
  members: StackMemberLayout[];
}

export interface DeskMetadata {
  version: 2;
  deskPath: string;
  activeThemeId: string;
  showPreviews: boolean;
  cards: Record<string, CardLayout>;
  stacks: StackData[];
  /** Entry IDs tucked into the off-table Unsorted Drawer (files stay untouched on disk). */
  drawerIds?: string[];
}

/** Legacy v1 metadata (stored raw pixel coordinates before v1.1). */
export interface LegacyDeskMetadataV1 {
  version: 1;
  deskPath: string;
  activeThemeId: string;
  showPreviews: boolean;
  cards: Record<string, CardLayout>;
  stacks: StackData[];
}

export interface DeskSnapshot {
  deskId: string;
  rootPath: string;
  label: string;
  entries: FileEntry[];
  metadata: DeskMetadata | LegacyDeskMetadataV1 | null;
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}

export interface PinnedCabinet {
  id: string;
  label: string;
  path: string;
  color: string;
}

export interface TransferRecord {
  sourcePath: string;
  destPath: string;
}

export interface TransferResult {
  transferred: TransferRecord[];
  message: string;
}

export interface RenameResult {
  fileName: string;
  relativePath?: string;
  newId: string;
}

export type ContextMenuMode = "unified" | "desk";

export interface ShellMenuItem {
  id: number;
  label: string;
  verb: string | null;
  isSeparator: boolean;
  disabled: boolean;
  isDefault: boolean;
  iconDataUrl: string | null;
  children: ShellMenuItem[];
}

export interface ShellMenuSnapshot {
  sessionId: number;
  items: ShellMenuItem[];
}

export interface AppSettings {
  globalHotkey: string | null;
  customDeskPath: string | null;
  cardDensity: CardDensity;
  windowBounds?: WindowBounds | null;
  pinnedCabinets: PinnedCabinet[];
  contextMenuMode?: ContextMenuMode;
}
