import { invoke } from "@tauri-apps/api/core";
import type { DeskTheme } from "../theme/schema";
import type { DeskBackend } from "./adapter";
import { MockDeskBackend } from "./mockAdapter";
import type { DeskMetadata, DeskSnapshot, FileEntry } from "./types";

interface RustDeskInfo {
  deskId: string;
  rootPath: string;
  label: string;
}

/**
 * Tauri IPC adapter. Milestone 4 replaces the remaining filesystem/shell
 * methods with full Win32 Rust commands (watcher, thumbnails, Recycle Bin, drag-out).
 */
export class TauriDeskBackend implements DeskBackend {
  readonly mode = "tauri" as const;
  private fallback = new MockDeskBackend();

  async loadDefaultDesk(): Promise<DeskSnapshot> {
    const info = await invoke<RustDeskInfo>("get_default_desk");
    const mock = await this.fallback.loadDefaultDesk();
    return {
      ...mock,
      deskId: info.deskId,
      rootPath: info.rootPath,
      label: info.label,
      metadata: {
        ...mock.metadata,
        deskPath: info.rootPath,
      },
    };
  }

  async saveDeskMetadata(deskId: string, metadata: DeskMetadata): Promise<void> {
    return this.fallback.saveDeskMetadata(deskId, metadata);
  }

  async loadCustomThemes(): Promise<DeskTheme[]> {
    return this.fallback.loadCustomThemes();
  }

  async saveCustomThemes(themes: DeskTheme[]): Promise<void> {
    return this.fallback.saveCustomThemes(themes);
  }

  async openEntry(entry: FileEntry): Promise<string> {
    return this.fallback.openEntry(entry);
  }

  async createNote(deskId: string, initialText?: string): Promise<FileEntry> {
    return this.fallback.createNote(deskId, initialText);
  }

  async updateNote(entryId: string, content: string): Promise<void> {
    return this.fallback.updateNote(entryId, content);
  }

  async moveStackToSubfolder(
    deskId: string,
    stackName: string,
    fileNames: string[]
  ): Promise<string> {
    return this.fallback.moveStackToSubfolder(deskId, stackName, fileNames);
  }

  async trashEntry(entryId: string): Promise<void> {
    return this.fallback.trashEntry(entryId);
  }
}
