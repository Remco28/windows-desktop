import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import type { DeskTheme } from "../theme/schema";
import type { DeskBackend } from "./adapter";
import type {
  AppSettings,
  DeskMetadata,
  DeskSnapshot,
  FileEntry,
  LegacyDeskMetadataV1,
  RenameResult,
  ShellMenuSnapshot,
  TransferRecord,
  TransferResult,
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

  async scanFolder(relativePath: string): Promise<FileEntry[]> {
    return invoke<FileEntry[]>("scan_folder", { relativePath });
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
      pinnedCabinets: Array.isArray(loaded.pinnedCabinets) ? loaded.pinnedCabinets : [],
      contextMenuMode: loaded.contextMenuMode === "desk" ? "desk" : "unified",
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

  async revealInExplorer(entry: FileEntry): Promise<string> {
    return invoke<string>("reveal_in_explorer", {
      relativePath: entry.relativePath,
    });
  }

  async openFolderPath(folderPath: string): Promise<string> {
    return invoke<string>("open_folder_path", { folderPath });
  }

  async pickFolder(title = "Choose a folder"): Promise<string | null> {
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title,
    });
    if (typeof selected === "string" && selected.trim()) {
      return selected;
    }
    return null;
  }

  async renameEntry(entry: FileEntry, newName: string): Promise<RenameResult> {
    return invoke<RenameResult>("rename_entry", {
      relativePath: entry.relativePath,
      newName,
    });
  }

  async readFileBase64(entry: FileEntry): Promise<string | null> {
    return invoke<string>("read_file_base64", {
      relativePath: entry.relativePath,
    });
  }

  async createNote(_deskId: string, initialText = ""): Promise<FileEntry> {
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

  async transferToDestination(
    entries: FileEntry[],
    destPath: string,
    mode: "move" | "copy",
    asSubfolder?: string | null
  ): Promise<TransferResult> {
    return invoke<TransferResult>("transfer_to_destination", {
      relativePaths: entries.map((e) => e.relativePath),
      destPath,
      mode,
      asSubfolder: asSubfolder ?? null,
    });
  }

  async importExternalPaths(
    sourcePaths: string[],
    mode: "move" | "copy"
  ): Promise<TransferResult> {
    return invoke<TransferResult>("import_external_paths", {
      sourcePaths,
      mode,
    });
  }

  async undoFileTransfer(records: TransferRecord[]): Promise<number> {
    return invoke<number>("undo_file_transfer", { records });
  }

  async clipboardSetFiles(entries: FileEntry[], cut: boolean): Promise<void> {
    await invoke("clipboard_set_files", {
      relativePaths: entries.map((e) => e.relativePath),
      cut,
    });
  }

  async clipboardPasteFiles(): Promise<TransferResult> {
    return invoke<TransferResult>("clipboard_paste_files");
  }

  async queryShellMenu(entries: FileEntry[]): Promise<ShellMenuSnapshot> {
    return invoke<ShellMenuSnapshot>("query_shell_menu", {
      relativePaths: entries.map((e) => e.relativePath),
    });
  }

  async invokeShellMenuItem(sessionId: number, commandId: number): Promise<string> {
    return invoke<string>("invoke_shell_menu_item", { sessionId, commandId });
  }

  async closeShellMenu(sessionId: number): Promise<void> {
    await invoke("close_shell_menu", { sessionId });
  }

  async showClassicShellMenu(entries: FileEntry[]): Promise<string | null> {
    return invoke<string | null>("show_classic_shell_menu", {
      relativePaths: entries.map((e) => e.relativePath),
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

  async subscribeExternalFileDrop(
    onDrop: (paths: string[], position: { x: number; y: number }) => void
  ): Promise<() => void> {
    const unlisten = await getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === "drop" && event.payload.paths.length > 0) {
        onDrop(event.payload.paths, {
          x: event.payload.position.x,
          y: event.payload.position.y,
        });
      }
    });
    return unlisten;
  }
}
