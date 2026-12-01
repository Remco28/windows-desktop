import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { DeskTheme } from "../theme/schema";
import type { DeskBackend } from "./adapter";
import type {
  AppSettings,
  DeskMetadata,
  DeskSnapshot,
  FileEntry,
  LegacyDeskMetadataV1,
} from "./types";

interface RustDeskSnapshotDto {
  deskId: string;
  rootPath: string;
  label: string;
  entries: FileEntry[];
  metadata: DeskMetadata | LegacyDeskMetadataV1 | null;
}

export class TauriDeskBackend implements DeskBackend {
  readonly mode = "tauri" as const;

  async loadDefaultDesk(): Promise<DeskSnapshot> {
    const dto = await invoke<RustDeskSnapshotDto>("load_default_desk");
    return {
      deskId: dto.deskId,
      rootPath: dto.rootPath,
      label: dto.label,
      entries: dto.entries,
      metadata: dto.metadata,
    };
  }

  async saveDeskMetadata(deskId: string, metadata: DeskMetadata): Promise<void> {
    await invoke("save_desk_metadata", { deskId, metadata });
  }

  async loadCustomThemes(): Promise<DeskTheme[]> {
    const raw = await invoke<DeskTheme[]>("load_custom_themes");
    return Array.isArray(raw) ? raw : [];
  }

  async saveCustomThemes(themes: DeskTheme[]): Promise<void> {
    await invoke("save_custom_themes", { themes });
  }

  async loadSettings(): Promise<AppSettings> {
    const loaded = await invoke<AppSettings>("load_settings");
    return {
      globalHotkey: loaded.globalHotkey ?? null,
      customDeskPath: loaded.customDeskPath ?? null,
      cardDensity: loaded.cardDensity || "compact",
      windowBounds: loaded.windowBounds ?? null,
    };
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    await invoke("save_settings", { settings });
  }

  async openEntry(entry: FileEntry): Promise<string> {
    return invoke<string>("open_entry", {
      relativePath: entry.relativePath,
      isFolder: entry.kind === "folder",
    });
  }

  async readFileBase64(entry: FileEntry): Promise<string | null> {
    return invoke<string>("read_file_base64", {
      relativePath: entry.relativePath,
    });
  }

  async createNote(_deskId: string, initialText = "Quick note…"): Promise<FileEntry> {
    return invoke<FileEntry>("create_note", { initialText });
  }

  async updateNote(entry: FileEntry, content: string): Promise<void> {
    await invoke("update_note", {
      relativePath: entry.relativePath,
      content,
    });
  }

  async moveStackToSubfolder(
    _deskId: string,
    stackName: string,
    fileNames: string[]
  ): Promise<string> {
    return invoke<string>("move_stack_to_subfolder", {
      stackName,
      fileNames,
    });
  }

  async moveFileToFolder(
    _deskId: string,
    entry: FileEntry,
    folderName: string
  ): Promise<string> {
    return invoke<string>("move_file_to_folder", {
      fileName: entry.fileName,
      folderName,
    });
  }

  async trashEntry(entry: FileEntry): Promise<void> {
    await invoke("trash_entry", { relativePath: entry.relativePath });
  }

  async subscribeFsChanges(onChange: () => void): Promise<() => void> {
    const unlisten = await listen("desk-fs-changed", () => {
      onChange();
    });
    return unlisten;
  }
}
