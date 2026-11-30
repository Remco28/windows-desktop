import type { DeskTheme } from "../theme/schema";
import type { DeskMetadata, DeskSnapshot, FileEntry } from "./types";
import { MockDeskBackend } from "./mockAdapter";
import { TauriDeskBackend } from "./tauriAdapter";

export interface DeskBackend {
  readonly mode: "tauri" | "mock";
  loadDefaultDesk(): Promise<DeskSnapshot>;
  saveDeskMetadata(deskId: string, metadata: DeskMetadata): Promise<void>;
  loadCustomThemes(): Promise<DeskTheme[]>;
  saveCustomThemes(themes: DeskTheme[]): Promise<void>;
  openEntry(entry: FileEntry): Promise<string>;
  createNote(deskId: string, initialText?: string): Promise<FileEntry>;
  updateNote(entryId: string, content: string): Promise<void>;
  moveStackToSubfolder(
    deskId: string,
    stackName: string,
    fileNames: string[]
  ): Promise<string>;
  trashEntry(entryId: string): Promise<void>;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function createDeskBackend(): DeskBackend {
  return isTauriRuntime() ? new TauriDeskBackend() : new MockDeskBackend();
}
