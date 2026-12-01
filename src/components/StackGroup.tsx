import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  AlarmClock,
  AppWindow,
  Eye,
  EyeOff,
  Layers,
  Sparkles,
  Unlink,
} from "lucide-react";
import type {
  CardDimensions,
  FileEntry,
  StackData,
  StackMemberLayout,
} from "../backend/types";
import { getStackFootprint } from "../state/deskStore";
import { CardItem } from "./CardItem";

export interface StackGroupProps {
  stack: StackData;
  pxX: number;
  pxY: number;
  dims: CardDimensions;
  entryMap: Map<string, FileEntry>;
  pdfThumbMap: Record<string, string>;
  globalShowPreviews: boolean;
  focused: boolean;
  selectedCardId: string | null;
  draggingStack: boolean;
  dropTarget: boolean;
  nudgingCardId: string | null;
  detachReadyCardId: string | null;
  editingNoteCardId: string | null;
  renamingCardId: string | null;
  cutCardIds: Set<string>;
  stackPalette: string[];
  editingLabel: boolean;
  onStartEditLabel: () => void;
  onCommitLabel: (nextLabel: string) => void;
  onCancelEditLabel: () => void;
  onSelectColor: (color: string) => void;
  onOpenTab: () => void;
  onSnooze: () => void;
  onTidy: () => void;
  onTogglePreviews: () => void;
  onUngroup: () => void;
  onCommitNote: (cardId: string, content: string) => void;
  onCancelEditNote: () => void;
  onCommitRename: (entry: FileEntry, nextName: string) => void;
  onCancelRename: () => void;
  onStackDragStart: (e: ReactPointerEvent<HTMLElement>) => void;
  onMemberPointerDown: (
    e: ReactPointerEvent<HTMLDivElement>,
    member: StackMemberLayout
  ) => void;
  onMemberDoubleClick: (
    e: ReactMouseEvent<HTMLDivElement>,
    entry: FileEntry
  ) => void;
  onStackContextMenu: (e: ReactMouseEvent<HTMLElement>) => void;
  onMemberContextMenu: (
    e: ReactMouseEvent<HTMLDivElement>,
    entry: FileEntry
  ) => void;
}

