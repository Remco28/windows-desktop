import { useEffect, useState } from "react";
import {
  Archive,
  ArrowRight,
  ArrowUpLeft,
  Cloud,
  ExternalLink,
  FileText,
  Folder,
  FolderInput,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { FileEntry, PinnedCabinet, StackData } from "../backend/types";
import {
  TEXT_PREVIEW_EXTENSIONS,
  renderDocxPeekHtml,
} from "../preview/docxPreview";
import { renderPdfPeekPages } from "../preview/pdfPreview";
import {
  HTML_PREVIEW_EXTENSIONS,
  parseDelimitedTable,
  parsePptxPreview,
  parseXlsxPreview,
  parseZipPreview,
  renderMarkdownPreviewHtml,
  type PptxPreviewData,
  type XlsxPreviewData,
  type ZipPreviewData,
} from "../preview/richPreviews";
import { formatRelativeAge } from "./DrawerPanel";

interface TriageModalProps {
  open: boolean;
  queue: FileEntry[];
  stacks: StackData[];
  desktopFolders: FileEntry[];
  pinnedCabinets: PinnedCabinet[];
  loadFileBase64: (entry: FileEntry) => Promise<string | null>;
  onAddToStack: (entry: FileEntry, stackId: string) => void;
  onCreateStackWithItem: (entry: FileEntry, stackLabel: string) => void;
  onMoveToFolder: (entry: FileEntry, folderName: string) => Promise<void>;
  onMoveToCabinet: (entry: FileEntry, cabinet: PinnedCabinet) => Promise<void>;
  onKeepOnDesk: (entry: FileEntry) => void;
  onOpenExternal: (entry: FileEntry) => void;
  onTrash: (entry: FileEntry) => Promise<void>;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TriageModal({
  open,
  queue,
  stacks,
  desktopFolders,
  pinnedCabinets,
  loadFileBase64,
  onAddToStack,
  onCreateStackWithItem,
  onMoveToFolder,
  onMoveToCabinet,
  onKeepOnDesk,
  onOpenExternal,
  onTrash,
  onClose,
}: TriageModalProps) {
  const [index, setIndex] = useState(0);
  const [sortedCount, setSortedCount] = useState(0);
  const [creatingStack, setCreatingStack] = useState(false);
  const [newStackName, setNewStackName] = useState("");
  const [pdfPageOne, setPdfPageOne] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [docxHtml, setDocxHtml] = useState<string | null>(null);
  const [docxLoading, setDocxLoading] = useState(false);
  const [xlsxPreview, setXlsxPreview] = useState<XlsxPreviewData | null>(null);
  const [zipPreview, setZipPreview] = useState<ZipPreviewData | null>(null);
  const [pptxPreview, setPptxPreview] = useState<PptxPreviewData | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setIndex(0);
      setSortedCount(0);
      setCreatingStack(false);
      setNewStackName("");
    }
  }, [open]);

  const safeIndex = queue.length > 0 ? index % queue.length : 0;
  const current = queue[safeIndex] ?? null;

  useEffect(() => {
    setPdfPageOne(null);
    setPdfLoading(false);
    setDocxHtml(null);
    setDocxLoading(false);
    setXlsxPreview(null);
    setZipPreview(null);
    setPptxPreview(null);
    if (!open || !current || current.isCloudOnly) return;

    const ext = current.extension.toUpperCase();
    const cacheKey = `${current.id}:${current.modifiedAtMs}`;
    let cancelled = false;

    if (ext === "PDF") {
      setPdfLoading(true);
      loadFileBase64(current)
        .then(async (b64) => {
          if (cancelled || !b64) {
            if (!cancelled) setPdfLoading(false);
            return;
          }
          const rendered = await renderPdfPeekPages(b64, 1);
          if (!cancelled) {
            setPdfPageOne(rendered.pages[0] ?? null);
            setPdfLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) setPdfLoading(false);
        });
    } else if (ext === "DOCX") {
      setDocxLoading(true);
      loadFileBase64(current)
        .then(async (b64) => {
          if (cancelled || !b64) {
            if (!cancelled) setDocxLoading(false);
            return;
          }
          const html = await renderDocxPeekHtml(cacheKey, b64);
          if (!cancelled) {
            setDocxHtml(html);
            setDocxLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) setDocxLoading(false);
        });
    } else if (ext === "XLSX") {
      loadFileBase64(current)
        .then(async (b64) => {
          if (cancelled || !b64) return;
          const data = await parseXlsxPreview(cacheKey, b64);
          if (!cancelled) setXlsxPreview(data);
        })
        .catch(() => {});
    } else if (ext === "ZIP") {
      loadFileBase64(current)
        .then(async (b64) => {
          if (cancelled || !b64) return;
          const data = await parseZipPreview(cacheKey, b64, 40);
          if (!cancelled) setZipPreview(data);
        })
        .catch(() => {});
    } else if (ext === "PPTX") {
      loadFileBase64(current)
        .then(async (b64) => {
          if (cancelled || !b64) return;
          const data = await parsePptxPreview(cacheKey, b64);
          if (!cancelled) setPptxPreview(data);
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [open, current, loadFileBase64]);

  // Keyboard-driven rapid triage shortcuts
  useEffect(() => {
    if (!open || !current) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLElement && ["INPUT", "TEXTAREA"].includes(e.target.tagName)) {
        return;
      }
      if (busy) return;

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "s") {
        e.preventDefault();
        setIndex((i) => (queue.length > 0 ? (i + 1) % queue.length : 0));
        return;
      }
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        onKeepOnDesk(current);
        setSortedCount((c) => c + 1);
        return;
      }
      if (e.key.toLowerCase() === "o") {
        e.preventDefault();
        onOpenExternal(current);
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        setBusy(true);
        void onTrash(current).finally(() => {
          setBusy(false);
          setSortedCount((c) => c + 1);
        });
        return;
      }
      // Number keys 1-9 assign directly to visible Stacks
      const num = Number(e.key);
      if (num >= 1 && num <= 9 && num <= stacks.length) {
        e.preventDefault();
        onAddToStack(current, stacks[num - 1].id);
        setSortedCount((c) => c + 1);
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    busy,
    current,
    onAddToStack,
    onClose,
    onKeepOnDesk,
    onOpenExternal,
    onTrash,
    open,
    queue.length,
    stacks,
  ]);

  if (!open) return null;

  const targetFolders = desktopFolders.filter((f) => f.id !== current?.id);

  function submitNewStack() {
    if (!current || !newStackName.trim()) return;
    onCreateStackWithItem(current, newStackName.trim());
    setNewStackName("");
    setCreatingStack(false);
    setSortedCount((c) => c + 1);
  }

  return (
    <div
      className="peek-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Rapid Desk Triage"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="triage-dialog" onPointerDown={(e) => e.stopPropagation()}>
        <div className="peek-header">
          <div className="peek-title-wrap">
            <span className="peek-title">Rapid Triage</span>
            <span className="peek-ext-badge">
              {queue.length} remaining · {sortedCount} sorted
            </span>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close Triage"
            onClick={onClose}
          >
            <X size={16} strokeWidth={1.65} />
          </button>
        </div>

        {!current ? (
          <div className="peek-folder-summary">
            <div className="peek-folder-name">All clear!</div>
            <p className="peek-folder-note">
              You sorted {sortedCount} items. Your Desk is clean and ready.
            </p>
            <button type="button" className="ui-btn ui-btn-primary" onClick={onClose}>
              Back to Desk
            </button>
          </div>
        ) : (
          <>
            <div className="triage-body">
              <div className="triage-preview-pane">
                <div className="triage-file-banner">
                  <span className="triage-file-name" title={current.fileName}>
                    {current.fileName}
                  </span>
                  <span className="triage-file-meta">
                    {current.extension} ·{" "}
                    {current.kind === "folder"
                      ? typeof current.itemCount === "number"
                        ? `${current.itemCount} items`
                        : "Folder"
                      : formatBytes(current.sizeBytes)}{" "}
                    · {formatRelativeAge(current.modifiedAtMs)}
                    {current.isCloudOnly ? " · OneDrive online-only" : ""}
                  </span>
                </div>

                <div className="triage-visual-box">
                  {pdfLoading ? (
                    <div className="empty-hint">Rendering PDF page 1…</div>
                  ) : pdfPageOne ? (
                    <img
                      src={pdfPageOne}
                      alt={current.fileName}
                      className="triage-preview-img"
                    />
                  ) : docxLoading ? (
                    <div className="empty-hint">Rendering Word document…</div>
                  ) : docxHtml && docxHtml.trim().length > 0 ? (
                    <article
                      className="peek-docx triage-docx-preview"
                      dangerouslySetInnerHTML={{ __html: docxHtml }}
                    />
                  ) : xlsxPreview && xlsxPreview.sheets[0]?.rows.length > 0 ? (
                    <div className="peek-table-wrap triage-table-wrap">
                      <table className="peek-table">
                        <thead>
                          <tr>
                            {xlsxPreview.sheets[0].rows[0].map((c, ci) => (
                              <th key={ci}>{c || `Col ${ci + 1}`}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {xlsxPreview.sheets[0].rows.slice(1, 20).map((row, ri) => (
                            <tr key={ri}>
                              {row.map((c, ci) => (
                                <td key={ci}>{c}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : zipPreview ? (
                    <div className="triage-zip-box">
                      <div className="peek-folder-meta">
                        {zipPreview.totalFiles} file(s) inside ZIP
                      </div>
                      {zipPreview.entries.slice(0, 14).map((item) => (
                        <div key={item.path} className="triage-zip-item">
                          {item.path}
                        </div>
                      ))}
                    </div>
                  ) : pptxPreview && pptxPreview.slides.length > 0 ? (
                    <div className="triage-zip-box">
                      {pptxPreview.slides.slice(0, 5).map((sl) => (
                        <div key={sl.number} className="triage-zip-item">
                          <strong>Slide {sl.number}:</strong> {sl.title}
                        </div>
                      ))}
                    </div>
                  ) : (current.extension.toUpperCase() === "CSV" ||
                      current.extension.toUpperCase() === "TSV") &&
                    (current.fullText || current.previewText) ? (
                    (() => {
                      const tbl = parseDelimitedTable(
                        current.fullText ?? current.previewText ?? "",
                        current.extension.toUpperCase() === "TSV" ? "\t" : ",",
                        20
                      );
                      return tbl.rows.length > 0 ? (
                        <div className="peek-table-wrap triage-table-wrap">
                          <table className="peek-table">
                            <thead>
                              <tr>
                                {tbl.rows[0].map((c, ci) => (
                                  <th key={ci}>{c || `Col ${ci + 1}`}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {tbl.rows.slice(1).map((row, ri) => (
                                <tr key={ri}>
                                  {row.map((c, ci) => (
                                    <td key={ci}>{c}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null;
                    })()
                  ) : HTML_PREVIEW_EXTENSIONS.has(current.extension.toUpperCase()) &&
                    (current.fullText || current.previewText) ? (
                    <iframe
                      title={`Preview of ${current.fileName}`}
                      sandbox=""
                      srcDoc={current.fullText ?? current.previewText ?? ""}
                      className="triage-html-frame"
                    />
                  ) : current.extension.toUpperCase() === "MD" &&
                    current.kind !== "note" &&
                    (current.fullText || current.previewText) ? (
                    <article
                      className="peek-docx triage-docx-preview"
                      dangerouslySetInnerHTML={{
                        __html: renderMarkdownPreviewHtml(
                          current.fullText ?? current.previewText ?? ""
                        ),
                      }}
                    />
                  ) : (TEXT_PREVIEW_EXTENSIONS.has(current.extension.toUpperCase()) ||
                      current.kind === "note") &&
                    (current.fullText || current.previewText) ? (
                    <pre className="triage-text-preview">
                      {current.fullText ?? current.previewText}
                    </pre>
                  ) : current.thumbnailUrl ? (
                    <img
                      src={current.thumbnailUrl}
                      alt={current.fileName}
                      className="triage-preview-img"
                    />
                  ) : current.kind === "folder" ? (
                    <div className="triage-placeholder">
                      <Folder size={36} strokeWidth={1.5} />
                      <span>Real Desktop Subfolder</span>
                    </div>
                  ) : current.previewText || current.fullText ? (
                    <pre className="triage-text-preview">
                      {current.fullText ?? current.previewText}
                    </pre>
                  ) : (
                    <div className="triage-placeholder">
                      {current.isCloudOnly ? (
                        <Cloud size={32} strokeWidth={1.5} />
                      ) : (
                        <FileText size={32} strokeWidth={1.5} />
                      )}
                      <span>
                        {current.isCloudOnly
                          ? "OneDrive cloud placeholder (click Open to download)"
                          : `${current.extension} file`}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="triage-controls-pane">
                <div className="triage-group">
                  <div className="section-caption">Add to Virtual Stack (keys 1–9)</div>
                  <div className="triage-chips">
                    {stacks.map((st, idx) => (
                      <button
                        key={st.id}
                        type="button"
                        disabled={busy}
                        className="triage-chip"
                        onClick={() => {
                          onAddToStack(current, st.id);
                          setSortedCount((c) => c + 1);
                        }}
                      >
                        <span
                          className="tab-color-dot"
                          style={{ backgroundColor: st.color }}
                        />
                        <span>{st.label}</span>
                        {idx < 9 && <span className="triage-key">{idx + 1}</span>}
                      </button>
                    ))}
                    {!creatingStack ? (
                      <button
                        type="button"
                        className="triage-chip is-dashed"
                        onClick={() => setCreatingStack(true)}
                      >
                        <Plus size={13} strokeWidth={1.7} />
                        <span>New Stack…</span>
                      </button>
                    ) : (
                      <div className="triage-new-stack-row">
                        <input
                          type="text"
                          className="ui-field"
                          autoFocus
                          placeholder="Stack name…"
                          value={newStackName}
                          onChange={(e) => setNewStackName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              submitNewStack();
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              e.stopPropagation();
                              setCreatingStack(false);
                              setNewStackName("");
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="ui-btn ui-btn-primary"
                          disabled={!newStackName.trim()}
                          onClick={submitNewStack}
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {pinnedCabinets.length > 0 && (
                  <div className="triage-group">
                    <div className="section-caption">
                      <Archive
                        size={13}
                        strokeWidth={1.65}
                        style={{ verticalAlign: "text-bottom", marginRight: 5 }}
                      />
                      File into Pinned Cabinet (moves file off Desktop)
                    </div>
                    <div className="triage-chips">
                      {pinnedCabinets.map((cab) => (
                        <button
                          key={cab.id}
                          type="button"
                          disabled={busy}
                          className="triage-chip"
                          title={cab.path}
                          onClick={() => {
                            setBusy(true);
                            void onMoveToCabinet(current, cab).finally(() => {
                              setBusy(false);
                              setSortedCount((c) => c + 1);
                            });
                          }}
                        >
                          <span
                            className="tab-color-dot"
                            style={{ backgroundColor: cab.color }}
                          />
                          <span>{cab.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {targetFolders.length > 0 && (
                  <div className="triage-group">
                    <div className="section-caption">
                      <FolderInput
                        size={13}
                        strokeWidth={1.65}
                        style={{ verticalAlign: "text-bottom", marginRight: 5 }}
                      />
                      Move into Desktop Folder (moves file on disk)
                    </div>
                    <div className="triage-chips">
                      {targetFolders.slice(0, 10).map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          disabled={busy}
                          className="triage-chip"
                          onClick={() => {
                            setBusy(true);
                            void onMoveToFolder(current, folder.fileName).finally(() => {
                              setBusy(false);
                              setSortedCount((c) => c + 1);
                            });
                          }}
                        >
                          <Folder size={13} strokeWidth={1.65} />
                          <span>{folder.fileName}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="triage-footer">
              <div className="triage-footer-left">
                <button
                  type="button"
                  className="ui-btn"
                  disabled={busy}
                  onClick={() => {
                    onKeepOnDesk(current);
                    setSortedCount((c) => c + 1);
                  }}
                >
                  <ArrowUpLeft size={15} strokeWidth={1.65} />
                  Keep on Desk (K)
                </button>
                <button
                  type="button"
                  className="ui-btn"
                  disabled={busy}
                  onClick={() => onOpenExternal(current)}
                >
                  <ExternalLink size={15} strokeWidth={1.65} />
                  Open (O)
                </button>
                <button
                  type="button"
                  className="ui-btn"
                  disabled={busy}
                  onClick={() =>
                    setIndex((i) => (queue.length > 0 ? (i + 1) % queue.length : 0))
                  }
                >
                  <ArrowRight size={15} strokeWidth={1.65} />
                  Skip (S)
                </button>
              </div>
              <button
                type="button"
                className="ui-btn is-danger-btn"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void onTrash(current).finally(() => {
                    setBusy(false);
                    setSortedCount((c) => c + 1);
                  });
                }}
              >
                <Trash2 size={15} strokeWidth={1.65} />
                Recycle Bin (Del)
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
