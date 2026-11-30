import type {
  CardDimensions,
  DeskMetadata,
  LegacyDeskMetadataV1,
  StackData,
  StackMemberLayout,
} from "../backend/types";
import { DEFAULT_THEME_ID } from "../theme/presets";

export type ZDirection = "forward" | "backward" | "front" | "back";

export interface ViewportSize {
  width: number;
  height: number;
}

export interface DeskHistory {
  past: DeskMetadata[];
  present: DeskMetadata;
  future: DeskMetadata[];
}

const MAX_HISTORY = 40;
export const PULL_OUT_THRESHOLD = 128;
export const DESK_PAD_X = 16;
export const DESK_PAD_TOP = 16;
export const DESK_PAD_BOTTOM = 16;
export const STACK_PAD_TOP = 44;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/** Round normalized coordinate cleanly to 5 decimal places for crisp JSON diffs. */
export function roundNorm(n: number): number {
  return Math.round(clamp(n, 0, 1) * 100_000) / 100_000;
}

export function normToCardPx(
  nx: number,
  ny: number,
  viewport: ViewportSize,
  cardW: number,
  cardH: number
): { x: number; y: number } {
  const usableW = Math.max(1, viewport.width - cardW - DESK_PAD_X * 2);
  const usableH = Math.max(1, viewport.height - cardH - DESK_PAD_TOP - DESK_PAD_BOTTOM);
  return {
    x: Math.round(DESK_PAD_X + clamp(nx, 0, 1) * usableW),
    y: Math.round(DESK_PAD_TOP + clamp(ny, 0, 1) * usableH),
  };
}

export function cardPxToNorm(
  px: number,
  py: number,
  viewport: ViewportSize,
  cardW: number,
  cardH: number
): { x: number; y: number } {
  const usableW = Math.max(1, viewport.width - cardW - DESK_PAD_X * 2);
  const usableH = Math.max(1, viewport.height - cardH - DESK_PAD_TOP - DESK_PAD_BOTTOM);
  return {
    x: roundNorm((px - DESK_PAD_X) / usableW),
    y: roundNorm((py - DESK_PAD_TOP) / usableH),
  };
}

export function getStackFootprint(
  stack: StackData,
  dims: CardDimensions
): { width: number; height: number } {
  const maxDx = stack.members.reduce((m, it) => Math.max(m, it.dx), 0);
  const maxDy = stack.members.reduce((m, it) => Math.max(m, it.dy), 0);
  return {
    width: dims.width + Math.max(0, maxDx),
    height: dims.height + Math.max(0, maxDy),
  };
}

export function normToStackPx(
  stack: StackData,
  viewport: ViewportSize,
  dims: CardDimensions
): { x: number; y: number } {
  const fp = getStackFootprint(stack, dims);
  const usableW = Math.max(1, viewport.width - fp.width - DESK_PAD_X * 2);
  const usableH = Math.max(1, viewport.height - fp.height - STACK_PAD_TOP - DESK_PAD_BOTTOM);
  return {
    x: Math.round(DESK_PAD_X + clamp(stack.x, 0, 1) * usableW),
    y: Math.round(STACK_PAD_TOP + clamp(stack.y, 0, 1) * usableH),
  };
}

export function stackPxToNorm(
  px: number,
  py: number,
  stack: StackData,
  viewport: ViewportSize,
  dims: CardDimensions
): { x: number; y: number } {
  const fp = getStackFootprint(stack, dims);
  const usableW = Math.max(1, viewport.width - fp.width - DESK_PAD_X * 2);
  const usableH = Math.max(1, viewport.height - fp.height - STACK_PAD_TOP - DESK_PAD_BOTTOM);
  return {
    x: roundNorm((px - DESK_PAD_X) / usableW),
    y: roundNorm((py - STACK_PAD_TOP) / usableH),
  };
}

/**
 * Packs any number of loose cards (e.g. 105 existing Desktop files) cleanly inside
 * the visible viewport (0..1) with ZERO scrolling and ZERO off-screen items.
 */
