export type CardKind = "file" | "folder" | "shortcut" | "note";

export interface FileEntry {
  id: string;
  fileName: string;
  relativePath: string;
  kind: CardKind;
  extension: string;
  sizeBytes: number;
  modifiedAtMs: number;
  previewHeading?: string;
  previewText?: string;
  fullText?: string;
  thumbnailKind?: "garden" | "ui";
  thumbnailUrl?: string;
  itemCount?: number;
}

export interface CardLayout {
  x: number;
  y: number;
  zIndex: number;
  hidePreview?: boolean;
}

export interface StackMemberLayout {
  cardId: string;
  dx: number;
  dy: number;
  zIndex: number;
  tabX: number;
  tabY: number;
}

export interface StackData {
  id: string;
  label: string;
  color: string;
  x: number;
  y: number;
  zIndex: number;
  hidePreviews: boolean;
  snoozedUntilMs: number | null;
  subfolderBackedPath: string | null;
  members: StackMemberLayout[];
}

export interface DeskMetadata {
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
  metadata: DeskMetadata;
}

export interface AppSettings {
  globalHotkey: string | null;
  customDeskPath: string | null;
}
