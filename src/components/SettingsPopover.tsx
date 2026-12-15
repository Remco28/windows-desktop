import { useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  Keyboard,
  LayoutGrid,
  MousePointerClick,
  Palette,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { AppSettings, CardDensity, ContextMenuMode } from "../backend/types";
import type { DeskTheme } from "../theme/schema";
import { ThemePickerBody } from "./ThemePopover";

interface SettingsPopoverProps {
  open: boolean;
  rootPath: string;
  itemCount: number;
  cloudOnlyCount: number;
  mode: "tauri" | "mock";
  settings: AppSettings;
  showPreviews: boolean;
  themes: DeskTheme[];
  activeThemeId: string;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onTogglePreviews: () => void;
  onRepackDesk: () => void;
  onSelectTheme: (themeId: string) => void;
  onImportTheme: (theme: DeskTheme) => void;
  onDeleteCustomTheme: (themeId: string) => void;
  onNotify: (message: string) => void;
  onClose: () => void;
}

const HOTKEY_PRESETS = [
  { label: "Alt + Space", value: "Alt+Space" },
  { label: "Ctrl + Alt + D", value: "Ctrl+Alt+D" },
  { label: "Ctrl + Shift + Space", value: "Ctrl+Shift+Space" },
  { label: "Disabled", value: "" },
];

const DENSITY_OPTIONS: Array<{ id: CardDensity; label: string }> = [
  { id: "compact", label: "Compact" },
  { id: "standard", label: "Standard" },
  { id: "roomy", label: "Roomy" },
];

export function SettingsPopover({
  open,
  rootPath,
  itemCount,
  cloudOnlyCount,
  mode,
  settings,
  showPreviews,
  themes,
  activeThemeId,
  onSaveSettings,
  onTogglePreviews,
  onRepackDesk,
  onSelectTheme,
  onImportTheme,
  onDeleteCustomTheme,
  onNotify,
  onClose,
}: SettingsPopoverProps) {
  const [section, setSection] = useState<"general" | "theme">("general");
  const [hotkeyDraft, setHotkeyDraft] = useState(settings.globalHotkey ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setHotkeyDraft(settings.globalHotkey ?? "");
  }, [settings.globalHotkey, open]);

  if (!open) return null;

  async function applyHotkey(value: string) {
    setSaving(true);
    try {
      const cleaned = value.trim();
      await onSaveSettings({
        ...settings,
        globalHotkey: cleaned.length > 0 ? cleaned : null,
      });
    } finally {
      setSaving(false);
    }
  }

  async function applyDensity(density: CardDensity) {
    setSaving(true);
    try {
      await onSaveSettings({ ...settings, cardDensity: density });
    } finally {
      setSaving(false);
    }
  }

  async function applyContextMenuMode(modeValue: ContextMenuMode) {
    setSaving(true);
    try {
      await onSaveSettings({ ...settings, contextMenuMode: modeValue });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="popover-panel settings-popover"
      role="dialog"
      aria-label="Desk Settings"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="popover-header">
        <span className="popover-title">Settings</span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close settings panel"
          onClick={onClose}
        >
          <X size={16} strokeWidth={1.65} />
        </button>
      </div>

      <div className="settings-tabs" role="tablist" aria-label="Settings Sections">
        <button
          type="button"
          role="tab"
          aria-selected={section === "general"}
          className={`settings-tab-btn${section === "general" ? " is-active" : ""}`}
          onClick={() => setSection("general")}
        >
          <SlidersHorizontal size={14} strokeWidth={1.65} />
          <span>General</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === "theme"}
          className={`settings-tab-btn${section === "theme" ? " is-active" : ""}`}
          onClick={() => setSection("theme")}
        >
          <Palette size={14} strokeWidth={1.65} />
          <span>Theme</span>
        </button>
      </div>

      {section === "theme" ? (
        <ThemePickerBody
          active={open && section === "theme"}
          themes={themes}
          activeThemeId={activeThemeId}
          onSelectTheme={onSelectTheme}
          onImportTheme={onImportTheme}
          onDeleteCustomTheme={onDeleteCustomTheme}
          onNotify={onNotify}
        />
      ) : (
        <>
          <div className="ai-themer-section">
            <div className="section-caption">
              <LayoutGrid
                size={14}
                strokeWidth={1.65}
                style={{ verticalAlign: "text-bottom", marginRight: 6 }}
              />
              Display & Card Size
            </div>
            <div className="density-row">
              {DENSITY_OPTIONS.map((opt) => {
                const active = settings.cardDensity === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    className={`theme-chip${active ? " is-selected" : ""}`}
                    onClick={() => void applyDensity(opt.id)}
                  >
                    <span className="theme-chip-name">{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="action-row">
              <button
                type="button"
                className={`ui-btn${!showPreviews ? " ui-btn-active" : ""}`}
                onClick={onTogglePreviews}
              >
                {showPreviews ? (
                  <Eye size={15} strokeWidth={1.65} />
                ) : (
                  <EyeOff size={15} strokeWidth={1.65} />
                )}
                {showPreviews ? "Previews: On" : "Previews: Hidden"}
              </button>
              <button
                type="button"
                className="ui-btn"
                onClick={() => {
                  onRepackDesk();
                  onClose();
                }}
              >
                Arrange Loose Cards
              </button>
            </div>
          </div>

          <div className="popover-divider" />

          <div className="ai-themer-section">
            <div className="section-caption">
              <MousePointerClick
                size={14}
                strokeWidth={1.65}
                style={{ verticalAlign: "text-bottom", marginRight: 6 }}
              />
              Icon Right-Click Menu
            </div>
            <div className="theme-grid">
              <button
                type="button"
                disabled={saving}
                className={`theme-chip${(settings.contextMenuMode ?? "unified") === "unified" ? " is-selected" : ""}`}
                onClick={() => void applyContextMenuMode("unified")}
              >
                <span className="theme-chip-name">Unified Windows</span>
              </button>
              <button
                type="button"
                disabled={saving}
                className={`theme-chip${settings.contextMenuMode === "desk" ? " is-selected" : ""}`}
                onClick={() => void applyContextMenuMode("desk")}
              >
                <span className="theme-chip-name">Desk Only</span>
              </button>
            </div>
            <p className="section-help">
              Unified shows real Windows Shell actions (Open with, OneDrive, 7-Zip, Properties) styled in your theme. Shift+Right-Click always opens the classic Win32 menu.
            </p>
          </div>

          <div className="popover-divider" />

          <div className="ai-themer-section">
            <div className="section-caption">
              <Keyboard
                size={14}
                strokeWidth={1.65}
                style={{ verticalAlign: "text-bottom", marginRight: 6 }}
              />
              Global Summon Hotkey
            </div>
            <div className="theme-grid">
              {HOTKEY_PRESETS.map((preset) => {
                const active = (settings.globalHotkey ?? "") === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={saving}
                    className={`theme-chip${active ? " is-selected" : ""}`}
                    onClick={() => void applyHotkey(preset.value)}
                  >
                    <span className="theme-chip-name">{preset.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="action-row">
              <input
                type="text"
                className="ui-field"
                placeholder="Custom (e.g. Ctrl+Alt+Space)"
                value={hotkeyDraft}
                onChange={(e) => setHotkeyDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void applyHotkey(hotkeyDraft);
                  }
                }}
              />
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                disabled={saving}
                onClick={() => void applyHotkey(hotkeyDraft)}
              >
                Save
              </button>
            </div>
          </div>

          <div className="popover-divider" />

          <div className="ai-themer-section">
            <div className="section-caption">
              Desk Folder · {itemCount} items
              {cloudOnlyCount > 0 ? ` (${cloudOnlyCount} OneDrive online-only)` : ""}
            </div>
            <div className="settings-path-box" title={rootPath}>
              {rootPath}
            </div>
            <p className="section-help">
              {mode === "tauri"
                ? "Synced live with your Desktop. Layout adapts across window sizes and ultrawide monitors."
                : "Running in browser preview mode with mock Desktop files."}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
