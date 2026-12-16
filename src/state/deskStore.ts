import type {
  CardDimensions,
  DeskMetadata,
  FileEntry,
  LegacyDeskMetadataV1,
  StackData,
  StackMemberLayout,
  StackViewMode,
} from "../backend/types";
import { DEFAULT_THEME_ID } from "../theme/presets";

export type ZDirection = "forward" | "backward" | "front" | "back";
export type CursorDirection = "up" | "down" | "left" | "right";

export interface PositionedCard {
  id: string;
  cx: number;
  cy: number;
}

export interface StackMemberRenderPose {
  dx: number;
  dy: number;
  rotation: number;
  visible: boolean;
  depthFromTop: number;
}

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
export const CALM_DESK_INITIAL_LIMIT = 18;

export interface PixelRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function rectsOverlap(a: PixelRect, b: PixelRect, pad = 8): boolean {
  return !(
    a.right + pad <= b.left ||
    b.right + pad <= a.left ||
    a.bottom + pad <= b.top ||
    b.bottom + pad <= a.top
  );
}

export function getDrawerIds(meta: DeskMetadata): string[] {
  return meta.drawerIds ?? [];
}

export function getOccupiedRects(
  meta: DeskMetadata,
  viewport: ViewportSize,
  dims: CardDimensions,
  ignoreCardIds?: Set<string>,
  ignoreStackIds?: Set<string>
): PixelRect[] {
  const rects: PixelRect[] = [];

  for (const [id, layout] of Object.entries(meta.cards)) {
    if (ignoreCardIds?.has(id)) continue;
    const px = normToCardPx(layout.x, layout.y, viewport, dims.width, dims.height);
    rects.push({
      left: px.x,
      top: px.y,
      right: px.x + dims.width,
      bottom: px.y + dims.height,
    });
  }

  for (const stack of meta.stacks) {
    if (stack.snoozedUntilMs !== null) continue;
    if (ignoreStackIds?.has(stack.id)) continue;
    const px = normToStackPx(stack, viewport, dims);
    const fp = getStackFootprint(stack, dims);
    rects.push({
      left: px.x,
      top: Math.max(0, px.y - 34), // include stack label bar
      right: px.x + fp.width,
      bottom: px.y + fp.height,
    });
  }

  return rects;
}

/**
 * Finds the nearest unobstructed normalized (0..1) slot on the Desk so loose
 * cards and waking stacks never silently bury existing items.
 * Returns null if the tabletop has no open space left.
 */
export function findOpenDeskSlot(
  meta: DeskMetadata,
  viewport: ViewportSize,
  dims: CardDimensions,
  options?: {
    boxWidth?: number;
    boxHeight?: number;
    topPad?: number;
    preferPx?: { x: number; y: number };
    extraOccupied?: PixelRect[];
  }
): { x: number; y: number } | null {
  const boxW = options?.boxWidth ?? dims.width;
  const boxH = options?.boxHeight ?? dims.height;
  const topPad = options?.topPad ?? DESK_PAD_TOP;
  const preferX = options?.preferPx?.x ?? (viewport.width - boxW) / 2;
  const preferY = options?.preferPx?.y ?? (viewport.height - boxH) / 2;

  const occupied = [
    ...getOccupiedRects(meta, viewport, dims),
    ...(options?.extraOccupied ?? []),
  ];

  const stepX = Math.max(24, Math.round((boxW + 12) / 2));
  const stepY = Math.max(24, Math.round((boxH + 12) / 2));
  const maxLeft = Math.max(DESK_PAD_X, viewport.width - boxW - DESK_PAD_X);
  const maxTop = Math.max(topPad, viewport.height - boxH - DESK_PAD_BOTTOM);

  const candidates: Array<{ px: number; py: number; dist: number }> = [];
  for (let py = topPad; py <= maxTop; py += stepY) {
    for (let px = DESK_PAD_X; px <= maxLeft; px += stepX) {
      const dist = Math.hypot(px - preferX, py - preferY);
      candidates.push({ px, py, dist });
    }
  }
  candidates.sort((a, b) => a.dist - b.dist);

  for (const c of candidates) {
    const rect: PixelRect = {
      left: c.px,
      top: c.py - (topPad > DESK_PAD_TOP ? 34 : 0),
      right: c.px + boxW,
      bottom: c.py + boxH,
    };
    if (!occupied.some((occ) => rectsOverlap(rect, occ, 8))) {
      const usableW = Math.max(1, viewport.width - boxW - DESK_PAD_X * 2);
      const usableH = Math.max(1, viewport.height - boxH - topPad - DESK_PAD_BOTTOM);
      return {
        x: roundNorm((c.px - DESK_PAD_X) / usableW),
        y: roundNorm((c.py - topPad) / usableH),
      };
    }
  }

  return null;
}

/**
 * Builds a calm initial Desk for a directory:
 * - Keeps up to CALM_DESK_INITIAL_LIMIT most recently modified items neatly arranged with zero overlap.
 * - Tucks any older backlog into the Unsorted Drawer (files remain untouched on disk).
 */
export function buildCalmInitialMetadata(
  entries: FileEntry[],
  rootPath: string,
  viewport: ViewportSize,
  dims: CardDimensions
): { metadata: DeskMetadata; tuckedToDrawer: number } {
  const sortedByRecent = [...entries].sort((a, b) => b.modifiedAtMs - a.modifiedAtMs);
  const onDesk = sortedByRecent.slice(0, CALM_DESK_INITIAL_LIMIT);
  const inDrawer = sortedByRecent.slice(CALM_DESK_INITIAL_LIMIT);

  const cards = packEntriesIntoNormalizedLayout(
    onDesk.map((e) => e.id),
    viewport,
    dims
  );

  return {
    tuckedToDrawer: inDrawer.length,
    metadata: {
      version: 2,
      deskPath: rootPath,
      activeThemeId: DEFAULT_THEME_ID,
      showPreviews: true,
      cards,
      stacks: [],
      drawerIds: inDrawer.map((e) => e.id),
    },
  };
}

/**
 * Detects a cluttered pileup (e.g. many loose cards severely overlapping each other
 * on the tabletop from a legacy migration or overflow) and tidies it calmly:
 * keeps existing Stacks untouched, places the most recent loose cards in clean
 * non-overlapping slots, and tucks excess older cards into the Unsorted Drawer.
 */
