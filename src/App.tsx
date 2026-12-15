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
  AlarmClock,
  Archive,
  ArrowLeft,
  ArrowUpToLine,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FolderInput,
  Inbox,
  Layers,
  Monitor,
  Pencil,
  Plus,
  Scissors,
  Settings,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { createDeskBackend } from "./backend/adapter";
import {
  CARD_DENSITY_DIMENSIONS,
  type AppSettings,
  type DeskMetadata,
  type DeskSnapshot,
  type FileEntry,
  type PinnedCabinet,
  type ShellMenuItem,
  type StackData,
  type StackMemberLayout,
  type StackViewMode,
  type TransferRecord,
} from "./backend/types";
import { AiOrganizeModal } from "./components/AiOrganizeModal";
import { CabinetsPopover } from "./components/CabinetsPopover";
import { CardItem } from "./components/CardItem";
import {
  ContextMenu,
  type ContextMenuQuickBar,
  type ContextMenuRow,
} from "./components/ContextMenu";
import { filterShellMenuItems, isShellRenameItem } from "./components/shellMenuFilter";
import { DrawerPanel } from "./components/DrawerPanel";
import { FilingCabinetBar } from "./components/FilingCabinetBar";
import { PeekModal } from "./components/PeekModal";
import { SettingsPopover } from "./components/SettingsPopover";
import { SnoozePickerModal, SnoozedDrawer } from "./components/SnoozePopover";
import { StackGroup } from "./components/StackGroup";
import { TriageModal } from "./components/TriageModal";
import {
  getCachedPdfThumbnail,
  renderPdfFirstPageThumbnail,
} from "./preview/pdfPreview";
import {
  PULL_OUT_THRESHOLD,
  addCardToStackInTab,
  addDrawerCardToStack,
  addLooseCardsToStack,
  applyAiStackPlan,
  arrangeLooseCardsCleanly,
  arrangeStackTabGrid,
  bringLooseCardToFront,
  bringLooseCardsToFront,
  bringStackToFront,
  cardPxToNorm,
  clamp,
  createHistory,
  createStackFromDrawerCard,
  cycleStackTopCard,
  detachStackMember,
  detachStackMembers,
  detectAndRecoverClutteredPileup,
  ensureNormalizedMetadata,
  findCardStack,
  findOpenDeskSlot,
  findSpatialNeighborCard,
  getDrawerIds,
  getMaxDeskZ,
  getReadingOrderRange,
  getStackFootprint,
  getStackMemberRenderLayout,
  getStackTopCardId,
  getStackViewMode,
  getTabReadingOrderIds,
  getTabReadingOrderRange,
  getZPositionBounds,
  groupLooseCardsIntoStack,
  isMemberStuckOut,
  mergeStacks,
  moveLooseCard,
  moveLooseCardsBatch,
  moveStack,
  moveStackMemberInTab,
  moveStackMembersBatchInTab,
  normToCardPx,
  normToStackPx,
  nudgeStackMember,
  nudgeStackMemberToLoose,
  placeDrawerCardOnDesk,
  pushMetadata,
  reconcileEntriesWithMetadata,
  redoHistory,
  removeCardFromDesk,
  removeCardsFromDesk,
  renameCardIdInMetadata,
  renameStack,
  reorderDeskObjectZ,
  reorderStackMemberZ,
  replaceMetadata,
  setStackColor,
  setStackTopCard,
  setStackViewMode,
  snoozeStack,
  stackPxToNorm,
  sweepLooseToDrawer,
  sweepStaleLooseToDrawer,
  toggleLooseCardPreview,
  toggleStackPreviews,
  toggleStickOutStackMember,
  undoHistory,
  ungroupStack,
  wakeExpiredStacks,
  wakeStack,
  type AiStackPlan,
  type CursorDirection,
  type DeskHistory,
  type ViewportSize,
  type ZDirection,
} from "./state/deskStore";
import { DEFAULT_THEME_ID, resolveThemeId, STARTER_THEMES } from "./theme/presets";
import {
  DEFAULT_STACK_PALETTE,
  applyThemeToDocument,
  type DeskTheme,
} from "./theme/schema";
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

function isMediaElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === "VIDEO" || target.tagName === "AUDIO";
}

