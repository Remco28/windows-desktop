import { useMemo, useState } from "react";
import {
  ArrowUpLeft,
  Cloud,
  Eye,
  FileText,
  Folder,
  Inbox,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import type { FileEntry } from "../backend/types";

type DrawerSort = "newest" | "oldest" | "name" | "type";

interface DrawerPanelProps {
  open: boolean;
  drawerEntries: FileEntry[];
  looseDeskCount: number;
  pdfThumbMap: Record<string, string>;
  onPlaceOnDesk: (cardId: string) => void;
  onPeek: (cardId: string) => void;
  onTrash: (entry: FileEntry) => void;
  onStartTriage: () => void;
  onOpenAiOrganize: () => void;
  onSweepStale30d: () => void;
  onSweepAllLoose: () => void;
  onClose: () => void;
}

export function formatRelativeAge(modifiedAtMs: number): string {
  const diffMs = Math.max(0, Date.now() - modifiedAtMs);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return mins <= 1 ? "Just now" : `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(days / 365);
  return `${years}y ago`;
}

export function DrawerPanel({
  open,
  drawerEntries,
  looseDeskCount,
  pdfThumbMap,
  onPlaceOnDesk,
  onPeek,
  onTrash,
  onStartTriage,
  onOpenAiOrganize,
  onSweepStale30d,
  onSweepAllLoose,
  onClose,
}: DrawerPanelProps) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<DrawerSort>("newest");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? drawerEntries.filter(
          (e) =>
            e.fileName.toLowerCase().includes(q) ||
            e.extension.toLowerCase().includes(q)
        )
      : [...drawerEntries];

    list.sort((a, b) => {
      if (sort === "newest") return b.modifiedAtMs - a.modifiedAtMs;
      if (sort === "oldest") return a.modifiedAtMs - b.modifiedAtMs;
      if (sort === "type") {
        const ext = a.extension.localeCompare(b.extension);
        return ext !== 0 ? ext : a.fileName.localeCompare(b.fileName);
      }
      return a.fileName.toLowerCase().localeCompare(b.fileName.toLowerCase());
    });
    return list;
  }, [drawerEntries, query, sort]);

  if (!open) return null;

  return (
    <aside
      className="drawer-panel"
      role="dialog"
      aria-label="Unsorted Drawer"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="drawer-header">
        <div className="drawer-title-row">
          <Inbox size={16} strokeWidth={1.65} />
          <span className="popover-title">Unsorted Drawer</span>
          <span className="count-pill">{drawerEntries.length}</span>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close Unsorted Drawer"
          onClick={onClose}
        >
          <X size={16} strokeWidth={1.65} />
        </button>
      </div>

      <p className="section-help">
        Off-table backlog from your Desktop folder. Nothing moves on disk unless
        you file into a folder or send to Recycle Bin.
      </p>

      <div className="action-row">
        <button
          type="button"
          className="ui-btn ui-btn-primary"
          disabled={drawerEntries.length === 0 && looseDeskCount === 0}
          onClick={onStartTriage}
        >
          <Sparkles size={15} strokeWidth={1.65} />
          Triage ({drawerEntries.length > 0 ? drawerEntries.length : looseDeskCount})
        </button>
        <button
          type="button"
          className="ui-btn"
          disabled={drawerEntries.length === 0 && looseDeskCount === 0}
          onClick={onOpenAiOrganize}
        >
          <Wand2 size={15} strokeWidth={1.65} />
          AI Organize…
        </button>
      </div>

      <div className="action-row">
        <button
          type="button"
          className="ui-btn"
          disabled={looseDeskCount === 0}
          title="Move loose cards older than 30 days off the Desk into this Drawer"
          onClick={onSweepStale30d}
        >
          Sweep &gt;30d to Drawer
        </button>
        <button
          type="button"
          className="ui-btn"
          disabled={looseDeskCount === 0}
          title="Clear all loose cards from the Desk into this Drawer"
          onClick={onSweepAllLoose}
        >
          Sweep All Loose ({looseDeskCount})
        </button>
      </div>

      <div className="drawer-search-row">
        <Search size={14} strokeWidth={1.65} className="drawer-search-ico" />
        <input
          type="text"
          className="ui-field drawer-search-input"
          placeholder="Filter by filename or type…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="drawer-sort-row" role="group" aria-label="Sort drawer">
        {(["newest", "oldest", "name", "type"] as DrawerSort[]).map((s) => (
          <button
            key={s}
            type="button"
            className={`drawer-sort-pill${sort === s ? " is-active" : ""}`}
            onClick={() => setSort(s)}
          >
            {s === "newest"
              ? "Newest"
              : s === "oldest"
                ? "Oldest"
                : s === "name"
                  ? "Name"
                  : "Type"}
          </button>
        ))}
      </div>

      <div className="drawer-list">
        {filtered.length === 0 ? (
          <div className="empty-hint">
            {drawerEntries.length === 0
              ? "Your Unsorted Drawer is empty."
              : "No items match that filter."}
          </div>
        ) : (
          filtered.map((entry) => {
            const thumb = pdfThumbMap[entry.id] || entry.thumbnailUrl;
            return (
              <div
                key={entry.id}
                className="drawer-row"
                onDoubleClick={() => onPeek(entry.id)}
              >
                <div className="drawer-thumb">
                  {thumb ? (
                    <img src={thumb} alt="" className="drawer-thumb-img" />
                  ) : entry.kind === "folder" ? (
                    <Folder size={16} strokeWidth={1.65} />
                  ) : (
                    <FileText size={16} strokeWidth={1.65} />
                  )}
                </div>
                <div className="drawer-row-info">
                  <div className="drawer-row-name" title={entry.fileName}>
                    {entry.fileName}
                  </div>
                  <div className="drawer-row-meta">
                    <span>{entry.extension}</span>
                    <span>·</span>
                    <span>{formatRelativeAge(entry.modifiedAtMs)}</span>
                    {entry.isCloudOnly && (
                      <>
                        <span>·</span>
                        <Cloud size={11} strokeWidth={1.7} />
                      </>
                    )}
                  </div>
                </div>
                <div className="drawer-row-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    title="Place onto Desk"
                    aria-label={`Place ${entry.fileName} onto Desk`}
                    onClick={() => onPlaceOnDesk(entry.id)}
                  >
                    <ArrowUpLeft size={15} strokeWidth={1.65} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Peek (preview)"
                    aria-label={`Peek ${entry.fileName}`}
                    onClick={() => onPeek(entry.id)}
                  >
                    <Eye size={15} strokeWidth={1.65} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn is-danger-hover"
                    title="Move to Recycle Bin"
                    aria-label={`Move ${entry.fileName} to Recycle Bin`}
                    onClick={() => onTrash(entry)}
                  >
                    <Trash2 size={15} strokeWidth={1.65} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