export function detectAndRecoverClutteredPileup(
  meta: DeskMetadata,
  entries: FileEntry[],
  viewport: ViewportSize,
  dims: CardDimensions
): { metadata: DeskMetadata; recoveredToDrawer: number } {
  const looseIds = Object.keys(meta.cards);
  if (looseIds.length <= CALM_DESK_INITIAL_LIMIT) {
    return { metadata: meta, recoveredToDrawer: 0 };
  }

  // Count how many loose cards are buried/heavily overlapping another loose card
  const rects = looseIds.map((id) => {
    const l = meta.cards[id];
    const px = normToCardPx(l.x, l.y, viewport, dims.width, dims.height);
    return {
      id,
      left: px.x,
      top: px.y,
      right: px.x + dims.width,
      bottom: px.y + dims.height,
    };
  });

  let severelyOverlapping = 0;
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      if (ox * oy > dims.width * dims.height * 0.35) {
        severelyOverlapping += 1;
        break;
      }
    }
  }

  if (severelyOverlapping < 6) {
    return { metadata: meta, recoveredToDrawer: 0 };
  }

  const entryById = new Map(entries.map((e) => [e.id, e]));
  const sortedLoose = [...looseIds].sort(
    (a, b) => (entryById.get(b)?.modifiedAtMs ?? 0) - (entryById.get(a)?.modifiedAtMs ?? 0)
  );

  const keepOnDesk = sortedLoose.slice(0, CALM_DESK_INITIAL_LIMIT);
  const toDrawer = sortedLoose.slice(CALM_DESK_INITIAL_LIMIT);

  let nextMeta: DeskMetadata = {
    ...meta,
    cards: {},
    drawerIds: Array.from(new Set([...getDrawerIds(meta), ...toDrawer])),
  };

  let z = getMaxDeskZ(nextMeta);
  const placedCards: DeskMetadata["cards"] = {};
  const extraDrawer: string[] = [];

  for (const id of keepOnDesk) {
    const slot = findOpenDeskSlot(nextMeta, viewport, dims, {
      preferPx: { x: DESK_PAD_X, y: DESK_PAD_TOP },
    });
    if (slot) {
      z += 1;
      placedCards[id] = { x: slot.x, y: slot.y, zIndex: z };
      nextMeta = { ...nextMeta, cards: { ...placedCards } };
    } else {
      extraDrawer.push(id);
    }
  }

  const finalDrawer = Array.from(new Set([...getDrawerIds(nextMeta), ...extraDrawer]));
  return {
    recoveredToDrawer: toDrawer.length + extraDrawer.length,
    metadata: {
      ...nextMeta,
      cards: placedCards,
      drawerIds: finalDrawer,
    },
  };
}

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

const STACKED_MAX_VISIBLE_SHEETS = 6;
const STACKED_SHEET_ANGLES = [-0.9, 0.7, -0.6, 0.9, -0.4];

