import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Folder } from "lucide-react";
import type { FileEntry } from "../backend/types";

export interface CardItemProps {
  entry: FileEntry;
  x: number;
  y: number;
  zIndex: number;
  concealed: boolean;
  selected: boolean;
  dragging?: boolean;
  mergeReady?: boolean;
  detachReady?: boolean;
  editingNote?: boolean;
  onCommitNote?: (nextContent: string) => void;
  onCancelEditNote?: () => void;
  onPointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onDoubleClick?: (e: ReactMouseEvent<HTMLDivElement>) => void;
  onContextMenu?: (e: ReactMouseEvent<HTMLDivElement>) => void;
}

function renderSampleGraphic(kind?: "garden" | "ui") {
  if (kind === "garden") {
    return (
      <svg viewBox="0 0 110 82" className="card-graphic">
        <rect x="6" y="6" width="98" height="70" rx="4" fill="#D5E6D3" stroke="#9BB998" />
        <path d="M12 68 Q44 38 98 52 L98 72 L12 72 Z" fill="#C4B69F" opacity="0.85" />
        <circle cx="28" cy="26" r="11" fill="#6AA072" />
        <circle cx="46" cy="22" r="8" fill="#51895B" />
        <circle cx="80" cy="28" r="10" fill="#6AA072" />
        <rect x="46" y="42" width="28" height="16" rx="2" fill="#EFE9DF" stroke="#B7AA96" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 110 82" className="card-graphic">
      <rect x="8" y="8" width="94" height="66" rx="4" fill="#FFFFFF" stroke="#C5D0E0" />
      <rect x="8" y="8" width="94" height="12" rx="4" fill="#DCE4F0" />
      <rect x="14" y="26" width="38" height="22" rx="2" fill="#EBF1FA" />
      <rect x="58" y="26" width="38" height="8" rx="2" fill="#D6E0EE" />
      <rect x="58" y="38" width="26" height="6" rx="2" fill="#E6ECF5" />
      <rect x="14" y="54" width="82" height="12" rx="2" fill="#F2F5FA" />
    </svg>
  );
}

export function CardItem({
  entry,
  x,
  y,
  zIndex,
  concealed,
  selected,
  dragging = false,
  mergeReady = false,
  detachReady = false,
  editingNote = false,
  onCommitNote,
  onCancelEditNote,
  onPointerDown,
  onDoubleClick,
  onContextMenu,
}: CardItemProps) {
  const [noteDraft, setNoteDraft] = useState(entry.previewText ?? "");
  const noteInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setNoteDraft(entry.previewText ?? "");
  }, [entry.previewText, editingNote]);

  useEffect(() => {
    if (editingNote && noteInputRef.current) {
      noteInputRef.current.focus();
      const len = noteInputRef.current.value.length;
      noteInputRef.current.setSelectionRange(len, len);
    }
  }, [editingNote]);

  const classes = [
    "desk-card",
    entry.kind === "note" ? "is-note" : "",
    entry.kind === "shortcut" ? "is-shortcut" : "",
    selected ? "is-selected" : "",
    dragging ? "is-dragging" : "",
    mergeReady ? "is-merge-ready" : "",
    detachReady ? "is-detach-ready" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={classes}
      data-card-id={entry.id}
      style={{
        transform: `translate3d(${x}px, ${y}px, 0)`,
        zIndex: dragging ? 500 : zIndex,
      }}
      onPointerDown={(e) => {
        if (editingNote) {
          e.stopPropagation();
          return;
        }
        onPointerDown?.(e);
      }}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      {mergeReady && <div className="card-action-pill">Release to stack</div>}
      {detachReady && <div className="card-action-pill">Release to detach</div>}

      {entry.kind === "note" ? (
        <>
          <div className="note-bar">
            <span>Note</span>
            <span>.{entry.extension.toLowerCase()}</span>
          </div>
          {editingNote ? (
            <textarea
              ref={noteInputRef}
              className="note-inline-editor"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => onCommitNote?.(noteDraft)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  onCommitNote?.(noteDraft);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  onCancelEditNote?.();
                }
              }}
            />
          ) : (
            <div className="note-content">
              {concealed ? "Note hidden" : entry.previewText}
            </div>
          )}
        </>
      ) : entry.kind === "shortcut" ? (
        <>
          <div className="shortcut-body">
            <div className="shortcut-badge">
              {entry.fileName.slice(0, 1).toUpperCase()}
              <span className="shortcut-arrow">↗</span>
            </div>
          </div>
          <div className="card-footer">
            <span className="card-name" title={entry.fileName}>
              {entry.fileName}
            </span>
          </div>
        </>
      ) : (
        <>
          <div className="card-preview">
            {concealed && entry.kind !== "folder" ? (
              <div className="preview-concealed">{entry.extension}</div>
            ) : entry.kind === "folder" ? (
              <div className="folder-body">
                <div className="folder-head">
                  <Folder size={16} strokeWidth={1.65} />
                  <span>Folder</span>
                </div>
                <span className="folder-sub">
                  {entry.itemCount ?? 0} items · Explorer
                </span>
              </div>
            ) : entry.thumbnailUrl ? (
              <img
                src={entry.thumbnailUrl}
                alt={entry.fileName}
                className="card-thumb-img"
                draggable={false}
              />
            ) : entry.thumbnailKind ? (
              renderSampleGraphic(entry.thumbnailKind)
            ) : (
              <div className="doc-preview">
                <div className="doc-heading">
                  {entry.previewHeading ?? entry.fileName}
                </div>
                <div className="doc-snippet">{entry.previewText}</div>
              </div>
            )}
          </div>
          <div className="card-footer">
            <span className="card-name" title={entry.fileName}>
              {entry.fileName}
            </span>
            <span className="card-ext">{entry.extension}</span>
          </div>
        </>
      )}
    </div>
  );
}