export function StackGroup({
  stack,
  pxX,
  pxY,
  dims,
  entryMap,
  pdfThumbMap,
  globalShowPreviews,
  focused,
  selectedCardId,
  draggingStack,
  dropTarget,
  nudgingCardId,
  detachReadyCardId,
  editingNoteCardId,
  renamingCardId,
  cutCardIds,
  stackPalette,
  editingLabel,
  onStartEditLabel,
  onCommitLabel,
  onCancelEditLabel,
  onSelectColor,
  onOpenTab,
  onSnooze,
  onTidy,
  onTogglePreviews,
  onUngroup,
  onCommitNote,
  onCancelEditNote,
  onCommitRename,
  onCancelRename,
  onStackDragStart,
  onMemberPointerDown,
  onMemberDoubleClick,
  onStackContextMenu,
  onMemberContextMenu,
}: StackGroupProps) {
  const [labelDraft, setLabelDraft] = useState(stack.label);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLabelDraft(stack.label);
  }, [stack.label, editingLabel]);

  useEffect(() => {
    if (editingLabel && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingLabel]);

  const fp = getStackFootprint(stack, dims);

  const classes = [
    "desk-stack",
    focused ? "is-focused" : "",
    draggingStack ? "is-dragging" : "",
    dropTarget ? "is-drop-target" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section
      className={classes}
      data-stack-id={stack.id}
      style={{
        transform: `translate3d(${pxX}px, ${pxY}px, 0)`,
        width: fp.width,
        height: fp.height,
        zIndex: draggingStack ? 460 : stack.zIndex,
      }}
      onPointerDown={(e) => {
        if (!focused) {
          onStackDragStart(e);
        }
      }}
      onDoubleClick={(e) => {
        if (!focused) {
          e.stopPropagation();
          onOpenTab();
        }
      }}
      onContextMenu={onStackContextMenu}
    >
      {dropTarget && <div className="stack-drop-pill">Drop to add to stack</div>}

      {focused && (
        <div
          className="stack-focus-bar"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="stack-mini-btn is-primary"
            title="Open stack in its own tab"
            onClick={onOpenTab}
          >
            <AppWindow size={14} strokeWidth={1.65} />
            Open Tab
          </button>
          <span className="toolbar-sep" />
          <div className="stack-color-dots" role="group" aria-label="Stack tab color">
            {stackPalette.slice(0, 6).map((swatch) => (
              <button
                key={swatch}
                type="button"
                className={`color-dot${stack.color === swatch ? " is-active" : ""}`}
                style={{ backgroundColor: swatch }}
                title="Set stack tab color"
                aria-label={`Set stack color ${swatch}`}
                onClick={() => onSelectColor(swatch)}
              />
            ))}
          </div>
          <span className="toolbar-sep" />
          <button
            type="button"
            className="stack-mini-btn"
            title="Neatly fan cards in this stack"
            onClick={onTidy}
          >
            <Sparkles size={14} strokeWidth={1.65} />
            Tidy
          </button>
          <button
            type="button"
            className="stack-mini-btn"
            title="Snooze this stack…"
            onClick={onSnooze}
          >
            <AlarmClock size={14} strokeWidth={1.65} />
            Snooze…
          </button>
          <button
            type="button"
            className="stack-mini-btn"
            title={stack.hidePreviews ? "Show previews in stack" : "Hide previews in stack"}
            onClick={onTogglePreviews}
          >
            {stack.hidePreviews ? (
              <Eye size={14} strokeWidth={1.65} />
            ) : (
              <EyeOff size={14} strokeWidth={1.65} />
            )}
            {stack.hidePreviews ? "Show" : "Hide"}
          </button>
          <button
            type="button"
            className="stack-mini-btn"
            title="Dissolve stack into loose cards"
            onClick={onUngroup}
          >
            <Unlink size={14} strokeWidth={1.65} />
            Ungroup
          </button>
        </div>
      )}

      <div
        className="stack-label-bar"
        onPointerDown={(e) => {
          if (editingLabel) {
            e.stopPropagation();
            return;
          }
          onStackDragStart(e);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onStartEditLabel();
        }}
        title="Drag to move stack · Double-click label to rename"
      >
        <span
          className="stack-color-edge"
          style={{ backgroundColor: stack.color }}
        />
        {editingLabel ? (
          <input
            ref={inputRef}
            className="stack-label-input"
            value={labelDraft}
            onChange={(e) => setLabelDraft(e.target.value)}
            onBlur={() => onCommitLabel(labelDraft)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onCommitLabel(labelDraft);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onCancelEditLabel();
              }
            }}
          />
        ) : (
          <span className="stack-label-text">{stack.label}</span>
        )}
        <span className="stack-count">
          <Layers size={11} strokeWidth={1.7} />
          {stack.members.length}
        </span>
      </div>

      {stack.members.map((member) => {
        const entry = entryMap.get(member.cardId);
        if (!entry) return null;
        return (
          <CardItem
            key={member.cardId}
            entry={entry}
            dims={dims}
            x={member.dx}
            y={member.dy}
            zIndex={member.zIndex}
            concealed={!globalShowPreviews || stack.hidePreviews}
            selected={focused && selectedCardId === member.cardId}
            dragging={nudgingCardId === member.cardId}
            isCut={cutCardIds.has(member.cardId)}
            detachReady={detachReadyCardId === member.cardId}
            resolvedThumbnailUrl={pdfThumbMap[entry.id]}
            editingNote={editingNoteCardId === member.cardId}
            editingName={renamingCardId === member.cardId}
            onCommitNote={(content) => onCommitNote(member.cardId, content)}
            onCancelEditNote={onCancelEditNote}
            onCommitRename={(nextName) => onCommitRename(entry, nextName)}
            onCancelRename={onCancelRename}
            onPointerDown={(e) => onMemberPointerDown(e, member)}
            onDoubleClick={(e) => onMemberDoubleClick(e, entry)}
            onContextMenu={(e) => onMemberContextMenu(e, entry)}
          />
        );
      })}
    </section>
  );
}