function hashCardId(cardId: string): number {
  let h = 2166136261;
  for (let i = 0; i < cardId.length; i++) {
    h ^= cardId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicUnit(cardId: string, salt = 0): number {
  const h = hashCardId(`${cardId}:${salt}`);
  return (h % 10_000) / 10_000;
}

export function getStackViewMode(stack: StackData): StackViewMode {
  return stack.viewMode ?? "stacked";
}

export function getStackTopCardId(stack: StackData): string | null {
  if (stack.members.length === 0) return null;
  let top = stack.members[0];
  for (let i = 1; i < stack.members.length; i++) {
    if (stack.members[i].zIndex >= top.zIndex) {
      top = stack.members[i];
    }
  }
  return top.cardId;
}

export function isMemberStuckOut(member: StackMemberLayout): boolean {
  return Math.hypot(member.dx, member.dy) >= 52;
}

/**
 * Single source of truth for where each member renders inside a Stack on the Desk.
 * - "stacked": compact physical paper pile (cover at 0,0, up to 5 crisp underlying sheet edges).
 * - "loose": organic askew pile preserving personal offsets & stuck-out peeking cards.
 * - "fanned": crisp diagonal cascade (classic Tidy view).
 */
export function getStackMemberRenderLayout(
  stack: StackData
): Map<string, StackMemberRenderPose> {
  const mode = getStackViewMode(stack);
  const ordered = [...stack.members].sort((a, b) => a.zIndex - b.zIndex);
  const total = ordered.length;
  const poses = new Map<string, StackMemberRenderPose>();

  if (mode === "stacked") {
    ordered.forEach((m, idx) => {
      const depthFromTop = total - 1 - idx;
      if (depthFromTop === 0) {
        poses.set(m.cardId, { dx: 0, dy: 0, rotation: 0, visible: true, depthFromTop: 0 });
      } else if (depthFromTop < STACKED_MAX_VISIBLE_SHEETS) {
        const step = depthFromTop * 3;
        const rot = STACKED_SHEET_ANGLES[(depthFromTop - 1) % STACKED_SHEET_ANGLES.length];
        poses.set(m.cardId, {
          dx: step,
          dy: step,
          rotation: rot,
          visible: true,
          depthFromTop,
        });
      } else {
        const cap = (STACKED_MAX_VISIBLE_SHEETS - 1) * 3;
        poses.set(m.cardId, {
          dx: cap,
          dy: cap,
          rotation: 0,
          visible: false,
          depthFromTop,
        });
      }
    });
    return poses;
  }

  if (mode === "loose") {
    ordered.forEach((m, idx) => {
      const depthFromTop = total - 1 - idx;
      const u = deterministicUnit(m.cardId, 17) * 2 - 1; // -1..1
      const maxAngle = depthFromTop === 0 ? 1.4 : 4.2;
      const rotation = Math.round(u * maxAngle * 10) / 10;
      poses.set(m.cardId, {
        dx: m.dx,
        dy: m.dy,
        rotation,
        visible: true,
        depthFromTop,
      });
    });
    return poses;
  }

  // "fanned"
  ordered.forEach((m, idx) => {
    const depthFromTop = total - 1 - idx;
    poses.set(m.cardId, {
      dx: m.dx,
      dy: m.dy,
      rotation: 0,
      visible: true,
      depthFromTop,
    });
  });
  return poses;
}

export function getStackFootprint(
  stack: StackData,
  dims: CardDimensions
): { width: number; height: number } {
  const poses = getStackMemberRenderLayout(stack);
  let maxDx = 0;
  let maxDy = 0;
  for (const pose of poses.values()) {
    if (!pose.visible) continue;
    if (pose.dx > maxDx) maxDx = pose.dx;
    if (pose.dy > maxDy) maxDy = pose.dy;
  }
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
  // Anchor strictly to base card dimensions (NOT dynamic member maxDx/maxDy)
  // so nudging or pulling a card out of a stack NEVER shifts the stack itself!
  const anchorW = dims.width + 44;
  const anchorH = dims.height + 44;
  const usableW = Math.max(1, viewport.width - anchorW - DESK_PAD_X * 2);
  const usableH = Math.max(1, viewport.height - anchorH - STACK_PAD_TOP - DESK_PAD_BOTTOM);
  return {
    x: Math.round(DESK_PAD_X + clamp(stack.x, 0, 1) * usableW),
    y: Math.round(STACK_PAD_TOP + clamp(stack.y, 0, 1) * usableH),
  };
}

export function stackPxToNorm(
  px: number,
  py: number,
  _stack: StackData,
  viewport: ViewportSize,
  dims: CardDimensions
): { x: number; y: number } {
  const anchorW = dims.width + 44;
  const anchorH = dims.height + 44;
  const usableW = Math.max(1, viewport.width - anchorW - DESK_PAD_X * 2);
  const usableH = Math.max(1, viewport.height - anchorH - STACK_PAD_TOP - DESK_PAD_BOTTOM);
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
  entries: FileEntry[],
  viewport: ViewportSize,
  dims: CardDimensions
): { metadata: DeskMetadata; tuckedToDrawer: number } {
  if (!raw) {
    return buildCalmInitialMetadata(entries, rootPath, viewport, dims);
  }

  if (raw.version === 2) {
    return {
      tuckedToDrawer: 0,
      metadata: { ...raw, drawerIds: raw.drawerIds ?? [] },
    };
  }

  // Migrate legacy v1 pixel coordinates into normalized 0..1 coordinates.
  const v1Cards = raw.cards ?? {};
  const v1Entries = Object.entries(v1Cards);
  const offScreenCount = v1Entries.filter(
    ([, c]) => c.y > viewport.height - dims.height || c.x > viewport.width - dims.width
  ).length;

  let nextCards: DeskMetadata["cards"];
  if (offScreenCount > 0 && raw.stacks.length === 0) {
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
    tuckedToDrawer: 0,
    metadata: {
      version: 2,
      deskPath: raw.deskPath || rootPath,
      activeThemeId: raw.activeThemeId || DEFAULT_THEME_ID,
      showPreviews: raw.showPreviews ?? true,
      cards: nextCards,
      stacks: nextStacks,
      drawerIds: [],
    },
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

const DEFAULT_TAB_STRIDE_X = 160;
const DEFAULT_TAB_STRIDE_Y = 176;

function defaultStackTabSlot(idx: number): { tabX: number; tabY: number } {
  return {
    tabX: 32 + (idx % 6) * DEFAULT_TAB_STRIDE_X,
    tabY: 72 + Math.floor(idx / 6) * DEFAULT_TAB_STRIDE_Y,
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
    const slot = defaultStackTabSlot(idx);
    return {
      cardId,
      dx,
      dy,
      zIndex: idx + 1,
      tabX: slot.tabX,
      tabY: slot.tabY,
    };
  });

  const nextCards = { ...meta.cards };
  for (const id of ordered) delete nextCards[id];

  const stackId = options.id ?? `stack-${Date.now().toString(36)}`;
  const newStack: StackData = {
    id: stackId,
    label: options.label ?? "New Stack",
    color: options.color,
    viewMode: "stacked",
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
    const slot = defaultStackTabSlot(idx);
    return {
      cardId,
      dx: clamp(Math.round(baseRelDx + i * 16), -20, 88),
      dy: clamp(Math.round(baseRelDy + i * 16), -16, 88),
      zIndex: maxMemberZ,
      tabX: slot.tabX,
      tabY: slot.tabY,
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

/** Merges sourceStackId cleanly into targetStackId (preserving all members and z-order). */
export function mergeStacks(
  meta: DeskMetadata,
  sourceStackId: string,
  targetStackId: string
): DeskMetadata {
  if (sourceStackId === targetStackId) return meta;
  const source = meta.stacks.find((s) => s.id === sourceStackId);
  const target = meta.stacks.find((s) => s.id === targetStackId);
  if (!source || !target) return meta;

  let maxZ = target.members.reduce((m, item) => Math.max(m, item.zIndex), 0);
  const existingCount = target.members.length;
  const sourceOrdered = [...source.members].sort((a, b) => a.zIndex - b.zIndex);

  const appended: StackMemberLayout[] = sourceOrdered.map((m, i) => {
    maxZ += 1;
    const idx = existingCount + i;
    const slot = defaultStackTabSlot(idx);
    return {
      cardId: m.cardId,
      dx: clamp(idx * 18, 0, 88),
      dy: clamp(idx * 18, 0, 88),
      zIndex: maxZ,
      tabX: slot.tabX,
      tabY: slot.tabY,
    };
  });

  return {
    ...meta,
    stacks: meta.stacks
      .filter((s) => s.id !== sourceStackId)
      .map((s) =>
        s.id === targetStackId
          ? {
              ...s,
              zIndex: getMaxDeskZ(meta) + 1,
              members: [...s.members, ...appended],
            }
          : s
      ),
  };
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

const LOOSE_RING_SLOTS: ReadonlyArray<{ dx: number; dy: number }> = [
  { dx: 24, dy: 8 },
  { dx: -10, dy: 16 },
  { dx: 16, dy: 26 },
  { dx: 30, dy: -4 },
  { dx: -8, dy: 28 },
  { dx: 28, dy: 22 },
  { dx: 4, dy: -8 },
];

function computeLooseCoreOffset(cardId: string): { dx: number; dy: number } {
  const ux = deterministicUnit(cardId, 3);
  const uy = deterministicUnit(cardId, 7);
  return {
    dx: Math.round(-6 + ux * 26),
    dy: Math.round(-2 + uy * 24),
  };
}

function buildLooseOffsetsForMembers(
  members: StackMemberLayout[]
): Map<string, { dx: number; dy: number }> {
  const ordered = [...members].sort((a, b) => a.zIndex - b.zIndex);
  const total = ordered.length;
  const out = new Map<string, { dx: number; dy: number }>();

  ordered.forEach((m, idx) => {
    const depthFromTop = total - 1 - idx;
    if (depthFromTop === 0) {
      out.set(m.cardId, { dx: 6, dy: 4 });
    } else if (depthFromTop <= LOOSE_RING_SLOTS.length) {
      const slot = LOOSE_RING_SLOTS[depthFromTop - 1];
      const jx = Math.round((deterministicUnit(m.cardId, 11) * 2 - 1) * 4);
      const jy = Math.round((deterministicUnit(m.cardId, 13) * 2 - 1) * 4);
      out.set(m.cardId, { dx: slot.dx + jx, dy: slot.dy + jy });
    } else {
      out.set(m.cardId, computeLooseCoreOffset(m.cardId));
    }
  });
  return out;
}

function hasCustomLooseOffsets(members: StackMemberLayout[]): boolean {
  if (members.length <= 1) return false;
  const ordered = [...members].sort((a, b) => a.zIndex - b.zIndex);
  const allZero = ordered.every((m) => m.dx === 0 && m.dy === 0);
  if (allZero) return false;
  const step = computeFannedStep(ordered.length);
  const isFannedLinear = ordered.every(
    (m, i) =>
      (m.dx === i * 20 && m.dy === i * 20) ||
      (m.dx === i * step && m.dy === i * step) ||
      (m.dx === clamp(i * 18, 0, 72) && m.dy === clamp(i * 18, 0, 72))
  );
  return !isFannedLinear;
}

function computeFannedStep(count: number): number {
  if (count <= 9) return 20;
  return Math.max(10, Math.min(20, Math.round(160 / Math.max(1, count - 1))));
}

function applyFannedOffsets(members: StackMemberLayout[]): StackMemberLayout[] {
  const ordered = [...members].sort((a, b) => a.zIndex - b.zIndex);
  const step = computeFannedStep(ordered.length);
  const fanMap = new Map<string, { dx: number; dy: number; zIndex: number }>();
  ordered.forEach((m, idx) => {
    fanMap.set(m.cardId, { dx: idx * step, dy: idx * step, zIndex: idx + 1 });
  });
  return members.map((m) => {
    const t = fanMap.get(m.cardId)!;
    return { ...m, dx: t.dx, dy: t.dy, zIndex: t.zIndex };
  });
}

export function setStackViewMode(
  meta: DeskMetadata,
  stackId: string,
  mode: StackViewMode
): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) => {
      if (s.id !== stackId) return s;
      if (mode === "stacked") {
        return { ...s, viewMode: "stacked" };
      }
      if (mode === "fanned") {
        return {
          ...s,
          viewMode: "fanned",
          members: applyFannedOffsets(s.members),
        };
      }
      // "loose"
      if (getStackViewMode(s) === "loose" && hasCustomLooseOffsets(s.members)) {
        return s;
      }
      if (hasCustomLooseOffsets(s.members)) {
        return { ...s, viewMode: "loose" };
      }
      const looseMap = buildLooseOffsetsForMembers(s.members);
      return {
        ...s,
        viewMode: "loose",
        members: s.members.map((m) => {
          const pos = looseMap.get(m.cardId);
          return pos ? { ...m, dx: pos.dx, dy: pos.dy } : m;
        }),
      };
    }),
  };
}

/** Switches a Stack from Stacked into Loose mode while placing the nudged card at (dx, dy). */
export function nudgeStackMemberToLoose(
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
      const baseMembers =
        getStackViewMode(s) === "stacked" && !hasCustomLooseOffsets(s.members)
          ? (() => {
              const looseMap = buildLooseOffsetsForMembers(s.members);
              return s.members.map((m) => {
                const pos = looseMap.get(m.cardId);
                return pos ? { ...m, dx: pos.dx, dy: pos.dy } : m;
              });
            })()
          : s.members;
      return {
        ...s,
        viewMode: "loose",
        members: baseMembers.map((m) =>
          m.cardId === cardId ? { ...m, dx: Math.round(dx), dy: Math.round(dy) } : m
        ),
      };
    }),
  };
}