export function packEntriesIntoNormalizedLayout(
  entryIds: string[],
  viewport: ViewportSize,
  dims: CardDimensions
): DeskMetadata["cards"] {
  const count = entryIds.length;
  const cards: DeskMetadata["cards"] = {};
  if (count === 0) return cards;

  const gapX = 10;
  const gapY = 10;
  const usableW = Math.max(dims.width + 1, viewport.width - DESK_PAD_X * 2);
  const usableH = Math.max(dims.height + 1, viewport.height - DESK_PAD_TOP - DESK_PAD_BOTTOM);

  const comfortableCols = Math.max(1, Math.floor((usableW + gapX) / (dims.width + gapX)));
  const comfortableRows = Math.max(1, Math.floor((usableH + gapY) / (dims.height + gapY)));

  if (count <= comfortableCols * comfortableRows) {
    // Everything fits cleanly with comfortable gaps and zero overlap.
    entryIds.forEach((id, idx) => {
      const col = idx % comfortableCols;
      const row = Math.floor(idx / comfortableCols);
      const px = DESK_PAD_X + col * (dims.width + gapX);
      const py = DESK_PAD_TOP + row * (dims.height + gapY);
      const norm = cardPxToNorm(px, py, viewport, dims.width, dims.height);
      cards[id] = { x: norm.x, y: norm.y, zIndex: idx + 1 };
    });
    return cards;
  }

  // Dense screen (e.g. 120+ unstacked files on a compact laptop): pack proportionally across 0..1
  // so every single file stays visible on screen with zero scrolling.
  const aspect = usableW / Math.max(1, usableH);
  const cols = Math.max(comfortableCols, Math.ceil(Math.sqrt(count * aspect)));
  const rows = Math.max(1, Math.ceil(count / cols));

  entryIds.forEach((id, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const nx = cols === 1 ? 0 : roundNorm(col / (cols - 1));
    const ny = rows === 1 ? 0 : roundNorm(row / (rows - 1));
    cards[id] = { x: nx, y: ny, zIndex: idx + 1 };
  });

  return cards;
}

/**
 * Ensures metadata is upgraded to version 2 (normalized 0..1 coordinates).
 * Also recovers legacy v1 layouts where the old 5-column grid pushed files off-screen.
 */
export function ensureNormalizedMetadata(
  raw: DeskMetadata | LegacyDeskMetadataV1 | null,
  rootPath: string,
  entryIds: string[],
  viewport: ViewportSize,
  dims: CardDimensions
): DeskMetadata {
  if (!raw) {
    return {
      version: 2,
      deskPath: rootPath,
      activeThemeId: DEFAULT_THEME_ID,
      showPreviews: true,
      cards: packEntriesIntoNormalizedLayout(entryIds, viewport, dims),
      stacks: [],
    };
  }

  if (raw.version === 2) {
    return raw;
  }

  // Migrate legacy v1 pixel coordinates into normalized 0..1 coordinates.
  const v1Cards = raw.cards ?? {};
  const v1Entries = Object.entries(v1Cards);
  const offScreenCount = v1Entries.filter(
    ([, c]) => c.y > viewport.height - dims.height || c.x > viewport.width - dims.width
  ).length;

  let nextCards: DeskMetadata["cards"];
  if (offScreenCount > 0 && raw.stacks.length === 0) {
    // Old 5-column default pushed cards off the bottom — cleanly re-pack all loose items into viewport!
    nextCards = packEntriesIntoNormalizedLayout(
      v1Entries.map(([id]) => id),
      viewport,
      dims
    );
  } else {
    nextCards = {};
    for (const [id, layout] of v1Entries) {
      const norm = cardPxToNorm(layout.x, layout.y, viewport, dims.width, dims.height);
      nextCards[id] = { ...layout, x: norm.x, y: norm.y };
    }
  }

  const nextStacks: StackData[] = raw.stacks.map((st) => {
    const norm = stackPxToNorm(st.x, st.y, st, viewport, dims);
    return { ...st, x: norm.x, y: norm.y };
  });

  return {
    version: 2,
    deskPath: raw.deskPath || rootPath,
    activeThemeId: raw.activeThemeId || DEFAULT_THEME_ID,
    showPreviews: raw.showPreviews ?? true,
    cards: nextCards,
    stacks: nextStacks,
  };
}

