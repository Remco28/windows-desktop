import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  AlarmClock,
  AppWindow,
  ArrowUpToLine,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Layers,
  Minimize2,
  MoreHorizontal,
  MoveUpRight,
  Pencil,
  Search,
  Unlink,
  X,
} from "lucide-react";
import type {
  CardDimensions,
  FileEntry,
  StackData,
  StackMemberLayout,
  StackViewMode,
} from "../backend/types";
import {
  getStackFootprint,
  getStackMemberRenderLayout,
  getStackTopCardId,
  getStackViewMode,
  isMemberStuckOut,
} from "../state/deskStore";
import { CardItem } from "./CardItem";

export interface StackGroupProps {
  stack: StackData;
  pxX: number;
  pxY: number;
  viewportWidth: number;
  viewportHeight: number;
  dims: CardDimensions;
  entryMap: Map<string, FileEntry>;
  pdfThumbMap: Record<string, string>;
  globalShowPreviews: boolean;
  focused: boolean;
  cardsPopoverOpen: boolean;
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
  onSetViewMode: (mode: StackViewMode) => void;
  onToggleCardsPopover: () => void;
  onCloseCardsPopover: () => void;
  onSetTopCard: (cardId: string) => void;
  onCycleTopCard: (direction: "next" | "prev") => void;
  onToggleStickOut: (cardId: string) => void;
  onPeekCard: (cardId: string) => void;
  onSelectCard: (cardId: string) => void;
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

const VIEW_MODES: ReadonlyArray<{
  id: StackViewMode;
  label: string;
  title: string;
}> = [
  { id: "stacked", label: "Stacked", title: "Paper pile — compact stack" },
  { id: "loose", label: "Loose", title: "Loose stack — organic pile with peeking cards" },
  { id: "fanned", label: "Fanned", title: "Fanned — diagonal cascade" },
];

export function StackGroup({
  stack,
  pxX,
  pxY,
  viewportWidth,
  viewportHeight,
  dims,
  entryMap,
  pdfThumbMap,
  globalShowPreviews,
  focused,
  cardsPopoverOpen,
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
  onSetViewMode,
  onToggleCardsPopover,
  onCloseCardsPopover,
  onSetTopCard,
  onCycleTopCard,
  onToggleStickOut,
  onPeekCard,
  onSelectCard,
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
  const [cardFilter, setCardFilter] = useState("");
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const filterInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focused) {
      setColorMenuOpen(false);
      setMoreMenuOpen(false);
    }
  }, [focused]);

  useEffect(() => {
    setLabelDraft(stack.label);
  }, [stack.label, editingLabel]);

  useEffect(() => {
    if (editingLabel && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingLabel]);

  useEffect(() => {
    if (!cardsPopoverOpen) {
      setCardFilter("");
    } else if (stack.members.length >= 5) {
      // Let popover mount cleanly before focusing filter
      const id = window.requestAnimationFrame(() => filterInputRef.current?.focus());
      return () => window.cancelAnimationFrame(id);
    }
  }, [cardsPopoverOpen, stack.members.length]);

  const viewMode = getStackViewMode(stack);
  const poses = useMemo(() => getStackMemberRenderLayout(stack), [stack]);
  const topCardId = useMemo(() => getStackTopCardId(stack), [stack]);
  const fp = getStackFootprint(stack, dims);

  const orderedTopFirst = useMemo(() => {
    const sorted = [...stack.members].sort((a, b) => b.zIndex - a.zIndex);
    const q = cardFilter.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((m) => {
      const entry = entryMap.get(m.cardId);
      if (!entry) return false;
      return (
        entry.fileName.toLowerCase().includes(q) ||
        entry.extension.toLowerCase().includes(q) ||
        (entry.previewHeading?.toLowerCase().includes(q) ?? false) ||
        (entry.previewText?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [cardFilter, entryMap, stack.members]);

  // Keep focus bar and card-list popover inside viewport bounds (desktop-polish)
  const alignFocusBarRight = pxX + 320 > viewportWidth;
  const focusBarBelow = pxY < 76;
  const popoverFlipLeft = pxX + 292 > viewportWidth;
  const popoverFlipUp = pxY + 340 > viewportHeight;

  const extraSheetThickness =
    viewMode === "stacked" && stack.members.length > 6
      ? Math.min(8, 2 + Math.floor((stack.members.length - 6) / 3))
      : 0;

  const classes = [
    "desk-stack",
    `is-mode-${viewMode}`,
    focused ? "is-focused" : "",
    cardsPopoverOpen ? "has-popover" : "",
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
        zIndex: draggingStack ? 460 : cardsPopoverOpen ? 440 : stack.zIndex,
        "--stack-color": stack.color,
      } as CSSProperties}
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
          className={`stack-focus-bar${alignFocusBarRight ? " is-align-right" : ""}${
            focusBarBelow ? " is-below" : ""
          }`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="stack-mini-btn is-primary"
            title="Open stack in its own tab (Enter)"
            onClick={onOpenTab}
          >
            <AppWindow size={14} strokeWidth={1.65} />
            Open Tab
          </button>
          <span className="toolbar-sep" />
          <div className="stack-view-seg" role="group" aria-label="Stack view mode">
            {VIEW_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`stack-seg-btn${viewMode === m.id ? " is-active" : ""}`}
                aria-pressed={viewMode === m.id}
                title={m.title}
                onClick={() => onSetViewMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <span className="toolbar-sep" />
          <div className="stack-focus-menu-anchor">
            <button
              type="button"
              className={`stack-mini-btn stack-color-trigger${colorMenuOpen ? " is-active" : ""}`}
              title="Change stack color"
              aria-label="Change stack color"
              aria-expanded={colorMenuOpen}
              onClick={() => {
                setMoreMenuOpen(false);
                setColorMenuOpen((o) => !o);
              }}
            >
              <span
                className="color-dot"
                style={{ backgroundColor: stack.color }}
              />
            </button>
            {colorMenuOpen && (
              <div
                className="stack-focus-popover stack-color-popover"
                role="group"
                aria-label="Stack tab color"
              >
                {stackPalette.slice(0, 6).map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    className={`color-dot${stack.color === swatch ? " is-active" : ""}`}
                    style={{ backgroundColor: swatch }}
                    title="Set stack tab color"
                    aria-label={`Set stack color ${swatch}`}
                    onClick={() => {
                      onSelectColor(swatch);
                      setColorMenuOpen(false);
                    }}
                  />
                ))}
              </div>
            )}
          </div>
          <div className="stack-focus-menu-anchor">
            <button
              type="button"
              className={`stack-mini-btn stack-more-trigger${moreMenuOpen ? " is-active" : ""}`}
              title="More stack actions"
              aria-label="More stack actions"
              aria-expanded={moreMenuOpen}
              onClick={() => {
                setColorMenuOpen(false);
                setMoreMenuOpen((o) => !o);
              }}
            >
              <MoreHorizontal size={15} strokeWidth={1.7} />
            </button>
            {moreMenuOpen && (
              <div className="stack-focus-popover stack-more-popover" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="stack-overflow-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onSnooze();
                  }}
                >
                  <AlarmClock size={14} strokeWidth={1.65} />
                  <span>Snooze…</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="stack-overflow-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onTogglePreviews();
                  }}
                >
                  {stack.hidePreviews ? (
                    <Eye size={14} strokeWidth={1.65} />
                  ) : (
                    <EyeOff size={14} strokeWidth={1.65} />
                  )}
                  <span>
                    {stack.hidePreviews ? "Show Previews" : "Hide Previews"}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="stack-overflow-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onStartEditLabel();
                  }}
                >
                  <Pencil size={14} strokeWidth={1.65} />
                  <span>Rename Stack</span>
                </button>
                <div className="stack-overflow-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="stack-overflow-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onUngroup();
                  }}
                >
                  <Unlink size={14} strokeWidth={1.65} />
                  <span>Ungroup Stack</span>
                </button>
              </div>
            )}
          </div>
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
        <button
          type="button"
          className={`stack-count-btn${cardsPopoverOpen ? " is-active" : ""}`}
          title="Browse cards in stack · Set top card or stick out"
          aria-label={`Browse ${stack.members.length} cards in ${stack.label}`}
          aria-expanded={cardsPopoverOpen}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleCardsPopover();
          }}
        >
          <Layers size={11} strokeWidth={1.7} />
          <span>{stack.members.length}</span>
        </button>
        {focused && stack.members.length > 1 && (
          <span
            className="stack-riffle-group"
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="stack-riffle-btn"
              title="Previous card to top (Alt+↑)"
              aria-label="Previous card to top"
              onClick={(e) => {
                e.stopPropagation();
                onCycleTopCard("prev");
              }}
            >
              <ChevronLeft size={12} strokeWidth={2} />
            </button>
            <button
              type="button"
              className="stack-riffle-btn"
              title="Next card to top (Alt+↓)"
              aria-label="Next card to top"
              onClick={(e) => {
                e.stopPropagation();
                onCycleTopCard("next");
              }}
            >
              <ChevronRight size={12} strokeWidth={2} />
            </button>
          </span>
        )}
      </div>

      {cardsPopoverOpen && (
        <div
          className={`stack-cards-popover${popoverFlipLeft ? " is-flip-left" : ""}${
            popoverFlipUp ? " is-flip-up" : ""
          }`}
          role="dialog"
          aria-label={`Cards in ${stack.label}`}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.stopPropagation()}
        >
          <div className="stack-cards-pop-head">
            <div className="stack-cards-pop-title">
              <span
                className="stack-color-edge"
                style={{ backgroundColor: stack.color }}
              />
              <span>{stack.label}</span>
              <span className="stack-cards-pop-count">{stack.members.length}</span>
            </div>
            <button
              type="button"
              className="stack-cards-pop-close"
              title="Close card list (Esc)"
              aria-label="Close card list"
              onClick={onCloseCardsPopover}
            >
              <X size={13} strokeWidth={1.8} />
            </button>
          </div>

          {stack.members.length >= 5 && (
            <div className="stack-cards-pop-search">
              <Search size={12} strokeWidth={1.7} />
              <input
                ref={filterInputRef}
                type="text"
                className="stack-cards-pop-input"
                placeholder="Filter cards in stack…"
                value={cardFilter}
                onChange={(e) => setCardFilter(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    if (cardFilter) setCardFilter("");
                    else onCloseCardsPopover();
                  }
                }}
              />
            </div>
          )}

          <div className="stack-cards-pop-list" role="list">
            {orderedTopFirst.length === 0 ? (
              <div className="stack-cards-pop-empty">No matching cards</div>
            ) : (
              orderedTopFirst.map((member) => {
                const entry = entryMap.get(member.cardId);
                if (!entry) return null;
                const isTop = member.cardId === topCardId;
                const stuckOut = viewMode === "loose" && isMemberStuckOut(member);
                const isSelected = selectedCardId === member.cardId;
                return (
                  <div
                    key={member.cardId}
                    role="listitem"
                    className={`stack-cards-pop-row${isSelected ? " is-selected" : ""}${
                      isTop ? " is-top" : ""
                    }`}
                    onClick={() => onSelectCard(member.cardId)}
                    onDoubleClick={(e) => onMemberDoubleClick(e, entry)}
                  >
                    <span className="stack-cards-pop-ext">
                      {entry.kind === "folder"
                        ? "DIR"
                        : entry.kind === "note"
                          ? "NOTE"
                          : entry.extension || "FILE"}
                    </span>
                    <span className="stack-cards-pop-name" title={entry.fileName}>
                      {entry.fileName}
                    </span>
                    {isTop && <span className="stack-cards-top-pill">Top</span>}
                    <div className="stack-cards-pop-actions">
                      {!isTop && (
                        <button
                          type="button"
                          className="stack-pop-act-btn"
                          title="Set as top card of stack"
                          aria-label={`Set ${entry.fileName} as top card`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSetTopCard(member.cardId);
                          }}
                        >
                          <ArrowUpToLine size={13} strokeWidth={1.8} />
                        </button>
                      )}
                      <button
                        type="button"
                        className={`stack-pop-act-btn${stuckOut ? " is-active" : ""}`}
                        title={
                          stuckOut
                            ? "Tuck card back into pile"
                            : "Stick card out in Loose view for peeking"
                        }
                        aria-label={
                          stuckOut
                            ? `Tuck ${entry.fileName} back in`
                            : `Stick ${entry.fileName} out`
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleStickOut(member.cardId);
                        }}
                      >
                        {stuckOut ? (
                          <Minimize2 size={13} strokeWidth={1.8} />
                        ) : (
                          <MoveUpRight size={13} strokeWidth={1.8} />
                        )}
                      </button>
                      <button
                        type="button"
                        className="stack-pop-act-btn"
                        title="Peek file (Space)"
                        aria-label={`Peek ${entry.fileName}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onPeekCard(member.cardId);
                        }}
                      >
                        <Eye size={13} strokeWidth={1.8} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {extraSheetThickness > 0 && (
        <div
          className="stack-paper-thickness"
          aria-hidden="true"
          style={{
            width: dims.width,
            height: dims.height,
            transform: `translate3d(${15 + Math.round(extraSheetThickness / 2)}px, ${
              15 + extraSheetThickness
            }px, 0)`,
          }}
        />
      )}

      {stack.members.map((member) => {
        const entry = entryMap.get(member.cardId);
        if (!entry) return null;
        const pose = poses.get(member.cardId);
        const isNudging = nudgingCardId === member.cardId;
        if (pose && !pose.visible && !isNudging) return null;
        const renderX = isNudging ? member.dx : (pose?.dx ?? member.dx);
        const renderY = isNudging ? member.dy : (pose?.dy ?? member.dy);
        const renderRot = isNudging ? 0 : (pose?.rotation ?? 0);
        return (
          <CardItem
            key={member.cardId}
            entry={entry}
            dims={dims}
            x={renderX}
            y={renderY}
            zIndex={member.zIndex}
            rotation={renderRot}
            isStackUnder={viewMode === "stacked" && (pose?.depthFromTop ?? 0) > 0}
            concealed={!globalShowPreviews || stack.hidePreviews}
            selected={focused && selectedCardId === member.cardId}
            dragging={isNudging}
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
