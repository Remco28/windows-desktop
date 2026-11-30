import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { DEFAULT_THEME_ID } from "../theme/presets";
import type { DeskTheme } from "../theme/schema";
import type { DeskBackend } from "./adapter";
import type { AppSettings, DeskMetadata, DeskSnapshot, FileEntry } from "./types";

interface RustDeskSnapshotDto {
  deskId: string;
  rootPath: string;
  label: string;
  entries: FileEntry[];
  metadata: DeskMetadata | null;
}

function createFreshMetadata(rootPath: string, entries: FileEntry[]): DeskMetadata {
  const cards: DeskMetadata["cards"] = {};
  // Place initial unorganized files in clean rows around the desk, leaving center clear.
  const cols = 5;
  entries.forEach((entry, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    cards[entry.id] = {
      x: 40 + col * 168,
      y: 48 + row * 184,
      zIndex: idx + 1,
    };
  });

  return {
    version: 1,
    deskPath: rootPath,
    activeThemeId: DEFAULT_THEME_ID,
    showPreviews: true,
    cards,
    stacks: [],
  };
}

export class TauriDeskBackend implements DeskBackend {
  readonly mode = "tauri" as const;

  async loadDefaultDesk(): Promise<DeskSnapshot> {
    const dto = await invoke<RustDeskSnapshotDto>("load_default_desk");
    const metadata =
      dto.metadata && dto.metadata.version === 1
        ? dto.metadata
        : createFreshMetadata(dto.rootPath, dto.entries);

    return {
      deskId: dto.deskId,
      rootPath: dto.rootPath,
      label: dto.label,
      entries: dto.entries,
      metadata,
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
    return invoke<AppSettings>("load_settings");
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
