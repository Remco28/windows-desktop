import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Clock,
  Eye,
  EyeOff,
  Layers,
  Monitor,
  Palette,
  Plus,
  Undo2,
} from "lucide-react";
import { createDeskBackend } from "./backend/adapter";
import type {
  DeskMetadata,
  DeskSnapshot,
  FileEntry,
  StackData,
  StackMemberLayout,
} from "./backend/types";
import { CardItem } from "./components/CardItem";
import { ContextMenu, type ContextMenuRow } from "./components/ContextMenu";
import { StackGroup } from "./components/StackGroup";
import { ThemePopover } from "./components/ThemePopover";
import {
  PULL_OUT_THRESHOLD,
  addLooseCardToStack,
  bringLooseCardToFront,
  bringStackToFront,
  clamp,
  createHistory,
  detachStackMember,
  findCardStack,
  getMaxDeskZ,
  getZPositionBounds,
  groupLooseCardsIntoStack,
  moveLooseCard,
  moveStack,
  nudgeStackMember,
  pushMetadata,
  redoHistory,
  renameStack,
  reorderDeskObjectZ,
  reorderStackMemberZ,
  replaceMetadata,
  setStackColor,
  tidyStack,
  toggleLooseCardPreview,
  toggleStackPreviews,
  undoHistory,
  ungroupStack,
  type DeskHistory,
  type ZDirection,
} from "./state/deskStore";
import { DEFAULT_THEME_ID, STARTER_THEMES } from "./theme/presets";
import { applyThemeToDocument, type DeskTheme } from "./theme/schema";
import "./App.css";

interface LassoRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ContextMenuState {
  x: number;
  y: number;
  target:
    | { kind: "desk" }
    | { kind: "loose-card"; cardId: string }
    | { kind: "stack"; stackId: string }
    | { kind: "stack-member"; stackId: string; cardId: string };
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
}

