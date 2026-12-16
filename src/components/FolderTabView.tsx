import {
  Fragment,
  useMemo,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowLeft,
  ArrowUpDown,
  ChevronRight,
  Folder,
  FolderOpen,
  RefreshCw,
} from "lucide-react";
import type { CardDimensions, FileEntry } from "../backend/types";
import { CardItem } from "./CardItem";

export type FolderSortBy = "name" | "modified" | "type";

export interface FolderTabState {
  id: string;
  rootPath: string;
  currentPath: string;
  label: string;
  entries: FileEntry[];
  loading: boolean;
  error: string | null;
  sortBy: FolderSortBy;
}

interface FolderTabViewProps {
  tab: FolderTabState;
  dims: CardDimensions;
  showPreviews: boolean;
  selectedCardId: string | null;
  selectedMulti: Set<string>;
  draggingCardIds: Set<string>;
  cutCardIds: Set<string>;
  pdfThumbMap: Record<string, string>;
  editingNoteCardId: string | null;
  renamingCardId: string | null;
  onNavigatePath: (nextPath: string) => void;
  onRefresh: () => void;
  onChangeSort: (nextSort: FolderSortBy) => void;
  onOpenInExplorer: () => void;
  onBackToDesk: () => void;
  onCardPointerDown: (e: ReactPointerEvent<HTMLDivElement>, entry: FileEntry) => void;
  onCardDoubleClick: (e: ReactMouseEvent<HTMLDivElement>, entry: FileEntry) => void;
  onCardContextMenu: (e: ReactMouseEvent<HTMLDivElement>, entry: FileEntry) => void;
  onCommitNote: (entry: FileEntry, content: string) => void;
  onCancelEditNote: () => void;
  onCommitRename: (entry: FileEntry, nextName: string) => void;
  onCancelRename: () => void;
  onBackgroundPointerDown: () => void;
}

const SORT_LABELS: Record<FolderSortBy, string> = {
  name: "Name",
  modified: "Modified",
  type: "Type",
};

const SORT_CYCLE: Record<FolderSortBy, FolderSortBy> = {
  name: "modified",
  modified: "type",
  type: "name",
};

