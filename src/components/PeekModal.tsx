import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  Cloud,
  ExternalLink,
  FileText,
  Folder,
  Music,
  Pencil,
  X,
} from "lucide-react";
import type { FileEntry } from "../backend/types";
import {
  TEXT_PREVIEW_EXTENSIONS,
  decodeBase64Utf8,
  renderDocxPeekHtml,
} from "../preview/docxPreview";
import { renderPdfPeekPages } from "../preview/pdfPreview";
import {
  AUDIO_PREVIEW_EXTENSIONS,
  HTML_PREVIEW_EXTENSIONS,
  IMAGE_MIME_BY_EXT,
  MEDIA_MIME_BY_EXT,
  VIDEO_PREVIEW_EXTENSIONS,
  base64ToBlobUrl,
  parseDelimitedTable,
  parsePptxPreview,
  parseXlsxPreview,
  parseZipPreview,
  renderMarkdownPreviewHtml,
  type PptxPreviewData,
  type XlsxPreviewData,
  type ZipPreviewData,
} from "../preview/richPreviews";

interface PeekModalProps {
  entry: FileEntry | null;
  loadFileBase64: (entry: FileEntry) => Promise<string | null>;
  onClose: () => void;
  onOpenExternal: (entry: FileEntry) => void;
  onSaveNote?: (entryId: string, nextContent: string) => void;
}

