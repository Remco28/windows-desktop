import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Copy, Plus, Trash2, X } from "lucide-react";
import { buildAiThemePrompt } from "../theme/aiPrompt";
import {
  applyThemeToDocument,
  parseAndValidateTheme,
  type DeskTheme,
} from "../theme/schema";

export interface ThemePickerBodyProps {
  active: boolean;
  themes: DeskTheme[];
  activeThemeId: string;
  onSelectTheme: (themeId: string) => void;
  onImportTheme: (theme: DeskTheme) => void;
  onDeleteCustomTheme: (themeId: string) => void;
  onNotify: (message: string) => void;
}

export function ThemePickerBody({
  active,
  themes,
  activeThemeId,
  onSelectTheme,
  onImportTheme,
  onDeleteCustomTheme,
  onNotify,
}: ThemePickerBodyProps) {
  const [importOpen, setImportOpen] = useState(false);
  const [jsonDraft, setJsonDraft] = useState("");
  const [promptFallback, setPromptFallback] = useState(false);

  const activeTheme = useMemo(
    () => themes.find((t) => t.id === activeThemeId) ?? themes[0],
    [themes, activeThemeId]
  );

  const validation = useMemo(() => {
    if (!jsonDraft.trim()) return null;
    return parseAndValidateTheme(jsonDraft);
  }, [jsonDraft]);

  // Live preview valid pasted JSON; revert cleanly if cleared or closed.
  useEffect(() => {
    if (active && importOpen && validation?.ok && validation.theme) {
      applyThemeToDocument(validation.theme);
      return;
    }
    if (activeTheme) {
      applyThemeToDocument(activeTheme);
    }
  }, [active, importOpen, validation, activeTheme]);

  async function handleCopyAiPrompt() {
    const promptText = buildAiThemePrompt();
    try {
      await navigator.clipboard.writeText(promptText);
      // desktop-polish: verify clipboard write before claiming success.
      const readBack = await navigator.clipboard.readText().catch(() => null);
      if (readBack !== null && readBack !== promptText) {
        setPromptFallback(true);
        onNotify("Clipboard could not be verified — copy the prompt below manually");
        return;
      }
      setPromptFallback(false);
      onNotify("Copied AI theme prompt to clipboard");
    } catch {
      setPromptFallback(true);
      onNotify("Clipboard access blocked — copy the prompt below manually");
    }
  }

  function handleSaveImport() {
    if (!validation?.ok || !validation.theme) return;
    onImportTheme(validation.theme);
    setJsonDraft("");
    setImportOpen(false);
    onNotify(`Saved theme "${validation.theme.name}"`);
  }

  function handleCancelImport() {
    setJsonDraft("");
    setImportOpen(false);
    if (activeTheme) applyThemeToDocument(activeTheme);
  }

  return (
    <>
      <div className="theme-grid">
        {themes.map((theme) => {
          const selected = theme.id === activeThemeId;
          return (
            <div key={theme.id} className="theme-chip-wrap">
              <button
                type="button"
                className={`theme-chip${selected ? " is-selected" : ""}`}
                onClick={() => {
                  setImportOpen(false);
                  setJsonDraft("");
                  onSelectTheme(theme.id);
                }}
              >
                <span
                  className="theme-swatch"
                  style={{
                    backgroundColor: theme.colors.deskBg,
                    borderColor: theme.colors.border,
                  }}
                >
                  <span
                    className="theme-swatch-accent"
                    style={{ backgroundColor: theme.colors.accent }}
                  />
                </span>
                <span className="theme-chip-name">{theme.name}</span>
              </button>
              {!theme.builtIn && (
                <button
                  type="button"
                  className="theme-delete-btn"
                  title={`Remove ${theme.name}`}
                  aria-label={`Remove ${theme.name}`}
                  onClick={() => onDeleteCustomTheme(theme.id)}
                >
                  <Trash2 size={14} strokeWidth={1.65} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="popover-divider" />

      <div className="ai-themer-section">
        <div className="section-caption">AI-Assisted Theme Creator</div>
        <p className="section-help">
          Copy the schema prompt into ChatGPT or Claude, describe your desk vibe,
          then paste the JSON below for a live preview.
        </p>
        <div className="action-row">
          <button type="button" className="ui-btn" onClick={handleCopyAiPrompt}>
            <Copy size={16} strokeWidth={1.65} />
            Copy AI Prompt
          </button>
          <button
            type="button"
            className={`ui-btn${importOpen ? " ui-btn-active" : ""}`}
            onClick={() => {
              if (importOpen) {
                handleCancelImport();
              } else {
                setImportOpen(true);
              }
            }}
          >
            <Plus size={16} strokeWidth={1.65} />
            Import JSON…
          </button>
        </div>

        {promptFallback && (
          <textarea
            className="ui-field mono-textarea"
            rows={4}
            readOnly
            value={buildAiThemePrompt()}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}

        {importOpen && (
          <div className="import-box">
            <textarea
              className="ui-field mono-textarea"
              rows={6}
              placeholder='Paste theme JSON here (markdown ```json fences are stripped automatically)…'
              value={jsonDraft}
              onChange={(e) => setJsonDraft(e.target.value)}
            />

            {validation && !validation.ok && (
              <div className="validation-box validation-error">
                {validation.errors.slice(0, 3).map((err) => (
                  <div key={err}>{err}</div>
                ))}
              </div>
            )}

            {validation?.ok && validation.warnings.length > 0 && (
              <div className="validation-box validation-warn">
                <div className="validation-warn-head">
                  <AlertTriangle size={14} strokeWidth={1.7} />
                  <span>Contrast or schema notes (live previewing)</span>
                </div>
                {validation.warnings.map((w) => (
                  <div key={w}>{w}</div>
                ))}
              </div>
            )}

            {validation?.ok && validation.warnings.length === 0 && (
              <div className="validation-box validation-ok">
                <Check size={14} strokeWidth={1.7} />
                <span>Valid theme — live previewing "{validation.theme?.name}"</span>
              </div>
            )}

            <div className="action-row">
              <button type="button" className="ui-btn" onClick={handleCancelImport}>
                Cancel
              </button>
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                disabled={!validation?.ok}
                onClick={handleSaveImport}
              >
                Save Theme
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

interface ThemePopoverProps {
  open: boolean;
  themes: DeskTheme[];
  activeThemeId: string;
  onSelectTheme: (themeId: string) => void;
  onImportTheme: (theme: DeskTheme) => void;
  onDeleteCustomTheme: (themeId: string) => void;
  onClose: () => void;
  onNotify: (message: string) => void;
}

export function ThemePopover({
  open,
  themes,
  activeThemeId,
  onSelectTheme,
  onImportTheme,
  onDeleteCustomTheme,
  onClose,
  onNotify,
}: ThemePopoverProps) {
  if (!open) return null;

  return (
    <div
      className="popover-panel theme-popover"
      role="dialog"
      aria-label="Desk Theme"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="popover-header">
        <span className="popover-title">Desk Theme</span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close theme panel"
          onClick={onClose}
        >
          <X size={16} strokeWidth={1.65} />
        </button>
      </div>

      <ThemePickerBody
        active={open}
        themes={themes}
        activeThemeId={activeThemeId}
        onSelectTheme={onSelectTheme}
        onImportTheme={onImportTheme}
        onDeleteCustomTheme={onDeleteCustomTheme}
        onNotify={onNotify}
      />
    </div>
  );
}
