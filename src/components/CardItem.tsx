import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Cloud, Globe } from "lucide-react";
import type { CardDimensions, FileEntry } from "../backend/types";
import {
  HTML_PREVIEW_EXTENSIONS,
  analyzeHtmlForCardPreview,
} from "../preview/richPreviews";
import { FileFamilyIconArt, FolderPocketArt } from "./CardArtwork";
import {
  classifyCardIconFamily,
  formatTextCardPreview,
  parseDelimitedCardPreview,
  shouldPreferCraftedIcon,
} from "./cardContentFormat";

export interface CardItemProps {
  entry: FileEntry;
  dims: CardDimensions;
  x: number;
  y: number;
  zIndex: number;
  rotation?: number;
  concealed: boolean;
  selected: boolean;
  isStackCover?: boolean;
  isStackUnder?: boolean;
  dragging?: boolean;
  isCut?: boolean;
  mergeReady?: boolean;
  detachReady?: boolean;
  resolvedThumbnailUrl?: string | null;
  editingNote?: boolean;
  editingName?: boolean;
  onCommitNote?: (nextContent: string) => void;
  onCancelEditNote?: () => void;
  onCommitRename?: (nextName: string) => void;
  onCancelRename?: () => void;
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
  dims,
  x,
  y,
  zIndex,
  rotation = 0,
  concealed,
  selected,
  isStackCover = false,
  isStackUnder = false,
  dragging = false,
  isCut = false,
  mergeReady = false,
  detachReady = false,
  resolvedThumbnailUrl,
  editingNote = false,
  editingName = false,
  onCommitNote,
  onCancelEditNote,
  onCommitRename,
  onCancelRename,
  onPointerDown,
  onDoubleClick,
  onContextMenu,
}: CardItemProps) {
  const [noteDraft, setNoteDraft] = useState(entry.previewText ?? "");
  const [nameDraft, setNameDraft] = useState(entry.fileName);
  const noteInputRef = useRef<HTMLTextAreaElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNoteDraft(entry.previewText ?? "");
  }, [entry.previewText, editingNote]);

  useEffect(() => {
    setNameDraft(entry.fileName);
  }, [entry.fileName, editingName]);

  useEffect(() => {
    if (editingNote && noteInputRef.current) {
      noteInputRef.current.focus();
      const val = noteInputRef.current.value.trim();
      if (val === "Quick note…" || val === "New quick note…" || val === "Quick desk note…") {
        noteInputRef.current.select();
      } else {
        const len = noteInputRef.current.value.length;
        noteInputRef.current.setSelectionRange(len, len);
      }
    }
  }, [editingNote]);

  useEffect(() => {
    if (editingName && renameInputRef.current) {
      renameInputRef.current.focus();
      const val = renameInputRef.current.value;
      const dotIdx = entry.kind === "folder" ? -1 : val.lastIndexOf(".");
      if (dotIdx > 0) {
        renameInputRef.current.setSelectionRange(0, dotIdx);
      } else {
        renameInputRef.current.select();
      }
    }
  }, [editingName, entry.kind]);

  const cardWidth =
    entry.kind === "note"
      ? dims.noteWidth
      : entry.kind === "shortcut"
        ? dims.shortcutWidth
        : dims.width;
  const cardHeight =
    entry.kind === "note"
      ? dims.noteHeight
      : entry.kind === "shortcut"
        ? dims.shortcutHeight
        : dims.height;

  const classes = [
    "desk-card",
    entry.kind === "note" ? "is-note" : "",
    entry.kind === "shortcut" ? "is-shortcut" : "",
    selected ? "is-selected" : "",
    isStackCover ? "is-stack-cover" : "",
    isStackUnder ? "is-stack-under" : "",
    dragging ? "is-dragging" : "",
    isCut ? "is-cut" : "",
    mergeReady ? "is-merge-ready" : "",
    detachReady ? "is-detach-ready" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const thumbUrl = resolvedThumbnailUrl || entry.thumbnailUrl || null;
  const isHtmlFile =
    entry.kind === "file" && HTML_PREVIEW_EXTENSIONS.has(entry.extension.toUpperCase());
  const iconFamily = useMemo(
    () => classifyCardIconFamily(entry.extension),
    [entry.extension]
  );
  const preferCraftedIcon = shouldPreferCraftedIcon(iconFamily);

  const htmlPreview = useMemo(() => {
    if (!isHtmlFile || concealed) return null;
    const raw = entry.fullText ?? entry.previewText ?? "";
    if (!raw) return null;
    return analyzeHtmlForCardPreview(
      `${entry.id}:${entry.modifiedAtMs}`,
      raw,
      entry.fileName
    );
  }, [concealed, entry.fileName, entry.fullText, entry.id, entry.modifiedAtMs, entry.previewText, isHtmlFile]);

  const csvPreview = useMemo(() => {
    if (entry.kind !== "file" || concealed) return null;
    return parseDelimitedCardPreview(entry.fullText ?? entry.previewText, entry.extension);
  }, [concealed, entry.extension, entry.fullText, entry.kind, entry.previewText]);

  const textCardPreview = useMemo(() => {
    if (
      entry.kind !== "file" ||
      concealed ||
      isHtmlFile ||
      csvPreview !== null ||
      (!entry.previewHeading && !entry.previewText)
    ) {
      return null;
    }
    return formatTextCardPreview(
      entry.previewHeading,
      entry.fullText ?? entry.previewText,
      entry.fileName,
      entry.extension
    );
  }, [
    concealed,
    csvPreview,
    entry.extension,
    entry.fileName,
    entry.fullText,
    entry.kind,
    entry.previewHeading,
    entry.previewText,
    isHtmlFile,
  ]);

  const htmlScale = Math.max(0.1, (cardWidth - 10) / 760);

  const renameInputEl = (
    <input
      ref={renameInputRef}
      type="text"
      className="card-rename-input"
      value={nameDraft}
      onChange={(e) => setNameDraft(e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => onCommitRename?.(nameDraft)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          onCommitRename?.(nameDraft);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onCancelRename?.();
        }
      }}
    />
  );

  return (
    <div
      className={classes}
      data-card-id={entry.id}
      title={entry.fileName}
      style={{
        width: cardWidth,
        height: cardHeight,
        transform:
          rotation && !dragging
            ? `translate3d(${x}px, ${y}px, 0) rotate(${rotation}deg)`
            : `translate3d(${x}px, ${y}px, 0)`,
        zIndex: dragging ? 500 : zIndex,
      }}
      onPointerDown={(e) => {
        if (editingNote || editingName) {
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
      {isStackCover && (
        <span className="card-cover-badge" title="Top card of this stack">
          Top
        </span>
      )}

      {entry.isCloudOnly && (
        <span
          className="cloud-badge"
          title="OneDrive online-only file (press Space to Peek or double-click to open)"
        >
          <Cloud size={11} strokeWidth={1.8} />
        </span>
      )}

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
              placeholder="Write a note…"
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
              {concealed ? (
                "Note hidden"
              ) : entry.previewText && entry.previewText.trim().length > 0 ? (
                entry.previewText
              ) : (
                <span className="note-placeholder">Double-click to write…</span>
              )}
            </div>
          )}
        </>
      ) : entry.kind === "shortcut" ? (
        <>
          <div className="shortcut-body">
            {thumbUrl && !concealed ? (
              <div className="shortcut-icon-wrap">
                <img
                  src={thumbUrl}
                  alt={entry.fileName}
                  className="shortcut-icon-img"
                  draggable={false}
                />
                <span className="shortcut-arrow">↗</span>
              </div>
            ) : (
              <div className="shortcut-badge">
                {entry.fileName.slice(0, 1).toUpperCase()}
                <span className="shortcut-arrow">↗</span>
              </div>
            )}
          </div>
          <div className="card-footer">
            {editingName ? (
              renameInputEl
            ) : (
              <span className="card-name">
                {entry.fileName.replace(/\.lnk$/i, "")}
              </span>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="card-preview">
            {concealed && entry.kind !== "folder" ? (
              <div className="preview-concealed">{entry.extension}</div>
            ) : entry.kind === "folder" ? (
              <FolderPocketArt itemCount={entry.itemCount} />
            ) : isHtmlFile ? (
              htmlPreview?.hasVisualBody && htmlPreview.miniSrcDoc ? (
                <div className="html-mini-page-wrap">
                  <iframe
                    title={htmlPreview.title}
                    sandbox=""
                    loading="lazy"
                    tabIndex={-1}
                    srcDoc={htmlPreview.miniSrcDoc}
                    className="html-mini-iframe"
                    style={{ transform: `scale(${htmlScale})` }}
                  />
                </div>
              ) : (
                <div className="html-fallback-card">
                  <div className="html-fallback-bar">
                    <Globe size={11} strokeWidth={1.7} />
                    <span>Web Page</span>
                  </div>
                  <div className="html-fallback-title">
                    {htmlPreview?.title ?? entry.fileName.replace(/\.(html|htm)$/i, "")}
                  </div>
                  {htmlPreview?.snippet && (
                    <div className="html-fallback-snippet">{htmlPreview.snippet}</div>
                  )}
                </div>
              )
            ) : csvPreview ? (
              <div className="csv-card-preview">
                <div className="doc-card-head">
                  <span className="csv-card-title">
                    {entry.fileName.replace(/\.(csv|tsv)$/i, "")}
                  </span>
                  <span className="doc-corner-mark">{entry.extension.toUpperCase()}</span>
                </div>
                <div className="csv-mini-table">
                  <div className="csv-mini-row is-header">
                    {csvPreview.headers.map((cell, idx) => (
                      <span key={`h-${idx}`}>{cell}</span>
                    ))}
                  </div>
                  {csvPreview.rows.map((row, rIdx) => (
                    <div key={`r-${rIdx}`} className="csv-mini-row">
                      {row.map((cell, cIdx) => (
                        <span key={`c-${rIdx}-${cIdx}`}>{cell}</span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ) : textCardPreview ? (
              <div
                className={`doc-preview${textCardPreview.isCode ? " is-code-preview" : ""}`}
              >
                <div className="doc-card-head">
                  <div className="doc-heading">{textCardPreview.title}</div>
                  <span className="doc-corner-mark">
                    {entry.extension.toUpperCase().slice(0, 4)}
                  </span>
                </div>
                <div className="doc-body-fade">
                  {textCardPreview.lines.map((line, idx) =>
                    line.isBullet ? (
                      <div key={idx} className="doc-bullet-line">
                        <span className="doc-bullet-dot" aria-hidden="true" />
                        <span>{line.text}</span>
                      </div>
                    ) : (
                      <div key={idx} className="doc-snippet-line">
                        {line.text}
                      </div>
                    )
                  )}
                </div>
              </div>
            ) : thumbUrl && !preferCraftedIcon ? (
              <img
                src={thumbUrl}
                alt={entry.fileName}
                className="card-thumb-img"
                draggable={false}
              />
            ) : entry.thumbnailKind ? (
              renderSampleGraphic(entry.thumbnailKind)
            ) : (
              <FileFamilyIconArt
                family={iconFamily}
                extension={entry.extension}
                sizeBytes={entry.sizeBytes}
              />
            )}
          </div>
          <div className="card-footer">
            {editingName ? (
              renameInputEl
            ) : (
              <span className="card-name">{entry.fileName}</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