export function createHistory(initial: DeskMetadata): DeskHistory {
  return { past: [], present: initial, future: [] };
}

export function pushMetadata(history: DeskHistory, next: DeskMetadata): DeskHistory {
  if (next === history.present) return history;
  const past = [...history.past, history.present];
  if (past.length > MAX_HISTORY) past.shift();
  return { past, present: next, future: [] };
}

export function replaceMetadata(history: DeskHistory, next: DeskMetadata): DeskHistory {
  return { ...history, present: next };
}

export function undoHistory(history: DeskHistory): DeskHistory {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future].slice(0, MAX_HISTORY),
  };
}

export function redoHistory(history: DeskHistory): DeskHistory {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY),
    present: next,
    future: history.future.slice(1),
  };
}

export function getMaxDeskZ(meta: DeskMetadata): number {
  let max = 1;
  for (const layout of Object.values(meta.cards)) {
    if (layout.zIndex > max) max = layout.zIndex;
  }
  for (const stack of meta.stacks) {
    if (stack.snoozedUntilMs === null && stack.zIndex > max) max = stack.zIndex;
  }
  return max;
}

export function findCardStack(
  meta: DeskMetadata,
  cardId: string
): { stack: StackData; member: StackMemberLayout } | null {
  for (const stack of meta.stacks) {
    const member = stack.members.find((m) => m.cardId === cardId);
    if (member) return { stack, member };
  }
  return null;
}

export function bringLooseCardToFront(meta: DeskMetadata, cardId: string): DeskMetadata {
  const existing = meta.cards[cardId];
  if (!existing) return meta;
  const maxZ = getMaxDeskZ(meta);
  if (existing.zIndex === maxZ) return meta;
  return {
    ...meta,
    cards: { ...meta.cards, [cardId]: { ...existing, zIndex: maxZ + 1 } },
  };
}

export function bringLooseCardsToFront(meta: DeskMetadata, cardIds: string[]): DeskMetadata {
  let maxZ = getMaxDeskZ(meta);
  const nextCards = { ...meta.cards };
  let changed = false;
  for (const id of cardIds) {
    if (nextCards[id]) {
      maxZ += 1;
      nextCards[id] = { ...nextCards[id], zIndex: maxZ };
      changed = true;
    }
  }
  return changed ? { ...meta, cards: nextCards } : meta;
}

export function bringStackToFront(meta: DeskMetadata, stackId: string): DeskMetadata {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack) return meta;
  const maxZ = getMaxDeskZ(meta);
  if (stack.zIndex === maxZ) return meta;
  return {
    ...meta,
    stacks: meta.stacks.map((s) =>
      s.id === stackId ? { ...s, zIndex: maxZ + 1 } : s
    ),
  };
}

export function moveLooseCard(
  meta: DeskMetadata,
  cardId: string,
  nx: number,
  ny: number
): DeskMetadata {
  const prev = meta.cards[cardId] ?? { x: nx, y: ny, zIndex: getMaxDeskZ(meta) + 1 };
  return {
    ...meta,
    cards: {
      ...meta.cards,
      [cardId]: { ...prev, x: roundNorm(nx), y: roundNorm(ny) },
    },
  };
}

export function moveLooseCardsBatch(
  meta: DeskMetadata,
  positions: Record<string, { x: number; y: number }>
): DeskMetadata {
  const nextCards = { ...meta.cards };
  for (const [id, pos] of Object.entries(positions)) {
    const prev = nextCards[id];
    if (!prev) continue;
    nextCards[id] = { ...prev, x: roundNorm(pos.x), y: roundNorm(pos.y) };
  }
  return { ...meta, cards: nextCards };
}

export function moveStack(
  meta: DeskMetadata,
  stackId: string,
  nx: number,
  ny: number
): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) =>
      s.id === stackId ? { ...s, x: roundNorm(nx), y: roundNorm(ny) } : s
    ),
  };
}