/**
 * Pops a buried card out to a visible peeking edge in Loose mode, or tucks it back in
 * if it is already sticking out. Solves finding/offsetting specific sheets in 20-card stacks.
 */
export function toggleStickOutStackMember(
  meta: DeskMetadata,
  stackId: string,
  cardId: string,
  dims: CardDimensions
): { metadata: DeskMetadata; stuckOut: boolean } {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack) return { metadata: meta, stuckOut: false };
  const target = stack.members.find((m) => m.cardId === cardId);
  if (!target) return { metadata: meta, stuckOut: false };

  const currentlyLoose = getStackViewMode(stack) === "loose";
  if (currentlyLoose && isMemberStuckOut(target)) {
    const tucked = computeLooseCoreOffset(cardId);
    return {
      stuckOut: false,
      metadata: {
        ...meta,
        stacks: meta.stacks.map((s) =>
          s.id === stackId
            ? {
                ...s,
                members: s.members.map((m) =>
                  m.cardId === cardId ? { ...m, dx: tucked.dx, dy: tucked.dy } : m
                ),
              }
            : s
        ),
      },
    };
  }

  // Ensure the stack is in loose mode with organic base positions for other members
  let baseMeta = currentlyLoose ? meta : setStackViewMode(meta, stackId, "loose");
  const liveStack = baseMeta.stacks.find((s) => s.id === stackId)!;

  const peekSlots = [
    { dx: Math.round(dims.width * 0.62), dy: 4 },
    { dx: Math.round(dims.width * 0.52), dy: Math.round(dims.height * 0.44) },
    { dx: 8, dy: Math.round(dims.height * 0.54) },
    { dx: -Math.round(dims.width * 0.58), dy: 8 },
    { dx: Math.round(dims.width * 0.56), dy: -Math.round(dims.height * 0.24) },
    { dx: -Math.round(dims.width * 0.46), dy: Math.round(dims.height * 0.44) },
  ];

  const otherStuck = liveStack.members.filter(
    (m) => m.cardId !== cardId && isMemberStuckOut(m)
  );

  let chosen = peekSlots[0];
  if (otherStuck.length > 0) {
    let bestMinDist = -1;
    for (const slot of peekSlots) {
      let minDist = Number.POSITIVE_INFINITY;
      for (const other of otherStuck) {
        const d = Math.hypot(slot.dx - other.dx, slot.dy - other.dy);
        if (d < minDist) minDist = d;
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        chosen = slot;
      }
    }
  }

  baseMeta = {
    ...baseMeta,
    stacks: baseMeta.stacks.map((s) =>
      s.id === stackId
        ? {
            ...s,
            viewMode: "loose",
            members: s.members.map((m) =>
              m.cardId === cardId ? { ...m, dx: chosen.dx, dy: chosen.dy } : m
            ),
          }
        : s
    ),
  };

  return { metadata: baseMeta, stuckOut: true };
}

