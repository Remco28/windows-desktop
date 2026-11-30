import { useEffect, useState } from "react";
import { ExternalLink, Folder, Pencil, X } from "lucide-react";
import type { FileEntry } from "../backend/types";

interface PeekModalProps {
  entry: FileEntry | null;
  onClose: () => void;
  onOpenExternal: (entry: FileEntry) => void;
  onSaveNote?: (entryId: string, nextContent: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatAge(modifiedAtMs: number): string {
  const diffMs = Math.max(0, Date.now() - modifiedAtMs);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return mins <= 1 ? "Just now" : `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(modifiedAtMs).toLocaleDateString();
}

export function PeekModal({
  entry,
  onClose,
  onOpenExternal,
  onSaveNote,
}: PeekModalProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    setEditing(false);
    setDraft(entry?.fullText ?? entry?.previewText ?? "");
  }, [entry]);

  if (!entry) return null;

  function handleSave() {
    if (!entry || !onSaveNote) return;
    onSaveNote(entry.id, draft);
    setEditing(false);
  }

  return (
    <div
      className="peek-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Peek ${entry.fileName}`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="peek-dialog" onPointerDown={(e) => e.stopPropagation()}>
        <div className="peek-header">
          <div className="peek-title-wrap">
            <span className="peek-title">{entry.fileName}</span>
            <span className="peek-ext-badge">{entry.extension}</span>
          </div>
          <div className="peek-header-actions">
            {entry.kind === "note" && onSaveNote && !editing && (
              <button
                type="button"
                className="ui-btn"
                onClick={() => setEditing(true)}
              >
                <Pencil size={15} strokeWidth={1.65} />
                Edit
              </button>
            )}
            <button
              type="button"
              className="ui-btn"
              onClick={() => onOpenExternal(entry)}
            >
              <ExternalLink size={15} strokeWidth={1.65} />
              {entry.kind === "folder" ? "Open in Explorer" : "Open"}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close Peek"
              onClick={onClose}
            >
              <X size={16} strokeWidth={1.65} />
            </button>
          </div>
        </div>

        <div className="peek-content">
          {entry.kind === "note" && editing ? (
            <div className="peek-note-editor">
              <textarea
                className="ui-field peek-textarea"
                rows={10}
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    handleSave();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    setEditing(false);
                    setDraft(entry.fullText ?? entry.previewText ?? "");
                  }
                }}
              />
              <div className="peek-edit-actions">
                <button
                  type="button"
                  className="ui-btn"
                  onClick={() => {
                    setEditing(false);
                    setDraft(entry.fullText ?? entry.previewText ?? "");
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ui-btn ui-btn-primary"
                  onClick={handleSave}
                >
                  Save Note (Ctrl+Enter)
                </button>
              </div>
            </div>
          ) : entry.thumbnailUrl ? (
            <div className="peek-image-wrap">
              <img
                src={entry.thumbnailUrl}
                alt={entry.fileName}
                className="peek-image"
              />
            </div>
          ) : entry.kind === "folder" ? (
            <div className="peek-folder-summary">
              <Folder size={40} strokeWidth={1.5} />
              <div className="peek-folder-name">{entry.fileName}</div>
              <div className="peek-folder-meta">
                {entry.itemCount ?? 0} items · Real Desktop subfolder
              </div>
              <p className="peek-folder-note">
                Double-click or use Open in Explorer to browse this folder in
                Windows File Explorer.
              </p>
            </div>
          ) : (
            <pre className="peek-text">
              {entry.fullText ?? entry.previewText ?? "No preview available for this file."}
            </pre>
          )}
        </div>

        <div className="peek-footer">
          <span>
            {entry.kind === "folder"
              ? `${entry.itemCount ?? 0} items`
              : formatBytes(entry.sizeBytes)}{" "}
            · Modified {formatAge(entry.modifiedAtMs)}
          </span>
          <span>Space or Esc to close</span>
        </div>
      </div>
    </div>
  );
}