export function groupLooseCardsIntoStack(
  meta: DeskMetadata,
  cardIds: string[],
  options: {
    id?: string;
    label?: string;
    color: string;
    anchorNx?: number;
    anchorNy?: number;
    dropPixelOffsets?: Record<string, { dx: number; dy: number }>;
  }
): { metadata: DeskMetadata; stackId: string } {
  const uniqueIds = Array.from(new Set(cardIds)).filter((id) => Boolean(meta.cards[id]));
  if (uniqueIds.length < 2) {
    return { metadata: meta, stackId: "" };
  }

  const ordered = [...uniqueIds].sort(
    (a, b) => (meta.cards[a]?.zIndex ?? 0) - (meta.cards[b]?.zIndex ?? 0)
  );

  const baseLayout = meta.cards[ordered[0]];
  const anchorNx = roundNorm(options.anchorNx ?? baseLayout.x);
  const anchorNy = roundNorm(options.anchorNy ?? baseLayout.y);

  const members: StackMemberLayout[] = ordered.map((cardId, idx) => {
    const custom = options.dropPixelOffsets?.[cardId];
    let dx = idx * 20;
    let dy = idx * 20;
    if (custom && idx > 0) {
      dx = clamp(Math.round(custom.dx), -20, 76);
      dy = clamp(Math.round(custom.dy), -16, 76);
      if (Math.hypot(dx, dy) < 10) {
        dx = idx * 20;
        dy = idx * 20;
      }
    }
    return {
      cardId,
      dx,
      dy,
      zIndex: idx + 1,
      tabX: 32 + (idx % 6) * 136,
      tabY: 72 + Math.floor(idx / 6) * 150,
    };
  });

  const nextCards = { ...meta.cards };
  for (const id of ordered) delete nextCards[id];

  const stackId = options.id ?? `stack-${Date.now().toString(36)}`;
  const newStack: StackData = {
    id: stackId,
    label: options.label ?? "New Stack",
    color: options.color,
    x: anchorNx,
    y: anchorNy,
    zIndex: getMaxDeskZ(meta) + 1,
    hidePreviews: false,
    snoozedUntilMs: null,
    subfolderBackedPath: null,
    members,
  };

  return {
    stackId,
    metadata: {
      ...meta,
      cards: nextCards,
      stacks: [...meta.stacks, newStack],
    },
  };
}

export function addLooseCardsToStack(
  meta: DeskMetadata,
  cardIds: string[],
  stackId: string,
  baseRelDx: number,
  baseRelDy: number
): DeskMetadata {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack) return meta;

  const validIds = Array.from(new Set(cardIds)).filter((id) => Boolean(meta.cards[id]));
  if (validIds.length === 0) return meta;

  const nextCards = { ...meta.cards };
  for (const id of validIds) delete nextCards[id];

  let maxMemberZ = stack.members.reduce((m, item) => Math.max(m, item.zIndex), 0);
  const existingCount = stack.members.length;
  const addedMembers: StackMemberLayout[] = validIds.map((cardId, i) => {
    maxMemberZ += 1;
    const idx = existingCount + i;
    return {
      cardId,
      dx: clamp(Math.round(baseRelDx + i * 16), -20, 88),
      dy: clamp(Math.round(baseRelDy + i * 16), -16, 88),
      zIndex: maxMemberZ,
      tabX: 32 + (idx % 6) * 136,
      tabY: 72 + Math.floor(idx / 6) * 150,
    };
  });

  return {
    ...meta,
    cards: nextCards,
    stacks: meta.stacks.map((s) =>
      s.id === stackId
        ? {
            ...s,
            zIndex: getMaxDeskZ(meta) + 1,
            members: [...s.members, ...addedMembers],
          }
        : s
    ),
  };
}

export function addLooseCardToStack(
  meta: DeskMetadata,
  cardId: string,
  stackId: string,
  relDx: number,
  relDy: number
): DeskMetadata {
  return addLooseCardsToStack(meta, [cardId], stackId, relDx, relDy);
}