/** Promotes a specific member to be the cover (top) card of a Stack. */
export function setStackTopCard(
  meta: DeskMetadata,
  stackId: string,
  cardId: string
): DeskMetadata {
  const reordered = reorderStackMemberZ(meta, stackId, cardId, "front");
  return {
    ...reordered,
    stacks: reordered.stacks.map((s) => {
      if (s.id !== stackId) return s;
      const mode = getStackViewMode(s);
      if (mode === "fanned") {
        return { ...s, members: applyFannedOffsets(s.members) };
      }
      if (mode === "loose") {
        return {
          ...s,
          members: s.members.map((m) =>
            m.cardId === cardId && Math.hypot(m.dx, m.dy) > 56
              ? { ...m, dx: 6, dy: 4 }
              : m
          ),
        };
      }
      return s;
    }),
  };
}

/** Cycles (riffles) which card sits at the top of a Stack, forward or backward. */
export function cycleStackTopCard(
  meta: DeskMetadata,
  stackId: string,
  direction: "next" | "prev"
): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) => {
      if (s.id !== stackId || s.members.length <= 1) return s;
      const ordered = [...s.members].sort((a, b) => a.zIndex - b.zIndex);
      const rotated =
        direction === "next"
          ? [ordered[ordered.length - 1], ...ordered.slice(0, -1)]
          : [...ordered.slice(1), ordered[0]];
      const zMap = new Map<string, number>();
      rotated.forEach((m, i) => zMap.set(m.cardId, i + 1));
      const updated = s.members.map((m) => ({
        ...m,
        zIndex: zMap.get(m.cardId) ?? m.zIndex,
      }));
      return {
        ...s,
        members: getStackViewMode(s) === "fanned" ? applyFannedOffsets(updated) : updated,
      };
    }),
  };
}

export function tidyStack(meta: DeskMetadata, stackId: string): DeskMetadata {
  return setStackViewMode(meta, stackId, "fanned");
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

export function moveStackMembersBatchInTab(
  meta: DeskMetadata,
  stackId: string,
  updates: Record<string, { tabX: number; tabY: number }>
): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) => {
      if (s.id !== stackId) return s;
      return {
        ...s,
        members: s.members.map((m) => {
          const next = updates[m.cardId];
          return next
            ? { ...m, tabX: Math.round(next.tabX), tabY: Math.round(next.tabY) }
            : m;
        }),
      };
    }),
  };
}

/** Ordered card IDs inside a Stack Tab in visual reading order (top-to-bottom, left-to-right). */
export function getTabReadingOrderIds(stack: StackData): string[] {
  return [...stack.members]
    .sort((a, b) => {
      const rowA = Math.round(a.tabY / 60);
      const rowB = Math.round(b.tabY / 60);
      if (rowA !== rowB) return rowA - rowB;
      return a.tabX - b.tabX;
    })
    .map((m) => m.cardId);
}

/** Visual reading-order Shift+Click range selection inside an open Stack Tab. */
export function getTabReadingOrderRange(
  stack: StackData,
  anchorId: string,
  targetId: string
): string[] {
  const ordered = getTabReadingOrderIds(stack);

  const a = ordered.indexOf(anchorId);
  const b = ordered.indexOf(targetId);
  if (a === -1 || b === -1) return [targetId];
  const [start, end] = a <= b ? [a, b] : [b, a];
  return ordered.slice(start, end + 1);
}

/**
 * Spatial cursor-key navigation across positioned cards (used in Stack Tabs and loose Desk).
 * Moves to the closest card in the pressed arrow direction, with reading-order row wrap for
 * Left/Right so arrowing through a grid feels natural like File Explorer.
 */
export function findSpatialNeighborCard(
  cards: PositionedCard[],
  currentId: string | null,
  direction: CursorDirection
): string | null {
  if (cards.length === 0) return null;

  const readingOrder = [...cards].sort((a, b) => {
    const rowA = Math.round(a.cy / 64);
    const rowB = Math.round(b.cy / 64);
    if (rowA !== rowB) return rowA - rowB;
    return a.cx - b.cx;
  });

  if (!currentId) {
    return direction === "left" || direction === "up"
      ? readingOrder[readingOrder.length - 1].id
      : readingOrder[0].id;
  }

  const cur = cards.find((c) => c.id === currentId);
  if (!cur) return readingOrder[0].id;

  const isHorizontal = direction === "left" || direction === "right";
  const sameRowBand = 72;

  let bestId: string | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const other of cards) {
    if (other.id === cur.id) continue;
    const dx = other.cx - cur.cx;
    const dy = other.cy - cur.cy;

    if (direction === "right") {
      if (dx <= 8 || Math.abs(dy) > sameRowBand) continue;
      const score = dx + Math.abs(dy) * 2.5;
      if (score < bestScore) {
        bestScore = score;
        bestId = other.id;
      }
    } else if (direction === "left") {
      if (dx >= -8 || Math.abs(dy) > sameRowBand) continue;
      const score = -dx + Math.abs(dy) * 2.5;
      if (score < bestScore) {
        bestScore = score;
        bestId = other.id;
      }
    } else if (direction === "down") {
      if (dy <= 8) continue;
      const score = dy + Math.abs(dx) * 2.2;
      if (score < bestScore) {
        bestScore = score;
        bestId = other.id;
      }
    } else {
      if (dy >= -8) continue;
      const score = -dy + Math.abs(dx) * 2.2;
      if (score < bestScore) {
        bestScore = score;
        bestId = other.id;
      }
    }
  }

  if (bestId) return bestId;

  // For Left/Right at row boundaries, advance/retreat smoothly in reading order
  if (isHorizontal) {
    const idx = readingOrder.findIndex((c) => c.id === cur.id);
    if (idx !== -1) {
      if (direction === "right" && idx + 1 < readingOrder.length) {
        return readingOrder[idx + 1].id;
      }
      if (direction === "left" && idx - 1 >= 0) {
        return readingOrder[idx - 1].id;
      }
    }
  }

  return cur.id;
}

