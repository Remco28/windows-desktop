import type { DeskMetadata, StackData, StackMemberLayout } from "../backend/types";

export type ZDirection = "forward" | "backward" | "front" | "back";

export interface DeskHistory {
  past: DeskMetadata[];
  present: DeskMetadata;
  future: DeskMetadata[];
}

const MAX_HISTORY = 40;
export const PULL_OUT_THRESHOLD = 135;

export function createHistory(initial: DeskMetadata): DeskHistory {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushMetadata(history: DeskHistory, next: DeskMetadata): DeskHistory {
  if (next === history.present) return history;
  const past = [...history.past, history.present];
  if (past.length > MAX_HISTORY) {
    past.shift();
  }
  return {
    past,
    present: next,
    future: [],
  };
}

/** Replace present without creating an undo checkpoint (used mid-drag). */
export function replaceMetadata(history: DeskHistory, next: DeskMetadata): DeskHistory {
  return {
    ...history,
    present: next,
  };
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
    if (stack.snoozedUntilMs === null && stack.zIndex > max) {
      max = stack.zIndex;
    }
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

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function bringLooseCardToFront(
  meta: DeskMetadata,
  cardId: string
): DeskMetadata {
  const existing = meta.cards[cardId];
  if (!existing) return meta;
  const maxZ = getMaxDeskZ(meta);
  if (existing.zIndex === maxZ) return meta;
  return {
    ...meta,
    cards: {
      ...meta.cards,
      [cardId]: { ...existing, zIndex: maxZ + 1 },
    },
  };
}

export function bringStackToFront(
  meta: DeskMetadata,
  stackId: string
): DeskMetadata {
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
  x: number,
  y: number
): DeskMetadata {
  const prev = meta.cards[cardId] ?? { x, y, zIndex: getMaxDeskZ(meta) + 1 };
  return {
    ...meta,
    cards: {
      ...meta.cards,
      [cardId]: {
        ...prev,
        x: Math.round(x),
        y: Math.round(y),
      },
    },
  };
}

export function moveStack(
  meta: DeskMetadata,
  stackId: string,
  x: number,
  y: number
): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) =>
      s.id === stackId ? { ...s, x: Math.round(x), y: Math.round(y) } : s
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
    anchorX?: number;
    anchorY?: number;
    preserveDropOffsets?: boolean;
  }
): { metadata: DeskMetadata; stackId: string } {
  const uniqueIds = Array.from(new Set(cardIds)).filter((id) => Boolean(meta.cards[id]));
  if (uniqueIds.length < 2) {
    return { metadata: meta, stackId: "" };
  }

  // Sort by current zIndex so front-most card stays on top of the new stack.
  const ordered = [...uniqueIds].sort(
    (a, b) => (meta.cards[a]?.zIndex ?? 0) - (meta.cards[b]?.zIndex ?? 0)
  );

  const baseLayout = meta.cards[ordered[0]];
  const anchorX = Math.round(options.anchorX ?? baseLayout.x);
  const anchorY = Math.round(options.anchorY ?? baseLayout.y);

  const members: StackMemberLayout[] = ordered.map((cardId, idx) => {
    const layout = meta.cards[cardId];
    let dx = idx * 24;
    let dy = idx * 24;
    if (options.preserveDropOffsets && idx > 0) {
      dx = clamp(Math.round(layout.x - anchorX), -24, 88);
      dy = clamp(Math.round(layout.y - anchorY), -20, 88);
      if (Math.hypot(dx, dy) < 12) {
        dx = idx * 24;
        dy = idx * 24;
      }
    }
    return {
      cardId,
      dx,
      dy,
      zIndex: idx + 1,
      tabX: 40 + idx * 164,
      tabY: 76,
    };
  });

  const nextCards = { ...meta.cards };
  for (const id of ordered) {
    delete nextCards[id];
  }

  const stackId = options.id ?? `stack-${Date.now().toString(36)}`;
  const newStack: StackData = {
    id: stackId,
    label: options.label ?? "New Stack",
    color: options.color,
    x: anchorX,
    y: anchorY,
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

export function addLooseCardToStack(
  meta: DeskMetadata,
  cardId: string,
  stackId: string,
  relDx: number,
  relDy: number
): DeskMetadata {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack || !meta.cards[cardId]) return meta;

  const nextCards = { ...meta.cards };
  delete nextCards[cardId];

  const maxMemberZ = stack.members.reduce((m, item) => Math.max(m, item.zIndex), 0);
  const clampedDx = clamp(Math.round(relDx), -24, 96);
  const clampedDy = clamp(Math.round(relDy), -20, 96);

  const newMember: StackMemberLayout = {
    cardId,
    dx: clampedDx,
    dy: clampedDy,
    zIndex: maxMemberZ + 1,
    tabX: 40 + stack.members.length * 164,
    tabY: 76,
  };

  return {
    ...meta,
    cards: nextCards,
    stacks: meta.stacks.map((s) =>
      s.id === stackId
        ? { ...s, zIndex: getMaxDeskZ(meta) + 1, members: [...s.members, newMember] }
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
          m.cardId === cardId
            ? { ...m, dx: Math.round(dx), dy: Math.round(dy) }
            : m
        ),
      };
    }),
  };
}