/** Nudge a peeking card inside a focused Stack WITHOUT changing its layer zIndex. */
export function nudgeStackMember(
  meta: DeskMetadata,
  stackId: string,
  cardId: string,
  dx: number,
  dy: number
): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) => {
      if (s.id !== stackId) return s;
      return {
        ...s,
        members: s.members.map((m) =>
          m.cardId === cardId ? { ...m, dx: Math.round(dx), dy: Math.round(dy) } : m
        ),
      };
    }),
  };
}

export function detachStackMember(
  meta: DeskMetadata,
  stackId: string,
  cardId: string,
  worldNx: number,
  worldNy: number,
  viewport: ViewportSize,
  dims: CardDimensions
): { metadata: DeskMetadata; dissolved: boolean } {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack) return { metadata: meta, dissolved: false };

  const remaining = stack.members.filter((m) => m.cardId !== cardId);
  const maxZ = getMaxDeskZ(meta);
  const nextCards = {
    ...meta.cards,
    [cardId]: { x: roundNorm(worldNx), y: roundNorm(worldNy), zIndex: maxZ + 1 },
  };

  if (remaining.length <= 1) {
    if (remaining.length === 1) {
      const last = remaining[0];
      const stPx = normToStackPx(stack, viewport, dims);
      const lastNorm = cardPxToNorm(
        stPx.x + last.dx,
        stPx.y + last.dy,
        viewport,
        dims.width,
        dims.height
      );
      nextCards[last.cardId] = { x: lastNorm.x, y: lastNorm.y, zIndex: maxZ };
    }
    return {
      dissolved: true,
      metadata: {
        ...meta,
        cards: nextCards,
        stacks: meta.stacks.filter((s) => s.id !== stackId),
      },
    };
  }

  return {
    dissolved: false,
    metadata: {
      ...meta,
      cards: nextCards,
      stacks: meta.stacks.map((s) =>
        s.id === stackId ? { ...s, members: remaining } : s
      ),
    },
  };
}

export function ungroupStack(
  meta: DeskMetadata,
  stackId: string,
  viewport: ViewportSize,
  dims: CardDimensions
): DeskMetadata {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack) return meta;

  const baseZ = getMaxDeskZ(meta);
  const stPx = normToStackPx(stack, viewport, dims);
  const sorted = [...stack.members].sort((a, b) => a.zIndex - b.zIndex);
  const nextCards = { ...meta.cards };

  sorted.forEach((member, idx) => {
    const norm = cardPxToNorm(
      stPx.x + member.dx,
      stPx.y + member.dy,
      viewport,
      dims.width,
      dims.height
    );
    nextCards[member.cardId] = { x: norm.x, y: norm.y, zIndex: baseZ + idx + 1 };
  });

  return {
    ...meta,
    cards: nextCards,
    stacks: meta.stacks.filter((s) => s.id !== stackId),
  };
}

export function tidyStack(meta: DeskMetadata, stackId: string): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) => {
      if (s.id !== stackId) return s;
      const ordered = [...s.members].sort((a, b) => a.zIndex - b.zIndex);
      const tidyMap = new Map<string, { dx: number; dy: number; zIndex: number }>();
      ordered.forEach((m, idx) => {
        tidyMap.set(m.cardId, { dx: idx * 20, dy: idx * 20, zIndex: idx + 1 });
      });
      return {
        ...s,
        members: s.members.map((m) => {
          const t = tidyMap.get(m.cardId)!;
          return { ...m, dx: t.dx, dy: t.dy, zIndex: t.zIndex };
        }),
      };
    }),
  };
}

export function renameStack(
  meta: DeskMetadata,
  stackId: string,
  label: string
): DeskMetadata {
  const trimmed = label.trim() || "Untitled Stack";
  return {
    ...meta,
    stacks: meta.stacks.map((s) => (s.id === stackId ? { ...s, label: trimmed } : s)),
  };
}