/** Neatly arranges all cards inside a Stack Tab into a clean grid below the sub-bar. */
export function arrangeStackTabGrid(
  meta: DeskMetadata,
  stackId: string,
  viewport: ViewportSize,
  dims: CardDimensions
): DeskMetadata {
  const gapX = 20;
  const gapY = 20;
  const cellW = dims.width + gapX;
  const cellH = dims.height + gapY;
  const cols = Math.max(1, Math.floor((viewport.width - 48) / cellW));

  return {
    ...meta,
    stacks: meta.stacks.map((s) => {
      if (s.id !== stackId) return s;
      const ordered = [...s.members].sort((a, b) => a.zIndex - b.zIndex);
      const nextById = new Map<string, { tabX: number; tabY: number }>();
      ordered.forEach((m, i) => {
        nextById.set(m.cardId, {
          tabX: 32 + (i % cols) * cellW,
          tabY: 72 + Math.floor(i / cols) * cellH,
        });
      });
      return {
        ...s,
        members: s.members.map((m) => {
          const pos = nextById.get(m.cardId);
          return pos ? { ...m, tabX: pos.tabX, tabY: pos.tabY } : m;
        }),
      };
    }),
  };
}

/**
 * Auto-spreads a Stack Tab into a clean grid if its saved member positions are cramped
 * or overlapping (e.g. legacy 136px stride in Roomy mode), while leaving deliberately
 * arranged layouts untouched.
 */
export function ensureStackTabSpacing(
  meta: DeskMetadata,
  stackId: string,
  viewport: ViewportSize,
  dims: CardDimensions
): DeskMetadata {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack || stack.members.length < 2) return meta;

  const minDx = dims.width + 10;
  const minDy = dims.height + 10;
  let cramped = false;

  for (let i = 0; i < stack.members.length && !cramped; i += 1) {
    const a = stack.members[i];
    for (let j = i + 1; j < stack.members.length; j += 1) {
      const b = stack.members[j];
      if (Math.abs(a.tabX - b.tabX) < minDx && Math.abs(a.tabY - b.tabY) < minDy) {
        cramped = true;
        break;
      }
    }
  }

  return cramped ? arrangeStackTabGrid(meta, stackId, viewport, dims) : meta;
}

/** Removes one or more cards from a Stack back onto open spots on the Desk. */
export function detachStackMembers(
  meta: DeskMetadata,
  stackId: string,
  cardIds: string[],
  viewport: ViewportSize,
  dims: CardDimensions
): { metadata: DeskMetadata; dissolved: boolean } {
  const stack = meta.stacks.find((s) => s.id === stackId);
  const detachSet = new Set(cardIds);
  if (!stack || detachSet.size === 0) {
    return { metadata: meta, dissolved: false };
  }

  let working = meta;
  const remaining = stack.members.filter((m) => !detachSet.has(m.cardId));
  const dissolved = remaining.length <= 1;

  const nextCards = { ...working.cards };
  let maxZ = getMaxDeskZ(working);

  // Place each detached card in an open slot near the stack or Desk center
  const toPlace = dissolved
    ? [...stack.members.map((m) => m.cardId)]
    : cardIds.filter((id) => stack.members.some((m) => m.cardId === id));

  const baseStacks = dissolved
    ? working.stacks.filter((s) => s.id !== stackId)
    : working.stacks.map((s) => (s.id === stackId ? { ...s, members: remaining } : s));

  working = { ...working, stacks: baseStacks, cards: nextCards };

  for (const id of toPlace) {
    maxZ += 1;
    const slot = findOpenDeskSlot(working, viewport, dims) ?? { x: 0.48, y: 0.46 };
    working = {
      ...working,
      cards: {
        ...working.cards,
        [id]: { x: slot.x, y: slot.y, zIndex: maxZ },
      },
    };
  }

  return { metadata: working, dissolved };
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
  const existingDrawer = getDrawerIds(meta);
  const nextDrawer = existingDrawer.includes(cardId)
    ? existingDrawer.filter((id) => id !== cardId)
    : existingDrawer;

  if (meta.cards[cardId]) {
    const nextCards = { ...meta.cards };
    delete nextCards[cardId];
    return { ...meta, cards: nextCards, drawerIds: nextDrawer };
  }

  const found = findCardStack(meta, cardId);
  if (!found) {
    return nextDrawer !== existingDrawer ? { ...meta, drawerIds: nextDrawer } : meta;
  }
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
      drawerIds: nextDrawer,
    };
  }

  return {
    ...meta,
    stacks: meta.stacks.map((s) =>
      s.id === stack.id ? { ...s, members: remaining } : s
    ),
    drawerIds: nextDrawer,
  };
}

/**
 * Reconciles live filesystem entries with saved normalized DeskMetadata:
 * - Respects items tucked into the Unsorted Drawer (never dumps them back onto the Desk).
 * - Places newly arrived files into open non-overlapping slots near the Desk center
 *   (or into the Unsorted Drawer if the tabletop is full).
 * - Prunes externally deleted/moved files from cards, stacks, and drawerIds.
 */
export function reconcileEntriesWithMetadata(
  meta: DeskMetadata,
  entryIds: string[],
  viewport: ViewportSize,
  dims: CardDimensions
): { metadata: DeskMetadata; addedCount: number; addedToDrawerCount: number; removedCount: number } {
  const validIds = new Set(entryIds);
  let next: DeskMetadata = {
    ...meta,
    drawerIds: getDrawerIds(meta).filter((id) => validIds.has(id)),
  };
  let removedCount = getDrawerIds(meta).length - (next.drawerIds?.length ?? 0);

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

  const tracked = new Set<string>([
    ...Object.keys(next.cards),
    ...getDrawerIds(next),
  ]);
  for (const st of next.stacks) {
    for (const m of st.members) tracked.add(m.cardId);
  }

  const newIds = entryIds.filter((id) => !tracked.has(id));
  let addedToDrawerCount = 0;
  if (newIds.length > 0) {
    let maxZ = getMaxDeskZ(next);
    const nextCards = { ...next.cards };
    const nextDrawer = [...getDrawerIds(next)];

    for (const id of newIds) {
      const slot = findOpenDeskSlot(
        { ...next, cards: nextCards },
        viewport,
        dims
      );
      if (slot) {
        maxZ += 1;
        nextCards[id] = { x: slot.x, y: slot.y, zIndex: maxZ };
      } else {
        nextDrawer.unshift(id);
        addedToDrawerCount += 1;
      }
    }

    next = { ...next, cards: nextCards, drawerIds: nextDrawer };
  }

  return {
    metadata: next,
    addedCount: newIds.length,
    addedToDrawerCount,
    removedCount,
  };
}

export function sweepLooseToDrawer(
  meta: DeskMetadata,
  cardIds: string[]
): { metadata: DeskMetadata; sweptCount: number } {
  const nextCards = { ...meta.cards };
  const swept: string[] = [];
  for (const id of cardIds) {
    if (nextCards[id]) {
      delete nextCards[id];
      swept.push(id);
    }
  }
  if (swept.length === 0) return { metadata: meta, sweptCount: 0 };
  const nextDrawer = Array.from(new Set([...swept, ...getDrawerIds(meta)]));
  return {
    sweptCount: swept.length,
    metadata: { ...meta, cards: nextCards, drawerIds: nextDrawer },
  };
}

