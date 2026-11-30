import { useEffect, useState } from "react";
import { Keyboard, X } from "lucide-react";
import type { AppSettings } from "../backend/types";

interface SettingsPopoverProps {
  open: boolean;
  rootPath: string;
  mode: "tauri" | "mock";
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onClose: () => void;
}

const HOTKEY_PRESETS = [
  { label: "Alt + Space", value: "Alt+Space" },
  { label: "Ctrl + Alt + D", value: "Ctrl+Alt+D" },
  { label: "Ctrl + Shift + Space", value: "Ctrl+Shift+Space" },
  { label: "Disabled", value: "" },
];

export function SettingsPopover({
  open,
  rootPath,
  mode,
  settings,
  onSaveSettings,
  onClose,
}: SettingsPopoverProps) {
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

      <div className="ai-themer-section">
        <div className="section-caption">
          <Keyboard
            size={14}
            strokeWidth={1.65}
            style={{ verticalAlign: "text-bottom", marginRight: 6 }}
          />
          Global Summon Hotkey
        </div>
        <p className="section-help">
          Bring Desktop by Teamremco to the front (or tuck it away) from any app.
        </p>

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
        <div className="section-caption">Desk Folder</div>
        <div className="settings-path-box" title={rootPath}>
          {rootPath}
        </div>
        <p className="section-help">
          {mode === "tauri"
            ? "Synced live with Windows Desktop. Layout metadata is stored safely in AppData."
            : "Running in browser preview mode with mock Desktop files."}
        </p>
      </div>
    </div>
  );
}