export function setStackColor(
  meta: DeskMetadata,
  stackId: string,
  color: string
): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) => (s.id === stackId ? { ...s, color } : s)),
  };
}

export function toggleStackPreviews(meta: DeskMetadata, stackId: string): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) =>
      s.id === stackId ? { ...s, hidePreviews: !s.hidePreviews } : s
    ),
  };
}

export function toggleLooseCardPreview(meta: DeskMetadata, cardId: string): DeskMetadata {
  const existing = meta.cards[cardId];
  if (!existing) return meta;
  return {
    ...meta,
    cards: {
      ...meta.cards,
      [cardId]: { ...existing, hidePreview: !existing.hidePreview },
    },
  };
}

export function moveStackMemberInTab(
  meta: DeskMetadata,
  stackId: string,
  cardId: string,
  tabX: number,
  tabY: number
): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) => {
      if (s.id !== stackId) return s;
      return {
        ...s,
        members: s.members.map((m) =>
          m.cardId === cardId ? { ...m, tabX: Math.round(tabX), tabY: Math.round(tabY) } : m
        ),
      };
    }),
  };
}

export function addCardToStackInTab(
  meta: DeskMetadata,
  stackId: string,
  cardId: string,
  tabX: number,
  tabY: number
): DeskMetadata {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack) return meta;
  const maxMemberZ = stack.members.reduce((m, item) => Math.max(m, item.zIndex), 0);
  const idx = stack.members.length;
  const nextCards = { ...meta.cards };
  delete nextCards[cardId];

  return {
    ...meta,
    cards: nextCards,
    stacks: meta.stacks.map((s) =>
      s.id === stackId
        ? {
            ...s,
            members: [
              ...s.members,
              {
                cardId,
                dx: clamp(idx * 20, 0, 88),
                dy: clamp(idx * 20, 0, 88),
                zIndex: maxMemberZ + 1,
                tabX: Math.round(tabX),
                tabY: Math.round(tabY),
              },
            ],
          }
        : s
    ),
  };
}

export function snoozeStack(
  meta: DeskMetadata,
  stackId: string,
  untilMs: number
): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) =>
      s.id === stackId ? { ...s, snoozedUntilMs: untilMs } : s
    ),
  };
}

export function wakeStack(
  meta: DeskMetadata,
  stackId: string,
  centerNx = 0.48,
  centerNy = 0.46
): DeskMetadata {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack) return meta;
  const maxZ = getMaxDeskZ(meta);
  return {
    ...meta,
    stacks: meta.stacks.map((s) =>
      s.id === stackId
        ? {
            ...s,
            snoozedUntilMs: null,
            x: roundNorm(centerNx),
            y: roundNorm(centerNy),
            zIndex: maxZ + 1,
          }
        : s
    ),
  };
}

export function wakeExpiredStacks(
  meta: DeskMetadata,
  nowMs: number
): { metadata: DeskMetadata; wokenLabels: string[] } {
  const expired = meta.stacks.filter(
    (s) => s.snoozedUntilMs !== null && s.snoozedUntilMs <= nowMs
  );
  if (expired.length === 0) return { metadata: meta, wokenLabels: [] };

  let next = meta;
  const wokenLabels: string[] = [];
  expired.forEach((st, idx) => {
    const jitter = idx * 0.03;
    next = wakeStack(next, st.id, 0.48 + jitter, 0.46 + jitter);
    wokenLabels.push(st.label);
  });

  return { metadata: next, wokenLabels };
}