export function sweepStaleLooseToDrawer(
  meta: DeskMetadata,
  entries: FileEntry[],
  olderThanDays: number,
  nowMs = Date.now()
): { metadata: DeskMetadata; sweptCount: number } {
  const cutoff = nowMs - olderThanDays * 86_400_000;
  const entryMap = new Map(entries.map((e) => [e.id, e]));
  const staleIds = Object.keys(meta.cards).filter((id) => {
    const entry = entryMap.get(id);
    return entry ? entry.modifiedAtMs < cutoff : false;
  });
  return sweepLooseToDrawer(meta, staleIds);
}

export function placeDrawerCardOnDesk(
  meta: DeskMetadata,
  cardId: string,
  viewport: ViewportSize,
  dims: CardDimensions
): { metadata: DeskMetadata; placed: boolean } {
  const slot = findOpenDeskSlot(meta, viewport, dims);
  if (!slot) return { metadata: meta, placed: false };
  const nextDrawer = getDrawerIds(meta).filter((id) => id !== cardId);
  return {
    placed: true,
    metadata: {
      ...meta,
      drawerIds: nextDrawer,
      cards: {
        ...meta.cards,
        [cardId]: { x: slot.x, y: slot.y, zIndex: getMaxDeskZ(meta) + 1 },
      },
    },
  };
}

export function addDrawerCardToStack(
  meta: DeskMetadata,
  cardId: string,
  stackId: string
): DeskMetadata {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack) return meta;
  if (stack.members.some((m) => m.cardId === cardId)) return meta;

  const nextDrawer = getDrawerIds(meta).filter((id) => id !== cardId);
  const nextCards = { ...meta.cards };
  delete nextCards[cardId];

  const maxMemberZ = stack.members.reduce((m, item) => Math.max(m, item.zIndex), 0);
  const idx = stack.members.length;
  const slot = defaultStackTabSlot(idx);
  const member: StackMemberLayout = {
    cardId,
    dx: clamp(idx * 20, 0, 88),
    dy: clamp(idx * 20, 0, 88),
    zIndex: maxMemberZ + 1,
    tabX: slot.tabX,
    tabY: slot.tabY,
  };

  return {
    ...meta,
    cards: nextCards,
    drawerIds: nextDrawer,
    stacks: meta.stacks.map((s) =>
      s.id === stackId ? { ...s, members: [...s.members, member] } : s
    ),
  };
}

export function createStackFromDrawerCard(
  meta: DeskMetadata,
  cardId: string,
  label: string,
  color: string,
  viewport: ViewportSize,
  dims: CardDimensions
): { metadata: DeskMetadata; stackId: string } {
  const nextDrawer = getDrawerIds(meta).filter((id) => id !== cardId);
  const nextCards = { ...meta.cards };
  delete nextCards[cardId];

  const slot = findOpenDeskSlot(meta, viewport, dims, {
    boxWidth: dims.width + 40,
    boxHeight: dims.height + 40,
    topPad: STACK_PAD_TOP,
  }) ?? { x: 0.45, y: 0.42 };

  const stackId = `stack-${Date.now().toString(36)}`;
  const newStack: StackData = {
    id: stackId,
    label: label.trim() || "New Stack",
    color,
    viewMode: "stacked",
    x: slot.x,
    y: slot.y,
    zIndex: getMaxDeskZ(meta) + 1,
    hidePreviews: false,
    snoozedUntilMs: null,
    subfolderBackedPath: null,
    members: [{ cardId, dx: 0, dy: 0, zIndex: 1, tabX: 32, tabY: 72 }],
  };

  return {
    stackId,
    metadata: {
      ...meta,
      cards: nextCards,
      drawerIds: nextDrawer,
      stacks: [...meta.stacks, newStack],
    },
  };
}

/**
 * Arranges all loose cards currently on the Desk into crisp non-overlapping slots
 * avoiding existing Stacks. Any true overflow beyond the tabletop goes to the Drawer.
 */
export function arrangeLooseCardsCleanly(
  meta: DeskMetadata,
  viewport: ViewportSize,
  dims: CardDimensions
): { metadata: DeskMetadata; arrangedCount: number; overflowToDrawer: number } {
  const looseIds = Object.keys(meta.cards);
  if (looseIds.length === 0) {
    return { metadata: meta, arrangedCount: 0, overflowToDrawer: 0 };
  }

  let working: DeskMetadata = { ...meta, cards: {} };
  const placedCards: DeskMetadata["cards"] = {};
  const overflow: string[] = [];
  let z = getMaxDeskZ(working);

  for (const id of looseIds) {
    const slot = findOpenDeskSlot(working, viewport, dims, {
      preferPx: { x: DESK_PAD_X, y: DESK_PAD_TOP },
    });
    if (slot) {
      z += 1;
      placedCards[id] = { x: slot.x, y: slot.y, zIndex: z };
      working = { ...working, cards: { ...placedCards } };
    } else {
      overflow.push(id);
    }
  }

  return {
    arrangedCount: Object.keys(placedCards).length,
    overflowToDrawer: overflow.length,
    metadata: {
      ...working,
      cards: placedCards,
      drawerIds: Array.from(new Set([...overflow, ...getDrawerIds(meta)])),
    },
  };
}

export interface AiStackPlan {
  stacks: Array<{ label: string; files: string[] }>;
  drawer?: string[];
}

/**
 * Applies a validated AI-generated virtual Stack plan across loose + Drawer items.
 * 100% virtual (moves zero files on disk) and fully undoable via Ctrl+Z.
 */