export function App() {
  const backend = useMemo(() => createDeskBackend(), []);
  const canvasRef = useRef<HTMLDivElement>(null);

  const [viewport, setViewport] = useState<ViewportSize>(() => ({
    width: typeof window !== "undefined" ? Math.max(800, window.innerWidth) : 1440,
    height:
      typeof window !== "undefined" ? Math.max(500, window.innerHeight - 44) : 860,
  }));
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  const [deskInfo, setDeskInfo] = useState<{
    deskId: string;
    rootPath: string;
    label: string;
  } | null>(null);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const entriesRef = useRef<FileEntry[]>(entries);
  entriesRef.current = entries;
  const [history, setHistory] = useState<DeskHistory | null>(null);
  const historyRef = useRef<DeskHistory | null>(null);
  historyRef.current = history;

  const [customThemes, setCustomThemes] = useState<DeskTheme[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    globalHotkey: "Alt+Space",
    customDeskPath: null,
    cardDensity: "compact",
    windowBounds: null,
    pinnedCabinets: [],
    contextMenuMode: "unified",
  });
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [pdfThumbMap, setPdfThumbMap] = useState<Record<string, string>>({});

  const [snoozedOpen, setSnoozedOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cabinetsOpen, setCabinetsOpen] = useState(false);
  const [triageOpen, setTriageOpen] = useState(false);
  const [aiOrganizeOpen, setAiOrganizeOpen] = useState(false);
  const [snoozePickerStackId, setSnoozePickerStackId] = useState<string | null>(null);
  const [peekCardId, setPeekCardId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    undoRecords?: TransferRecord[];
  } | null>(null);

  // Chrome-style Stack Tabs
  const [activeTab, setActiveTab] = useState<"desk" | string>("desk");
  const [openTabs, setOpenTabs] = useState<string[]>([]);

  // Selection, focus, clipboard & inline editing
  const [focusedStackId, setFocusedStackId] = useState<string | null>(null);
  const [stackCardsPopoverId, setStackCardsPopoverId] = useState<string | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [selectedMulti, setSelectedMulti] = useState<Set<string>>(() => new Set());
  const [cutCardIds, setCutCardIds] = useState<Set<string>>(() => new Set());
  const selectionAnchorRef = useRef<string | null>(null);
  const cursorCardIdRef = useRef<string | null>(null);
  const [editingStackId, setEditingStackId] = useState<string | null>(null);
  const [editingNoteCardId, setEditingNoteCardId] = useState<string | null>(null);
  const [renamingCardId, setRenamingCardId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [shellMenuState, setShellMenuState] = useState<{
    sessionId: number | null;
    items: ShellMenuItem[];
    loading: boolean;
    error: string | null;
  } | null>(null);
  const shellMenuSessionRef = useRef<number | null>(null);
  const shellMenuReqSeqRef = useRef(0);

  // Live drag visuals & Filing Cabinet dock state
  const [draggingCardIds, setDraggingCardIds] = useState<Set<string>>(() => new Set());
  const [draggingStackId, setDraggingStackId] = useState<string | null>(null);
  const [nudgingCardId, setNudgingCardId] = useState<string | null>(null);
  const [detachReadyCardId, setDetachReadyCardId] = useState<string | null>(null);
  const [mergeReadyCardId, setMergeReadyCardId] = useState<string | null>(null);
  const [dropTargetStackId, setDropTargetStackId] = useState<string | null>(null);
  const [activeCabinetId, setActiveCabinetId] = useState<string | null>(null);
  const [dragModifiers, setDragModifiers] = useState<{ ctrl: boolean; shift: boolean }>({
    ctrl: false,
    shift: false,
  });
  const [lassoRect, setLassoRect] = useState<LassoRect | null>(null);

  const dims = CARD_DENSITY_DIMENSIONS[settings.cardDensity] ?? CARD_DENSITY_DIMENSIONS.compact;
  const dimsRef = useRef(dims);
  dimsRef.current = dims;

  const allThemes = useMemo(
    () => [...STARTER_THEMES, ...customThemes],
    [customThemes]
  );

  const metadata = history?.present ?? null;
  const activeThemeId = useMemo(
    () => resolveThemeId(metadata?.activeThemeId, allThemes),
    [metadata?.activeThemeId, allThemes]
  );
  const activeTheme = useMemo(
    () => allThemes.find((t) => t.id === activeThemeId) ?? STARTER_THEMES[0],
    [allThemes, activeThemeId]
  );

  // Track live canvas dimensions across resizes, Snap Layouts, and ultrawides
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const updateSize = () => {
      const w = Math.max(400, el.clientWidth);
      const h = Math.max(300, el.clientHeight);
      setViewport((prev) =>
        prev.width === w && prev.height === h ? prev : { width: w, height: h }
      );
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [deskInfo]);

  useEffect(() => {
    let active = true;
    Promise.all([
      backend.loadDefaultDesk(),
      backend.loadCustomThemes(),
      backend.loadSettings(),
    ]).then(([desk, themes, loadedSettings]: [DeskSnapshot, DeskTheme[], AppSettings]) => {
      if (!active) return;
      const density = loadedSettings.cardDensity || "compact";
      const initDims = CARD_DENSITY_DIMENSIONS[density] ?? CARD_DENSITY_DIMENSIONS.compact;
      const initVp = viewportRef.current;

      setDeskInfo({
        deskId: desk.deskId,
        rootPath: desk.rootPath,
        label: desk.label,
      });
      setEntries(desk.entries);
      setSettings({ ...loadedSettings, cardDensity: density });
      setCustomThemes(themes);

      const { metadata: normalized, tuckedToDrawer } = ensureNormalizedMetadata(
        desk.metadata,
        desk.rootPath,
        desk.entries,
        initVp,
        initDims
      );
      const { metadata: recovered, recoveredToDrawer } =
        detectAndRecoverClutteredPileup(normalized, desk.entries, initVp, initDims);
      const reconciled = reconcileEntriesWithMetadata(
        recovered,
        desk.entries.map((e) => e.id),
        initVp,
        initDims
      );
      setHistory(createHistory(reconciled.metadata));
      if (
        !desk.metadata ||
        desk.metadata.version !== 2 ||
        recoveredToDrawer > 0 ||
        reconciled.addedCount > 0 ||
        reconciled.removedCount > 0
      ) {
        void backend.saveDeskMetadata(desk.deskId, reconciled.metadata);
      }
      const totalTucked = tuckedToDrawer + recoveredToDrawer;
      if (totalTucked > 0) {
        setToast({
          message: `Kept recent items on your Desk and tucked ${totalTucked} older items into the Drawer`,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [backend]);

  // Background PDF.js page-1 thumbnail renderer for local (non-cloud-only) PDFs
  useEffect(() => {
    if (!metadata?.showPreviews) return;
    let cancelled = false;

    const pdfCandidates = entries.filter(
      (e) =>
        e.kind === "file" &&
        e.extension.toUpperCase() === "PDF" &&
        !e.isCloudOnly &&
        !e.thumbnailUrl
    );

    for (const entry of pdfCandidates) {
      const cacheKey = `${entry.id}:${entry.modifiedAtMs}`;
      const cached = getCachedPdfThumbnail(cacheKey);
      if (cached) {
        setPdfThumbMap((prev) => (prev[entry.id] === cached ? prev : { ...prev, [entry.id]: cached }));
        continue;
      }
      void renderPdfFirstPageThumbnail(cacheKey, () => backend.readFileBase64(entry)).then(
        (url) => {
          if (cancelled || !url) return;
          setPdfThumbMap((prev) =>
            prev[entry.id] === url ? prev : { ...prev, [entry.id]: url }
          );
        }
      );
    }

    return () => {
      cancelled = true;
    };
  }, [backend, entries, metadata?.showPreviews]);

  // Live filesystem watcher subscription
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let active = true;
    backend
      .subscribeFsChanges(async () => {
        if (!active) return;
        const fresh = await backend.loadDefaultDesk();
        if (!active) return;
        setEntries(fresh.entries);
        const currentMeta = historyRef.current?.present;
        if (!currentMeta) return;
        const res = reconcileEntriesWithMetadata(
          currentMeta,
          fresh.entries.map((e) => e.id),
          viewportRef.current,
          dimsRef.current
        );
        if (res.addedCount > 0 || res.removedCount > 0) {
          setHistory((prev) => (prev ? replaceMetadata(prev, res.metadata) : prev));
          void backend.saveDeskMetadata(fresh.deskId, res.metadata);
          if (res.addedCount > 0) {
            setToast({
              message:
                res.addedToDrawerCount > 0
                  ? `${res.addedCount} new file(s) arrived (${res.addedToDrawerCount} placed in Drawer — Desk full)`
                  : res.addedCount === 1
                    ? "New file landed near the center of Desk"
                    : `${res.addedCount} new files landed near the center of Desk`,
            });
          }
        }
      })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      });

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, [backend]);

  useEffect(() => {
    applyThemeToDocument(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    if (!toast) return;
    const durationMs = toast.undoRecords && toast.undoRecords.length > 0 ? 5500 : 2600;
    const id = window.setTimeout(() => setToast(null), durationMs);
    return () => window.clearTimeout(id);
  }, [toast]);

  const notify = useCallback((message: string, undoRecords?: TransferRecord[]) => {
    setToast({ message, undoRecords });
  }, []);

  const refreshDeskSnapshot = useCallback(async () => {
    const fresh = await backend.loadDefaultDesk();
    setEntries(fresh.entries);
    const currentMeta = historyRef.current?.present;
    if (!currentMeta) return;
    const res = reconcileEntriesWithMetadata(
      currentMeta,
      fresh.entries.map((e) => e.id),
      viewportRef.current,
      dimsRef.current
    );
    setHistory((prev) => (prev ? replaceMetadata(prev, res.metadata) : prev));
    void backend.saveDeskMetadata(fresh.deskId, res.metadata);
  }, [backend]);

  // Native drag-in from Windows File Explorer onto the Desk window
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let active = true;
    backend
      .subscribeExternalFileDrop(async (paths) => {
        if (!active || paths.length === 0) return;
        try {
          const res = await backend.importExternalPaths(paths, "copy");
          await refreshDeskSnapshot();
          notify(res.message);
        } catch (err) {
          notify(err instanceof Error ? err.message : "Could not import dropped files");
        }
      })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      });

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, [backend, notify, refreshDeskSnapshot]);

  // Keep Ctrl/Shift Filing Cabinet cues live even if user holds/releases keys while hovering still
  const isDraggingAny =
    draggingCardIds.size > 0 || draggingStackId !== null || nudgingCardId !== null;
  useEffect(() => {
    if (!isDraggingAny) {
      setDragModifiers({ ctrl: false, shift: false });
      return;
    }
    function syncMods(e: KeyboardEvent) {
      setDragModifiers({ ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
    }
    window.addEventListener("keydown", syncMods);
    window.addEventListener("keyup", syncMods);
    return () => {
      window.removeEventListener("keydown", syncMods);
      window.removeEventListener("keyup", syncMods);
    };
  }, [isDraggingAny]);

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

  // Automatic wake-up check for expired snoozed stacks
  useEffect(() => {
    const id = window.setInterval(() => {
      const current = historyRef.current?.present;
      if (!current) return;
      const { metadata: next, wokenLabels } = wakeExpiredStacks(current, Date.now());
      if (wokenLabels.length > 0) {
        commitMetadata(() => next);
        notify(`Woke ${wokenLabels.join(", ")} toward the center of your Desk`);
      }
    }, 15_000);
    return () => window.clearInterval(id);
  }, [commitMetadata, notify]);

  const openStackTab = useCallback((stackId: string) => {
    setOpenTabs((prev) => (prev.includes(stackId) ? prev : [...prev, stackId]));
    setActiveTab(stackId);
    setFocusedStackId(null);
    setStackCardsPopoverId(null);
    setSelectedCardId(null);
    setSelectedMulti(new Set());
    selectionAnchorRef.current = null;
    cursorCardIdRef.current = null;
    setContextMenu(null);
  }, []);

  const closeStackTab = useCallback((stackId: string) => {
    setOpenTabs((prev) => prev.filter((id) => id !== stackId));
    setActiveTab((cur) => (cur === stackId ? "desk" : cur));
  }, []);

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
      ] ?? DEFAULT_STACK_PALETTE[1];

    commitMetadata((prev) => {
      const res = groupLooseCardsIntoStack(prev, ids, { color });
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

      if (activeTab !== "desk") {
        if (direction === "front") {
          const singleId =
            selectedCardId ??
            (selectedMulti.size === 1 ? Array.from(selectedMulti)[0] : null);
          if (singleId) {
            const tabStack = metadata.stacks.find((s) => s.id === activeTab);
            if (tabStack && tabStack.members.some((m) => m.cardId === singleId)) {
              commitMetadata((prev) => setStackTopCard(prev, activeTab, singleId));
              const name = entriesRef.current.find((e) => e.id === singleId)?.fileName ?? "Card";
              notify(`Set "${name}" as top of "${tabStack.label}"`);
            }
          }
        }
        return;
      }

      if (focusedStackId && selectedCardId) {
        const hit = findCardStack(metadata, selectedCardId);
        if (hit && hit.stack.id === focusedStackId) {
          commitMetadata((prev) =>
            direction === "front"
              ? setStackTopCard(prev, focusedStackId, selectedCardId)
              : reorderStackMemberZ(prev, focusedStackId, selectedCardId, direction)
          );
          return;
        }
      }

      if (selectedCardId && metadata.cards[selectedCardId]) {
        commitMetadata((prev) =>
          reorderDeskObjectZ(prev, { kind: "card", id: selectedCardId }, direction)
        );
        return;
      }

      if (focusedStackId) {
        commitMetadata((prev) =>
          reorderDeskObjectZ(prev, { kind: "stack", id: focusedStackId }, direction)
        );
      }
    },
    [activeTab, commitMetadata, focusedStackId, metadata, notify, selectedCardId, selectedMulti]
  );

  const handleCopyOrCutSelected = useCallback(
    async (cut: boolean, explicitEntries?: FileEntry[]) => {
      const curEntries = entriesRef.current;
      const byId = new Map(curEntries.map((e) => [e.id, e]));
      let targets: FileEntry[] = [];
      if (explicitEntries && explicitEntries.length > 0) {
        targets = explicitEntries;
      } else if (selectedMulti.size > 0) {
        targets = Array.from(selectedMulti)
          .map((id) => byId.get(id))
          .filter((e): e is FileEntry => Boolean(e));
      } else if (selectedCardId) {
        const one = byId.get(selectedCardId);
        if (one) targets = [one];
      } else if (focusedStackId && metadata) {
        const st = metadata.stacks.find((s) => s.id === focusedStackId);
        if (st) {
          targets = st.members
            .map((m) => byId.get(m.cardId))
            .filter((e): e is FileEntry => Boolean(e));
        }
      }
      if (targets.length === 0) return;

      try {
        await backend.clipboardSetFiles(targets, cut);
        setCutCardIds(cut ? new Set(targets.map((t) => t.id)) : new Set());
        notify(
          cut
            ? `Cut ${targets.length === 1 ? `"${targets[0].fileName}"` : `${targets.length} items`} — paste in File Explorer or another folder`
            : `Copied ${targets.length === 1 ? `"${targets[0].fileName}"` : `${targets.length} items`} to Windows clipboard`
        );
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not access Windows clipboard");
      }
    },
    [backend, focusedStackId, metadata, notify, selectedCardId, selectedMulti]
  );

  const handlePasteFiles = useCallback(async () => {
    try {
      const res = await backend.clipboardPasteFiles();
      setCutCardIds(new Set());
      await refreshDeskSnapshot();
      notify(res.message);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Nothing to paste from Windows clipboard");
    }
  }, [backend, notify, refreshDeskSnapshot]);

  const handleOpenEntry = useCallback(
    async (entry: FileEntry) => {
      if (entry.kind === "note") {
        setEditingNoteCardId(entry.id);
        return;
      }
      notify(await backend.openEntry(entry));
    },
    [backend, notify]
  );

  const handleCycleStackCard = useCallback(
    (stackId: string, direction: "next" | "prev") => {
      let nextTopId: string | null = null;
      commitMetadata((prev) => {
        const next = cycleStackTopCard(prev, stackId, direction);
        const updatedStack = next.stacks.find((s) => s.id === stackId);
        nextTopId = updatedStack ? getStackTopCardId(updatedStack) : null;
        return next;
      });
      if (nextTopId) {
        setSelectedCardId(nextTopId);
        cursorCardIdRef.current = nextTopId;
      }
    },
    [commitMetadata]
  );

  const handleTrashSelectedCards = useCallback(async () => {
    const byId = new Map(entriesRef.current.map((item) => [item.id, item]));
    let targets: FileEntry[] = [];

    if (selectedMulti.size > 0) {
      targets = Array.from(selectedMulti)
        .map((id) => byId.get(id))
        .filter((item): item is FileEntry => Boolean(item));
    } else if (selectedCardId) {
      const single = byId.get(selectedCardId);
      if (single) targets = [single];
    }
    if (targets.length === 0) return;

    const trashedIds: string[] = [];
    for (const item of targets) {
      try {
        await backend.trashEntry(item);
        trashedIds.push(item.id);
      } catch {
        // Continue trashing remaining items
      }
    }
    if (trashedIds.length === 0) return;

    const trashedSet = new Set(trashedIds);
    setEntries((prev) => prev.filter((e) => !trashedSet.has(e.id)));
    commitMetadata((m) =>
      removeCardsFromDesk(m, trashedIds, viewportRef.current, dimsRef.current)
    );
    if (selectedCardId && trashedSet.has(selectedCardId)) setSelectedCardId(null);
    setSelectedMulti((prev) => {
      const next = new Set(prev);
      for (const id of trashedIds) next.delete(id);
      return next;
    });
    if (peekCardId && trashedSet.has(peekCardId)) setPeekCardId(null);
    notify(
      trashedIds.length === 1
        ? `Moved "${targets[0].fileName}" to Recycle Bin`
        : `Moved ${trashedIds.length} items to Recycle Bin`
    );
  }, [backend, commitMetadata, notify, peekCardId, selectedCardId, selectedMulti]);

  // Global keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isEditableElement(e.target)) return;

      const mod = e.ctrlKey || e.metaKey;
      const modalBlocking =
        aiOrganizeOpen || triageOpen || Boolean(peekCardId) || Boolean(snoozePickerStackId);

      // Cursor (arrow) key navigation in Stack Tabs, focused Stacks (riffle), and loose Desk cards
      if (
        !modalBlocking &&
        !renamingCardId &&
        !editingNoteCardId &&
        !editingStackId &&
        metadata
      ) {
        const arrowMap: Record<string, CursorDirection> = {
          ArrowUp: "up",
          ArrowDown: "down",
          ArrowLeft: "left",
          ArrowRight: "right",
        };
        const dir = arrowMap[e.key];

        if (
          activeTab === "desk" &&
          focusedStackId &&
          (e.key === "PageDown" ||
            e.key === "PageUp" ||
            (e.altKey && (dir === "down" || dir === "right" || dir === "up" || dir === "left")) ||
            (!mod && !e.shiftKey && !e.altKey && Boolean(dir)))
        ) {
          const isNext =
            e.key === "PageDown" || dir === "down" || dir === "right";
          e.preventDefault();
          setContextMenu(null);
          handleCycleStackCard(focusedStackId, isNext ? "next" : "prev");
          return;
        }

        if (dir && !mod && !e.altKey) {
          const curDims = dimsRef.current;
          const byId = new Map(entriesRef.current.map((item) => [item.id, item]));
          const sizeFor = (id: string) => {
            const ent = byId.get(id);
            if (!ent) return { w: curDims.width, h: curDims.height };
            if (ent.kind === "note") return { w: curDims.noteWidth, h: curDims.noteHeight };
            if (ent.kind === "shortcut")
              return { w: curDims.shortcutWidth, h: curDims.shortcutHeight };
            return { w: curDims.width, h: curDims.height };
          };

          if (activeTab !== "desk") {
            const tabStack = metadata.stacks.find((s) => s.id === activeTab);
            if (tabStack && tabStack.members.length > 0) {
              e.preventDefault();
              setContextMenu(null);
              const positioned = tabStack.members.map((m) => {
                const sz = sizeFor(m.cardId);
                return {
                  id: m.cardId,
                  cx: m.tabX + sz.w / 2,
                  cy: m.tabY + sz.h / 2,
                };
              });
              const currentId =
                (cursorCardIdRef.current &&
                tabStack.members.some((m) => m.cardId === cursorCardIdRef.current)
                  ? cursorCardIdRef.current
                  : null) ??
                (selectedCardId &&
                tabStack.members.some((m) => m.cardId === selectedCardId)
                  ? selectedCardId
                  : null) ??
                (selectedMulti.size === 1 ? Array.from(selectedMulti)[0] : null);

              const nextId = findSpatialNeighborCard(positioned, currentId, dir);
              if (nextId) {
                cursorCardIdRef.current = nextId;
                if (e.shiftKey) {
                  const anchor = selectionAnchorRef.current ?? currentId ?? nextId;
                  selectionAnchorRef.current = anchor;
                  const range = getTabReadingOrderRange(tabStack, anchor, nextId);
                  setSelectedMulti(new Set(range));
                  setSelectedCardId(range.length === 1 ? range[0] : null);
                } else {
                  selectionAnchorRef.current = nextId;
                  setSelectedCardId(nextId);
                  setSelectedMulti(new Set());
                }
              }
              return;
            }
          } else if (!focusedStackId) {
            const looseIds = Object.keys(metadata.cards);
            if (looseIds.length > 0) {
              e.preventDefault();
              setContextMenu(null);
              const vp = viewportRef.current;
              const positioned = looseIds.map((id) => {
                const layout = metadata.cards[id];
                const sz = sizeFor(id);
                const px = normToCardPx(layout.x, layout.y, vp, sz.w, sz.h);
                return { id, cx: px.x + sz.w / 2, cy: px.y + sz.h / 2 };
              });
              const currentId =
                (cursorCardIdRef.current && metadata.cards[cursorCardIdRef.current]
                  ? cursorCardIdRef.current
                  : null) ??
                (selectedCardId && metadata.cards[selectedCardId]
                  ? selectedCardId
                  : null) ??
                (selectedMulti.size === 1 ? Array.from(selectedMulti)[0] : null);

              const nextId = findSpatialNeighborCard(positioned, currentId, dir);
              if (nextId) {
                cursorCardIdRef.current = nextId;
                if (e.shiftKey) {
                  const anchor = selectionAnchorRef.current ?? currentId ?? nextId;
                  selectionAnchorRef.current = anchor;
                  const range = getReadingOrderRange(metadata, looseIds, anchor, nextId);
                  setSelectedMulti(new Set(range));
                  setSelectedCardId(range.length === 1 ? range[0] : null);
                } else {
                  selectionAnchorRef.current = nextId;
                  setSelectedCardId(nextId);
                  setSelectedMulti(new Set());
                }
              }
              return;
            }
          }
        }

        if ((e.key === "Home" || e.key === "End") && !mod && !e.altKey && activeTab !== "desk") {
          const tabStack = metadata.stacks.find((s) => s.id === activeTab);
          if (tabStack && tabStack.members.length > 0) {
            e.preventDefault();
            setContextMenu(null);
            const ordered = getTabReadingOrderIds(tabStack);
            const targetId = e.key === "Home" ? ordered[0] : ordered[ordered.length - 1];
            cursorCardIdRef.current = targetId;
            if (e.shiftKey) {
              const anchor = selectionAnchorRef.current ?? selectedCardId ?? targetId;
              selectionAnchorRef.current = anchor;
              const range = getTabReadingOrderRange(tabStack, anchor, targetId);
              setSelectedMulti(new Set(range));
              setSelectedCardId(range.length === 1 ? range[0] : null);
            } else {
              selectionAnchorRef.current = targetId;
              setSelectedCardId(targetId);
              setSelectedMulti(new Set());
            }
            return;
          }
        }

        if (e.key === "Enter" && !mod && !e.altKey && !e.shiftKey && !contextMenu) {
          if (activeTab === "desk" && focusedStackId) {
            e.preventDefault();
            openStackTab(focusedStackId);
            return;
          }
          const singleId =
            selectedCardId ?? (selectedMulti.size === 1 ? Array.from(selectedMulti)[0] : null);
          if (singleId) {
            const ent = entriesRef.current.find((item) => item.id === singleId);
            if (ent) {
              e.preventDefault();
              void handleOpenEntry(ent);
              return;
            }
          }
        }

        if (e.key === "Delete" && !mod && !e.altKey && !contextMenu) {
          if (selectedCardId || selectedMulti.size > 0) {
            e.preventDefault();
            void handleTrashSelectedCards();
            return;
          }
        }

        if (!mod && !e.altKey && !e.shiftKey && !contextMenu) {
          const lower = e.key.toLowerCase();
          if (lower === "d") {
            e.preventDefault();
            setSettingsOpen(false);
            setSnoozedOpen(false);
            setCabinetsOpen(false);
            setDrawerOpen((o) => !o);
            return;
          }
          if (lower === "s") {
            e.preventDefault();
            setSettingsOpen(false);
            setDrawerOpen(false);
            setCabinetsOpen(false);
            setSnoozedOpen((o) => !o);
            return;
          }
          if (lower === "c") {
            e.preventDefault();
            setSettingsOpen(false);
            setDrawerOpen(false);
            setSnoozedOpen(false);
            setCabinetsOpen((o) => !o);
            return;
          }
        }
      }

      if (e.code === "Space") {
        if (isMediaElement(e.target)) return;
        e.preventDefault();
        if (peekCardId) {
          setPeekCardId(null);
        } else if (selectedCardId) {
          setPeekCardId(selectedCardId);
        } else if (selectedMulti.size === 1) {
          setPeekCardId(Array.from(selectedMulti)[0]);
        } else {
          notify("Select a card, then press Space to Peek");
        }
        return;
      }

      if (e.key === "F2" && !mod) {
        e.preventDefault();
        const targetCardId =
          selectedCardId ?? (selectedMulti.size === 1 ? Array.from(selectedMulti)[0] : null);
        if (targetCardId) {
          const entry = entriesRef.current.find((item) => item.id === targetCardId);
          if (entry) {
            if (entry.kind === "note") {
              setEditingNoteCardId(entry.id);
            } else {
              setRenamingCardId(entry.id);
            }
          }
        } else if (focusedStackId) {
          setEditingStackId(focusedStackId);
        }
        return;
      }

      if (mod && e.key.toLowerCase() === "c") {
        if (selectedCardId || selectedMulti.size > 0 || focusedStackId) {
          e.preventDefault();
          void handleCopyOrCutSelected(false);
        }
        return;
      }

      if (mod && e.key.toLowerCase() === "x") {
        if (selectedCardId || selectedMulti.size > 0 || focusedStackId) {
          e.preventDefault();
          void handleCopyOrCutSelected(true);
        }
        return;
      }

      if (mod && e.key.toLowerCase() === "v") {
        e.preventDefault();
        void handlePasteFiles();
        return;
      }

      if (mod && e.key.toLowerCase() === "a" && metadata) {
        e.preventDefault();
        if (activeTab === "desk") {
          const allLooseIds = Object.keys(metadata.cards);
          setFocusedStackId(null);
          setSelectedCardId(null);
          setSelectedMulti(new Set(allLooseIds));
        } else {
          const tabStack = metadata.stacks.find((s) => s.id === activeTab);
          if (tabStack) {
            setSelectedCardId(null);
            setSelectedMulti(new Set(tabStack.members.map((m) => m.cardId)));
          }
        }
        return;
      }

      if (mod && e.key.toLowerCase() === "w" && activeTab !== "desk") {
        e.preventDefault();
        closeStackTab(activeTab);
        return;
      }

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

      if (!mod && e.key.toLowerCase() === "g" && selectedMulti.size >= 2 && activeTab === "desk") {
        e.preventDefault();
        handleGroupSelected();
        return;
      }

      if (e.key === "Escape") {
        if (aiOrganizeOpen) setAiOrganizeOpen(false);
        else if (triageOpen) setTriageOpen(false);
        else if (peekCardId) setPeekCardId(null);
        else if (snoozePickerStackId) setSnoozePickerStackId(null);
        else if (contextMenu) setContextMenu(null);
        else if (stackCardsPopoverId) setStackCardsPopoverId(null);
        else if (snoozedOpen || settingsOpen || drawerOpen || cabinetsOpen) {
          setSnoozedOpen(false);
          setSettingsOpen(false);
          setDrawerOpen(false);
          setCabinetsOpen(false);
        } else if (renamingCardId) setRenamingCardId(null);
        else if (editingNoteCardId) setEditingNoteCardId(null);
        else if (editingStackId) setEditingStackId(null);
        else if (focusedStackId) {
          setFocusedStackId(null);
          setSelectedCardId(null);
        } else if (selectedCardId || selectedMulti.size > 0) {
          setSelectedCardId(null);
          setSelectedMulti(new Set());
        } else if (cutCardIds.size > 0) {
          setCutCardIds(new Set());
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeTab,
    aiOrganizeOpen,
    cabinetsOpen,
    closeStackTab,
    contextMenu,
    cutCardIds.size,
    drawerOpen,
    editingNoteCardId,
    editingStackId,
    focusedStackId,
    handleCopyOrCutSelected,
    handleCycleStackCard,
    handleGroupSelected,
    handleOpenEntry,
    handlePasteFiles,
    handleTrashSelectedCards,
    handleRedo,
    handleReorderCurrentSelection,
    handleUndo,
    metadata,
    notify,
    openStackTab,
    peekCardId,
    renamingCardId,
    selectedCardId,
    selectedMulti,
    settingsOpen,
    snoozePickerStackId,
    snoozedOpen,
    stackCardsPopoverId,
    triageOpen,
  ]);

  // Always release any active Win32 IContextMenu COM session when the menu closes or unmounts
  useEffect(() => {
    if (contextMenu !== null) return;
    shellMenuReqSeqRef.current += 1;
    const activeSession = shellMenuSessionRef.current;
    if (activeSession !== null) {
      shellMenuSessionRef.current = null;
      void backend.closeShellMenu(activeSession);
    }
    setShellMenuState(null);
  }, [backend, contextMenu]);

  useEffect(() => {
    return () => {
      const activeSession = shellMenuSessionRef.current;
      if (activeSession !== null) {
        shellMenuSessionRef.current = null;
        void backend.closeShellMenu(activeSession);
      }
    };
  }, [backend]);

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
  const drawerIdSet = new Set<string>(getDrawerIds(metadata));
  const drawerEntries = getDrawerIds(metadata)
    .map((id) => entryMap.get(id))
    .filter((e): e is FileEntry => Boolean(e));
  const looseEntries = entries.filter(
    (e) => !stackedCardIds.has(e.id) && !drawerIdSet.has(e.id)
  );
  const unstackedEntries = [...looseEntries, ...drawerEntries];
  const desktopFolders = entries.filter((e) => e.kind === "folder");
  const cloudOnlyCount = entries.filter((e) => e.isCloudOnly).length;

  const activeStackTab =
    activeTab !== "desk"
      ? visibleStacks.find((s) => s.id === activeTab) ?? null
      : null;

  const peekEntry = peekCardId ? entryMap.get(peekCardId) ?? null : null;
  const snoozePickerStack = snoozePickerStackId
    ? metadata.stacks.find((s) => s.id === snoozePickerStackId) ?? null
    : null;

  function cardDimensionsFor(entry: FileEntry): { width: number; height: number } {
    if (entry.kind === "note") return { width: dims.noteWidth, height: dims.noteHeight };
    if (entry.kind === "shortcut")
      return { width: dims.shortcutWidth, height: dims.shortcutHeight };
    return { width: dims.width, height: dims.height };
  }

  // ---------- Note & File Operations ----------

  async function handleSaveNote(entryId: string, nextContent: string) {
    setEditingNoteCardId(null);
    const target = entryMap.get(entryId);
    if (!target) return;
    await backend.updateNote(target, nextContent);
    setEntries((prev) =>
      prev.map((e) =>
        e.id === entryId
          ? {
              ...e,
              previewText: nextContent,
              fullText: nextContent,
              sizeBytes: nextContent.length,
              modifiedAtMs: Date.now(),
            }
          : e
      )
    );
    notify("Saved Note");
  }

  async function handleTrashCard(entry: FileEntry) {
    await backend.trashEntry(entry);
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    commitMetadata((m) => removeCardFromDesk(m, entry.id, viewportRef.current, dimsRef.current));
    if (selectedCardId === entry.id) setSelectedCardId(null);
    if (peekCardId === entry.id) setPeekCardId(null);
    notify(`Moved "${entry.fileName}" to Recycle Bin`);
  }

  async function handleSaveSettings(nextSettings: AppSettings) {
    try {
      await backend.saveSettings(nextSettings);
      setSettings(nextSettings);
      if (nextSettings.cardDensity !== settings.cardDensity) {
        notify(`Card size: ${nextSettings.cardDensity}`);
      } else if (
        (nextSettings.contextMenuMode ?? "unified") !==
        (settings.contextMenuMode ?? "unified")
      ) {
        notify(
          (nextSettings.contextMenuMode ?? "unified") === "unified"
            ? "Right-click menu: Unified Windows"
            : "Right-click menu: Desk Only"
        );
      } else {
        notify(
          nextSettings.globalHotkey
            ? `Global hotkey set to ${nextSettings.globalHotkey}`
            : "Global hotkey disabled"
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save settings");
    }
  }

  function handleRepackLooseCards() {
    if (looseEntries.length === 0) return;
    let arranged = 0;
    let overflow = 0;
    commitMetadata((prev) => {
      const res = arrangeLooseCardsCleanly(
        prev,
        viewportRef.current,
        dimsRef.current
      );
      arranged = res.arrangedCount;
      overflow = res.overflowToDrawer;
      return res.metadata;
    });
    notify(
      overflow > 0
        ? `Arranged ${arranged} cards cleanly and tucked ${overflow} overflow into Drawer`
        : `Arranged ${arranged} loose cards cleanly with zero overlap`
    );
  }

  function handleSweepStale30d() {
    let swept = 0;
    commitMetadata((prev) => {
      const res = sweepStaleLooseToDrawer(prev, entries, 30);
      swept = res.sweptCount;
      return res.metadata;
    });
    notify(
      swept > 0
        ? `Swept ${swept} items older than 30 days into Drawer`
        : "No loose items on Desk are older than 30 days"
    );
  }

  function handleSweepAllLoose() {
    const ids = looseEntries.map((e) => e.id);
    if (ids.length === 0) return;
    commitMetadata((prev) => sweepLooseToDrawer(prev, ids).metadata);
    setSelectedCardId(null);
    setSelectedMulti(new Set());
    notify(`Swept ${ids.length} loose items into Drawer`);
  }

  function handlePlaceFromDrawer(cardId: string) {
    let placed = false;
    commitMetadata((prev) => {
      const res = placeDrawerCardOnDesk(
        prev,
        cardId,
        viewportRef.current,
        dimsRef.current
      );
      placed = res.placed;
      return res.metadata;
    });
    if (placed) {
      setSelectedCardId(cardId);
      notify("Placed onto an open spot on your Desk");
    } else {
      notify("Desk is full — group or sweep a few cards first to make room");
    }
  }

  async function handleMoveFileToFolder(entry: FileEntry, folderName: string) {
    if (!deskInfo) return;
    try {
      const msg = await backend.moveFileToFolder(deskInfo.deskId, entry, folderName);
      setEntries((prev) => prev.filter((e) => e.id !== entry.id));
      commitMetadata((prev) =>
        removeCardFromDesk(prev, entry.id, viewportRef.current, dimsRef.current)
      );
      notify(msg);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not move file into folder");
    }
  }

  async function handleCommitRename(entry: FileEntry, nextNameRaw: string) {
    setRenamingCardId(null);
    const trimmed = nextNameRaw.trim();
    if (!trimmed || trimmed === entry.fileName) return;
    try {
      const res = await backend.renameEntry(entry, trimmed);
      const dot = res.fileName.lastIndexOf(".");
      const nextExt =
        entry.kind === "folder"
          ? "DIR"
          : dot > 0
            ? res.fileName.slice(dot + 1).toUpperCase()
            : entry.extension;

      setEntries((prev) =>
        prev.map((item) =>
          item.id === entry.id
            ? {
                ...item,
                id: res.newId,
                fileName: res.fileName,
                relativePath: res.fileName,
                extension: nextExt,
              }
            : item
        )
      );
      commitMetadata((m) => renameCardIdInMetadata(m, entry.id, res.newId));
      if (selectedCardId === entry.id) setSelectedCardId(res.newId);
      if (selectedMulti.has(entry.id)) {
        setSelectedMulti((prev) => {
          const next = new Set(prev);
          next.delete(entry.id);
          next.add(res.newId);
          return next;
        });
      }
      notify(`Renamed to "${res.fileName}"`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not rename item");
    }
  }

  async function handleRevealInExplorer(entry: FileEntry) {
    try {
      notify(await backend.revealInExplorer(entry));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not open File Explorer");
    }
  }

  async function handleTransferEntries(
    targetEntries: FileEntry[],
    destPath: string,
    mode: "move" | "copy",
    asSubfolder?: string | null,
    sourceStackId?: string | null
  ) {
    if (targetEntries.length === 0) return;
    try {
      const res = await backend.transferToDestination(
        targetEntries,
        destPath,
        mode,
        asSubfolder ?? null
      );
      if (mode === "move") {
        const movedIds = targetEntries.map((e) => e.id);
        const movedSet = new Set(movedIds);
        setEntries((prev) => prev.filter((e) => !movedSet.has(e.id)));
        commitMetadata((prev) =>
          removeCardsFromDesk(prev, movedIds, viewportRef.current, dimsRef.current)
        );
        if (sourceStackId) {
          closeStackTab(sourceStackId);
          if (focusedStackId === sourceStackId) setFocusedStackId(null);
        }
        if (selectedCardId && movedSet.has(selectedCardId)) setSelectedCardId(null);
        setSelectedMulti((prev) => {
          const next = new Set(prev);
          for (const id of movedIds) next.delete(id);
          return next;
        });
        setCutCardIds(new Set());
        notify(res.message, res.transferred);
      } else {
        notify(res.message);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "File transfer failed");
    }
  }

  async function handleUndoFileTransfer(records: TransferRecord[]) {
    setToast(null);
    try {
      const restored = await backend.undoFileTransfer(records);
      await refreshDeskSnapshot();
      notify(
        restored === 1
          ? "Restored 1 item back to Desktop"
          : `Restored ${restored} items back to Desktop`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not undo file move");
    }
  }

  async function handlePickFolderAndTransfer(
    targetEntries: FileEntry[],
    mode: "move" | "copy",
    asSubfolder?: string | null,
    sourceStackId?: string | null
  ) {
    const title =
      mode === "copy"
        ? "Choose folder to copy into"
        : asSubfolder
          ? `Choose destination for "${asSubfolder}" folder`
          : "Choose folder to move into";
    const destPath = await backend.pickFolder(title);
    if (!destPath) return;
    await handleTransferEntries(targetEntries, destPath, mode, asSubfolder, sourceStackId);
  }

  async function savePinnedCabinets(nextCabinets: PinnedCabinet[], message?: string) {
    const nextSettings: AppSettings = {
      ...settingsRef.current,
      pinnedCabinets: nextCabinets,
    };
    try {
      await backend.saveSettings(nextSettings);
      setSettings(nextSettings);
      if (message) notify(message);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save Filing Cabinets");
    }
  }

  async function handlePickAndAddCabinet() {
    const folderPath = await backend.pickFolder("Pin a folder as a Filing Cabinet");
    if (!folderPath) return;
    const derivedLabel =
      folderPath.split(/[\\/]/).filter(Boolean).pop() || "Folder";
    const existing = settingsRef.current.pinnedCabinets;
    const color =
      activeTheme.stackPalette[existing.length % activeTheme.stackPalette.length] ??
      DEFAULT_STACK_PALETTE[0];
    const nextCab: PinnedCabinet = {
      id: `cab-${Date.now().toString(36)}`,
      label: derivedLabel,
      path: folderPath,
      color,
    };
    await savePinnedCabinets([...existing, nextCab], `Pinned "${derivedLabel}" to Filing Cabinets`);
  }

  function handleAddManualCabinet(folderPath: string, label: string) {
    const existing = settingsRef.current.pinnedCabinets;
    const color =
      activeTheme.stackPalette[existing.length % activeTheme.stackPalette.length] ??
      DEFAULT_STACK_PALETTE[0];
    const nextCab: PinnedCabinet = {
      id: `cab-${Date.now().toString(36)}`,
      label,
      path: folderPath,
      color,
    };
    void savePinnedCabinets([...existing, nextCab], `Pinned "${label}" to Filing Cabinets`);
  }

  function handleRenameCabinet(cabinetId: string, label: string) {
    const next = settingsRef.current.pinnedCabinets.map((c) =>
      c.id === cabinetId ? { ...c, label } : c
    );
    void savePinnedCabinets(next, `Renamed cabinet to "${label}"`);
  }

  function handleCycleCabinetColor(cabinetId: string) {
    const palette = activeTheme.stackPalette;
    const next = settingsRef.current.pinnedCabinets.map((c) => {
      if (c.id !== cabinetId) return c;
      const idx = palette.indexOf(c.color);
      const nextColor = palette[(idx + 1) % palette.length] ?? DEFAULT_STACK_PALETTE[0];
      return { ...c, color: nextColor };
    });
    void savePinnedCabinets(next);
  }

  function handleRemoveCabinet(cabinetId: string) {
    const cab = settingsRef.current.pinnedCabinets.find((c) => c.id === cabinetId);
    const next = settingsRef.current.pinnedCabinets.filter((c) => c.id !== cabinetId);
    void savePinnedCabinets(next, cab ? `Unpinned "${cab.label}"` : "Unpinned cabinet");
  }

  async function handleOpenCabinet(cabinet: PinnedCabinet) {
    try {
      notify(await backend.openFolderPath(cabinet.path));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not open folder");
    }
  }

  async function handleTrashCards(targets: FileEntry[]) {
    if (targets.length === 0) return;
    if (targets.length === 1) {
      await handleTrashCard(targets[0]);
      return;
    }
    const trashedIds: string[] = [];
    for (const item of targets) {
      try {
        await backend.trashEntry(item);
        trashedIds.push(item.id);
      } catch {
        // Continue trashing remaining items
      }
    }
    if (trashedIds.length === 0) return;
    const trashedSet = new Set(trashedIds);
    setEntries((prev) => prev.filter((e) => !trashedSet.has(e.id)));
    commitMetadata((m) =>
      removeCardsFromDesk(m, trashedIds, viewportRef.current, dimsRef.current)
    );
    if (selectedCardId && trashedSet.has(selectedCardId)) setSelectedCardId(null);
    setSelectedMulti((prev) => {
      const next = new Set(prev);
      for (const id of trashedIds) next.delete(id);
      return next;
    });
    if (peekCardId && trashedSet.has(peekCardId)) setPeekCardId(null);
    notify(`Moved ${trashedIds.length} items to Recycle Bin`);
  }

  function hitTestCabinet(
    clientX: number,
    clientY: number,
    dragRect?: { left: number; top: number; right: number; bottom: number } | null
  ): string | null {
    const canvasEl = canvasRef.current;
    if (!canvasEl || settingsRef.current.pinnedCabinets.length === 0) return null;
    const tiles = canvasEl.querySelectorAll<HTMLElement>("[data-cabinet-id]");

    // 1. Direct pointer hit always wins cleanly
    for (const el of tiles) {
      const r = el.getBoundingClientRect();
      if (
        clientX >= r.left - 4 &&
        clientX <= r.right + 4 &&
        clientY >= r.top - 14 &&
        clientY <= r.bottom + 8
      ) {
        return el.dataset.cabinetId ?? null;
      }
    }

    // 2. Edge-contact hit: the instant the lowest/outer edge of a dragged Stack or Card
    // touches a Filing Cabinet (including its top label tab), light it up immediately!
    if (dragRect) {
      let bestId: string | null = null;
      let bestOverlapX = 0;
      let bestCenterDist = Number.POSITIVE_INFINITY;
      const dragCenterX = (dragRect.left + dragRect.right) / 2;

      for (const el of tiles) {
        const r = el.getBoundingClientRect();
        const cabTop = r.top - 10;
        const cabBottom = r.bottom + 8;
        const overlapX =
          Math.min(dragRect.right, r.right + 2) - Math.max(dragRect.left, r.left - 2);
        const overlapY =
          Math.min(dragRect.bottom, cabBottom) - Math.max(dragRect.top, cabTop);
        if (overlapX > 0 && overlapY > 0) {
          const cabCenterX = (r.left + r.right) / 2;
          const dist = Math.abs(dragCenterX - cabCenterX);
          if (
            overlapX > bestOverlapX ||
            (overlapX === bestOverlapX && dist < bestCenterDist)
          ) {
            bestOverlapX = overlapX;
            bestCenterDist = dist;
            bestId = el.dataset.cabinetId ?? null;
          }
        }
      }
      if (bestId) return bestId;
    }

    return null;
  }

  function handleApplyAiPlan(plan: AiStackPlan) {
    let stacksCreated = 0;
    let filesGrouped = 0;
    commitMetadata((prev) => {
      const res = applyAiStackPlan(
        prev,
        entries,
        plan,
        activeTheme.stackPalette,
        viewportRef.current,
        dimsRef.current
      );
      stacksCreated = res.stacksCreated;
      filesGrouped = res.filesGrouped;
      return res.metadata;
    });
    setDrawerOpen(false);
    setActiveTab("desk");
    notify(
      `Organized ${filesGrouped} files across ${stacksCreated} new stack(s) — Ctrl+Z to undo`
    );
  }

  function handleConfirmSnooze(stackId: string, untilMs: number, summary: string) {
    const stack = metadata!.stacks.find((s) => s.id === stackId);
    setSnoozePickerStackId(null);
    closeStackTab(stackId);
    if (focusedStackId === stackId) setFocusedStackId(null);
    commitMetadata((m) => snoozeStack(m, stackId, untilMs));
    if (stack) notify(`Snoozed "${stack.label}" (${summary})`);
  }

  function handleWakeStack(stackId: string) {
    const stack = metadata!.stacks.find((s) => s.id === stackId);
    const jitterX = (Math.random() - 0.5) * 0.04;
    const jitterY = (Math.random() - 0.5) * 0.04;
    commitMetadata((m) => wakeStack(m, stackId, 0.48 + jitterX, 0.46 + jitterY));
    setSnoozedOpen(false);
    setActiveTab("desk");
    setFocusedStackId(stackId);
    if (stack) notify(`"${stack.label}" woke up toward the center of your Desk`);
  }

  // ---------- Pointer Drag & Ctrl/Shift Multi-Select Handlers ----------

  function handleLooseCardPointerDown(
    e: ReactPointerEvent<HTMLDivElement>,
    entry: FileEntry
  ) {
    if (e.button !== 0 || !historyRef.current) return;
    e.stopPropagation();
    setContextMenu(null);
    setSnoozedOpen(false);
    setSettingsOpen(false);
    setCabinetsOpen(false);
    setEditingStackId(null);
    setEditingNoteCardId(null);
    setRenamingCardId(null);
    setFocusedStackId(null);

    const startMeta = historyRef.current.present;
    const looseIds = looseEntries.map((le) => le.id);

    // Ctrl+Click toggles membership in multi-selection without starting drag
    if (e.ctrlKey || e.metaKey) {
      const nextSet = new Set(selectedMulti);
      if (selectedCardId && startMeta.cards[selectedCardId]) {
        nextSet.add(selectedCardId);
      }
      if (nextSet.has(entry.id)) {
        nextSet.delete(entry.id);
      } else {
        nextSet.add(entry.id);
      }
      selectionAnchorRef.current = entry.id;
      setSelectedMulti(nextSet);
      setSelectedCardId(nextSet.size === 1 ? Array.from(nextSet)[0] : null);
      return;
    }

    // Shift+Click selects a visual reading-order range from anchor to clicked card
    if (e.shiftKey) {
      const anchor = selectionAnchorRef.current ?? selectedCardId ?? entry.id;
      const range = getReadingOrderRange(startMeta, looseIds, anchor, entry.id);
      setSelectedMulti(new Set(range));
      setSelectedCardId(range.length === 1 ? range[0] : null);
      return;
    }

    // Determine whether we are dragging a multi-selection or a single card
    const isDraggingGroup = selectedMulti.size >= 2 && selectedMulti.has(entry.id);
    const activeIds = isDraggingGroup ? Array.from(selectedMulti) : [entry.id];

    if (!isDraggingGroup) {
      selectionAnchorRef.current = entry.id;
      setSelectedCardId(entry.id);
      setSelectedMulti(new Set());
    }

    const vp = viewportRef.current;
    const curDims = dimsRef.current;

    // Snapshot initial pixel positions for every card being moved
    const initialPx: Record<string, { x: number; y: number; w: number; h: number }> = {};
    for (const id of activeIds) {
      const itemEntry = entryMap.get(id);
      const layout = startMeta.cards[id];
      if (!itemEntry || !layout) continue;
      const cd = cardDimensionsFor(itemEntry);
      const px = normToCardPx(layout.x, layout.y, vp, cd.width, cd.height);
      initialPx[id] = { x: px.x, y: px.y, w: cd.width, h: cd.height };
    }
    const leadInit = initialPx[entry.id];
    if (!leadInit) return;

    const lifted =
      activeIds.length > 1
        ? bringLooseCardsToFront(startMeta, activeIds)
        : bringLooseCardToFront(startMeta, entry.id);
    if (lifted !== startMeta) previewMetadata(() => lifted);

    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let hoverTimer: number | null = null;
    let currentHoverCardId: string | null = null;
    let readyMergeId: string | null = null;
    let activeDropStackId: string | null = null;
    let hoveredCabinetId: string | null = null;
    let lastLeadPx = { x: leadInit.x, y: leadInit.y };

    function clearHoverState() {
      if (hoverTimer !== null) {
        window.clearTimeout(hoverTimer);
        hoverTimer = null;
      }
      currentHoverCardId = null;
      readyMergeId = null;
      activeDropStackId = null;
      hoveredCabinetId = null;
      setMergeReadyCardId(null);
      setDropTargetStackId(null);
      setActiveCabinetId(null);
    }

    function onMove(ev: PointerEvent) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true;
        setDraggingCardIds(new Set(activeIds));
      }
      if (!moved) return;

      setDragModifiers({ ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey });

      const curVp = viewportRef.current;
      const batchNorm: Record<string, { x: number; y: number }> = {};
      let minPxX = Number.POSITIVE_INFINITY;
      let minPxY = Number.POSITIVE_INFINITY;
      let maxPxX = Number.NEGATIVE_INFINITY;
      let maxPxY = Number.NEGATIVE_INFINITY;
      for (const id of activeIds) {
        const init = initialPx[id];
        if (!init) continue;
        const nextPxX = clamp(init.x + dx, 8, Math.max(8, curVp.width - init.w - 8));
        const nextPxY = clamp(init.y + dy, 8, Math.max(8, curVp.height - init.h - 8));
        if (id === entry.id) {
          lastLeadPx = { x: nextPxX, y: nextPxY };
        }
        minPxX = Math.min(minPxX, nextPxX);
        minPxY = Math.min(minPxY, nextPxY);
        maxPxX = Math.max(maxPxX, nextPxX + init.w);
        maxPxY = Math.max(maxPxY, nextPxY + init.h);
        batchNorm[id] = cardPxToNorm(nextPxX, nextPxY, curVp, init.w, init.h);
      }

      if (activeIds.length === 1) {
        const p = batchNorm[entry.id];
        previewMetadata((prev) => moveLooseCard(prev, entry.id, p.x, p.y));
      } else {
        previewMetadata((prev) => moveLooseCardsBatch(prev, batchNorm));
      }

      const canvasEl = canvasRef.current;
      if (!canvasEl) return;
      const cRect = canvasEl.getBoundingClientRect();
      const groupDragRect =
        minPxX < maxPxX
          ? {
              left: cRect.left + minPxX,
              top: cRect.top + minPxY,
              right: cRect.left + maxPxX,
              bottom: cRect.top + maxPxY,
            }
          : null;

      // 0. Check auto-reveal Filing Cabinets FIRST (pointer OR card edge contact)
      const hitCabId = hitTestCabinet(ev.clientX, ev.clientY, groupDragRect);
      if (hitCabId) {
        if (hoveredCabinetId !== hitCabId) {
          clearHoverState();
          hoveredCabinetId = hitCabId;
          setActiveCabinetId(hitCabId);
        }
        return;
      }
      if (hoveredCabinetId) {
        hoveredCabinetId = null;
        setActiveCabinetId(null);
      }

      const dragLeft = cRect.left + lastLeadPx.x;
      const dragTop = cRect.top + lastLeadPx.y;
      const dragRight = dragLeft + leadInit.w;
      const dragBottom = dragTop + leadInit.h;
      const dragArea = Math.max(1, leadInit.w * leadInit.h);

      function overlapRatio(r: DOMRect): number {
        const ox = Math.max(0, Math.min(dragRight, r.right) - Math.max(dragLeft, r.left));
        const oy = Math.max(0, Math.min(dragBottom, r.bottom) - Math.max(dragTop, r.top));
        const denom = Math.max(1, Math.min(dragArea, r.width * r.height));
        return (ox * oy) / denom;
      }

      // 1. Check existing Stacks (immediate drop target when >= 20% overlap!)
      let hitStackId: string | null = null;
      let bestStackOverlap = 0.2;
      const stackEls = canvasEl.querySelectorAll<HTMLElement>("[data-stack-id]");
      for (const sEl of stackEls) {
        const r = sEl.getBoundingClientRect();
        const ratio = overlapRatio(r);
        if (ratio >= bestStackOverlap) {
          bestStackOverlap = ratio;
          hitStackId = sEl.dataset.stackId ?? null;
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

      // 2. For single-card drag, check other loose cards with generous >= 20% overlap & 220ms hover-hold
      if (activeIds.length === 1) {
        let hitCardId: string | null = null;
        let bestCardScore = 0;
        const cardEls = canvasEl.querySelectorAll<HTMLElement>(
          ".desk-canvas > [data-card-id]"
        );
        const curCards = historyRef.current?.present.cards ?? {};
        for (const otherEl of cardEls) {
          const otherId = otherEl.dataset.cardId;
          if (!otherId || otherId === entry.id) continue;
          const r = otherEl.getBoundingClientRect();
          const ratio = overlapRatio(r);
          if (ratio >= 0.2) {
            const zBoost = (curCards[otherId]?.zIndex ?? 0) * 0.0001;
            const score = ratio + zBoost;
            if (score > bestCardScore) {
              bestCardScore = score;
              hitCardId = otherId;
            }
          }
        }

        if (hitCardId) {
          if (currentHoverCardId !== hitCardId) {
            clearHoverState();
            currentHoverCardId = hitCardId;
            hoverTimer = window.setTimeout(() => {
              readyMergeId = hitCardId;
              setMergeReadyCardId(hitCardId);
            }, 220);
          }
          return;
        }
      }

      if (currentHoverCardId || activeDropStackId) clearHoverState();
    }

    function onUp(ev: PointerEvent) {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDraggingCardIds(new Set());

      const finalCabinetId = hoveredCabinetId;
      const finalDropStackId = activeDropStackId;
      const finalMergeId = readyMergeId;
      clearHoverState();

      if (!moved) {
        if (lifted !== startMeta) persist(lifted);
        if (entry.kind === "note" && !(entry.previewText && entry.previewText.trim())) {
          setEditingNoteCardId(entry.id);
        }
        return;
      }

      // Case 0: Dropped single OR multi-selected cards into a Pinned Filing Cabinet
      if (finalCabinetId) {
        const cabinet = settingsRef.current.pinnedCabinets.find((c) => c.id === finalCabinetId);
        // Snap Desk metadata back to start position before executing move/copy
        previewMetadata(() => startMeta);
        if (cabinet) {
          const targetEntries = activeIds
            .map((id) => entryMap.get(id))
            .filter((item): item is FileEntry => Boolean(item));
          const mode: "move" | "copy" = ev.ctrlKey || ev.metaKey ? "copy" : "move";
          void handleTransferEntries(targetEntries, cabinet.path, mode, null);
        }
        return;
      }

      const currentMeta = historyRef.current?.present;
      if (!currentMeta) return;

      // Case A: Dropped single OR multi-selected cards onto an existing Stack
      if (finalDropStackId) {
        const targetStack = startMeta.stacks.find((s) => s.id === finalDropStackId);
        if (targetStack) {
          const stPx = normToStackPx(targetStack, viewportRef.current, curDims);
          const relDx = lastLeadPx.x - stPx.x;
          const relDy = lastLeadPx.y - stPx.y;
          const next = addLooseCardsToStack(
            startMeta,
            activeIds,
            finalDropStackId,
            relDx,
            relDy
          );
          setHistory((prev) =>
            prev ? pushMetadata({ ...prev, present: startMeta }, next) : prev
          );
          persist(next);
          setSelectedMulti(new Set());
          setFocusedStackId(finalDropStackId);
          setSelectedCardId(entry.id);
          notify(
            activeIds.length === 1
              ? `Added "${entry.fileName}" to "${targetStack.label}"`
              : `Added ${activeIds.length} cards to "${targetStack.label}"`
          );
          return;
        }
      }

      // Case B: Hover-hold merge onto another loose Card
      if (finalMergeId && activeIds.length === 1) {
        const targetLayout = startMeta.cards[finalMergeId];
        const targetEntry = entryMap.get(finalMergeId);
        if (targetLayout && targetEntry) {
          const targetDims = cardDimensionsFor(targetEntry);
          const targetPx = normToCardPx(
            targetLayout.x,
            targetLayout.y,
            viewportRef.current,
            targetDims.width,
            targetDims.height
          );
          const color =
            activeTheme.stackPalette[
              startMeta.stacks.length % activeTheme.stackPalette.length
            ] ?? DEFAULT_STACK_PALETTE[0];
          const { metadata: grouped, stackId } = groupLooseCardsIntoStack(
            startMeta,
            [finalMergeId, entry.id],
            {
              color,
              anchorNx: targetLayout.x,
              anchorNy: targetLayout.y,
              dropPixelOffsets: {
                [entry.id]: {
                  dx: lastLeadPx.x - targetPx.x,
                  dy: lastLeadPx.y - targetPx.y,
                },
              },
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

      // Case C: Normal move (single or group) — commit single undo checkpoint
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
    setStackCardsPopoverId(null);
    setSnoozedOpen(false);
    setSettingsOpen(false);
    setCabinetsOpen(false);
    setRenamingCardId(null);
    setSelectedMulti(new Set());

    const startMeta = historyRef.current.present;
    const curVp = viewportRef.current;
    const curDims = dimsRef.current;
    const origPx = normToStackPx(stack, curVp, curDims);
    const fp = getStackFootprint(stack, curDims);
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let mergeTargetStackId: string | null = null;
    let hoveredCabinetId: string | null = null;

    const lifted = bringStackToFront(startMeta, stack.id);
    if (lifted !== startMeta) previewMetadata(() => lifted);

    function onMove(ev: PointerEvent) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true;
        setDraggingStackId(stack.id);
      }
      if (!moved) return;

      setDragModifiers({ ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey });

      const vp = viewportRef.current;
      const nextPxX = clamp(origPx.x + dx, 12, Math.max(12, vp.width - fp.width - 12));
      const nextPxY = clamp(origPx.y + dy, 40, Math.max(40, vp.height - fp.height - 12));
      const nextNorm = stackPxToNorm(nextPxX, nextPxY, stack, vp, curDims);
      previewMetadata((prev) => moveStack(prev, stack.id, nextNorm.x, nextNorm.y));

      const canvasEl = canvasRef.current;
      if (!canvasEl) return;
      const cRect = canvasEl.getBoundingClientRect();
      const sLeft = cRect.left + nextPxX;
      const sTop = cRect.top + nextPxY;
      const sRight = sLeft + fp.width;
      const sBottom = sTop + fp.height;

      // Check auto-reveal Filing Cabinets FIRST — activates as soon as the lowest part of the Stack touches a Cabinet!
      const hitCabId = hitTestCabinet(ev.clientX, ev.clientY, {
        left: sLeft,
        top: sTop,
        right: sRight,
        bottom: sBottom,
      });
      if (hitCabId) {
        if (mergeTargetStackId) {
          mergeTargetStackId = null;
          setDropTargetStackId(null);
        }
        if (hoveredCabinetId !== hitCabId) {
          hoveredCabinetId = hitCabId;
          setActiveCabinetId(hitCabId);
        }
        return;
      }
      if (hoveredCabinetId) {
        hoveredCabinetId = null;
        setActiveCabinetId(null);
      }

      // Allow dragging one Stack onto another Stack to merge them cleanly
      const sArea = Math.max(1, fp.width * fp.height);

      let foundTarget: string | null = null;
      let bestRatio = 0.25;
      const stackEls = canvasEl.querySelectorAll<HTMLElement>("[data-stack-id]");
      for (const otherEl of stackEls) {
        const otherId = otherEl.dataset.stackId;
        if (!otherId || otherId === stack.id) continue;
        const r = otherEl.getBoundingClientRect();
        const ox = Math.max(0, Math.min(sRight, r.right) - Math.max(sLeft, r.left));
        const oy = Math.max(0, Math.min(sBottom, r.bottom) - Math.max(sTop, r.top));
        const ratio = (ox * oy) / Math.max(1, Math.min(sArea, r.width * r.height));
        if (ratio >= bestRatio) {
          bestRatio = ratio;
          foundTarget = otherId;
        }
      }
      if (mergeTargetStackId !== foundTarget) {
        mergeTargetStackId = foundTarget;
        setDropTargetStackId(foundTarget);
      }
    }

    function onUp(ev: PointerEvent) {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDraggingStackId(null);
      const finalCabinetId = hoveredCabinetId;
      const finalMergeTarget = mergeTargetStackId;
      hoveredCabinetId = null;
      mergeTargetStackId = null;
      setActiveCabinetId(null);
      setDropTargetStackId(null);

      if (!moved) {
        setFocusedStackId(stack.id);
        const topMember = [...stack.members].sort((a, b) => b.zIndex - a.zIndex)[0];
        setSelectedCardId(topMember?.cardId ?? null);
        if (lifted !== startMeta) persist(lifted);
        return;
      }

      // Dropped entire Stack onto a Pinned Filing Cabinet
      if (finalCabinetId) {
        const cabinet = settingsRef.current.pinnedCabinets.find((c) => c.id === finalCabinetId);
        previewMetadata(() => startMeta);
        if (cabinet) {
          const stackEntries = stack.members
            .map((m) => entryMap.get(m.cardId))
            .filter((item): item is FileEntry => Boolean(item));
          const mode: "move" | "copy" = ev.ctrlKey || ev.metaKey ? "copy" : "move";
          const asSubfolder = ev.shiftKey ? stack.label : null;
          void handleTransferEntries(stackEntries, cabinet.path, mode, asSubfolder, stack.id);
        }
        return;
      }

      if (finalMergeTarget) {
        const targetStack = startMeta.stacks.find((s) => s.id === finalMergeTarget);
        if (targetStack) {
          const merged = mergeStacks(startMeta, stack.id, finalMergeTarget);
          closeStackTab(stack.id);
          setHistory((prev) =>
            prev ? pushMetadata({ ...prev, present: startMeta }, merged) : prev
          );
          persist(merged);
          setFocusedStackId(finalMergeTarget);
          notify(`Merged "${stack.label}" into "${targetStack.label}"`);
          return;
        }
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
    if (focusedStackId !== stack.id) return;

    e.stopPropagation();
    setContextMenu(null);
    setStackCardsPopoverId(null);
    setSnoozedOpen(false);
    setSettingsOpen(false);
    setCabinetsOpen(false);
    setRenamingCardId(null);
    setSelectedCardId(member.cardId);
    cursorCardIdRef.current = member.cardId;

    const startMeta = historyRef.current.present;
    const wasStacked = getStackViewMode(stack) === "stacked";
    const startPose = getStackMemberRenderLayout(stack).get(member.cardId);
    const origDx = startPose?.dx ?? member.dx;
    const origDy = startPose?.dy ?? member.dy;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let lastDx = origDx;
    let lastDy = origDy;
    let hoveredCabinetId: string | null = null;

    function onMove(ev: PointerEvent) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > 3) {
        moved = true;
        setNudgingCardId(member.cardId);
      }
      if (!moved) return;

      setDragModifiers({ ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey });

      lastDx = origDx + dx;
      lastDy = origDy + dy;

      const canvasEl = canvasRef.current;
      const curDims = dimsRef.current;
      const stPx = normToStackPx(stack, viewportRef.current, curDims);
      const memberRect = canvasEl
        ? (() => {
            const cRect = canvasEl.getBoundingClientRect();
            const left = cRect.left + stPx.x + lastDx;
            const top = cRect.top + stPx.y + lastDy;
            return {
              left,
              top,
              right: left + curDims.width,
              bottom: top + curDims.height,
            };
          })()
        : null;

      const hitCabId = hitTestCabinet(ev.clientX, ev.clientY, memberRect);
      if (hitCabId !== hoveredCabinetId) {
        hoveredCabinetId = hitCabId;
        setActiveCabinetId(hitCabId);
      }

      const willDetach = !hitCabId && Math.hypot(lastDx, lastDy) > PULL_OUT_THRESHOLD;
      setDetachReadyCardId(willDetach ? member.cardId : null);

      previewMetadata((prev) =>
        nudgeStackMember(prev, stack.id, member.cardId, lastDx, lastDy)
      );
    }

    function onUp(ev: PointerEvent) {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const finalCabinetId = hoveredCabinetId;
      hoveredCabinetId = null;
      setActiveCabinetId(null);
      setNudgingCardId(null);
      setDetachReadyCardId(null);
      if (!moved) return;

      if (finalCabinetId) {
        const cabinet = settingsRef.current.pinnedCabinets.find((c) => c.id === finalCabinetId);
        const item = entryMap.get(member.cardId);
        previewMetadata(() => startMeta);
        if (cabinet && item) {
          const mode: "move" | "copy" = ev.ctrlKey || ev.metaKey ? "copy" : "move";
          void handleTransferEntries([item], cabinet.path, mode, null);
        }
        return;
      }

      if (Math.hypot(lastDx, lastDy) > PULL_OUT_THRESHOLD) {
        const vp = viewportRef.current;
        const curDims = dimsRef.current;
        const stPx = normToStackPx(stack, vp, curDims);
        const worldNorm = cardPxToNorm(
          stPx.x + lastDx,
          stPx.y + lastDy,
          vp,
          curDims.width,
          curDims.height
        );

        const { metadata: detached, dissolved } = detachStackMember(
          startMeta,
          stack.id,
          member.cardId,
          worldNorm.x,
          worldNorm.y,
          vp,
          curDims
        );
        setHistory((prev) =>
          prev ? pushMetadata({ ...prev, present: startMeta }, detached) : prev
        );
        persist(detached);
        if (dissolved) {
          setFocusedStackId(null);
          closeStackTab(stack.id);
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
      if (wasStacked) {
        const loosened = nudgeStackMemberToLoose(
          startMeta,
          stack.id,
          member.cardId,
          lastDx,
          lastDy
        );
        setHistory((prev) =>
          prev ? pushMetadata({ ...prev, present: startMeta }, loosened) : prev
        );
        persist(loosened);
        notify(`Switched "${stack.label}" to Loose view`);
        return;
      }
      setHistory((prev) =>
        prev ? pushMetadata({ ...prev, present: startMeta }, currentMeta) : prev
      );
      persist(currentMeta);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function handleTabCardPointerDown(
    e: ReactPointerEvent<HTMLDivElement>,
    stack: StackData,
    member: StackMemberLayout
  ) {
    if (e.button !== 0 || !historyRef.current) return;
    e.stopPropagation();
    setContextMenu(null);
    setSnoozedOpen(false);
    setSettingsOpen(false);
    setCabinetsOpen(false);
    setRenamingCardId(null);

    const startMeta = historyRef.current.present;

    // Ctrl+Click toggles membership in multi-selection inside the Stack Tab
    if (e.ctrlKey || e.metaKey) {
      const nextSet = new Set(selectedMulti);
      if (selectedCardId && stack.members.some((m) => m.cardId === selectedCardId)) {
        nextSet.add(selectedCardId);
      }
      if (nextSet.has(member.cardId)) {
        nextSet.delete(member.cardId);
      } else {
        nextSet.add(member.cardId);
      }
      selectionAnchorRef.current = member.cardId;
      cursorCardIdRef.current = member.cardId;
      setSelectedMulti(nextSet);
      setSelectedCardId(nextSet.size === 1 ? Array.from(nextSet)[0] : null);
      return;
    }

    // Shift+Click selects a visual reading-order range inside the Stack Tab
    if (e.shiftKey) {
      const anchor = selectionAnchorRef.current ?? selectedCardId ?? member.cardId;
      const range = getTabReadingOrderRange(stack, anchor, member.cardId);
      cursorCardIdRef.current = member.cardId;
      setSelectedMulti(new Set(range));
      setSelectedCardId(range.length === 1 ? range[0] : null);
      return;
    }

    const isDraggingGroup = selectedMulti.size >= 2 && selectedMulti.has(member.cardId);
    const activeIds = isDraggingGroup
      ? Array.from(selectedMulti).filter((id) => stack.members.some((m) => m.cardId === id))
      : [member.cardId];

    if (!isDraggingGroup) {
      selectionAnchorRef.current = member.cardId;
      cursorCardIdRef.current = member.cardId;
      setSelectedCardId(member.cardId);
      setSelectedMulti(new Set());
    }

    const initialTabPos: Record<string, { x: number; y: number; w: number; h: number }> = {};
    for (const id of activeIds) {
      const m = stack.members.find((item) => item.cardId === id);
      const itemEntry = entryMap.get(id);
      if (!m || !itemEntry) continue;
      const cd = cardDimensionsFor(itemEntry);
      initialTabPos[id] = { x: m.tabX, y: m.tabY, w: cd.width, h: cd.height };
    }

    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let hoveredCabinetId: string | null = null;

    function onMove(ev: PointerEvent) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > 3) {
        moved = true;
        setDraggingCardIds(new Set(activeIds));
      }
      if (!moved) return;

      setDragModifiers({ ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey });

      const vp = viewportRef.current;
      const updates: Record<string, { tabX: number; tabY: number }> = {};
      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;

      for (const id of activeIds) {
        const init = initialTabPos[id];
        if (!init) continue;
        const nextX = clamp(init.x + dx, 12, Math.max(12, vp.width - init.w - 12));
        const nextY = clamp(init.y + dy, 64, Math.max(64, vp.height - init.h - 12));
        updates[id] = { tabX: nextX, tabY: nextY };
        minX = Math.min(minX, nextX);
        minY = Math.min(minY, nextY);
        maxX = Math.max(maxX, nextX + init.w);
        maxY = Math.max(maxY, nextY + init.h);
      }

      if (activeIds.length === 1) {
        const one = updates[member.cardId];
        if (one) {
          previewMetadata((prev) =>
            moveStackMemberInTab(prev, stack.id, member.cardId, one.tabX, one.tabY)
          );
        }
      } else {
        previewMetadata((prev) => moveStackMembersBatchInTab(prev, stack.id, updates));
      }

      // Auto-reveal Filing Cabinet hit-test (pointer OR dragged card edge contact)
      const canvasEl = canvasRef.current;
      const dragRect =
        canvasEl && minX < maxX
          ? (() => {
              const cRect = canvasEl.getBoundingClientRect();
              return {
                left: cRect.left + minX,
                top: cRect.top + minY,
                right: cRect.left + maxX,
                bottom: cRect.top + maxY,
              };
            })()
          : null;
      const hitCabId = hitTestCabinet(ev.clientX, ev.clientY, dragRect);
      if (hitCabId !== hoveredCabinetId) {
        hoveredCabinetId = hitCabId;
        setActiveCabinetId(hitCabId);
      }
    }

    function onUp(ev: PointerEvent) {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const finalCabinetId = hoveredCabinetId;
      hoveredCabinetId = null;
      setActiveCabinetId(null);
      setDraggingCardIds(new Set());
      if (!moved) return;

      // Dropped single or multi-selected Stack Tab cards into a Pinned Filing Cabinet
      if (finalCabinetId) {
        const cabinet = settingsRef.current.pinnedCabinets.find((c) => c.id === finalCabinetId);
        previewMetadata(() => startMeta);
        if (cabinet) {
          const targetEntries = activeIds
            .map((id) => entryMap.get(id))
            .filter((item): item is FileEntry => Boolean(item));
          const mode: "move" | "copy" = ev.ctrlKey || ev.metaKey ? "copy" : "move";
          const allMoved =
            mode === "move" && activeIds.length >= stack.members.length - 1;
          void handleTransferEntries(
            targetEntries,
            cabinet.path,
            mode,
            null,
            allMoved ? stack.id : null
          );
        }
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

  function handleCanvasPointerDown(e: ReactPointerEvent<HTMLElement>) {
    if (e.button !== 0) return;
    if (e.target !== canvasRef.current) return;

    setContextMenu(null);
    setStackCardsPopoverId(null);
    setSnoozedOpen(false);
    setSettingsOpen(false);
    setCabinetsOpen(false);
    setEditingStackId(null);
    setEditingNoteCardId(null);
    setRenamingCardId(null);
    setFocusedStackId(null);
    setSelectedCardId(null);
    cursorCardIdRef.current = null;
    if (!e.ctrlKey && !e.metaKey) {
      setSelectedMulti(new Set());
    }

    const canvasEl = canvasRef.current;
    if (!canvasEl) return;
    const cRect = canvasEl.getBoundingClientRect();
    const startX = e.clientX - cRect.left;
    const startY = e.clientY - cRect.top;
    const baseSelection = e.ctrlKey || e.metaKey ? new Set(selectedMulti) : new Set<string>();
    const activeTabSnapshot = activeStackTab;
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
      const vp = viewportRef.current;
      const hits = new Set(baseSelection);

      if (activeTabSnapshot) {
        const liveStack = currentMeta.stacks.find((s) => s.id === activeTabSnapshot.id);
        if (liveStack) {
          for (const member of liveStack.members) {
            const entry = entryMap.get(member.cardId);
            if (!entry) continue;
            const cd = cardDimensionsFor(entry);
            const cx = member.tabX + cd.width / 2;
            const cy = member.tabY + cd.height / 2;
            if (
              cx >= rect.x &&
              cx <= rect.x + rect.width &&
              cy >= rect.y &&
              cy <= rect.y + rect.height
            ) {
              hits.add(member.cardId);
            }
          }
        }
      } else {
        for (const entry of looseEntries) {
          const l = currentMeta.cards[entry.id];
          if (!l) continue;
          const cd = cardDimensionsFor(entry);
          const px = normToCardPx(l.x, l.y, vp, cd.width, cd.height);
          const cx = px.x + cd.width / 2;
          const cy = px.y + cd.height / 2;
          if (
            cx >= rect.x &&
            cx <= rect.x + rect.width &&
            cy >= rect.y &&
            cy <= rect.y + rect.height
          ) {
            hits.add(entry.id);
          }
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
    const note = await backend.createNote(deskInfo.deskId, "");
    setEntries((prev) => [...prev, note]);

    if (activeStackTab) {
      const tabX = 32 + (activeStackTab.members.length % 6) * 136;
      const tabY = 72 + Math.floor(activeStackTab.members.length / 6) * 150;
      commitMetadata((prev) =>
        addCardToStackInTab(prev, activeStackTab.id, note.id, tabX, tabY)
      );
      setSelectedCardId(note.id);
      setEditingNoteCardId(note.id);
      notify(`Added ${note.fileName} to "${activeStackTab.label}"`);
      return;
    }

    commitMetadata((prev) => {
      const openSlot =
        findOpenDeskSlot(prev, viewportRef.current, dimsRef.current) ?? {
          x: 0.5,
          y: 0.48,
        };
      return {
        ...prev,
        cards: {
          ...prev.cards,
          [note.id]: {
            x: openSlot.x,
            y: openSlot.y,
            zIndex: getMaxDeskZ(prev) + 1,
          },
        },
      };
    });
    setFocusedStackId(null);
    setSelectedCardId(note.id);
    setEditingNoteCardId(note.id);
    notify(`Created ${note.fileName}`);
  }

  // ---------- Context Menu & Native Windows Shell Integration ----------

  function clearShellMenuSession() {
    shellMenuReqSeqRef.current += 1;
    const prevSession = shellMenuSessionRef.current;
    if (prevSession !== null) {
      shellMenuSessionRef.current = null;
      void backend.closeShellMenu(prevSession);
    }
    setShellMenuState(null);
  }

  async function handleOpenClassicShellMenu(targetEntries: FileEntry[]) {
    if (targetEntries.length === 0) return;
    // Release any open themed menu session first so STA thread is free
    shellMenuReqSeqRef.current += 1;
    const prevSession = shellMenuSessionRef.current;
    if (prevSession !== null) {
      shellMenuSessionRef.current = null;
      await backend.closeShellMenu(prevSession);
    }
    setShellMenuState(null);
    setContextMenu(null);

    try {
      const result = await backend.showClassicShellMenu(targetEntries);
      if (result === "rename" && targetEntries.length === 1 && targetEntries[0].kind !== "note") {
        setRenamingCardId(targetEntries[0].id);
        return;
      }
      if (result === "invoked") {
        window.setTimeout(() => void refreshDeskSnapshot(), 650);
      } else if (result && result !== "cancelled" && result !== "rename") {
        notify(result);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not open Windows menu");
    }
  }

  function handleInvokeShellItem(
    sessionId: number,
    item: ShellMenuItem,
    primaryEntry: FileEntry,
    canRenameInline: boolean
  ) {
    if (isShellRenameItem(item) && canRenameInline) {
      // Let our inline F2 rename handle it cleanly and release the session
      if (shellMenuSessionRef.current === sessionId) {
        shellMenuSessionRef.current = null;
        void backend.closeShellMenu(sessionId);
      }
      setRenamingCardId(primaryEntry.id);
      return;
    }

    // Rust's invoke_shell_menu_item takes ownership of and frees the session
    if (shellMenuSessionRef.current === sessionId) {
      shellMenuSessionRef.current = null;
    }

    void backend
      .invokeShellMenuItem(sessionId, item.id)
      .then((msg) => {
        if (msg) notify(msg);
        // Shell extensions (7-Zip, OneDrive, Send to, etc.) may add/change files on Desktop
        window.setTimeout(() => void refreshDeskSnapshot(), 650);
      })
      .catch((err) => {
        notify(err instanceof Error ? err.message : "Windows command failed");
      });
  }

  function openCardContextMenu(
    e: ReactMouseEvent,
    target:
      | { kind: "loose-card"; cardId: string }
      | { kind: "stack-member"; stackId: string; cardId: string },
    targetEntries: FileEntry[]
  ) {
    e.preventDefault();
    e.stopPropagation();

    // Shift+Right-Click always opens the raw classic Win32 shell menu
    if (e.shiftKey && targetEntries.length > 0) {
      void handleOpenClassicShellMenu(targetEntries);
      return;
    }

    // Release any previous COM session before opening the new menu
    shellMenuReqSeqRef.current += 1;
    const reqSeq = shellMenuReqSeqRef.current;
    const prevSession = shellMenuSessionRef.current;
    if (prevSession !== null) {
      shellMenuSessionRef.current = null;
      void backend.closeShellMenu(prevSession);
    }

    setContextMenu({ x: e.clientX, y: e.clientY, target });

    const menuMode = settings.contextMenuMode ?? "unified";
    const isSingleStickyNote =
      targetEntries.length === 1 && targetEntries[0].kind === "note";

    if (menuMode !== "unified" || targetEntries.length === 0 || isSingleStickyNote) {
      setShellMenuState(null);
      return;
    }

    setShellMenuState({
      sessionId: null,
      items: [],
      loading: true,
      error: null,
    });

    void backend
      .queryShellMenu(targetEntries)
      .then((snapshot) => {
        if (shellMenuReqSeqRef.current !== reqSeq) {
          // Menu closed or replaced while querying — free the stale session immediately
          void backend.closeShellMenu(snapshot.sessionId);
          return;
        }
        shellMenuSessionRef.current = snapshot.sessionId;
        setShellMenuState({
          sessionId: snapshot.sessionId,
          items: snapshot.items,
          loading: false,
          error: null,
        });
      })
      .catch((err) => {
        if (shellMenuReqSeqRef.current !== reqSeq) return;
        setShellMenuState({
          sessionId: null,
          items: [],
          loading: false,
          error: err instanceof Error ? err.message : "Could not load Windows options",
        });
      });
  }

  function buildShellRows(
    items: ShellMenuItem[],
    sessionId: number,
    primaryEntry: FileEntry,
    canRenameInline: boolean,
    prefix = "sh"
  ): ContextMenuRow[] {
    return items.map((item, idx) => {
      if (item.isSeparator) {
        return { kind: "divider", id: `${prefix}-sep-${idx}-${item.id}` };
      }
      if (item.children.length > 0) {
        return {
          kind: "item",
          id: `${prefix}-sub-${idx}-${item.id}`,
          label: item.label,
          iconDataUrl: item.iconDataUrl,
          bold: item.isDefault,
          disabled: item.disabled,
          children: buildShellRows(
            item.children,
            sessionId,
            primaryEntry,
            canRenameInline,
            `${prefix}-${idx}`
          ),
        };
      }
      return {
        kind: "item",
        id: `${prefix}-cmd-${idx}-${item.id}`,
        label: item.label,
        iconDataUrl: item.iconDataUrl,
        bold: item.isDefault,
        disabled: item.disabled,
        onSelect: () =>
          handleInvokeShellItem(sessionId, item, primaryEntry, canRenameInline),
      };
    });
  }

  function buildQuickActionBar(
    primaryEntry: FileEntry,
    targetEntries: FileEntry[],
    hasMulti: boolean
  ): ContextMenuQuickBar {
    const countSuffix = targetEntries.length > 1 ? ` (${targetEntries.length})` : "";
    return {
      kind: "quickbar",
      id: "quickbar",
      actions: [
        {
          id: "qb-peek",
          label: "Peek",
          title: "Peek (Space)",
          icon: <Eye size={15} />,
          primary: true,
          disabled: hasMulti,
          onSelect: () => setPeekCardId(primaryEntry.id),
        },
        {
          id: "qb-copy",
          label: "Copy",
          title: `Copy${countSuffix} (Ctrl+C)`,
          icon: <Copy size={15} />,
          onSelect: () => void handleCopyOrCutSelected(false, targetEntries),
        },
        {
          id: "qb-cut",
          label: "Cut",
          title: `Cut${countSuffix} (Ctrl+X)`,
          icon: <Scissors size={15} />,
          onSelect: () => void handleCopyOrCutSelected(true, targetEntries),
        },
        {
          id: "qb-rename",
          label: "Rename",
          title: "Rename (F2)",
          icon: <Pencil size={15} />,
          disabled: hasMulti || primaryEntry.kind === "note",
          onSelect: () => setRenamingCardId(primaryEntry.id),
        },
        {
          id: "qb-delete",
          label: "Delete",
          title: `Move${countSuffix} to Recycle Bin (Del)`,
          icon: <Trash2 size={15} />,
          danger: true,
          onSelect: () => void handleTrashCards(targetEntries),
        },
      ],
    };
  }

  function buildUnifiedShellSection(
    primaryEntry: FileEntry,
    hasMulti: boolean
  ): ContextMenuRow[] {
    const canRenameInline = !hasMulti && primaryEntry.kind !== "note";

    if (shellMenuState?.loading) {
      return [
        {
          kind: "item",
          id: "shell-loading",
          label: "Loading Windows options…",
          muted: true,
          disabled: true,
        },
      ];
    }

    if (shellMenuState && shellMenuState.sessionId !== null) {
      const filtered = filterShellMenuItems(shellMenuState.items, true);
      if (filtered.length > 0) {
        return buildShellRows(
          filtered,
          shellMenuState.sessionId,
          primaryEntry,
          canRenameInline
        );
      }
    }

    // Graceful fallback if Shell returned nothing or errored
    return [
      {
        kind: "item",
        id: "fallback-open",
        label:
          primaryEntry.kind === "folder"
            ? "Open in File Explorer"
            : primaryEntry.kind === "note"
              ? "Edit Note"
              : "Open",
        bold: true,
        disabled: hasMulti,
        onSelect: () => void handleOpenEntry(primaryEntry),
      },
      {
        kind: "item",
        id: "fallback-reveal",
        label: "Show in File Explorer",
        disabled: hasMulti,
        onSelect: () => void handleRevealInExplorer(primaryEntry),
      },
    ];
  }

  function buildContextMenuRows(menu: ContextMenuState): ContextMenuRow[] {
    const useUnifiedShell = (settings.contextMenuMode ?? "unified") === "unified";

    if (menu.target.kind === "stack-member") {
      const { stackId, cardId } = menu.target;
      const entry = entryMap.get(cardId);
      const stack = metadata!.stacks.find((s) => s.id === stackId);
      if (!entry || !stack) return [];
      const inTab = activeStackTab?.id === stackId;
      const hasMulti =
        inTab && selectedMulti.size >= 2 && selectedMulti.has(cardId);
      const targetEntries = hasMulti
        ? Array.from(selectedMulti)
            .filter((id) => stack.members.some((m) => m.cardId === id))
            .map((id) => entryMap.get(id))
            .filter((item): item is FileEntry => Boolean(item))
        : [entry];
      const countSuffix =
        targetEntries.length > 1 ? ` (${targetEntries.length})` : "";
      const bounds = getZPositionBounds(metadata!, {
        kind: "stack-member",
        stackId,
        cardId,
      });

      const memberObj = stack.members.find((m) => m.cardId === cardId);
      const isStuckOut =
        memberObj !== undefined &&
        getStackViewMode(stack) === "loose" &&
        isMemberStuckOut(memberObj);

      const handleDetachMember = () => {
        const vp = viewportRef.current;
        const curDims = dimsRef.current;
        if (targetEntries.length === 1) {
          const member = stack.members.find((m) => m.cardId === cardId);
          const stPx = normToStackPx(stack, vp, curDims);
          const worldNorm = cardPxToNorm(
            stPx.x + (member?.dx ?? 0) + curDims.width + 24,
            stPx.y + (member?.dy ?? 0),
            vp,
            curDims.width,
            curDims.height
          );
          commitMetadata((prev) => {
            const res = detachStackMember(
              prev,
              stackId,
              cardId,
              worldNorm.x,
              worldNorm.y,
              vp,
              curDims
            );
            if (res.dissolved) {
              setFocusedStackId(null);
              closeStackTab(stackId);
            }
            return res.metadata;
          });
          notify(`Removed "${entry.fileName}" from "${stack.label}"`);
        } else {
          const ids = targetEntries.map((t) => t.id);
          commitMetadata((prev) => {
            const res = detachStackMembers(prev, stackId, ids, vp, curDims);
            if (res.dissolved) {
              setFocusedStackId(null);
              closeStackTab(stackId);
            }
            return res.metadata;
          });
          setSelectedMulti(new Set());
          setSelectedCardId(null);
          notify(`Removed ${ids.length} items from "${stack.label}"`);
        }
      };

      const stackOrderRows: ContextMenuRow[] = inTab
        ? [
            {
              kind: "item",
              id: "z-front",
              label: bounds.isFront ? "Top of Stack (Active)" : "Set as Top of Stack",
              disabled: bounds.isFront || hasMulti,
              onSelect: () => {
                commitMetadata((m) => setStackTopCard(m, stackId, cardId));
                notify(`Set "${entry.fileName}" as top of "${stack.label}"`);
              },
            },
          ]
        : [
            {
              kind: "item",
              id: "z-front",
              label: bounds.isFront ? "Top of Stack (Active)" : "Set as Top of Stack",
              shortcut: "Ctrl+]",
              disabled: bounds.isFront,
              onSelect: () => {
                commitMetadata((m) => setStackTopCard(m, stackId, cardId));
                notify(`Set "${entry.fileName}" as top of "${stack.label}"`);
              },
            },
            {
              kind: "item",
              id: "stick-out-member",
              label: isStuckOut
                ? "Tuck Back into Stack"
                : "Stick Out for Peeking (Loose)",
              onSelect: () => {
                let stuckOut = false;
                commitMetadata((m) => {
                  const res = toggleStickOutStackMember(
                    m,
                    stackId,
                    cardId,
                    dimsRef.current
                  );
                  stuckOut = res.stuckOut;
                  return res.metadata;
                });
                notify(
                  stuckOut
                    ? `Stuck "${entry.fileName}" out for peeking`
                    : `Tucked "${entry.fileName}" back in`
                );
              },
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
          ];

      if (useUnifiedShell && !(targetEntries.length === 1 && entry.kind === "note")) {
        return [
          buildQuickActionBar(entry, targetEntries, hasMulti),
          { kind: "divider", id: "d-after-qb" },
          ...buildUnifiedShellSection(entry, hasMulti),
          { kind: "divider", id: "d-desk-section" },
          { kind: "section", id: "sec-desk", label: "Desk" },
          {
            kind: "item",
            id: "detach",
            label: `Remove${countSuffix} from "${stack.label}"`,
            icon: <ArrowUpToLine size={14} />,
            onSelect: handleDetachMember,
          },
          {
            kind: "item",
            id: "transfer-sub",
            label: `Move / Copy${countSuffix} to Folder`,
            icon: <FolderInput size={14} />,
            children: [
              {
                kind: "item",
                id: "move-to-folder-member",
                label: `Move${countSuffix} to Folder…`,
                onSelect: () => void handlePickFolderAndTransfer(targetEntries, "move"),
              },
              {
                kind: "item",
                id: "copy-to-folder-member",
                label: `Copy${countSuffix} to Folder…`,
                onSelect: () => void handlePickFolderAndTransfer(targetEntries, "copy"),
              },
            ],
          },
          {
            kind: "item",
            id: "stack-order-sub",
            label: "Stack Order",
            icon: <Layers size={14} />,
            children: stackOrderRows,
          },
          {
            kind: "item",
            id: "classic-win-member",
            label: "Classic Windows Menu…",
            shortcut: "Shift+RClick",
            icon: <Monitor size={14} />,
            onSelect: () => void handleOpenClassicShellMenu(targetEntries),
          },
        ];
      }

      const zRows: ContextMenuRow[] = [
        { kind: "divider", id: "d1" },
        ...stackOrderRows,
      ];

      return [
        {
          kind: "item",
          id: "peek",
          label: "Peek",
          shortcut: "Space",
          disabled: hasMulti,
          onSelect: () => setPeekCardId(cardId),
        },
        {
          kind: "item",
          id: "open",
          label:
            entry.kind === "folder"
              ? "Open in File Explorer"
              : entry.kind === "note"
                ? "Edit Note"
                : "Open",
          disabled: hasMulti,
          onSelect: () => void handleOpenEntry(entry),
        },
        {
          kind: "item",
          id: "rename-member",
          label: "Rename",
          shortcut: "F2",
          disabled: hasMulti || entry.kind === "note",
          onSelect: () => setRenamingCardId(entry.id),
        },
        {
          kind: "item",
          id: "reveal-member",
          label: "Show in File Explorer",
          disabled: hasMulti,
          onSelect: () => void handleRevealInExplorer(entry),
        },
        { kind: "divider", id: "d-ops" },
        {
          kind: "item",
          id: "copy-member",
          label: `Copy${countSuffix}`,
          shortcut: "Ctrl+C",
          onSelect: () => void handleCopyOrCutSelected(false, targetEntries),
        },
        {
          kind: "item",
          id: "cut-member",
          label: `Cut${countSuffix}`,
          shortcut: "Ctrl+X",
          onSelect: () => void handleCopyOrCutSelected(true, targetEntries),
        },
        {
          kind: "item",
          id: "move-to-folder-member",
          label: `Move${countSuffix} to Folder…`,
          onSelect: () => void handlePickFolderAndTransfer(targetEntries, "move"),
        },
        {
          kind: "item",
          id: "copy-to-folder-member",
          label: `Copy${countSuffix} to Folder…`,
          onSelect: () => void handlePickFolderAndTransfer(targetEntries, "copy"),
        },
        ...zRows,
        { kind: "divider", id: "d2" },
        {
          kind: "item",
          id: "detach",
          label: `Remove${countSuffix} from "${stack.label}"`,
          onSelect: handleDetachMember,
        },
        {
          kind: "item",
          id: "classic-win-member-desk",
          label: "Classic Windows Menu…",
          shortcut: "Shift+RClick",
          onSelect: () => void handleOpenClassicShellMenu(targetEntries),
        },
        {
          kind: "item",
          id: "trash",
          label: `Move${countSuffix} to Recycle Bin`,
          shortcut: "Del",
          danger: true,
          onSelect: () => void handleTrashCards(targetEntries),
        },
      ];
    }

    if (menu.target.kind === "stack") {
      const { stackId } = menu.target;
      const stack = metadata!.stacks.find((s) => s.id === stackId);
      if (!stack) return [];
      const bounds = getZPositionBounds(metadata!, { kind: "stack", id: stackId });
      const curMode = getStackViewMode(stack);
      const modeLabel = (mode: StackViewMode, title: string) =>
        curMode === mode ? `✓ ${title}` : title;

      return [
        {
          kind: "item",
          id: "open-tab",
          label: "Open in Tab",
          onSelect: () => openStackTab(stackId),
        },
        {
          kind: "item",
          id: "browse-cards",
          label: `Browse Cards (${stack.members.length})…`,
          onSelect: () => {
            setFocusedStackId(stackId);
            setStackCardsPopoverId(stackId);
          },
        },
        {
          kind: "item",
          id: "cycle-top",
          label: "Cycle Top Card",
          shortcut: "Alt+↓",
          disabled: stack.members.length <= 1,
          onSelect: () => handleCycleStackCard(stackId, "next"),
        },
        {
          kind: "item",
          id: "rename",
          label: "Rename Stack",
          onSelect: () => {
            setFocusedStackId(stackId);
            setEditingStackId(stackId);
          },
        },
        { kind: "divider", id: "d-view" },
        {
          kind: "item",
          id: "view-stacked",
          label: modeLabel("stacked", "Stacked View (Paper Pile)"),
          onSelect: () => {
            commitMetadata((m) => setStackViewMode(m, stackId, "stacked"));
            notify(`"${stack.label}" → Stacked view`);
          },
        },
        {
          kind: "item",
          id: "view-loose",
          label: modeLabel("loose", "Loose Stack View"),
          onSelect: () => {
            commitMetadata((m) => setStackViewMode(m, stackId, "loose"));
            notify(`"${stack.label}" → Loose stack`);
          },
        },
        {
          kind: "item",
          id: "view-fanned",
          label: modeLabel("fanned", "Fanned View (Cascade)"),
          onSelect: () => {
            commitMetadata((m) => setStackViewMode(m, stackId, "fanned"));
            notify(`"${stack.label}" → Fanned view`);
          },
        },
        { kind: "divider", id: "d-view-end" },
        {
          kind: "item",
          id: "snooze",
          label: "Snooze Stack…",
          onSelect: () => setSnoozePickerStackId(stackId),
        },
        {
          kind: "item",
          id: "previews",
          label: stack.hidePreviews ? "Show Stack Previews" : "Hide Stack Previews",
          onSelect: () => commitMetadata((m) => toggleStackPreviews(m, stackId)),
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
          id: "copy-stack",
          label: `Copy Stack Files (${stack.members.length})`,
          shortcut: "Ctrl+C",
          onSelect: () => {
            const items = stack.members
              .map((m) => entryMap.get(m.cardId))
              .filter((e): e is FileEntry => Boolean(e));
            void handleCopyOrCutSelected(false, items);
          },
        },
        {
          kind: "item",
          id: "cut-stack",
          label: `Cut Stack Files (${stack.members.length})`,
          shortcut: "Ctrl+X",
          onSelect: () => {
            const items = stack.members
              .map((m) => entryMap.get(m.cardId))
              .filter((e): e is FileEntry => Boolean(e));
            void handleCopyOrCutSelected(true, items);
          },
        },
        {
          kind: "item",
          id: "move-stack-flat",
          label: "Move Stack Files to Folder…",
          onSelect: () => {
            const items = stack.members
              .map((m) => entryMap.get(m.cardId))
              .filter((e): e is FileEntry => Boolean(e));
            void handlePickFolderAndTransfer(items, "move", null, stack.id);
          },
        },
        {
          kind: "item",
          id: "move-stack-as-folder",
          label: `Move as "${stack.label}\\" Folder to…`,
          onSelect: () => {
            const items = stack.members
              .map((m) => entryMap.get(m.cardId))
              .filter((e): e is FileEntry => Boolean(e));
            void handlePickFolderAndTransfer(items, "move", stack.label, stack.id);
          },
        },
        {
          kind: "item",
          id: "subfolder",
          label: "Move to Desktop Subfolder…",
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
            closeStackTab(stackId);
            commitMetadata((m) =>
              ungroupStack(m, stackId, viewportRef.current, dimsRef.current)
            );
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
      const targetEntries = canGroupMulti
        ? Array.from(selectedMulti)
            .map((id) => entryMap.get(id))
            .filter((item): item is FileEntry => Boolean(item))
        : [entry];
      const countSuffix = targetEntries.length > 1 ? ` (${targetEntries.length})` : "";

      const handleTuckToDrawer = () => {
        const ids = canGroupMulti ? Array.from(selectedMulti) : [cardId];
        commitMetadata((m) => sweepLooseToDrawer(m, ids).metadata);
        setSelectedCardId(null);
        setSelectedMulti(new Set());
        notify(
          ids.length === 1
            ? `Tucked "${entry.fileName}" into Unsorted Drawer`
            : `Tucked ${ids.length} items into Unsorted Drawer`
        );
      };

      const layerAndPreviewRows: ContextMenuRow[] = [
        {
          kind: "item",
          id: "toggle-preview",
          label: layout.hidePreview ? "Show Preview" : "Hide Preview",
          disabled: entry.kind === "folder",
          onSelect: () => commitMetadata((m) => toggleLooseCardPreview(m, cardId)),
        },
        { kind: "divider", id: "d-layer-sub" },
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

      if (useUnifiedShell && !(targetEntries.length === 1 && entry.kind === "note")) {
        const deskSectionRows: ContextMenuRow[] = [
          { kind: "divider", id: "d-desk-section" },
          { kind: "section", id: "sec-desk", label: "Desk" },
        ];

        if (canGroupMulti) {
          deskSectionRows.push({
            kind: "item",
            id: "group-multi",
            label: `Group Selected (${selectedMulti.size}) into Stack`,
            shortcut: "G",
            icon: <Layers size={14} />,
            onSelect: handleGroupSelected,
          });
        }

        deskSectionRows.push(
          {
            kind: "item",
            id: "tuck-drawer",
            label: canGroupMulti
              ? `Move Selected (${selectedMulti.size}) to Drawer`
              : "Move to Unsorted Drawer",
            icon: <Inbox size={14} />,
            onSelect: handleTuckToDrawer,
          },
          {
            kind: "item",
            id: "transfer-sub-card",
            label: `Move / Copy${countSuffix} to Folder`,
            icon: <FolderInput size={14} />,
            children: [
              {
                kind: "item",
                id: "move-folder-card",
                label: `Move${countSuffix} to Folder…`,
                onSelect: () => void handlePickFolderAndTransfer(targetEntries, "move"),
              },
              {
                kind: "item",
                id: "copy-folder-card",
                label: `Copy${countSuffix} to Folder…`,
                onSelect: () => void handlePickFolderAndTransfer(targetEntries, "copy"),
              },
            ],
          },
          {
            kind: "item",
            id: "layer-preview-sub",
            label: "Layer & Preview",
            icon: <Layers size={14} />,
            children: layerAndPreviewRows,
          },
          {
            kind: "item",
            id: "classic-win-card",
            label: "Classic Windows Menu…",
            shortcut: "Shift+RClick",
            icon: <Monitor size={14} />,
            onSelect: () => void handleOpenClassicShellMenu(targetEntries),
          }
        );

        return [
          buildQuickActionBar(entry, targetEntries, canGroupMulti),
          { kind: "divider", id: "d-after-qb" },
          ...buildUnifiedShellSection(entry, canGroupMulti),
          ...deskSectionRows,
        ];
      }

      return [
        {
          kind: "item",
          id: "peek",
          label: "Peek",
          shortcut: "Space",
          onSelect: () => setPeekCardId(cardId),
        },
        {
          kind: "item",
          id: "open",
          label:
            entry.kind === "folder"
              ? "Open in File Explorer"
              : entry.kind === "note"
                ? "Edit Note"
                : "Open",
          onSelect: () => void handleOpenEntry(entry),
        },
        {
          kind: "item",
          id: "rename-card",
          label: "Rename",
          shortcut: "F2",
          disabled: canGroupMulti || entry.kind === "note",
          onSelect: () => setRenamingCardId(entry.id),
        },
        {
          kind: "item",
          id: "reveal-card",
          label: "Show in File Explorer",
          onSelect: () => void handleRevealInExplorer(entry),
        },
        { kind: "divider", id: "d-file-ops" },
        {
          kind: "item",
          id: "copy-card",
          label: `Copy${countSuffix}`,
          shortcut: "Ctrl+C",
          onSelect: () => void handleCopyOrCutSelected(false, targetEntries),
        },
        {
          kind: "item",
          id: "cut-card",
          label: `Cut${countSuffix}`,
          shortcut: "Ctrl+X",
          onSelect: () => void handleCopyOrCutSelected(true, targetEntries),
        },
        {
          kind: "item",
          id: "move-folder-card",
          label: `Move${countSuffix} to Folder…`,
          onSelect: () => void handlePickFolderAndTransfer(targetEntries, "move"),
        },
        {
          kind: "item",
          id: "copy-folder-card",
          label: `Copy${countSuffix} to Folder…`,
          onSelect: () => void handlePickFolderAndTransfer(targetEntries, "copy"),
        },
        { kind: "divider", id: "d-organize" },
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
        {
          kind: "item",
          id: "tuck-drawer",
          label:
            canGroupMulti
              ? `Move Selected (${selectedMulti.size}) to Drawer`
              : "Move to Unsorted Drawer",
          onSelect: handleTuckToDrawer,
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
        { kind: "divider", id: "d2" },
        {
          kind: "item",
          id: "classic-win-card-desk",
          label: "Classic Windows Menu…",
          shortcut: "Shift+RClick",
          onSelect: () => void handleOpenClassicShellMenu(targetEntries),
        },
        {
          kind: "item",
          id: "trash",
          label: `Move${countSuffix} to Recycle Bin`,
          shortcut: "Del",
          danger: true,
          onSelect: () => void handleTrashCards(targetEntries),
        },
      ];
    }

    // Stack-Tab-specific canvas context menu (distinct from the main Desk menu!)
    if (activeStackTab) {
      const stackEntries = activeStackTab.members
        .map((m) => entryMap.get(m.cardId))
        .filter((item): item is FileEntry => Boolean(item));
      return [
        {
          kind: "item",
          id: "tab-new-note",
          label: `New Note in "${activeStackTab.label}"`,
          onSelect: () => void handleAddNote(),
        },
        {
          kind: "item",
          id: "tab-select-all",
          label: `Select All in Stack (${activeStackTab.members.length})`,
          shortcut: "Ctrl+A",
          disabled: activeStackTab.members.length === 0,
          onSelect: () => {
            setSelectedCardId(null);
            setSelectedMulti(new Set(activeStackTab.members.map((m) => m.cardId)));
          },
        },
        {
          kind: "item",
          id: "tab-arrange-grid",
          label: "Arrange Cards in Grid",
          disabled: activeStackTab.members.length === 0,
          onSelect: () => {
            commitMetadata((m) =>
              arrangeStackTabGrid(m, activeStackTab.id, viewportRef.current, dimsRef.current)
            );
            notify(`Arranged "${activeStackTab.label}" in a grid`);
          },
        },
        { kind: "divider", id: "d-tab-1" },
        {
          kind: "item",
          id: "tab-snooze",
          label: "Snooze This Stack…",
          onSelect: () => setSnoozePickerStackId(activeStackTab.id),
        },
        {
          kind: "item",
          id: "tab-previews",
          label: activeStackTab.hidePreviews ? "Show Stack Previews" : "Hide Stack Previews",
          onSelect: () =>
            commitMetadata((m) => toggleStackPreviews(m, activeStackTab.id)),
        },
        { kind: "divider", id: "d-tab-2" },
        {
          kind: "item",
          id: "tab-copy-all",
          label: `Copy All Stack Files (${stackEntries.length})`,
          shortcut: "Ctrl+C",
          disabled: stackEntries.length === 0,
          onSelect: () => void handleCopyOrCutSelected(false, stackEntries),
        },
        {
          kind: "item",
          id: "tab-move-flat",
          label: "Move Stack Files to Folder…",
          disabled: stackEntries.length === 0,
          onSelect: () =>
            void handlePickFolderAndTransfer(stackEntries, "move", null, activeStackTab.id),
        },
        {
          kind: "item",
          id: "tab-move-folder",
          label: `Move as "${activeStackTab.label}\\" Folder to…`,
          disabled: stackEntries.length === 0,
          onSelect: () =>
            void handlePickFolderAndTransfer(
              stackEntries,
              "move",
              activeStackTab.label,
              activeStackTab.id
            ),
        },
        { kind: "divider", id: "d-tab-3" },
        {
          kind: "item",
          id: "tab-undo",
          label: "Undo",
          shortcut: "Ctrl+Z",
          disabled: history!.past.length === 0,
          onSelect: handleUndo,
        },
        {
          kind: "item",
          id: "tab-redo",
          label: "Redo",
          shortcut: "Ctrl+Y",
          disabled: history!.future.length === 0,
          onSelect: handleRedo,
        },
        { kind: "divider", id: "d-tab-4" },
        {
          kind: "item",
          id: "tab-ungroup",
          label: "Ungroup Stack Back to Desk",
          onSelect: () => {
            const id = activeStackTab.id;
            const label = activeStackTab.label;
            closeStackTab(id);
            commitMetadata((m) =>
              ungroupStack(m, id, viewportRef.current, dimsRef.current)
            );
            setSelectedMulti(new Set());
            setSelectedCardId(null);
            notify(`Ungrouped "${label}"`);
          },
        },
        {
          kind: "item",
          id: "tab-close",
          label: "Close Stack Tab",
          shortcut: "Ctrl+W",
          onSelect: () => closeStackTab(activeStackTab.id),
        },
      ];
    }

    return [
      {
        kind: "item",
        id: "new-note",
        label: "New Note",
        onSelect: () => void handleAddNote(),
      },
      {
        kind: "item",
        id: "paste-files",
        label: "Paste Files from Clipboard",
        shortcut: "Ctrl+V",
        onSelect: () => void handlePasteFiles(),
      },
      {
        kind: "item",
        id: "open-desktop-explorer",
        label: "Open Desktop in File Explorer",
        onSelect: () => {
          if (deskInfo?.rootPath) {
            void backend.openFolderPath(deskInfo.rootPath).then(notify);
          }
        },
      },
      { kind: "divider", id: "d-desk-0" },
      {
        kind: "item",
        id: "group-sel",
        label: "Group Selected into Stack",
        shortcut: "G",
        disabled: activeTab !== "desk" || selectedMulti.size < 2,
        onSelect: handleGroupSelected,
      },
      {
        kind: "item",
        id: "repack",
        label: "Arrange Loose Cards Cleanly",
        disabled: activeTab !== "desk" || looseEntries.length === 0,
        onSelect: handleRepackLooseCards,
      },
      {
        kind: "item",
        id: "triage-menu",
        label: "Rapid Triage…",
        disabled: unstackedEntries.length === 0,
        onSelect: () => setTriageOpen(true),
      },
      {
        kind: "item",
        id: "ai-org-menu",
        label: "AI Stack Organizer…",
        disabled: unstackedEntries.length === 0,
        onSelect: () => setAiOrganizeOpen(true),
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
        if (snoozedOpen) setSnoozedOpen(false);
        if (settingsOpen) setSettingsOpen(false);
        if (drawerOpen) setDrawerOpen(false);
        if (cabinetsOpen) setCabinetsOpen(false);
        if (stackCardsPopoverId) setStackCardsPopoverId(null);
        if (contextMenu) setContextMenu(null);
      }}
    >
      <header className="desk-topbar">
        <div className="tab-strip" role="tablist" aria-label="Desk Spaces">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "desk"}
            className={`desk-tab${activeTab === "desk" ? " is-active" : ""}`}
            onClick={() => {
              setActiveTab("desk");
              setSelectedMulti(new Set());
              setSelectedCardId(null);
            }}
          >
            <Monitor size={16} strokeWidth={1.65} />
            <span>{deskInfo.label}</span>
          </button>

          {openTabs.map((stackId) => {
            const st = visibleStacks.find((s) => s.id === stackId);
            if (!st) return null;
            const isCurrent = activeTab === stackId;
            return (
              <div
                key={stackId}
                role="tab"
                aria-selected={isCurrent}
                tabIndex={0}
                className={`desk-tab${isCurrent ? " is-active" : ""}`}
                onClick={() => {
                  setActiveTab(stackId);
                  setSelectedMulti(new Set());
                  setSelectedCardId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setActiveTab(stackId);
                    setSelectedMulti(new Set());
                    setSelectedCardId(null);
                  }
                }}
              >
                <span
                  className="tab-color-dot"
                  style={{ backgroundColor: st.color }}
                />
                <span className="tab-label">{st.label}</span>
                <button
                  type="button"
                  className="tab-close-btn"
                  aria-label={`Close ${st.label} tab`}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeStackTab(stackId);
                  }}
                >
                  <X size={13} strokeWidth={1.8} />
                </button>
              </div>
            );
          })}
        </div>

        <div className="topbar-controls">
          <div className="topbar-primary-group" role="group" aria-label="Workspace Destinations">
            <button
              type="button"
              className={`ui-btn ui-btn-workspace${cabinetsOpen ? " ui-btn-active" : ""}`}
              title="Filing Cabinets (C) — pin folders for drag-and-drop filing"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                setSettingsOpen(false);
                setSnoozedOpen(false);
                setDrawerOpen(false);
                setCabinetsOpen((o) => !o);
              }}
            >
              <Archive size={16} strokeWidth={1.75} />
              Cabinets
              <span className="count-pill">{settings.pinnedCabinets.length}</span>
            </button>
            <button
              type="button"
              className={`ui-btn ui-btn-workspace${drawerOpen ? " ui-btn-active" : ""}`}
              title="Unsorted Drawer, Rapid Triage & AI Organizer (D)"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                setSettingsOpen(false);
                setSnoozedOpen(false);
                setCabinetsOpen(false);
                setDrawerOpen((o) => !o);
              }}
            >
              <Inbox size={16} strokeWidth={1.75} />
              Drawer
              <span className="count-pill">{drawerEntries.length}</span>
            </button>
            <button
              type="button"
              className={`ui-btn ui-btn-workspace${snoozedOpen ? " ui-btn-active" : ""}`}
              title="Snoozed Stacks (S)"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                setSettingsOpen(false);
                setDrawerOpen(false);
                setCabinetsOpen(false);
                setSnoozedOpen((o) => !o);
              }}
            >
              <Clock size={16} strokeWidth={1.75} />
              Snoozed
              <span className="count-pill">{snoozedStacks.length}</span>
            </button>
          </div>

          <span className="toolbar-sep" />

          <div className="topbar-utility-group" role="group" aria-label="Desk Actions">
            <button
              type="button"
              className="ui-btn ui-btn-note-action"
              title={
                activeStackTab
                  ? `Add Note inside ${activeStackTab.label}`
                  : "Drop new Note onto Desk"
              }
              onClick={() => void handleAddNote()}
            >
              <Plus size={15} strokeWidth={1.65} />
              Note
            </button>
            {activeTab === "desk" && (
              <button
                type="button"
                className="ui-btn ui-btn-quiet"
                disabled={selectedMulti.size < 2}
                title="Group selected cards into a Stack (G)"
                onClick={handleGroupSelected}
              >
                <Layers size={15} strokeWidth={1.65} />
                Group{selectedMulti.size >= 2 ? ` (${selectedMulti.size})` : ""}
              </button>
            )}
            <button
              type="button"
              className="ui-btn ui-btn-quiet ui-btn-icon"
              disabled={history.past.length === 0}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              onClick={handleUndo}
            >
              <Undo2 size={15} strokeWidth={1.65} />
            </button>
            <button
              type="button"
              className={`ui-btn ui-btn-quiet ui-btn-icon${!metadata.showPreviews ? " ui-btn-active" : ""}`}
              title={metadata.showPreviews ? "Hide file previews (Privacy mode)" : "Show file previews"}
              aria-label={metadata.showPreviews ? "Hide file previews" : "Show file previews"}
              onClick={handleTogglePreviews}
            >
              {metadata.showPreviews ? (
                <Eye size={15} strokeWidth={1.65} />
              ) : (
                <EyeOff size={15} strokeWidth={1.65} />
              )}
            </button>
            <button
              type="button"
              className={`ui-btn ui-btn-quiet ui-btn-icon${settingsOpen ? " ui-btn-active" : ""}`}
              title="Settings, Theme, Card Size & Hotkey"
              aria-label="Settings"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                setSnoozedOpen(false);
                setDrawerOpen(false);
                setCabinetsOpen(false);
                setSettingsOpen((o) => !o);
              }}
            >
              <Settings size={15} strokeWidth={1.65} />
            </button>
          </div>
        </div>
      </header>

      <main
        ref={canvasRef}
        className={`desk-canvas desk-pattern-${activeTheme.deskPattern}`}
        onPointerDown={handleCanvasPointerDown}
        onContextMenu={(e: ReactMouseEvent<HTMLElement>) => {
          e.preventDefault();
          clearShellMenuSession();
          setContextMenu({ x: e.clientX, y: e.clientY, target: { kind: "desk" } });
        }}
      >
        {activeStackTab ? (() => {
          const tabTopCardId = getStackTopCardId(activeStackTab);
          const tabSingleSelectedId =
            selectedCardId && activeStackTab.members.some((m) => m.cardId === selectedCardId)
              ? selectedCardId
              : selectedMulti.size === 1 &&
                  activeStackTab.members.some((m) => m.cardId === Array.from(selectedMulti)[0])
                ? Array.from(selectedMulti)[0]
                : null;
          const isSelectedTop = Boolean(tabSingleSelectedId && tabSingleSelectedId === tabTopCardId);
          return (
          <>
            <div
              className="stack-tab-subbar"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div className="subbar-left">
                <span
                  className="stack-color-edge"
                  style={{ backgroundColor: activeStackTab.color }}
                />
                <span className="subbar-title">{activeStackTab.label}</span>
                <span className="subbar-meta">
                  {activeStackTab.members.length} cards ·{" "}
                  {activeStackTab.subfolderBackedPath
                    ? "Subfolder-backed"
                    : "Virtual Stack"}
                </span>
              </div>
              <div className="subbar-actions">
                {tabSingleSelectedId && (
                  <button
                    type="button"
                    className={`ui-btn${isSelectedTop ? " ui-btn-active" : ""}`}
                    disabled={isSelectedTop}
                    title={
                      isSelectedTop
                        ? "This card is already at the top of the stack"
                        : "Set selected card as the top cover of this stack"
                    }
                    onClick={() => {
                      commitMetadata((m) =>
                        setStackTopCard(m, activeStackTab.id, tabSingleSelectedId)
                      );
                      const name = entryMap.get(tabSingleSelectedId)?.fileName ?? "Card";
                      notify(`Set "${name}" as top of "${activeStackTab.label}"`);
                    }}
                  >
                    <ArrowUpToLine size={15} strokeWidth={1.65} />
                    {isSelectedTop ? "Top of Stack" : "Set as Top"}
                  </button>
                )}
                <button
                  type="button"
                  className="ui-btn"
                  onClick={() => setSnoozePickerStackId(activeStackTab.id)}
                >
                  <AlarmClock size={15} strokeWidth={1.65} />
                  Snooze…
                </button>
                <button
                  type="button"
                  className="ui-btn"
                  onClick={async () => {
                    const names = activeStackTab.members
                      .map((m) => entryMap.get(m.cardId)?.fileName)
                      .filter((n): n is string => Boolean(n));
                    notify(
                      await backend.moveStackToSubfolder(
                        deskInfo.deskId,
                        activeStackTab.label,
                        names
                      )
                    );
                  }}
                >
                  <FolderInput size={15} strokeWidth={1.65} />
                  Move to Subfolder…
                </button>
                <button
                  type="button"
                  className="ui-btn"
                  onClick={() => setActiveTab("desk")}
                >
                  <ArrowLeft size={15} strokeWidth={1.65} />
                  Back to Desk
                </button>
              </div>
            </div>

            {activeStackTab.members.map((member) => {
              const entry = entryMap.get(member.cardId);
              if (!entry) return null;
              return (
                <CardItem
                  key={member.cardId}
                  entry={entry}
                  dims={dims}
                  x={member.tabX}
                  y={member.tabY}
                  zIndex={member.zIndex}
                  isStackCover={member.cardId === tabTopCardId}
                  concealed={!metadata.showPreviews || activeStackTab.hidePreviews}
                  selected={selectedCardId === member.cardId || selectedMulti.has(member.cardId)}
                  dragging={draggingCardIds.has(member.cardId)}
                  isCut={cutCardIds.has(member.cardId)}
                  resolvedThumbnailUrl={pdfThumbMap[entry.id]}
                  editingNote={editingNoteCardId === member.cardId}
                  editingName={renamingCardId === member.cardId}
                  onCommitNote={(content) => void handleSaveNote(member.cardId, content)}
                  onCancelEditNote={() => setEditingNoteCardId(null)}
                  onCommitRename={(nextName) => void handleCommitRename(entry, nextName)}
                  onCancelRename={() => setRenamingCardId(null)}
                  onPointerDown={(e) =>
                    handleTabCardPointerDown(e, activeStackTab, member)
                  }
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    void handleOpenEntry(entry);
                  }}
                  onContextMenu={(e) => {
                    const useMulti =
                      selectedMulti.size >= 2 && selectedMulti.has(member.cardId);
                    if (!selectedMulti.has(member.cardId)) {
                      setSelectedMulti(new Set());
                      setSelectedCardId(member.cardId);
                    }
                    const targetEntries = useMulti
                      ? Array.from(selectedMulti)
                          .filter((id) =>
                            activeStackTab.members.some((m) => m.cardId === id)
                          )
                          .map((id) => entryMap.get(id))
                          .filter((item): item is FileEntry => Boolean(item))
                      : [entry];
                    openCardContextMenu(
                      e,
                      {
                        kind: "stack-member",
                        stackId: activeStackTab.id,
                        cardId: member.cardId,
                      },
                      targetEntries
                    );
                  }}
                />
              );
            })}
          </>
          );
        })() : (
          <>
            {visibleStacks.map((stack) => {
              const stPx = normToStackPx(stack, viewport, dims);
              return (
                <StackGroup
                  key={stack.id}
                  stack={stack}
                  pxX={stPx.x}
                  pxY={stPx.y}
                  viewportWidth={viewport.width}
                  viewportHeight={viewport.height}
                  dims={dims}
                  entryMap={entryMap}
                  pdfThumbMap={pdfThumbMap}
                  globalShowPreviews={metadata.showPreviews}
                  focused={focusedStackId === stack.id}
                  cardsPopoverOpen={stackCardsPopoverId === stack.id}
                  selectedCardId={selectedCardId}
                  draggingStack={draggingStackId === stack.id}
                  dropTarget={dropTargetStackId === stack.id}
                  nudgingCardId={nudgingCardId}
                  detachReadyCardId={detachReadyCardId}
                  editingNoteCardId={editingNoteCardId}
                  renamingCardId={renamingCardId}
                  cutCardIds={cutCardIds}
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
                  onOpenTab={() => openStackTab(stack.id)}
                  onSnooze={() => setSnoozePickerStackId(stack.id)}
                  onSetViewMode={(mode) => {
                    commitMetadata((m) => setStackViewMode(m, stack.id, mode));
                    const labels: Record<StackViewMode, string> = {
                      stacked: "Stacked view",
                      loose: "Loose stack",
                      fanned: "Fanned view",
                    };
                    notify(`"${stack.label}" → ${labels[mode]}`);
                  }}
                  onToggleCardsPopover={() => {
                    setFocusedStackId(stack.id);
                    setStackCardsPopoverId((cur) => (cur === stack.id ? null : stack.id));
                  }}
                  onCloseCardsPopover={() => setStackCardsPopoverId(null)}
                  onSetTopCard={(cardId) => {
                    commitMetadata((m) => setStackTopCard(m, stack.id, cardId));
                    setSelectedCardId(cardId);
                    cursorCardIdRef.current = cardId;
                    const name = entryMap.get(cardId)?.fileName ?? "Card";
                    notify(`Set "${name}" as top of "${stack.label}"`);
                  }}
                  onCycleTopCard={(direction) => handleCycleStackCard(stack.id, direction)}
                  onToggleStickOut={(cardId) => {
                    let stuckOut = false;
                    commitMetadata((m) => {
                      const res = toggleStickOutStackMember(
                        m,
                        stack.id,
                        cardId,
                        dimsRef.current
                      );
                      stuckOut = res.stuckOut;
                      return res.metadata;
                    });
                    setSelectedCardId(cardId);
                    const name = entryMap.get(cardId)?.fileName ?? "Card";
                    notify(
                      stuckOut
                        ? `Stuck "${name}" out for peeking`
                        : `Tucked "${name}" back in`
                    );
                  }}
                  onPeekCard={(cardId) => {
                    setSelectedCardId(cardId);
                    setPeekCardId(cardId);
                  }}
                  onSelectCard={(cardId) => {
                    setFocusedStackId(stack.id);
                    setSelectedCardId(cardId);
                    cursorCardIdRef.current = cardId;
                  }}
                  onTogglePreviews={() => {
                    commitMetadata((m) => toggleStackPreviews(m, stack.id));
                  }}
                  onUngroup={() => {
                    closeStackTab(stack.id);
                    commitMetadata((m) =>
                      ungroupStack(m, stack.id, viewportRef.current, dimsRef.current)
                    );
                    setFocusedStackId(null);
                    setStackCardsPopoverId(null);
                    notify(`Ungrouped "${stack.label}"`);
                  }}
                  onCommitNote={(cardId, content) => void handleSaveNote(cardId, content)}
                  onCancelEditNote={() => setEditingNoteCardId(null)}
                  onCommitRename={(entry, nextName) => void handleCommitRename(entry, nextName)}
                  onCancelRename={() => setRenamingCardId(null)}
                  onStackDragStart={(e) => handleStackWholeDragStart(e, stack)}
                  onMemberPointerDown={(e, member) =>
                    handleStackMemberPointerDown(e, stack, member)
                  }
                  onMemberDoubleClick={(e, entry) => {
                    e.stopPropagation();
                    if (focusedStackId !== stack.id) {
                      openStackTab(stack.id);
                      return;
                    }
                    void handleOpenEntry(entry);
                  }}
                  onStackContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    clearShellMenuSession();
                    setFocusedStackId(stack.id);
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      target: { kind: "stack", stackId: stack.id },
                    });
                  }}
                  onMemberContextMenu={(e, entry) => {
                    setFocusedStackId(stack.id);
                    setSelectedCardId(entry.id);
                    openCardContextMenu(
                      e,
                      {
                        kind: "stack-member",
                        stackId: stack.id,
                        cardId: entry.id,
                      },
                      [entry]
                    );
                  }}
                />
              );
            })}

            {looseEntries.map((entry) => {
              const layout = metadata.cards[entry.id] ?? {
                x: 0.5,
                y: 0.5,
                zIndex: 10,
              };
              const cd = cardDimensionsFor(entry);
              const px = normToCardPx(layout.x, layout.y, viewport, cd.width, cd.height);
              return (
                <CardItem
                  key={entry.id}
                  entry={entry}
                  dims={dims}
                  x={px.x}
                  y={px.y}
                  zIndex={layout.zIndex}
                  concealed={!metadata.showPreviews || Boolean(layout.hidePreview)}
                  selected={selectedCardId === entry.id || selectedMulti.has(entry.id)}
                  dragging={draggingCardIds.has(entry.id)}
                  isCut={cutCardIds.has(entry.id)}
                  mergeReady={mergeReadyCardId === entry.id}
                  resolvedThumbnailUrl={pdfThumbMap[entry.id]}
                  editingNote={editingNoteCardId === entry.id}
                  editingName={renamingCardId === entry.id}
                  onCommitNote={(content) => void handleSaveNote(entry.id, content)}
                  onCancelEditNote={() => setEditingNoteCardId(null)}
                  onCommitRename={(nextName) => void handleCommitRename(entry, nextName)}
                  onCancelRename={() => setRenamingCardId(null)}
                  onPointerDown={(e) => handleLooseCardPointerDown(e, entry)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    void handleOpenEntry(entry);
                  }}
                  onContextMenu={(e) => {
                    setFocusedStackId(null);
                    const useMulti =
                      selectedMulti.size >= 2 && selectedMulti.has(entry.id);
                    if (!selectedMulti.has(entry.id)) {
                      setSelectedMulti(new Set());
                      setSelectedCardId(entry.id);
                    }
                    const targetEntries = useMulti
                      ? Array.from(selectedMulti)
                          .map((id) => entryMap.get(id))
                          .filter((item): item is FileEntry => Boolean(item))
                      : [entry];
                    openCardContextMenu(
                      e,
                      { kind: "loose-card", cardId: entry.id },
                      targetEntries
                    );
                  }}
                />
              );
            })}
          </>
        )}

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

        <FilingCabinetBar
          cabinets={settings.pinnedCabinets}
          visible={isDraggingAny}
          activeCabinetId={activeCabinetId}
          draggingCount={
            draggingStackId
              ? visibleStacks.find((s) => s.id === draggingStackId)?.members.length ?? 0
              : draggingCardIds.size > 0
                ? draggingCardIds.size
                : nudgingCardId
                  ? 1
                  : 0
          }
          draggingStackLabel={
            draggingStackId
              ? visibleStacks.find((s) => s.id === draggingStackId)?.label ?? null
              : null
          }
          ctrlHeld={dragModifiers.ctrl}
          shiftHeld={dragModifiers.shift}
        />

        <CabinetsPopover
          open={cabinetsOpen}
          cabinets={settings.pinnedCabinets}
          stackPalette={activeTheme.stackPalette}
          onPickAndAddCabinet={handlePickAndAddCabinet}
          onAddManualCabinet={handleAddManualCabinet}
          onRenameCabinet={handleRenameCabinet}
          onCycleCabinetColor={handleCycleCabinetColor}
          onRemoveCabinet={handleRemoveCabinet}
          onOpenCabinet={(cab) => void handleOpenCabinet(cab)}
        />

        <DrawerPanel
          open={drawerOpen}
          drawerEntries={drawerEntries}
          looseDeskCount={looseEntries.length}
          pdfThumbMap={pdfThumbMap}
          onPlaceOnDesk={handlePlaceFromDrawer}
          onPeek={(id) => setPeekCardId(id)}
          onTrash={(entry) => void handleTrashCard(entry)}
          onStartTriage={() => {
            setDrawerOpen(false);
            setTriageOpen(true);
          }}
          onOpenAiOrganize={() => {
            setDrawerOpen(false);
            setAiOrganizeOpen(true);
          }}
          onSweepStale30d={handleSweepStale30d}
          onSweepAllLoose={handleSweepAllLoose}
          onClose={() => setDrawerOpen(false)}
        />

        <SnoozedDrawer
          open={snoozedOpen}
          snoozedStacks={snoozedStacks}
          onWakeStack={handleWakeStack}
          onClose={() => setSnoozedOpen(false)}
        />

        <SettingsPopover
          open={settingsOpen}
          rootPath={deskInfo.rootPath}
          itemCount={entries.length}
          cloudOnlyCount={cloudOnlyCount}
          mode={backend.mode}
          settings={settings}
          showPreviews={metadata.showPreviews}
          themes={allThemes}
          activeThemeId={activeTheme.id}
          onSaveSettings={handleSaveSettings}
          onTogglePreviews={handleTogglePreviews}
          onRepackDesk={handleRepackLooseCards}
          onSelectTheme={handleSelectTheme}
          onImportTheme={handleImportTheme}
          onDeleteCustomTheme={handleDeleteCustomTheme}
          onNotify={notify}
          onClose={() => setSettingsOpen(false)}
        />

        <SnoozePickerModal
          stack={snoozePickerStack}
          onConfirm={handleConfirmSnooze}
          onClose={() => setSnoozePickerStackId(null)}
        />

        <PeekModal
          entry={peekEntry}
          loadFileBase64={(entry) => backend.readFileBase64(entry)}
          onClose={() => setPeekCardId(null)}
          onOpenExternal={(entry) => void backend.openEntry(entry).then(notify)}
          onSaveNote={(id, content) => void handleSaveNote(id, content)}
        />

        <TriageModal
          open={triageOpen}
          queue={drawerEntries.length > 0 ? drawerEntries : looseEntries}
          stacks={visibleStacks}
          desktopFolders={desktopFolders}
          pinnedCabinets={settings.pinnedCabinets}
          loadFileBase64={(entry) => backend.readFileBase64(entry)}
          onAddToStack={(entry, stackId) => {
            const st = metadata.stacks.find((s) => s.id === stackId);
            commitMetadata((m) => addDrawerCardToStack(m, entry.id, stackId));
            if (st) notify(`Added "${entry.fileName}" to "${st.label}"`);
          }}
          onCreateStackWithItem={(entry, label) => {
            const color =
              activeTheme.stackPalette[
                metadata.stacks.length % activeTheme.stackPalette.length
              ] ?? DEFAULT_STACK_PALETTE[0];
            commitMetadata(
              (m) =>
                createStackFromDrawerCard(
                  m,
                  entry.id,
                  label,
                  color,
                  viewportRef.current,
                  dimsRef.current
                ).metadata
            );
            notify(`Created stack "${label}" with "${entry.fileName}"`);
          }}
          onMoveToFolder={handleMoveFileToFolder}
          onMoveToCabinet={(entry, cab) =>
            handleTransferEntries([entry], cab.path, "move", null)
          }
          onKeepOnDesk={(entry) => handlePlaceFromDrawer(entry.id)}
          onOpenExternal={(entry) => void backend.openEntry(entry).then(notify)}
          onTrash={handleTrashCard}
          onClose={() => setTriageOpen(false)}
        />

        <AiOrganizeModal
          open={aiOrganizeOpen}
          unstackedEntries={unstackedEntries}
          existingStackLabels={visibleStacks.map((s) => s.label)}
          stackPalette={activeTheme.stackPalette}
          onApplyPlan={handleApplyAiPlan}
          onClose={() => setAiOrganizeOpen(false)}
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
            <span>{toast.message}</span>
            {toast.undoRecords && toast.undoRecords.length > 0 && (
              <button
                type="button"
                className="toast-action-btn"
                onClick={() => void handleUndoFileTransfer(toast.undoRecords!)}
              >
                Undo Move
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