export function removeCardFromDesk(
  meta: DeskMetadata,
  cardId: string,
  viewport: ViewportSize = { width: 1440, height: 900 },
  dims: CardDimensions = {
    width: 96,
    height: 112,
    noteWidth: 96,
    noteHeight: 96,
    shortcutWidth: 88,
    shortcutHeight: 96,
  }
): DeskMetadata {
  if (meta.cards[cardId]) {
    const nextCards = { ...meta.cards };
    delete nextCards[cardId];
    return { ...meta, cards: nextCards };
  }

  const found = findCardStack(meta, cardId);
  if (!found) return meta;
  const { stack } = found;
  const remaining = stack.members.filter((m) => m.cardId !== cardId);
  const nextCards = { ...meta.cards };
  const maxZ = getMaxDeskZ(meta);

  if (remaining.length <= 1) {
    if (remaining.length === 1) {
      const last = remaining[0];
      const stPx = normToStackPx(stack, viewport, dims);
      const norm = cardPxToNorm(
        stPx.x + last.dx,
        stPx.y + last.dy,
        viewport,
        dims.width,
        dims.height
      );
      nextCards[last.cardId] = { x: norm.x, y: norm.y, zIndex: maxZ + 1 };
    }
    return {
      ...meta,
      cards: nextCards,
      stacks: meta.stacks.filter((s) => s.id !== stack.id),
    };
  }

  return {
    ...meta,
    stacks: meta.stacks.map((s) =>
      s.id === stack.id ? { ...s, members: remaining } : s
    ),
  };
}

/**
 * Reconciles live filesystem entries with saved normalized DeskMetadata:
 * - New files detected externally land quietly near the center of the Desk (0.5, 0.5).
 * - Externally deleted/moved files are pruned cleanly.
 */
export function reconcileEntriesWithMetadata(
  meta: DeskMetadata,
  entryIds: string[],
  viewport: ViewportSize,
  dims: CardDimensions
): { metadata: DeskMetadata; addedCount: number; removedCount: number } {
  const validIds = new Set(entryIds);
  let next = meta;
  let removedCount = 0;

  for (const cardId of Object.keys(next.cards)) {
    if (!validIds.has(cardId)) {
      next = removeCardFromDesk(next, cardId, viewport, dims);
      removedCount += 1;
    }
  }

  const stackedIdsToRemove: string[] = [];
  for (const st of next.stacks) {
    for (const m of st.members) {
      if (!validIds.has(m.cardId)) stackedIdsToRemove.push(m.cardId);
    }
  }
  for (const cardId of stackedIdsToRemove) {
    next = removeCardFromDesk(next, cardId, viewport, dims);
    removedCount += 1;
  }

  const tracked = new Set<string>(Object.keys(next.cards));
  for (const st of next.stacks) {
    for (const m of st.members) tracked.add(m.cardId);
  }

  const newIds = entryIds.filter((id) => !tracked.has(id));
  if (newIds.length > 0) {
    let maxZ = getMaxDeskZ(next);
    const nextCards = { ...next.cards };
    newIds.forEach((id, idx) => {
      maxZ += 1;
      const dxPx = ((idx % 4) - 1.5) * 24;
      const dyPx = Math.floor(idx / 4) * 20 + (idx % 3) * 10;
      const norm = cardPxToNorm(
        viewport.width / 2 - dims.width / 2 + dxPx,
        viewport.height / 2 - dims.height / 2 + dyPx,
        viewport,
        dims.width,
        dims.height
      );
      nextCards[id] = { x: norm.x, y: norm.y, zIndex: maxZ };
    });
    next = { ...next, cards: nextCards };
  }

  return { metadata: next, addedCount: newIds.length, removedCount };
}

/**
 * Selects a contiguous range of loose cards between anchorId and targetId
 * using visual reading order (top-to-bottom rows, left-to-right within rows).
 */
export function getReadingOrderRange(
  meta: DeskMetadata,
  looseIds: string[],
  anchorId: string,
  targetId: string
): string[] {
  const rowBucket = 0.06; // ~6% height band groups cards sitting on the same visual row
  const ordered = looseIds
    .filter((id) => Boolean(meta.cards[id]))
    .sort((a, b) => {
      const la = meta.cards[a];
      const lb = meta.cards[b];
      const ra = Math.round(la.y / rowBucket);
      const rb = Math.round(lb.y / rowBucket);
      if (ra !== rb) return ra - rb;
      return la.x - lb.x;
    });

  const start = ordered.indexOf(anchorId);
  const end = ordered.indexOf(targetId);
  if (start === -1 || end === -1) return [targetId];
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  return ordered.slice(lo, hi + 1);
}