type AsyncPeekPayload =
  | { kind: "idle" }
  | { kind: "loading"; label: string }
  | { kind: "error"; message: string }
  | { kind: "pdf"; pages: string[]; totalPages: number }
  | { kind: "docx"; html: string }
  | { kind: "xlsx"; data: XlsxPreviewData }
  | { kind: "zip"; data: ZipPreviewData }
  | { kind: "pptx"; data: PptxPreviewData }
  | { kind: "video"; blobUrl: string }
  | { kind: "audio"; blobUrl: string }
  | { kind: "image"; blobUrl: string }
  | { kind: "text"; text: string };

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
  const [payload, setPayload] = useState<AsyncPeekPayload>({ kind: "idle" });
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [rawView, setRawView] = useState(false);

  useEffect(() => {
    setEditing(false);
    setDraft(entry?.fullText ?? entry?.previewText ?? "");
    setPayload({ kind: "idle" });
    setActiveSheetIdx(0);
    setRawView(false);

    if (!entry || entry.kind === "folder") return;

    const ext = entry.extension.toUpperCase();
    const cacheKey = `${entry.id}:${entry.modifiedAtMs}`;
    let cancelled = false;
    let createdBlobUrl: string | null = null;

    const finishBlob = (kind: "video" | "audio" | "image", b64: string, mime: string) => {
      const url = base64ToBlobUrl(b64, mime);
      if (cancelled) {
        URL.revokeObjectURL(url);
        return;
      }
      createdBlobUrl = url;
      setPayload({ kind, blobUrl: url });
    };

    if (ext === "PDF") {
      setPayload({ kind: "loading", label: "Rendering PDF preview…" });
      loadFileBase64(entry)
        .then(async (b64) => {
          if (cancelled) return;
          if (!b64) {
            setPayload({ kind: "idle" });
            return;
          }
          const rendered = await renderPdfPeekPages(b64, 16);
          if (!cancelled) {
            setPayload({
              kind: "pdf",
              pages: rendered.pages,
              totalPages: rendered.totalPages,
            });
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setPayload({
              kind: "error",
              message: err instanceof Error ? err.message : "Could not render PDF preview",
            });
          }
        });
    } else if (ext === "DOCX") {
      setPayload({ kind: "loading", label: "Rendering Word document…" });
      loadFileBase64(entry)
        .then(async (b64) => {
          if (cancelled) return;
          if (!b64) {
            setPayload({ kind: "idle" });
            return;
          }
          const html = await renderDocxPeekHtml(cacheKey, b64);
          if (!cancelled) setPayload({ kind: "docx", html });
        })
        .catch((err) => {
          if (!cancelled) {
            setPayload({
              kind: "error",
              message:
                err instanceof Error ? err.message : "Could not render Word document",
            });
          }
        });
    } else if (ext === "XLSX") {
      setPayload({ kind: "loading", label: "Reading Excel workbook…" });
      loadFileBase64(entry)
        .then(async (b64) => {
          if (cancelled) return;
          if (!b64) {
            setPayload({ kind: "idle" });
            return;
          }
          const data = await parseXlsxPreview(cacheKey, b64);
          if (!cancelled) setPayload({ kind: "xlsx", data });
        })
        .catch((err) => {
          if (!cancelled) {
            setPayload({
              kind: "error",
              message:
                err instanceof Error ? err.message : "Could not read Excel workbook",
            });
          }
        });
    } else if (ext === "ZIP") {
      setPayload({ kind: "loading", label: "Inspecting ZIP archive…" });
      loadFileBase64(entry)
        .then(async (b64) => {
          if (cancelled) return;
          if (!b64) {
            setPayload({ kind: "idle" });
            return;
          }
          const data = await parseZipPreview(cacheKey, b64);
          if (!cancelled) setPayload({ kind: "zip", data });
        })
        .catch((err) => {
          if (!cancelled) {
            setPayload({
              kind: "error",
              message: err instanceof Error ? err.message : "Could not read ZIP archive",
            });
          }
        });
    } else if (ext === "PPTX") {
      setPayload({ kind: "loading", label: "Extracting PowerPoint slides…" });
      loadFileBase64(entry)
        .then(async (b64) => {
          if (cancelled) return;
          if (!b64) {
            setPayload({ kind: "idle" });
            return;
          }
          const data = await parsePptxPreview(cacheKey, b64);
          if (!cancelled) setPayload({ kind: "pptx", data });
        })
        .catch((err) => {
          if (!cancelled) {
            setPayload({
              kind: "error",
              message:
                err instanceof Error ? err.message : "Could not extract PowerPoint slides",
            });
          }
        });
    } else if (VIDEO_PREVIEW_EXTENSIONS.has(ext)) {
      setPayload({ kind: "loading", label: "Loading video preview…" });
      loadFileBase64(entry)
        .then((b64) => {
          if (cancelled) return;
          if (!b64) {
            setPayload({ kind: "idle" });
            return;
          }
          finishBlob("video", b64, MEDIA_MIME_BY_EXT[ext] ?? "video/mp4");
        })
        .catch((err) => {
          if (!cancelled) {
            setPayload({
              kind: "error",
              message:
                err instanceof Error
                  ? err.message
                  : "Video is too large for inline Peek — click Open to play",
            });
          }
        });
    } else if (AUDIO_PREVIEW_EXTENSIONS.has(ext)) {
      setPayload({ kind: "loading", label: "Loading audio preview…" });
      loadFileBase64(entry)
        .then((b64) => {
          if (cancelled) return;
          if (!b64) {
            setPayload({ kind: "idle" });
            return;
          }
          finishBlob("audio", b64, MEDIA_MIME_BY_EXT[ext] ?? "audio/mpeg");
        })
        .catch((err) => {
          if (!cancelled) {
            setPayload({
              kind: "error",
              message:
                err instanceof Error ? err.message : "Could not load audio preview",
            });
          }
        });
    } else if (
      IMAGE_MIME_BY_EXT[ext] &&
      (!entry.thumbnailUrl || entry.sizeBytes > 4 * 1024 * 1024 || ext === "SVG")
    ) {
      // Load full-resolution image for SVG or photos > 4MB so Peek is never stuck with a 256px shell thumb
      loadFileBase64(entry)
        .then((b64) => {
          if (cancelled || !b64) return;
          finishBlob("image", b64, IMAGE_MIME_BY_EXT[ext]);
        })
        .catch(() => {
          // Fall back cleanly to entry.thumbnailUrl
        });
    } else if (
      entry.kind !== "note" &&
      TEXT_PREVIEW_EXTENSIONS.has(ext) &&
      (!entry.fullText || entry.sizeBytes > 24_000)
    ) {
      setPayload({ kind: "loading", label: "Loading file preview…" });
      loadFileBase64(entry)
        .then((b64) => {
          if (cancelled) return;
          if (b64) {
            setPayload({ kind: "text", text: decodeBase64Utf8(b64) });
          } else {
            setPayload({ kind: "idle" });
          }
        })
        .catch(() => {
          if (!cancelled) setPayload({ kind: "idle" });
        });
    }

    return () => {
      cancelled = true;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [entry, loadFileBase64]);

  const extUpper = entry?.extension.toUpperCase() ?? "";
  const isTextFile = Boolean(
    entry && (entry.kind === "note" || TEXT_PREVIEW_EXTENSIONS.has(extUpper))
  );
  const isMarkdown = extUpper === "MD" && entry?.kind !== "note";
  const isCsvOrTsv = extUpper === "CSV" || extUpper === "TSV";
  const isHtml = HTML_PREVIEW_EXTENSIONS.has(extUpper);

  const resolvedText =
    payload.kind === "text"
      ? payload.text
      : entry?.fullText ?? entry?.previewText ?? null;

  const parsedCsv = useMemo(() => {
    if (!isCsvOrTsv || !resolvedText) return null;
    return parseDelimitedTable(resolvedText, extUpper === "TSV" ? "\t" : ",");
  }, [extUpper, isCsvOrTsv, resolvedText]);

  const renderedMdHtml = useMemo(() => {
    if (!isMarkdown || !resolvedText) return null;
    return renderMarkdownPreviewHtml(resolvedText);
  }, [isMarkdown, resolvedText]);

  if (!entry) return null;

  function handleSave() {
    if (!entry || !onSaveNote) return;
    onSaveNote(entry.id, draft);
    setEditing(false);
  }

  const toggleLabels: [string, string] | null = isMarkdown
    ? ["Formatted", "Raw"]
    : isCsvOrTsv
      ? ["Table", "Raw"]
      : isHtml
        ? ["Preview", "Source"]
        : null;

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
            {toggleLabels && resolvedText && (
              <div className="peek-mode-toggle" role="group" aria-label="Preview format">
                <button
                  type="button"
                  className={`peek-mode-btn${!rawView ? " is-active" : ""}`}
                  onClick={() => setRawView(false)}
                >
                  {toggleLabels[0]}
                </button>
                <button
                  type="button"
                  className={`peek-mode-btn${rawView ? " is-active" : ""}`}
                  onClick={() => setRawView(true)}
                >
                  {toggleLabels[1]}
                </button>
              </div>
            )}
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
          ) : payload.kind === "loading" && !resolvedText ? (
            <div className="peek-folder-summary">
              <div className="peek-folder-name">{payload.label}</div>
              <div className="peek-folder-meta">{entry.fileName}</div>
            </div>
          ) : payload.kind === "error" ? (
            <div className="peek-folder-summary">
              <div className="peek-folder-name">Preview unavailable inline</div>
              <div className="peek-folder-meta">{payload.message}</div>
            </div>
          ) : payload.kind === "pdf" && payload.pages.length > 0 ? (
            <div className="peek-pdf-pages">
              {payload.pages.map((src, idx) => (
                <div key={idx} className="peek-pdf-page">
                  <img
                    src={src}
                    alt={`${entry.fileName} — Page ${idx + 1}`}
                    className="peek-pdf-img"
                  />
                  <span className="peek-pdf-page-num">
                    Page {idx + 1} of {payload.totalPages}
                  </span>
                </div>
              ))}
              {payload.totalPages > payload.pages.length && (
                <div className="peek-folder-meta">
                  Showing first {payload.pages.length} of {payload.totalPages} pages — click
                  Open to view the full PDF.
                </div>
              )}
            </div>
          ) : payload.kind === "docx" && payload.html.trim().length > 0 ? (
            <article
              className="peek-docx"
              dangerouslySetInnerHTML={{ __html: payload.html }}
            />
          ) : payload.kind === "xlsx" && payload.data.sheets.length > 0 ? (
            (() => {
              const sheet =
                payload.data.sheets[activeSheetIdx] ?? payload.data.sheets[0];
              return (
                <div className="peek-spreadsheet">
                  {payload.data.sheets.length > 1 && (
                    <div className="peek-sheet-tabs" role="tablist">
                      {payload.data.sheets.map((s, idx) => (
                        <button
                          key={s.name + idx}
                          type="button"
                          role="tab"
                          aria-selected={idx === activeSheetIdx}
                          className={`peek-sheet-tab${idx === activeSheetIdx ? " is-active" : ""}`}
                          onClick={() => setActiveSheetIdx(idx)}
                        >
                          {s.name}
                        </button>
                      ))}
                    </div>
                  )}
                  {sheet.rows.length === 0 ? (
                    <div className="empty-hint">This worksheet is empty.</div>
                  ) : (
                    <div className="peek-table-wrap">
                      <table className="peek-table">
                        <thead>
                          <tr>
                            {sheet.rows[0].map((cell, ci) => (
                              <th key={ci}>{cell || `Col ${ci + 1}`}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {sheet.rows.slice(1).map((row, ri) => (
                            <tr key={ri}>
                              {row.map((cell, ci) => (
                                <td key={ci}>{cell}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div className="peek-folder-meta">
                    Showing {sheet.rows.length} of {sheet.totalRows} rows
                    {sheet.truncated ? " — click Open for the full spreadsheet" : ""}
                  </div>
                </div>
              );
            })()
          ) : payload.kind === "zip" ? (
            <div className="peek-zip-wrap">
              <div className="peek-zip-summary">
                <Archive size={16} strokeWidth={1.65} />
                <span>
                  {payload.data.totalFiles} file(s)
                  {payload.data.totalFolders > 0
                    ? ` · ${payload.data.totalFolders} folder(s)`
                    : ""}
                  {payload.data.truncated
                    ? ` (showing first ${payload.data.entries.length})`
                    : ""}
                </span>
              </div>
              <div className="peek-zip-list">
                {payload.data.entries.map((item) => (
                  <div key={item.path} className="peek-zip-row">
                    <span className="peek-zip-name">
                      {item.isDir ? (
                        <Folder size={14} strokeWidth={1.65} />
                      ) : (
                        <FileText size={14} strokeWidth={1.55} />
                      )}
                      <span>{item.path}</span>
                    </span>
                    <span className="peek-zip-size">
                      {item.isDir
                        ? "Folder"
                        : item.sizeBytes !== null
                          ? formatBytes(item.sizeBytes)
                          : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : payload.kind === "pptx" && payload.data.slides.length > 0 ? (
            <div className="peek-slides">
              {payload.data.slides.map((slide) => (
                <section key={slide.number} className="peek-slide-card">
                  <div className="peek-slide-num">Slide {slide.number}</div>
                  <div className="peek-slide-title">{slide.title}</div>
                  {slide.lines.length > 0 && (
                    <ul className="peek-slide-lines">
                      {slide.lines.map((line, li) => (
                        <li key={li}>{line}</li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          ) : payload.kind === "video" ? (
            <div className="peek-media-wrap">
              <video
                src={payload.blobUrl}
                controls
                playsInline
                className="peek-video"
              />
            </div>
          ) : payload.kind === "audio" ? (
            <div className="peek-audio-wrap">
              <Music size={36} strokeWidth={1.5} />
              <div className="peek-folder-name">{entry.fileName}</div>
              <audio src={payload.blobUrl} controls className="peek-audio" />
            </div>
          ) : payload.kind === "image" ? (
            <div className="peek-image-wrap">
              <img
                src={payload.blobUrl}
                alt={entry.fileName}
                className="peek-image"
              />
            </div>
          ) : isHtml && resolvedText && !rawView ? (
            <iframe
              title={`Preview of ${entry.fileName}`}
              sandbox=""
              srcDoc={resolvedText}
              className="peek-html-frame"
            />
          ) : isCsvOrTsv && parsedCsv && parsedCsv.rows.length > 0 && !rawView ? (
            <div className="peek-spreadsheet">
              <div className="peek-table-wrap">
                <table className="peek-table">
                  <thead>
                    <tr>
                      {parsedCsv.rows[0].map((cell, ci) => (
                        <th key={ci}>{cell || `Col ${ci + 1}`}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parsedCsv.rows.slice(1).map((row, ri) => (
                      <tr key={ri}>
                        {row.map((cell, ci) => (
                          <td key={ci}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="peek-folder-meta">
                Showing {parsedCsv.rows.length} of {parsedCsv.totalRows} rows
                {parsedCsv.truncated ? " — switch to Raw or click Open for full file" : ""}
              </div>
            </div>
          ) : isMarkdown && renderedMdHtml && !rawView ? (
            <article
              className="peek-docx"
              dangerouslySetInnerHTML={{ __html: renderedMdHtml }}
            />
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