export function detachStackMember(
  meta: DeskMetadata,
  stackId: string,
  cardId: string,
  worldX: number,
  worldY: number
): { metadata: DeskMetadata; dissolved: boolean } {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack) return { metadata: meta, dissolved: false };

  const remaining = stack.members.filter((m) => m.cardId !== cardId);
  const maxZ = getMaxDeskZ(meta);
  const nextCards = {
    ...meta.cards,
    [cardId]: {
      x: Math.round(worldX),
      y: Math.round(worldY),
      zIndex: maxZ + 1,
    },
  };

  // If 1 or 0 members remain, dissolve the stack cleanly onto the Desk.
  if (remaining.length <= 1) {
    if (remaining.length === 1) {
      const last = remaining[0];
      nextCards[last.cardId] = {
        x: Math.round(stack.x + last.dx),
        y: Math.round(stack.y + last.dy),
        zIndex: maxZ,
      };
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

export function ungroupStack(meta: DeskMetadata, stackId: string): DeskMetadata {
  const stack = meta.stacks.find((s) => s.id === stackId);
  if (!stack) return meta;

  const baseZ = getMaxDeskZ(meta);
  const sorted = [...stack.members].sort((a, b) => a.zIndex - b.zIndex);
  const nextCards = { ...meta.cards };
  sorted.forEach((member, idx) => {
    nextCards[member.cardId] = {
      x: Math.round(stack.x + member.dx),
      y: Math.round(stack.y + member.dy),
      zIndex: baseZ + idx + 1,
    };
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
        tidyMap.set(m.cardId, { dx: idx * 24, dy: idx * 24, zIndex: idx + 1 });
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
    stacks: meta.stacks.map((s) =>
      s.id === stackId ? { ...s, label: trimmed } : s
    ),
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

export function toggleStackPreviews(
  meta: DeskMetadata,
  stackId: string
): DeskMetadata {
  return {
    ...meta,
    stacks: meta.stacks.map((s) =>
      s.id === stackId ? { ...s, hidePreviews: !s.hidePreviews } : s
    ),
  };
}

export function toggleLooseCardPreview(
  meta: DeskMetadata,
  cardId: string
): DeskMetadata {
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
          m.cardId === cardId
            ? { ...m, tabX: Math.round(tabX), tabY: Math.round(tabY) }
            : m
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
                dx: clamp(idx * 24, 0, 96),
                dy: clamp(idx * 24, 0, 96),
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
  centerX: number,
  centerY: number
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
            x: Math.round(centerX),
            y: Math.round(centerY),
            zIndex: maxZ + 1,
          }
        : s
    ),
  };
}

export function wakeExpiredStacks(
  meta: DeskMetadata,
  nowMs: number,
  centerX: number,
  centerY: number
): { metadata: DeskMetadata; wokenLabels: string[] } {
  const expired = meta.stacks.filter(
    (s) => s.snoozedUntilMs !== null && s.snoozedUntilMs <= nowMs
  );
  if (expired.length === 0) {
    return { metadata: meta, wokenLabels: [] };
  }

  let next = meta;
  const wokenLabels: string[] = [];
  expired.forEach((st, idx) => {
    const offset = idx * 28;
    next = wakeStack(next, st.id, centerX + offset, centerY + offset);
    wokenLabels.push(st.label);
  });

  return { metadata: next, wokenLabels };
}

export function removeCardFromDesk(
  meta: DeskMetadata,
  cardId: string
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
      nextCards[last.cardId] = {
        x: Math.round(stack.x + last.dx),
        y: Math.round(stack.y + last.dy),
        zIndex: maxZ + 1,
      };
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
 * Reconciles live filesystem entries with saved DeskMetadata:
 * - New files detected externally land in the center landing zone with slight natural offsets.
 * - Externally deleted/moved files are pruned cleanly (dissolving 1-card stacks if needed).
 */
export function reconcileEntriesWithMetadata(
  meta: DeskMetadata,
  entryIds: string[],
  centerX: number,
  centerY: number
): { metadata: DeskMetadata; addedCount: number; removedCount: number } {
  const validIds = new Set(entryIds);
  let next = meta;
  let removedCount = 0;

  // Prune vanished loose cards
  for (const cardId of Object.keys(next.cards)) {
    if (!validIds.has(cardId)) {
      next = removeCardFromDesk(next, cardId);
      removedCount += 1;
    }
  }

  // Prune vanished stacked cards
  const stackedIdsToRemove: string[] = [];
  for (const st of next.stacks) {
    for (const m of st.members) {
      if (!validIds.has(m.cardId)) {
        stackedIdsToRemove.push(m.cardId);
      }
    }
  }
  for (const cardId of stackedIdsToRemove) {
    next = removeCardFromDesk(next, cardId);
    removedCount += 1;
  }

  // Find newly arrived files not yet tracked in cards or any stack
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
      const offsetX = ((idx % 4) - 1) * 26;
      const offsetY = Math.floor(idx / 4) * 22 + (idx % 3) * 14;
      nextCards[id] = {
        x: Math.round(centerX + offsetX),
        y: Math.round(centerY + offsetY),
        zIndex: maxZ,
      };
    });
    next = { ...next, cards: nextCards };
  }

  return { metadata: next, addedCount: newIds.length, removedCount };
}

function reorderListByDirection<T>(
  list: T[],
  index: number,
  direction: ZDirection
): T[] {
  if (index < 0 || index >= list.length || list.length <= 1) return list;
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  if (direction === "front") {
    copy.push(item);
  } else if (direction === "back") {
    copy.unshift(item);
  } else if (direction === "forward") {
    copy.splice(Math.min(copy.length, index + 1), 0, item);
  } else {
    copy.splice(Math.max(0, index - 1), 0, item);
  }
  return copy;
}

/** Reorder a card inside its Stack (normalizing member zIndex 1..N). */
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

/** Reorder a loose card or whole stack on the Desk surface. */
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
      .map((s) => ({
        kind: "stack" as const,
        id: s.id,
        zIndex: s.zIndex,
      })),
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
    stacks: meta.stacks.map((s) =>
      stackZ.has(s.id) ? { ...s, zIndex: stackZ.get(s.id)! } : s
    ),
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
