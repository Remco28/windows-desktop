import type { DeskTheme } from "../theme/schema";
import type {
  AppSettings,
  DeskMetadata,
  DeskSnapshot,
  FileEntry,
  RenameResult,
  ShellMenuSnapshot,
  TransferRecord,
  TransferResult,
} from "./types";
import { MockDeskBackend } from "./mockAdapter";
import { TauriDeskBackend } from "./tauriAdapter";

export interface DeskBackend {
  readonly mode: "tauri" | "mock";
  loadDefaultDesk(): Promise<DeskSnapshot>;
  scanFolder(relativePath: string): Promise<FileEntry[]>;
  saveDeskMetadata(deskId: string, metadata: DeskMetadata): Promise<void>;
  loadCustomThemes(): Promise<DeskTheme[]>;
  saveCustomThemes(themes: DeskTheme[]): Promise<void>;
  loadSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings): Promise<void>;
  openEntry(entry: FileEntry): Promise<string>;
  revealInExplorer(entry: FileEntry): Promise<string>;
  openFolderPath(folderPath: string): Promise<string>;
  pickFolder(title?: string): Promise<string | null>;
  renameEntry(entry: FileEntry, newName: string): Promise<RenameResult>;
  readFileBase64(entry: FileEntry): Promise<string | null>;
  createNote(deskId: string, initialText?: string): Promise<FileEntry>;
  updateNote(entry: FileEntry, content: string): Promise<void>;
  moveStackToSubfolder(
    deskId: string,
    stackName: string,
    fileNames: string[]
  ): Promise<string>;
  moveFileToFolder(
    deskId: string,
    entry: FileEntry,
    folderName: string
  ): Promise<string>;
  transferToDestination(
    entries: FileEntry[],
    destPath: string,
    mode: "move" | "copy",
    asSubfolder?: string | null
  ): Promise<TransferResult>;
  importExternalPaths(
    sourcePaths: string[],
    mode: "move" | "copy"
  ): Promise<TransferResult>;
  undoFileTransfer(records: TransferRecord[]): Promise<number>;
  clipboardSetFiles(entries: FileEntry[], cut: boolean): Promise<void>;
  clipboardPasteFiles(): Promise<TransferResult>;
  queryShellMenu(entries: FileEntry[]): Promise<ShellMenuSnapshot>;
  invokeShellMenuItem(sessionId: number, commandId: number): Promise<string>;
  closeShellMenu(sessionId: number): Promise<void>;
  showClassicShellMenu(entries: FileEntry[]): Promise<string | null>;
  trashEntry(entry: FileEntry): Promise<void>;
  subscribeFsChanges(onChange: () => void): Promise<() => void>;
  subscribeExternalFileDrop(
    onDrop: (paths: string[], position: { x: number; y: number }) => void
  ): Promise<() => void>;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function createDeskBackend(): DeskBackend {
  return isTauriRuntime() ? new TauriDeskBackend() : new MockDeskBackend();
}
