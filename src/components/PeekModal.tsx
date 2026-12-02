import { useEffect, useState } from "react";
import { Cloud, ExternalLink, Folder, Pencil, X } from "lucide-react";
import type { FileEntry } from "../backend/types";
import {
  TEXT_PREVIEW_EXTENSIONS,
  decodeBase64Utf8,
  renderDocxPeekHtml,
} from "../preview/docxPreview";
import { renderPdfPeekPages } from "../preview/pdfPreview";

interface PeekModalProps {
  entry: FileEntry | null;
  loadFileBase64: (entry: FileEntry) => Promise<string | null>;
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
  loadFileBase64,
  onClose,
  onOpenExternal,
  onSaveNote,
}: PeekModalProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [pdfPages, setPdfPages] = useState<string[] | null>(null);
  const [pdfTotalPages, setPdfTotalPages] = useState<number>(0);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const [docxHtml, setDocxHtml] = useState<string | null>(null);
  const [docxLoading, setDocxLoading] = useState(false);
  const [docxError, setDocxError] = useState<string | null>(null);

  const [loadedText, setLoadedText] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);

  useEffect(() => {
    setEditing(false);
    setDraft(entry?.fullText ?? entry?.previewText ?? "");
    setPdfPages(null);
    setPdfTotalPages(0);
    setPdfError(null);
    setPdfLoading(false);
    setDocxHtml(null);
    setDocxError(null);
    setDocxLoading(false);
    setLoadedText(null);
    setTextLoading(false);

    if (!entry) return;
    const ext = entry.extension.toUpperCase();
    let cancelled = false;

    if (ext === "PDF") {
      setPdfLoading(true);
      loadFileBase64(entry)
        .then(async (b64) => {
          if (cancelled) return;
          if (!b64) {
            setPdfLoading(false);
            return;
          }
          const rendered = await renderPdfPeekPages(b64, 16);
          if (cancelled) return;
          setPdfPages(rendered.pages);
          setPdfTotalPages(rendered.totalPages);
          setPdfLoading(false);
        })
        .catch((err) => {
          if (cancelled) return;
          setPdfError(err instanceof Error ? err.message : "Could not render PDF preview");
          setPdfLoading(false);
        });
    } else if (ext === "DOCX") {
      setDocxLoading(true);
      const cacheKey = `${entry.id}:${entry.modifiedAtMs}`;
      loadFileBase64(entry)
        .then(async (b64) => {
          if (cancelled) return;
          if (!b64) {
            setDocxLoading(false);
            return;
          }
          const html = await renderDocxPeekHtml(cacheKey, b64);
          if (cancelled) return;
          setDocxHtml(html);
          setDocxLoading(false);
        })
        .catch((err) => {
          if (cancelled) return;
          setDocxError(
            err instanceof Error ? err.message : "Could not render Word document preview"
          );
          setDocxLoading(false);
        });
    } else if (
      entry.kind !== "note" &&
      TEXT_PREVIEW_EXTENSIONS.has(ext) &&
      (!entry.fullText || entry.sizeBytes > 24_000)
    ) {
      setTextLoading(true);
      loadFileBase64(entry)
        .then((b64) => {
          if (cancelled) return;
          if (b64) {
            setLoadedText(decodeBase64Utf8(b64));
          }
          setTextLoading(false);
        })
        .catch(() => {
          if (!cancelled) setTextLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [entry, loadFileBase64]);

  if (!entry) return null;

  function handleSave() {
    if (!entry || !onSaveNote) return;
    onSaveNote(entry.id, draft);
    setEditing(false);
  }

  const extUpper = entry.extension.toUpperCase();
  const isPdf = extUpper === "PDF";
  const isDocx = extUpper === "DOCX";
  const isTextFile = entry.kind === "note" || TEXT_PREVIEW_EXTENSIONS.has(extUpper);
  const resolvedText = loadedText ?? entry.fullText ?? entry.previewText ?? null;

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
            {entry.isCloudOnly && (
              <span className="peek-ext-badge" title="Stored online in OneDrive">
                <Cloud size={12} strokeWidth={1.7} style={{ verticalAlign: "text-bottom" }} />{" "}
                OneDrive
              </span>
            )}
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
          ) : isPdf && pdfLoading ? (
            <div className="peek-folder-summary">
              <div className="peek-folder-name">Rendering PDF preview…</div>
              <div className="peek-folder-meta">{entry.fileName}</div>
            </div>
          ) : isPdf && pdfPages && pdfPages.length > 0 ? (
            <div className="peek-pdf-pages">
              {pdfPages.map((src, idx) => (
                <div key={idx} className="peek-pdf-page">
                  <img
                    src={src}
                    alt={`${entry.fileName} — Page ${idx + 1}`}
                    className="peek-pdf-img"
                  />
                  <span className="peek-pdf-page-num">
                    Page {idx + 1} of {pdfTotalPages}
                  </span>
                </div>
              ))}
              {pdfTotalPages > pdfPages.length && (
                <div className="peek-folder-meta">
                  Showing first {pdfPages.length} of {pdfTotalPages} pages — click
                  Open to view the full PDF.
                </div>
              )}
            </div>
          ) : isPdf && pdfError ? (
            <div className="peek-folder-summary">
              <div className="peek-folder-name">Could not render PDF inline</div>
              <div className="peek-folder-meta">{pdfError}</div>
            </div>
          ) : isDocx && docxLoading ? (
            <div className="peek-folder-summary">
              <div className="peek-folder-name">Rendering Word document…</div>
              <div className="peek-folder-meta">{entry.fileName}</div>
            </div>
          ) : isDocx && docxHtml && docxHtml.trim().length > 0 ? (
            <article
              className="peek-docx"
              dangerouslySetInnerHTML={{ __html: docxHtml }}
            />
          ) : isDocx && docxError ? (
            <div className="peek-folder-summary">
              <div className="peek-folder-name">Could not render Word document inline</div>
              <div className="peek-folder-meta">{docxError}</div>
            </div>
          ) : isTextFile && textLoading && !resolvedText ? (
            <div className="peek-folder-summary">
              <div className="peek-folder-name">Loading text preview…</div>
              <div className="peek-folder-meta">{entry.fileName}</div>
            </div>
          ) : isTextFile && resolvedText !== null ? (
            <pre className="peek-text">
              {resolvedText.length > 0 ? resolvedText : "(Empty file)"}
            </pre>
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
                {typeof entry.itemCount === "number"
                  ? `${entry.itemCount} items · `
                  : ""}
                Real Desktop subfolder
              </div>
              <p className="peek-folder-note">
                Double-click or use Open in Explorer to browse this folder in
                Windows File Explorer.
              </p>
            </div>
          ) : (
            <pre className="peek-text">
              {resolvedText ?? "No preview available for this file."}
            </pre>
          )}
        </div>

        <div className="peek-footer">
          <span>
            {entry.kind === "folder"
              ? typeof entry.itemCount === "number"
                ? `${entry.itemCount} items`
                : "Folder"
              : formatBytes(entry.sizeBytes)}{" "}
            · Modified {formatAge(entry.modifiedAtMs)}
          </span>
          <span>Space or Esc to close</span>
        </div>
      </div>
    </div>
  );
}