export function applyAiStackPlan(
  meta: DeskMetadata,
  entries: FileEntry[],
  plan: AiStackPlan,
  stackPalette: string[],
  viewport: ViewportSize,
  dims: CardDimensions
): { metadata: DeskMetadata; stacksCreated: number; filesGrouped: number } {
  const byName = new Map<string, FileEntry>();
  for (const e of entries) {
    byName.set(e.fileName.toLowerCase(), e);
  }

  // Only organize unstacked items (loose + Drawer) so existing user Stacks stay intact unless matched by name.
  const alreadyStacked = new Set<string>();
  for (const st of meta.stacks) {
    for (const m of st.members) alreadyStacked.add(m.cardId);
  }

  let next: DeskMetadata = {
    ...meta,
    cards: { ...meta.cards },
    stacks: meta.stacks.map((s) => ({ ...s, members: [...s.members] })),
    drawerIds: [...getDrawerIds(meta)],
  };

  const assigned = new Set<string>();
  let stacksCreated = 0;
  let filesGrouped = 0;

  plan.stacks.forEach((group, groupIdx) => {
    const label = group.label.trim();
    if (!label) return;
    const matchedIds: string[] = [];
    for (const rawName of group.files) {
      const entry = byName.get(rawName.trim().toLowerCase());
      if (!entry || alreadyStacked.has(entry.id) || assigned.has(entry.id)) continue;
      assigned.add(entry.id);
      matchedIds.push(entry.id);
    }
    if (matchedIds.length === 0) return;

    // Match an existing Stack by label if present
    const existingStack = next.stacks.find(
      (s) => s.label.toLowerCase() === label.toLowerCase()
    );
    if (existingStack) {
      for (const id of matchedIds) {
        next = addDrawerCardToStack(next, id, existingStack.id);
        filesGrouped += 1;
      }
      return;
    }

    // Create a brand-new Stack in an unobstructed slot on the Desk
    for (const id of matchedIds) {
      delete next.cards[id];
      next.drawerIds = getDrawerIds(next).filter((d) => d !== id);
    }

    const slot = findOpenDeskSlot(next, viewport, dims, {
      boxWidth: dims.width + 64,
      boxHeight: dims.height + 64,
      topPad: STACK_PAD_TOP,
      preferPx: {
        x: DESK_PAD_X + (groupIdx % 4) * (dims.width + 90),
        y: STACK_PAD_TOP + Math.floor(groupIdx / 4) * (dims.height + 90),
      },
    }) ?? {
      x: roundNorm(((groupIdx % 4) + 0.3) / 4.5),
      y: roundNorm((Math.floor(groupIdx / 4) + 0.3) / 3.2),
    };

    const color =
      stackPalette[(next.stacks.length + groupIdx) % stackPalette.length] ??
      "#3B6FD8";

    const members: StackMemberLayout[] = matchedIds.map((cardId, idx) => {
      const slot = defaultStackTabSlot(idx);
      return {
        cardId,
        dx: clamp(idx * 18, 0, 72),
        dy: clamp(idx * 18, 0, 72),
        zIndex: idx + 1,
        tabX: slot.tabX,
        tabY: slot.tabY,
      };
    });

    next = {
      ...next,
      stacks: [
        ...next.stacks,
        {
          id: `stack-ai-${Date.now().toString(36)}-${groupIdx}`,
          label,
          color,
          viewMode: "stacked",
          x: slot.x,
          y: slot.y,
          zIndex: getMaxDeskZ(next) + 1,
          hidePreviews: false,
          snoozedUntilMs: null,
          subfolderBackedPath: null,
          members,
        },
      ],
    };
    stacksCreated += 1;
    filesGrouped += matchedIds.length;
  });

  // Optionally tuck any explicitly deferred filenames into the Drawer
  if (Array.isArray(plan.drawer)) {
    const toDrawer: string[] = [];
    for (const rawName of plan.drawer) {
      const entry = byName.get(rawName.trim().toLowerCase());
      if (!entry || alreadyStacked.has(entry.id) || assigned.has(entry.id)) continue;
      assigned.add(entry.id);
      if (next.cards[entry.id]) {
        delete next.cards[entry.id];
      }
      toDrawer.push(entry.id);
    }
    if (toDrawer.length > 0) {
      next = {
        ...next,
        drawerIds: Array.from(new Set([...getDrawerIds(next), ...toDrawer])),
      };
    }
  }

  return { metadata: next, stacksCreated, filesGrouped };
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

/**
 * Preserves exact Desk coordinates, Stack membership, or Drawer placement when a file is
 * renamed on disk and its hashed relative-path ID changes.
 */
export function renameCardIdInMetadata(
  meta: DeskMetadata,
  oldId: string,
  newId: string
): DeskMetadata {
  if (!oldId || !newId || oldId === newId) return meta;

  let nextCards = meta.cards;
  if (meta.cards[oldId]) {
    nextCards = { ...meta.cards };
    nextCards[newId] = nextCards[oldId];
    delete nextCards[oldId];
  }

  let stacksChanged = false;
  const nextStacks = meta.stacks.map((s) => {
    if (!s.members.some((m) => m.cardId === oldId)) return s;
    stacksChanged = true;
    return {
      ...s,
      members: s.members.map((m) => (m.cardId === oldId ? { ...m, cardId: newId } : m)),
    };
  });

  const drawer = meta.drawerIds ?? [];
  const nextDrawer = drawer.includes(oldId)
    ? drawer.map((id) => (id === oldId ? newId : id))
    : meta.drawerIds;

  if (nextCards === meta.cards && !stacksChanged && nextDrawer === meta.drawerIds) {
    return meta;
  }

  return {
    ...meta,
    cards: nextCards,
    stacks: stacksChanged ? nextStacks : meta.stacks,
    drawerIds: nextDrawer,
  };
}

/** Removes a batch of moved/deleted cards cleanly from Desk, Drawer, and Stacks. */
export function removeCardsFromDesk(
  meta: DeskMetadata,
  cardIds: string[],
  viewport: ViewportSize,
  dims: CardDimensions
): DeskMetadata {
  const removeSet = new Set(cardIds);
  if (removeSet.size === 0) return meta;

  const nextCards = { ...meta.cards };
  for (const id of removeSet) {
    delete nextCards[id];
  }

  const nextStacks: StackData[] = [];
  for (const stack of meta.stacks) {
    const remaining = stack.members.filter((m) => !removeSet.has(m.cardId));
    if (remaining.length === 0) {
      continue;
    }
    if (remaining.length === 1 && stack.members.length > 1) {
      const last = remaining[0];
      const stackPx = normToStackPx(stack, viewport, dims);
      const norm = cardPxToNorm(
        stackPx.x + last.dx,
        stackPx.y + last.dy,
        viewport,
        dims.width,
        dims.height
      );
      nextCards[last.cardId] = {
        x: norm.x,
        y: norm.y,
        zIndex: stack.zIndex,
      };
      continue;
    }
    nextStacks.push({ ...stack, members: remaining });
  }

  const nextDrawer = (meta.drawerIds ?? []).filter((id) => !removeSet.has(id));

  return {
    ...meta,
    cards: nextCards,
    stacks: nextStacks,
    drawerIds: nextDrawer,
  };
}