export function App() {
  const backend = useMemo(() => createDeskBackend(), []);
  const canvasRef = useRef<HTMLDivElement>(null);

  const [deskInfo, setDeskInfo] = useState<{
    deskId: string;
    rootPath: string;
    label: string;
  } | null>(null);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [history, setHistory] = useState<DeskHistory | null>(null);
  const historyRef = useRef<DeskHistory | null>(null);
  historyRef.current = history;

  const [customThemes, setCustomThemes] = useState<DeskTheme[]>([]);
  const [themeOpen, setThemeOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Selection & focus (desktop-polish: one highlight at a time)
  const [focusedStackId, setFocusedStackId] = useState<string | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [selectedMulti, setSelectedMulti] = useState<Set<string>>(() => new Set());
  const [editingStackId, setEditingStackId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  // Live drag visuals
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const [draggingStackId, setDraggingStackId] = useState<string | null>(null);
  const [nudgingCardId, setNudgingCardId] = useState<string | null>(null);
  const [detachReadyCardId, setDetachReadyCardId] = useState<string | null>(null);
  const [mergeReadyCardId, setMergeReadyCardId] = useState<string | null>(null);
  const [dropTargetStackId, setDropTargetStackId] = useState<string | null>(null);
  const [lassoRect, setLassoRect] = useState<LassoRect | null>(null);

  const allThemes = useMemo(
    () => [...STARTER_THEMES, ...customThemes],
    [customThemes]
  );

  const metadata = history?.present ?? null;
  const activeThemeId = metadata?.activeThemeId ?? DEFAULT_THEME_ID;
  const activeTheme = useMemo(
    () => allThemes.find((t) => t.id === activeThemeId) ?? STARTER_THEMES[0],
    [allThemes, activeThemeId]
  );

  useEffect(() => {
    let active = true;
    Promise.all([backend.loadDefaultDesk(), backend.loadCustomThemes()]).then(
      ([desk, themes]: [DeskSnapshot, DeskTheme[]]) => {
        if (!active) return;
        setDeskInfo({
          deskId: desk.deskId,
          rootPath: desk.rootPath,
          label: desk.label,
        });
        setEntries(desk.entries);
        setHistory(createHistory(desk.metadata));
        setCustomThemes(themes);
      }
    );
    return () => {
      active = false;
    };
  }, [backend]);

  useEffect(() => {
    applyThemeToDocument(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(id);
  }, [toast]);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  const persist = useCallback(
    (nextMeta: DeskMetadata) => {
      if (deskInfo) {
        void backend.saveDeskMetadata(deskInfo.deskId, nextMeta);
      }
    },
    [backend, deskInfo]
  );

  const commitMetadata = useCallback(
    (updater: (prev: DeskMetadata) => DeskMetadata) => {
      setHistory((prev) => {
        if (!prev) return prev;
        const nextMeta = updater(prev.present);
        if (nextMeta === prev.present) return prev;
        persist(nextMeta);
        return pushMetadata(prev, nextMeta);
      });
    },
    [persist]
  );

  const previewMetadata = useCallback(
    (updater: (prev: DeskMetadata) => DeskMetadata) => {
      setHistory((prev) => {
        if (!prev) return prev;
        const nextMeta = updater(prev.present);
        return replaceMetadata(prev, nextMeta);
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (!prev || prev.past.length === 0) return prev;
      const next = undoHistory(prev);
      persist(next.present);
      notify("Undid last change");
      return next;
    });
  }, [notify, persist]);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      if (!prev || prev.future.length === 0) return prev;
      const next = redoHistory(prev);
      persist(next.present);
      notify("Redid change");
      return next;
    });
  }, [notify, persist]);

  const handleGroupSelected = useCallback(() => {
    const ids = Array.from(selectedMulti);
    if (ids.length < 2) return;
    let createdStackId = "";
    const color =
      activeTheme.stackPalette[
        (metadata?.stacks.length ?? 0) % activeTheme.stackPalette.length
      ] ?? "#3B6FD8";

    commitMetadata((prev) => {
      const res = groupLooseCardsIntoStack(prev, ids, {
        color,
        preserveDropOffsets: false,
      });
      createdStackId = res.stackId;
      return res.metadata;
    });
    setSelectedMulti(new Set());
    if (createdStackId) {
      setFocusedStackId(createdStackId);
      setSelectedCardId(null);
      notify(`Grouped ${ids.length} cards into New Stack`);
    }
  }, [activeTheme.stackPalette, commitMetadata, metadata?.stacks.length, notify, selectedMulti]);

  const handleReorderCurrentSelection = useCallback(
    (direction: ZDirection) => {
      if (!metadata) return;

      // 1. Selected card inside a focused stack
      if (focusedStackId && selectedCardId) {
        const hit = findCardStack(metadata, selectedCardId);
        if (hit && hit.stack.id === focusedStackId) {
          commitMetadata((prev) =>
            reorderStackMemberZ(prev, focusedStackId, selectedCardId, direction)
          );
          return;
        }
      }

      // 2. Single selected loose card
      if (selectedCardId && metadata.cards[selectedCardId]) {
        commitMetadata((prev) =>
          reorderDeskObjectZ(prev, { kind: "card", id: selectedCardId }, direction)
        );
        return;
      }

      // 3. Focused stack on Desk
      if (focusedStackId) {
        commitMetadata((prev) =>
          reorderDeskObjectZ(prev, { kind: "stack", id: focusedStackId }, direction)
        );
      }
    },
    [commitMetadata, focusedStackId, metadata, selectedCardId]
  );

  // Global keyboard shortcuts (desktop-polish: keyboard-first & single-job Esc)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isEditableElement(e.target)) return;

      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (e.key === "]") {
        e.preventDefault();
        handleReorderCurrentSelection(mod ? "front" : "forward");
        return;
      }

      if (e.key === "[") {
        e.preventDefault();
        handleReorderCurrentSelection(mod ? "back" : "backward");
        return;
      }

      if (!mod && e.key.toLowerCase() === "g" && selectedMulti.size >= 2) {
        e.preventDefault();
        handleGroupSelected();
        return;
      }

      if (e.key === "Escape") {
        if (contextMenu) {
          setContextMenu(null);
        } else if (themeOpen) {
          setThemeOpen(false);
        } else if (editingStackId) {
          setEditingStackId(null);
        } else if (focusedStackId) {
          setFocusedStackId(null);
          setSelectedCardId(null);
        } else if (selectedCardId || selectedMulti.size > 0) {
          setSelectedCardId(null);
          setSelectedMulti(new Set());
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    contextMenu,
    editingStackId,
    focusedStackId,
    handleGroupSelected,
    handleRedo,
    handleReorderCurrentSelection,
    handleUndo,
    selectedCardId,
    selectedMulti.size,
    themeOpen,
  ]);

  if (!deskInfo || !metadata || !history) {
    return <div className="desk-loading">Loading Desk…</div>;
  }

  const entryMap = new Map<string, FileEntry>(
    entries.map((entry) => [entry.id, entry])
  );

  const visibleStacks: StackData[] = metadata.stacks.filter(
    (st) => st.snoozedUntilMs === null
  );
  const snoozedStacks = metadata.stacks.filter(
    (st) => st.snoozedUntilMs !== null
  );

  const stackedCardIds = new Set<string>();
  for (const st of metadata.stacks) {
    for (const m of st.members) stackedCardIds.add(m.cardId);
  }
  const looseEntries = entries.filter((e) => !stackedCardIds.has(e.id));

  // ---------- Pointer Drag Handlers ----------

  function handleLooseCardPointerDown(
    e: ReactPointerEvent<HTMLDivElement>,
    entry: FileEntry
  ) {
    if (e.button !== 0 || !historyRef.current) return;
    e.stopPropagation();
    setContextMenu(null);
    setThemeOpen(false);
    setEditingStackId(null);
    setFocusedStackId(null);
    setSelectedCardId(entry.id);
    setSelectedMulti(new Set());

    const startMeta = historyRef.current.present;
    const layout = startMeta.cards[entry.id] ?? { x: 460, y: 220, zIndex: 10 };
    const origX = layout.x;
    const origY = layout.y;
    const startX = e.clientX;
    const startY = e.clientY;
    const cardEl = e.currentTarget;
    const cardW = cardEl.offsetWidth;
    const cardH = cardEl.offsetHeight;

    // Bring loose card to front immediately on click/grab.
    const lifted = bringLooseCardToFront(startMeta, entry.id);
    if (lifted !== startMeta) {
      previewMetadata(() => lifted);
    }

    let moved = false;
    let hoverTimer: number | null = null;
    let currentHoverCardId: string | null = null;
    let readyMergeId: string | null = null;
    let activeDropStackId: string | null = null;

    function clearHoverState() {
      if (hoverTimer !== null) {
        window.clearTimeout(hoverTimer);
        hoverTimer = null;
      }
      currentHoverCardId = null;
      readyMergeId = null;
      activeDropStackId = null;
      setMergeReadyCardId(null);
      setDropTargetStackId(null);
    }

    function onMove(ev: PointerEvent) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true;
        setDraggingCardId(entry.id);
      }
      if (!moved) return;

      const canvasEl = canvasRef.current;
      const maxX = canvasEl ? canvasEl.clientWidth - cardW - 8 : 1600;
      const maxY = canvasEl ? canvasEl.clientHeight - cardH - 8 : 900;
      const nextX = clamp(origX + dx, 8, Math.max(8, maxX));
      const nextY = clamp(origY + dy, 8, Math.max(8, maxY));

      previewMetadata((prev) => moveLooseCard(prev, entry.id, nextX, nextY));

      if (!canvasEl) return;
      const cRect = canvasEl.getBoundingClientRect();
      const centerX = cRect.left + nextX + cardW / 2;
      const centerY = cRect.top + nextY + cardH / 2;

      // 1. Check existing Stacks first (immediate drop target)
      let hitStackId: string | null = null;
      const stackEls = canvasEl.querySelectorAll<HTMLElement>("[data-stack-id]");
      for (const sEl of stackEls) {
        const r = sEl.getBoundingClientRect();
        if (
          centerX >= r.left - 12 &&
          centerX <= r.right + 12 &&
          centerY >= r.top - 12 &&
          centerY <= r.bottom + 12
        ) {
          hitStackId = sEl.dataset.stackId ?? null;
          break;
        }
      }

      if (hitStackId) {
        if (activeDropStackId !== hitStackId) {
          clearHoverState();
          activeDropStackId = hitStackId;
          setDropTargetStackId(hitStackId);
        }
        return;
      }

      // 2. Check other loose Cards (hover-hold ~380ms to form a new Stack)
      let hitCardId: string | null = null;
      const cardEls = canvasEl.querySelectorAll<HTMLElement>(
        ".desk-canvas > [data-card-id]"
      );
      for (const otherEl of cardEls) {
        const otherId = otherEl.dataset.cardId;
        if (!otherId || otherId === entry.id) continue;
        const r = otherEl.getBoundingClientRect();
        if (
          centerX >= r.left &&
          centerX <= r.right &&
          centerY >= r.top &&
          centerY <= r.bottom
        ) {
          hitCardId = otherId;
          break;
        }
      }

      if (hitCardId) {
        if (currentHoverCardId !== hitCardId) {
          clearHoverState();
          currentHoverCardId = hitCardId;
          hoverTimer = window.setTimeout(() => {
            readyMergeId = hitCardId;
            setMergeReadyCardId(hitCardId);
          }, 380);
        }
      } else if (currentHoverCardId || activeDropStackId) {
        clearHoverState();
      }
    }

    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDraggingCardId(null);

      const finalDropStackId = activeDropStackId;
      const finalMergeId = readyMergeId;
      clearHoverState();

      if (!moved) {
        if (lifted !== startMeta) persist(lifted);
        return;
      }

      const currentMeta = historyRef.current?.present;
      if (!currentMeta) return;
      const droppedLayout = currentMeta.cards[entry.id];

      // Case A: Dropped onto an existing Stack
      if (finalDropStackId && droppedLayout) {
        const targetStack = startMeta.stacks.find((s) => s.id === finalDropStackId);
        if (targetStack) {
          const relDx = droppedLayout.x - targetStack.x;
          const relDy = droppedLayout.y - targetStack.y;
          const next = addLooseCardToStack(
            startMeta,
            entry.id,
            finalDropStackId,
            relDx,
            relDy
          );
          setHistory((prev) => (prev ? pushMetadata({ ...prev, present: startMeta }, next) : prev));
          persist(next);
          setFocusedStackId(finalDropStackId);
          setSelectedCardId(entry.id);
          notify(`Added "${entry.fileName}" to "${targetStack.label}"`);
          return;
        }
      }

      // Case B: Hover-hold merge onto another loose Card
      if (finalMergeId && droppedLayout) {
        const targetLayout = startMeta.cards[finalMergeId];
        if (targetLayout) {
          const color =
            activeTheme.stackPalette[
              startMeta.stacks.length % activeTheme.stackPalette.length
            ] ?? "#C4633E";
          // Ensure dragged card's dropped coordinates are present for offset preservation.
          const withDraggedPos = moveLooseCard(
            startMeta,
            entry.id,
            droppedLayout.x,
            droppedLayout.y
          );
          const { metadata: grouped, stackId } = groupLooseCardsIntoStack(
            withDraggedPos,
            [finalMergeId, entry.id],
            {
              color,
              anchorX: targetLayout.x,
              anchorY: targetLayout.y,
              preserveDropOffsets: true,
            }
          );
          setHistory((prev) =>
            prev ? pushMetadata({ ...prev, present: startMeta }, grouped) : prev
          );
          persist(grouped);
          setFocusedStackId(stackId);
          setSelectedCardId(entry.id);
          notify("Grouped into New Stack");
          return;
        }
      }

      // Case C: Normal move — commit single undo checkpoint
      setHistory((prev) =>
        prev ? pushMetadata({ ...prev, present: startMeta }, currentMeta) : prev
      );
      persist(currentMeta);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function handleStackWholeDragStart(
    e: ReactPointerEvent<HTMLElement>,
    stack: StackData
  ) {
    if (e.button !== 0 || !historyRef.current) return;
    e.stopPropagation();
    setContextMenu(null);
    setThemeOpen(false);
    setSelectedMulti(new Set());

    const startMeta = historyRef.current.present;
    const origX = stack.x;
    const origY = stack.y;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;

    const lifted = bringStackToFront(startMeta, stack.id);
    if (lifted !== startMeta) {
      previewMetadata(() => lifted);
    }

    function onMove(ev: PointerEvent) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true;
        setDraggingStackId(stack.id);
      }
      if (!moved) return;

      const canvasEl = canvasRef.current;
      const maxX = canvasEl ? canvasEl.clientWidth - 160 : 1600;
      const maxY = canvasEl ? canvasEl.clientHeight - 170 : 900;
      const nextX = clamp(origX + dx, 8, Math.max(8, maxX));
      const nextY = clamp(origY + dy, 40, Math.max(40, maxY));

      previewMetadata((prev) => moveStack(prev, stack.id, nextX, nextY));
    }

    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDraggingStackId(null);

      if (!moved) {
        // Option A: Single click focuses the Stack so user can nudge individual cards.
        setFocusedStackId(stack.id);
        const topMember = [...stack.members].sort((a, b) => b.zIndex - a.zIndex)[0];
        setSelectedCardId(topMember?.cardId ?? null);
        if (lifted !== startMeta) persist(lifted);
        return;
      }

      const currentMeta = historyRef.current?.present;
      if (!currentMeta) return;
      setHistory((prev) =>
        prev ? pushMetadata({ ...prev, present: startMeta }, currentMeta) : prev
      );
      persist(currentMeta);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function handleStackMemberPointerDown(
    e: ReactPointerEvent<HTMLDivElement>,
    stack: StackData,
    member: StackMemberLayout
  ) {
    if (e.button !== 0 || !historyRef.current) return;
    // Option A: If stack is NOT focused yet, let pointerdown bubble to move/focus whole stack.
    if (focusedStackId !== stack.id) return;

    e.stopPropagation();
    setContextMenu(null);
    setThemeOpen(false);
    setSelectedCardId(member.cardId);

    const startMeta = historyRef.current.present;
    const origDx = member.dx;
    const origDy = member.dy;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let lastDx = origDx;
    let lastDy = origDy;

    function onMove(ev: PointerEvent) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > 3) {
        moved = true;
        setNudgingCardId(member.cardId);
      }
      if (!moved) return;

      lastDx = origDx + dx;
      lastDy = origDy + dy;
      const willDetach = Math.hypot(lastDx, lastDy) > PULL_OUT_THRESHOLD;
      setDetachReadyCardId(willDetach ? member.cardId : null);

      // Nudge personal offset WITHOUT changing layer zIndex!
      previewMetadata((prev) =>
        nudgeStackMember(prev, stack.id, member.cardId, lastDx, lastDy)
      );
    }

    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setNudgingCardId(null);
      setDetachReadyCardId(null);
      if (!moved) return;

      if (Math.hypot(lastDx, lastDy) > PULL_OUT_THRESHOLD) {
        const canvasEl = canvasRef.current;
        const maxX = canvasEl ? canvasEl.clientWidth - 148 : 1600;
        const maxY = canvasEl ? canvasEl.clientHeight - 164 : 900;
        const worldX = clamp(stack.x + lastDx, 8, Math.max(8, maxX));
        const worldY = clamp(stack.y + lastDy, 8, Math.max(8, maxY));

        const { metadata: detached, dissolved } = detachStackMember(
          startMeta,
          stack.id,
          member.cardId,
          worldX,
          worldY
        );
        setHistory((prev) =>
          prev ? pushMetadata({ ...prev, present: startMeta }, detached) : prev
        );
        persist(detached);
        if (dissolved) {
          setFocusedStackId(null);
        }
        const fileName = entryMap.get(member.cardId)?.fileName ?? "card";
        notify(
          dissolved
            ? `Detached "${fileName}" and dissolved "${stack.label}"`
            : `Pulled "${fileName}" out of "${stack.label}"`
        );
        return;
      }

      const currentMeta = historyRef.current?.present;
      if (!currentMeta) return;
      setHistory((prev) =>
        prev ? pushMetadata({ ...prev, present: startMeta }, currentMeta) : prev
      );
      persist(currentMeta);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  // Lasso selection on empty Desk surface
  function handleCanvasPointerDown(e: ReactPointerEvent<HTMLElement>) {
    if (e.button !== 0) return;
    if (e.target !== canvasRef.current) return;

    setContextMenu(null);
    setThemeOpen(false);
    setEditingStackId(null);
    setFocusedStackId(null);
    setSelectedCardId(null);
    setSelectedMulti(new Set());

    const canvasEl = canvasRef.current;
    if (!canvasEl) return;
    const cRect = canvasEl.getBoundingClientRect();
    const startX = e.clientX - cRect.left;
    const startY = e.clientY - cRect.top;
    let activeLasso = false;

    function onMove(ev: PointerEvent) {
      const curX = ev.clientX - cRect.left;
      const curY = ev.clientY - cRect.top;
      if (!activeLasso && Math.hypot(curX - startX, curY - startY) > 6) {
        activeLasso = true;
      }
      if (!activeLasso) return;

      const rect: LassoRect = {
        x: Math.min(startX, curX),
        y: Math.min(startY, curY),
        width: Math.abs(curX - startX),
        height: Math.abs(curY - startY),
      };
      setLassoRect(rect);

      const currentMeta = historyRef.current?.present;
      if (!currentMeta) return;
      const hits = new Set<string>();
      for (const entry of looseEntries) {
        const l = currentMeta.cards[entry.id];
        if (!l) continue;
        const cx = l.x + 70;
        const cy = l.y + 78;
        if (
          cx >= rect.x &&
          cx <= rect.x + rect.width &&
          cy >= rect.y &&
          cy <= rect.y + rect.height
        ) {
          hits.add(entry.id);
        }
      }
      setSelectedMulti(hits);
    }

    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setLassoRect(null);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  // ---------- Top Bar & Theme Handlers ----------

  function handleSelectTheme(themeId: string) {
    commitMetadata((m) => ({ ...m, activeThemeId: themeId }));
    const chosen = allThemes.find((t) => t.id === themeId);
    if (chosen) notify(`Theme: ${chosen.name}`);
  }

  function handleImportTheme(theme: DeskTheme) {
    const nextThemes = [...customThemes.filter((t) => t.id !== theme.id), theme];
    setCustomThemes(nextThemes);
    void backend.saveCustomThemes(nextThemes);
    commitMetadata((m) => ({ ...m, activeThemeId: theme.id }));
  }

  function handleDeleteCustomTheme(themeId: string) {
    const nextThemes = customThemes.filter((t) => t.id !== themeId);
    setCustomThemes(nextThemes);
    void backend.saveCustomThemes(nextThemes);
    if (activeThemeId === themeId) {
      commitMetadata((m) => ({ ...m, activeThemeId: DEFAULT_THEME_ID }));
    }
    notify("Removed custom theme");
  }

  function handleTogglePreviews() {
    commitMetadata((m) => {
      const next = !m.showPreviews;
      notify(next ? "File previews enabled" : "Privacy mode: previews hidden");
      return { ...m, showPreviews: next };
    });
  }

  async function handleAddNote() {
    if (!deskInfo) return;
    const note = await backend.createNote(deskInfo.deskId, "Quick desk note…");
    const canvasEl = canvasRef.current;
    const cx = canvasEl ? Math.round(canvasEl.clientWidth / 2 - 66) : 460;
    const cy = canvasEl ? Math.round(canvasEl.clientHeight / 2 - 66) : 220;
    const jitterX = Math.round((Math.random() - 0.5) * 44);
    const jitterY = Math.round((Math.random() - 0.5) * 32);

    setEntries((prev) => [...prev, note]);
    commitMetadata((prev) => ({
      ...prev,
      cards: {
        ...prev.cards,
        [note.id]: {
          x: cx + jitterX,
          y: cy + jitterY,
          zIndex: getMaxDeskZ(prev) + 1,
        },
      },
    }));
    setFocusedStackId(null);
    setSelectedCardId(note.id);
    notify(`Created ${note.fileName} in center landing zone`);
  }

  // ---------- Context Menu Builder (desktop-polish compliant) ----------

  function buildContextMenuRows(menu: ContextMenuState): ContextMenuRow[] {
    if (menu.target.kind === "stack-member") {
      const { stackId, cardId } = menu.target;
      const entry = entryMap.get(cardId);
      const stack = metadata!.stacks.find((s) => s.id === stackId);
      if (!entry || !stack) return [];
      const bounds = getZPositionBounds(metadata!, {
        kind: "stack-member",
        stackId,
        cardId,
      });

      return [
        {
          kind: "item",
          id: "open",
          label:
            entry.kind === "folder" ? "Open in File Explorer" : "Open",
          onSelect: async () => notify(await backend.openEntry(entry)),
        },
        { kind: "divider", id: "d1" },
        {
          kind: "item",
          id: "z-front",
          label: "Bring to Front of Stack",
          shortcut: "Ctrl+]",
          disabled: bounds.isFront,
          onSelect: () =>
            commitMetadata((m) =>
              reorderStackMemberZ(m, stackId, cardId, "front")
            ),
        },
        {
          kind: "item",
          id: "z-fwd",
          label: "Bring Forward",
          shortcut: "]",
          disabled: bounds.isFront,
          onSelect: () =>
            commitMetadata((m) =>
              reorderStackMemberZ(m, stackId, cardId, "forward")
            ),
        },
        {
          kind: "item",
          id: "z-bwd",
          label: "Send Backward",
          shortcut: "[",
          disabled: bounds.isBack,
          onSelect: () =>
            commitMetadata((m) =>
              reorderStackMemberZ(m, stackId, cardId, "backward")
            ),
        },
        {
          kind: "item",
          id: "z-back",
          label: "Send to Back of Stack",
          shortcut: "Ctrl+[",
          disabled: bounds.isBack,
          onSelect: () =>
            commitMetadata((m) =>
              reorderStackMemberZ(m, stackId, cardId, "back")
            ),
        },
        { kind: "divider", id: "d2" },
        {
          kind: "item",
          id: "detach",
          label: `Remove from "${stack.label}"`,
          onSelect: () => {
            const member = stack.members.find((m) => m.cardId === cardId);
            const worldX = stack.x + (member?.dx ?? 0) + 150;
            const worldY = stack.y + (member?.dy ?? 0);
            commitMetadata((prev) => {
              const res = detachStackMember(prev, stackId, cardId, worldX, worldY);
              if (res.dissolved) setFocusedStackId(null);
              return res.metadata;
            });
            notify(`Removed "${entry.fileName}" from "${stack.label}"`);
          },
        },
      ];
    }

    if (menu.target.kind === "stack") {
      const { stackId } = menu.target;
      const stack = metadata!.stacks.find((s) => s.id === stackId);
      if (!stack) return [];
      const bounds = getZPositionBounds(metadata!, { kind: "stack", id: stackId });

      return [
        {
          kind: "item",
          id: "rename",
          label: "Rename Stack",
          onSelect: () => {
            setFocusedStackId(stackId);
            setEditingStackId(stackId);
          },
        },
        {
          kind: "item",
          id: "tidy",
          label: "Tidy Offsets",
          onSelect: () => {
            commitMetadata((m) => tidyStack(m, stackId));
            notify(`Tidied "${stack.label}"`);
          },
        },
        {
          kind: "item",
          id: "previews",
          label: stack.hidePreviews ? "Show Stack Previews" : "Hide Stack Previews",
          onSelect: () => {
            commitMetadata((m) => toggleStackPreviews(m, stackId));
          },
        },
        { kind: "divider", id: "d1" },
        {
          kind: "item",
          id: "z-front",
          label: "Bring to Front",
          shortcut: "Ctrl+]",
          disabled: bounds.isFront,
          onSelect: () =>
            commitMetadata((m) =>
              reorderDeskObjectZ(m, { kind: "stack", id: stackId }, "front")
            ),
        },
        {
          kind: "item",
          id: "z-fwd",
          label: "Bring Forward",
          shortcut: "]",
          disabled: bounds.isFront,
          onSelect: () =>
            commitMetadata((m) =>
              reorderDeskObjectZ(m, { kind: "stack", id: stackId }, "forward")
            ),
        },
        {
          kind: "item",
          id: "z-bwd",
          label: "Send Backward",
          shortcut: "[",
          disabled: bounds.isBack,
          onSelect: () =>
            commitMetadata((m) =>
              reorderDeskObjectZ(m, { kind: "stack", id: stackId }, "backward")
            ),
        },
        {
          kind: "item",
          id: "z-back",
          label: "Send to Back",
          shortcut: "Ctrl+[",
          disabled: bounds.isBack,
          onSelect: () =>
            commitMetadata((m) =>
              reorderDeskObjectZ(m, { kind: "stack", id: stackId }, "back")
            ),
        },
        { kind: "divider", id: "d2" },
        {
          kind: "item",
          id: "subfolder",
          label: "Move Stack to Subfolder…",
          onSelect: async () => {
            const names = stack.members
              .map((m) => entryMap.get(m.cardId)?.fileName)
              .filter((n): n is string => Boolean(n));
            notify(await backend.moveStackToSubfolder(deskInfo!.deskId, stack.label, names));
          },
        },
        {
          kind: "item",
          id: "ungroup",
          label: "Ungroup Stack",
          onSelect: () => {
            commitMetadata((m) => ungroupStack(m, stackId));
            if (focusedStackId === stackId) setFocusedStackId(null);
            notify(`Ungrouped "${stack.label}"`);
          },
        },
      ];
    }

    if (menu.target.kind === "loose-card") {
      const { cardId } = menu.target;
      const entry = entryMap.get(cardId);
      const layout = metadata!.cards[cardId];
      if (!entry || !layout) return [];
      const bounds = getZPositionBounds(metadata!, { kind: "card", id: cardId });
      const canGroupMulti = selectedMulti.size >= 2 && selectedMulti.has(cardId);

      return [
        {
          kind: "item",
          id: "open",
          label:
            entry.kind === "folder" ? "Open in File Explorer" : "Open",
          onSelect: async () => notify(await backend.openEntry(entry)),
        },
        {
          kind: "item",
          id: "group-multi",
          label: `Group Selected (${selectedMulti.size}) into Stack`,
          shortcut: "G",
          disabled: !canGroupMulti,
          onSelect: handleGroupSelected,
        },
        {
          kind: "item",
          id: "toggle-preview",
          label: layout.hidePreview ? "Show Preview" : "Hide Preview",
          disabled: entry.kind === "folder",
          onSelect: () => commitMetadata((m) => toggleLooseCardPreview(m, cardId)),
        },
        { kind: "divider", id: "d1" },
        {
          kind: "item",
          id: "z-front",
          label: "Bring to Front",
          shortcut: "Ctrl+]",
          disabled: bounds.isFront,
          onSelect: () =>
            commitMetadata((m) =>
              reorderDeskObjectZ(m, { kind: "card", id: cardId }, "front")
            ),
        },
        {
          kind: "item",
          id: "z-fwd",
          label: "Bring Forward",
          shortcut: "]",
          disabled: bounds.isFront,
          onSelect: () =>
            commitMetadata((m) =>
              reorderDeskObjectZ(m, { kind: "card", id: cardId }, "forward")
            ),
        },
        {
          kind: "item",
          id: "z-bwd",
          label: "Send Backward",
          shortcut: "[",
          disabled: bounds.isBack,
          onSelect: () =>
            commitMetadata((m) =>
              reorderDeskObjectZ(m, { kind: "card", id: cardId }, "backward")
            ),
        },
        {
          kind: "item",
          id: "z-back",
          label: "Send to Back",
          shortcut: "Ctrl+[",
          disabled: bounds.isBack,
          onSelect: () =>
            commitMetadata((m) =>
              reorderDeskObjectZ(m, { kind: "card", id: cardId }, "back")
            ),
        },
      ];
    }

    // Empty Desk context menu
    return [
      {
        kind: "item",
        id: "new-note",
        label: "New Note",
        onSelect: () => void handleAddNote(),
      },
      {
        kind: "item",
        id: "group-sel",
        label: "Group Selected into Stack",
        shortcut: "G",
        disabled: selectedMulti.size < 2,
        onSelect: handleGroupSelected,
      },
      { kind: "divider", id: "d1" },
      {
        kind: "item",
        id: "undo",
        label: "Undo",
        shortcut: "Ctrl+Z",
        disabled: history!.past.length === 0,
        onSelect: handleUndo,
      },
      {
        kind: "item",
        id: "redo",
        label: "Redo",
        shortcut: "Ctrl+Y",
        disabled: history!.future.length === 0,
        onSelect: handleRedo,
      },
    ];
  }

  return (
    <div
      className="desk-app"
      onPointerDown={() => {
        if (themeOpen) setThemeOpen(false);
        if (contextMenu) setContextMenu(null);
      }}
    >
      <header className="desk-topbar">
        <div className="tab-strip">
          <button type="button" className="desk-tab is-active">
            <Monitor size={16} strokeWidth={1.65} />
            <span>{deskInfo.label}</span>
          </button>
          <span className="desk-path-hint" title={deskInfo.rootPath}>
            {deskInfo.rootPath}
          </span>
        </div>

        <div className="topbar-controls">
          <button
            type="button"
            className="ui-btn"
            disabled={history.past.length === 0}
            title="Undo (Ctrl+Z)"
            onClick={handleUndo}
          >
            <Undo2 size={16} strokeWidth={1.65} />
            Undo
          </button>
          <button
            type="button"
            className="ui-btn"
            disabled={selectedMulti.size < 2}
            title="Group selected cards into a Stack (G)"
            onClick={handleGroupSelected}
          >
            <Layers size={16} strokeWidth={1.65} />
            Group
          </button>
          <button type="button" className="ui-btn" onClick={handleAddNote}>
            <Plus size={16} strokeWidth={1.65} />
            Note
          </button>
          <button
            type="button"
            className={`ui-btn${!metadata.showPreviews ? " ui-btn-active" : ""}`}
            onClick={handleTogglePreviews}
          >
            {metadata.showPreviews ? (
              <Eye size={16} strokeWidth={1.65} />
            ) : (
              <EyeOff size={16} strokeWidth={1.65} />
            )}
            {metadata.showPreviews ? "Previews" : "Hidden"}
          </button>
          <button
            type="button"
            className="ui-btn"
            onClick={() =>
              notify(
                `${snoozedStacks.length} snoozed stack — Snooze drawer & Tabs arrive in Milestone 3`
              )
            }
          >
            <Clock size={16} strokeWidth={1.65} />
            Snoozed
            <span className="count-pill">{snoozedStacks.length}</span>
          </button>
          <button
            type="button"
            className={`ui-btn${themeOpen ? " ui-btn-active" : ""}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setThemeOpen((o) => !o)}
          >
            <Palette size={16} strokeWidth={1.65} />
            Theme
          </button>
        </div>
      </header>

      <main
        ref={canvasRef}
        className={`desk-canvas desk-pattern-${activeTheme.deskPattern}`}
        onPointerDown={handleCanvasPointerDown}
        onContextMenu={(e: ReactMouseEvent<HTMLElement>) => {
          e.preventDefault();
          setContextMenu({ x: e.clientX, y: e.clientY, target: { kind: "desk" } });
        }}
      >
        <div
          className={`landing-zone${draggingCardId ? " is-active" : ""}`}
          aria-hidden="true"
        >
          <span className="landing-zone-label">
            Center landing zone · incoming &amp; waking items
          </span>
        </div>

        {visibleStacks.map((stack) => (
          <StackGroup
            key={stack.id}
            stack={stack}
            entryMap={entryMap}
            globalShowPreviews={metadata.showPreviews}
            focused={focusedStackId === stack.id}
            selectedCardId={selectedCardId}
            draggingStack={draggingStackId === stack.id}
            dropTarget={dropTargetStackId === stack.id}
            nudgingCardId={nudgingCardId}
            detachReadyCardId={detachReadyCardId}
            stackPalette={activeTheme.stackPalette}
            editingLabel={editingStackId === stack.id}
            onStartEditLabel={() => {
              setFocusedStackId(stack.id);
              setEditingStackId(stack.id);
            }}
            onCommitLabel={(nextLabel) => {
              setEditingStackId(null);
              if (nextLabel.trim() && nextLabel.trim() !== stack.label) {
                commitMetadata((m) => renameStack(m, stack.id, nextLabel));
                notify(`Renamed stack to "${nextLabel.trim()}"`);
              }
            }}
            onCancelEditLabel={() => setEditingStackId(null)}
            onSelectColor={(color) => {
              commitMetadata((m) => setStackColor(m, stack.id, color));
            }}
            onTidy={() => {
              commitMetadata((m) => tidyStack(m, stack.id));
              notify(`Tidied "${stack.label}"`);
            }}
            onTogglePreviews={() => {
              commitMetadata((m) => toggleStackPreviews(m, stack.id));
            }}
            onUngroup={() => {
              commitMetadata((m) => ungroupStack(m, stack.id));
              setFocusedStackId(null);
              notify(`Ungrouped "${stack.label}"`);
            }}
            onStackDragStart={(e) => handleStackWholeDragStart(e, stack)}
            onMemberPointerDown={(e, member) =>
              handleStackMemberPointerDown(e, stack, member)
            }
            onMemberDoubleClick={async (e, entry) => {
              e.stopPropagation();
              notify(await backend.openEntry(entry));
            }}
            onStackContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setFocusedStackId(stack.id);
              setContextMenu({
                x: e.clientX,
                y: e.clientY,
                target: { kind: "stack", stackId: stack.id },
              });
            }}
            onMemberContextMenu={(e, entry) => {
              e.preventDefault();
              e.stopPropagation();
              setFocusedStackId(stack.id);
              setSelectedCardId(entry.id);
              setContextMenu({
                x: e.clientX,
                y: e.clientY,
                target: {
                  kind: "stack-member",
                  stackId: stack.id,
                  cardId: entry.id,
                },
              });
            }}
          />
        ))}

        {looseEntries.map((entry) => {
          const layout = metadata.cards[entry.id] ?? {
            x: 460,
            y: 220,
            zIndex: 10,
          };
          return (
            <CardItem
              key={entry.id}
              entry={entry}
              x={layout.x}
              y={layout.y}
              zIndex={layout.zIndex}
              concealed={!metadata.showPreviews || Boolean(layout.hidePreview)}
              selected={selectedCardId === entry.id || selectedMulti.has(entry.id)}
              dragging={draggingCardId === entry.id}
              mergeReady={mergeReadyCardId === entry.id}
              onPointerDown={(e) => handleLooseCardPointerDown(e, entry)}
              onDoubleClick={async (e) => {
                e.stopPropagation();
                notify(await backend.openEntry(entry));
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setFocusedStackId(null);
                setSelectedCardId(entry.id);
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  target: { kind: "loose-card", cardId: entry.id },
                });
              }}
            />
          );
        })}

        {lassoRect && (
          <div
            className="lasso-box"
            style={{
              left: lassoRect.x,
              top: lassoRect.y,
              width: lassoRect.width,
              height: lassoRect.height,
            }}
          />
        )}

        <ThemePopover
          open={themeOpen}
          themes={allThemes}
          activeThemeId={activeTheme.id}
          onSelectTheme={handleSelectTheme}
          onImportTheme={handleImportTheme}
          onDeleteCustomTheme={handleDeleteCustomTheme}
          onClose={() => setThemeOpen(false)}
          onNotify={notify}
        />

        {contextMenu && (
          <ContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            rows={buildContextMenuRows(contextMenu)}
            onClose={() => setContextMenu(null)}
          />
        )}

        {toast && (
          <div className="desk-toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </main>
    </div>
  );
}
