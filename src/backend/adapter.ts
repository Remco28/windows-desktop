import type { DeskTheme } from "../theme/schema";
import type { AppSettings, DeskMetadata, DeskSnapshot, FileEntry } from "./types";
import { MockDeskBackend } from "./mockAdapter";
import { TauriDeskBackend } from "./tauriAdapter";

export interface DeskBackend {
  readonly mode: "tauri" | "mock";
  loadDefaultDesk(): Promise<DeskSnapshot>;
  saveDeskMetadata(deskId: string, metadata: DeskMetadata): Promise<void>;
  loadCustomThemes(): Promise<DeskTheme[]>;
  saveCustomThemes(themes: DeskTheme[]): Promise<void>;
  loadSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings): Promise<void>;
  openEntry(entry: FileEntry): Promise<string>;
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
  trashEntry(entry: FileEntry): Promise<void>;
  subscribeFsChanges(onChange: () => void): Promise<() => void>;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function createDeskBackend(): DeskBackend {
  return isTauriRuntime() ? new TauriDeskBackend() : new MockDeskBackend();
}