export function sortFolderEntries(
  entries: FileEntry[],
  sortBy: FolderSortBy
): FileEntry[] {
  return [...entries].sort((a, b) => {
    // Always keep folders grouped cleanly at the top
    const aDir = a.kind === "folder" ? 0 : 1;
    const bDir = b.kind === "folder" ? 0 : 1;
    if (aDir !== bDir) return aDir - bDir;

    if (sortBy === "modified") {
      if (b.modifiedAtMs !== a.modifiedAtMs) return b.modifiedAtMs - a.modifiedAtMs;
    } else if (sortBy === "type") {
      const extCmp = a.extension.localeCompare(b.extension);
      if (extCmp !== 0) return extCmp;
    }
    return a.fileName.localeCompare(b.fileName, undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });
}

export function FolderTabView({
  tab,
  dims,
  showPreviews,
  selectedCardId,
  selectedMulti,
  draggingCardIds,
  cutCardIds,
  pdfThumbMap,
  editingNoteCardId,
  renamingCardId,
  onNavigatePath,
  onRefresh,
  onChangeSort,
  onOpenInExplorer,
  onBackToDesk,
  onCardPointerDown,
  onCardDoubleClick,
  onCardContextMenu,
  onCommitNote,
  onCancelEditNote,
  onCommitRename,
  onCancelRename,
  onBackgroundPointerDown,
}: FolderTabViewProps) {
  const sortedEntries = useMemo(
    () => sortFolderEntries(tab.entries, tab.sortBy),
    [tab.entries, tab.sortBy]
  );

  const crumbs = useMemo(() => {
    const parts = tab.currentPath.split("/").filter(Boolean);
    const rootParts = tab.rootPath.split("/").filter(Boolean);
    const startIdx = Math.max(0, rootParts.length - 1);
    const out: Array<{ label: string; path: string }> = [];
    for (let i = startIdx; i < parts.length; i += 1) {
      out.push({
        label: parts[i],
        path: parts.slice(0, i + 1).join("/"),
      });
    }
    return out;
  }, [tab.currentPath, tab.rootPath]);

  return (
    <div
      className="folder-tab-view"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onBackgroundPointerDown();
        }
      }}
    >
      <div
        className="tab-subbar folder-tab-subbar"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="subbar-title folder-subbar-title">
          <Folder size={16} strokeWidth={1.75} className="folder-subbar-icon" />
          <nav className="folder-breadcrumbs" aria-label="Folder path">
            {crumbs.map((crumb, idx) => {
              const isLast = idx === crumbs.length - 1;
              return (
                <Fragment key={crumb.path}>
                  {idx > 0 && (
                    <ChevronRight size={14} strokeWidth={1.8} className="folder-crumb-sep" />
                  )}
                  {isLast ? (
                    <span className="folder-crumb-current">{crumb.label}</span>
                  ) : (
                    <button
                      type="button"
                      className="folder-crumb-btn"
                      onClick={() => onNavigatePath(crumb.path)}
                    >
                      {crumb.label}
                    </button>
                  )}
                </Fragment>
              );
            })}
          </nav>
          <span className="subbar-meta">
            {tab.loading
              ? "Loading…"
              : `${sortedEntries.length} ${sortedEntries.length === 1 ? "item" : "items"} · Folder`}
          </span>
        </div>

        <div className="subbar-actions">
          <button
            type="button"
            className="ui-btn"
            title={`Sorted by ${SORT_LABELS[tab.sortBy]} — click to cycle`}
            onClick={() => onChangeSort(SORT_CYCLE[tab.sortBy])}
          >
            <ArrowUpDown size={14} strokeWidth={1.75} />
            Sort: {SORT_LABELS[tab.sortBy]}
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Refresh folder"
            aria-label="Refresh folder"
            onClick={onRefresh}
          >
            <RefreshCw size={15} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="ui-btn"
            onClick={onOpenInExplorer}
          >
            <FolderOpen size={15} strokeWidth={1.65} />
            Open in Explorer
          </button>
          <button
            type="button"
            className="ui-btn"
            onClick={onBackToDesk}
          >
            <ArrowLeft size={15} strokeWidth={1.65} />
            Back to Desk
          </button>
        </div>
      </div>

      <div
        className="folder-tab-scroll"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            onBackgroundPointerDown();
          }
        }}
      >
        {tab.error ? (
          <div className="folder-tab-empty">
            <p>{tab.error}</p>
            <button type="button" className="ui-btn" onClick={onRefresh}>
              Try Again
            </button>
          </div>
        ) : tab.loading && sortedEntries.length === 0 ? (
          <div className="folder-tab-empty">
            <p>Reading folder contents…</p>
          </div>
        ) : sortedEntries.length === 0 ? (
          <div className="folder-tab-empty">
            <Folder size={28} strokeWidth={1.5} />
            <p>This folder is empty.</p>
          </div>
        ) : (
          <div
            className="folder-tab-grid"
            style={{
              gridTemplateColumns: `repeat(auto-fill, ${dims.width}px)`,
            }}
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) {
                onBackgroundPointerDown();
              }
            }}
          >
            {sortedEntries.map((entry) => {
              const slotW =
                entry.kind === "note"
                  ? dims.noteWidth
                  : entry.kind === "shortcut"
                    ? dims.shortcutWidth
                    : dims.width;
              const slotH =
                entry.kind === "note"
                  ? dims.noteHeight
                  : entry.kind === "shortcut"
                    ? dims.shortcutHeight
                    : dims.height;

              return (
                <div
                  key={entry.id}
                  className="folder-grid-slot"
                  style={{ width: dims.width, height: dims.height }}
                >
                  <div
                    className="folder-grid-card-wrap"
                    style={{ width: slotW, height: slotH }}
                  >
                    <CardItem
                      entry={entry}
                      dims={dims}
                      x={0}
                      y={0}
                      zIndex={1}
                      concealed={!showPreviews}
                      selected={
                        selectedCardId === entry.id || selectedMulti.has(entry.id)
                      }
                      dragging={draggingCardIds.has(entry.id)}
                      isCut={cutCardIds.has(entry.id)}
                      resolvedThumbnailUrl={pdfThumbMap[entry.id]}
                      editingNote={editingNoteCardId === entry.id}
                      editingName={renamingCardId === entry.id}
                      onCommitNote={(content) => onCommitNote(entry, content)}
                      onCancelEditNote={onCancelEditNote}
                      onCommitRename={(nextName) => onCommitRename(entry, nextName)}
                      onCancelRename={onCancelRename}
                      onPointerDown={(e) => onCardPointerDown(e, entry)}
                      onDoubleClick={(e) => onCardDoubleClick(e, entry)}
                      onContextMenu={(e) => onCardContextMenu(e, entry)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