function reorderListByDirection<T>(list: T[], index: number, direction: ZDirection): T[] {
  if (index < 0 || index >= list.length || list.length <= 1) return list;
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  if (direction === "front") copy.push(item);
  else if (direction === "back") copy.unshift(item);
  else if (direction === "forward") copy.splice(Math.min(copy.length, index + 1), 0, item);
  else copy.splice(Math.max(0, index - 1), 0, item);
  return copy;
}

export function reorderStackMemberZ(
  meta: DeskMetadata,
  stackId: string,
  cardId: string,
  direction: ZDirection
): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) => {
      if (s.id !== stackId) return s;
      const sorted = [...s.members].sort((a, b) => a.zIndex - b.zIndex);
      const idx = sorted.findIndex((m) => m.cardId === cardId);
      if (idx === -1) return s;
      const reordered = reorderListByDirection(sorted, idx, direction);
      const zMap = new Map<string, number>();
      reordered.forEach((m, i) => zMap.set(m.cardId, i + 1));
      return {
        ...s,
        members: s.members.map((m) => ({ ...m, zIndex: zMap.get(m.cardId) ?? m.zIndex })),
      };
    }),
  };
}

export type DeskObjectRef =
  | { kind: "card"; id: string }
  | { kind: "stack"; id: string };

export function reorderDeskObjectZ(
  meta: DeskMetadata,
  target: DeskObjectRef,
  direction: ZDirection
): DeskMetadata {
  type Entry = { kind: "card" | "stack"; id: string; zIndex: number };
  const items: Entry[] = [
    ...Object.entries(meta.cards).map(([id, layout]) => ({
      kind: "card" as const,
      id,
      zIndex: layout.zIndex,
    })),
    ...meta.stacks
      .filter((s) => s.snoozedUntilMs === null)
      .map((s) => ({ kind: "stack" as const, id: s.id, zIndex: s.zIndex })),
  ].sort((a, b) => a.zIndex - b.zIndex);

  const idx = items.findIndex((i) => i.kind === target.kind && i.id === target.id);
  if (idx === -1) return meta;

  const reordered = reorderListByDirection(items, idx, direction);
  const cardZ = new Map<string, number>();
  const stackZ = new Map<string, number>();
  reordered.forEach((entry, i) => {
    const z = i + 1;
    if (entry.kind === "card") cardZ.set(entry.id, z);
    else stackZ.set(entry.id, z);
  });

  const nextCards = { ...meta.cards };
  for (const [id, z] of cardZ.entries()) {
    nextCards[id] = { ...nextCards[id], zIndex: z };
  }

  return {
    ...meta,
    cards: nextCards,
    stacks: meta.stacks.map((s) => (stackZ.has(s.id) ? { ...s, zIndex: stackZ.get(s.id)! } : s)),
  };
}

export function getZPositionBounds(
  meta: DeskMetadata,
  target: { kind: "stack-member"; stackId: string; cardId: string } | DeskObjectRef
): { isFront: boolean; isBack: boolean } {
  if (target.kind === "stack-member") {
    const stack = meta.stacks.find((s) => s.id === target.stackId);
    if (!stack || stack.members.length <= 1) return { isFront: true, isBack: true };
    const sorted = [...stack.members].sort((a, b) => a.zIndex - b.zIndex);
    return {
      isBack: sorted[0].cardId === target.cardId,
      isFront: sorted[sorted.length - 1].cardId === target.cardId,
    };
  }

  const all = [
    ...Object.entries(meta.cards).map(([id, l]) => ({ kind: "card" as const, id, z: l.zIndex })),
    ...meta.stacks
      .filter((s) => s.snoozedUntilMs === null)
      .map((s) => ({ kind: "stack" as const, id: s.id, z: s.zIndex })),
  ].sort((a, b) => a.z - b.z);

  if (all.length <= 1) return { isFront: true, isBack: true };
  return {
    isBack: all[0].kind === target.kind && all[0].id === target.id,
    isFront: all[all.length - 1].kind === target.kind && all[all.length - 1].id === target.id,
  };
}
