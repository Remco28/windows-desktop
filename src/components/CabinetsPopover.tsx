import { useState } from "react";
import { Archive, FolderOpen, FolderPlus, Plus, Trash2 } from "lucide-react";
import type { PinnedCabinet } from "../backend/types";
import { getCabinetSourceBadge } from "./FilingCabinetBar";

interface CabinetsPopoverProps {
  open: boolean;
  cabinets: PinnedCabinet[];
  stackPalette: string[];
  onPickAndAddCabinet: () => Promise<void>;
  onAddManualCabinet: (path: string, label: string) => void;
  onRenameCabinet: (cabinetId: string, label: string) => void;
  onCycleCabinetColor: (cabinetId: string) => void;
  onRemoveCabinet: (cabinetId: string) => void;
  onOpenCabinet: (cabinet: PinnedCabinet) => void;
}

export function CabinetsPopover({
  open,
  cabinets,
  stackPalette,
  onPickAndAddCabinet,
  onAddManualCabinet,
  onRenameCabinet,
  onCycleCabinetColor,
  onRemoveCabinet,
  onOpenCabinet,
}: CabinetsPopoverProps) {
  const [showManual, setShowManual] = useState(false);
  const [manualPath, setManualPath] = useState("");
  const [manualLabel, setManualLabel] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState("");

  if (!open) return null;

  function submitManual() {
    const cleanPath = manualPath.trim();
    if (!cleanPath) return;
    const derived =
      manualLabel.trim() ||
      cleanPath.split(/[\\/]/).filter(Boolean).pop() ||
      "Folder";
    onAddManualCabinet(cleanPath, derived);
    setManualPath("");
    setManualLabel("");
    setShowManual(false);
  }

  return (
    <div
      className="popover-panel cabinets-popover"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="popover-title-row">
        <div className="popover-title">
          <Archive size={14} strokeWidth={1.7} />
          <span>Filing Cabinets</span>
        </div>
        <span className="popover-subtitle">
          {cabinets.length} pinned
        </span>
      </div>

      <p className="field-hint">
        Drag any card or Stack to reveal your Filing Cabinets along the bottom edge.
        Supports OneDrive, Google Drive (G:\), local folders, and WSL (\\wsl.localhost\).
      </p>

      {cabinets.length === 0 ? (
        <div className="empty-hint">
          No Filing Cabinets pinned yet. Pin a frequently used folder to drag-and-file directly off your Desktop.
        </div>
      ) : (
        <div className="cabinet-list">
          {cabinets.map((cab) => {
            const isEditing = editingId === cab.id;
            const badge = getCabinetSourceBadge(cab.path);
            return (
              <div key={cab.id} className="cabinet-list-row">
                <button
                  type="button"
                  className="color-dot cabinet-color-btn"
                  style={{ backgroundColor: cab.color || stackPalette[0] }}
                  title="Click to cycle cabinet color"
                  aria-label={`Change color for ${cab.label}`}
                  onClick={() => onCycleCabinetColor(cab.id)}
                />
                <div className="cabinet-row-info">
                  {isEditing ? (
                    <input
                      type="text"
                      className="ui-field cabinet-inline-input"
                      autoFocus
                      value={labelDraft}
                      onChange={(e) => setLabelDraft(e.target.value)}
                      onBlur={() => {
                        if (labelDraft.trim()) {
                          onRenameCabinet(cab.id, labelDraft.trim());
                        }
                        setEditingId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          if (labelDraft.trim()) {
                            onRenameCabinet(cab.id, labelDraft.trim());
                          }
                          setEditingId(null);
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditingId(null);
                        }
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="cabinet-row-label"
                      title="Click to rename cabinet"
                      onClick={() => {
                        setEditingId(cab.id);
                        setLabelDraft(cab.label);
                      }}
                    >
                      <span>{cab.label}</span>
                      <span className="cabinet-source-pill">{badge}</span>
                    </button>
                  )}
                  <div className="cabinet-row-path" title={cab.path}>
                    {cab.path}
                  </div>
                </div>
                <div className="cabinet-row-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    title="Open folder in File Explorer"
                    aria-label={`Open ${cab.label} in File Explorer`}
                    onClick={() => onOpenCabinet(cab)}
                  >
                    <FolderOpen size={14} strokeWidth={1.65} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn is-danger-icon"
                    title="Unpin cabinet (does not delete folder)"
                    aria-label={`Unpin ${cab.label}`}
                    onClick={() => onRemoveCabinet(cab.id)}
                  >
                    <Trash2 size={14} strokeWidth={1.65} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showManual ? (
        <div className="cabinet-manual-box">
          <input
            type="text"
            className="ui-field"
            autoFocus
            placeholder="Path (e.g. \\wsl.localhost\Ubuntu\home\... or G:\My Drive\...)"
            value={manualPath}
            onChange={(e) => setManualPath(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submitManual();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setShowManual(false);
              }
            }}
          />
          <input
            type="text"
            className="ui-field"
            placeholder="Label (optional)"
            value={manualLabel}
            onChange={(e) => setManualLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submitManual();
              }
            }}
          />
          <div className="cabinet-manual-actions">
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              disabled={!manualPath.trim()}
              onClick={submitManual}
            >
              Pin Path
            </button>
            <button
              type="button"
              className="ui-btn"
              onClick={() => setShowManual(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="cabinet-footer-actions">
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            onClick={() => void onPickAndAddCabinet()}
          >
            <FolderPlus size={14} strokeWidth={1.65} />
            Pin Folder…
          </button>
          <button
            type="button"
            className="ui-btn"
            title="Paste a Windows, Google Drive, or WSL path directly"
            onClick={() => setShowManual(true)}
          >
            <Plus size={14} strokeWidth={1.65} />
            Enter Path
          </button>
        </div>
      )}
    </div>
  );
}
