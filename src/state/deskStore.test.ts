import { describe, expect, it } from "vitest";
import {
  CARD_DENSITY_DIMENSIONS,
  type DeskMetadata,
  type LegacyDeskMetadataV1,
} from "../backend/types";
import {
  addCardToStackInTab,
  addLooseCardToStack,
  addLooseCardsToStack,
  createHistory,
  detachStackMember,
  ensureNormalizedMetadata,
  getReadingOrderRange,
  getZPositionBounds,
  groupLooseCardsIntoStack,
  moveLooseCardsBatch,
  moveStackMemberInTab,
  normToCardPx,
  nudgeStackMember,
  packEntriesIntoNormalizedLayout,
  pushMetadata,
  reconcileEntriesWithMetadata,
  redoHistory,
  removeCardFromDesk,
  reorderDeskObjectZ,
  reorderStackMemberZ,
  snoozeStack,
  tidyStack,
  undoHistory,
  ungroupStack,
  wakeExpiredStacks,
  wakeStack,
} from "./deskStore";

const VP_1080 = { width: 1920, height: 980 };
const VP_ULTRAWIDE = { width: 3440, height: 1360 };
const DIMS = CARD_DENSITY_DIMENSIONS.compact;

function sampleMeta(): DeskMetadata {
  return {
    version: 2,
    deskPath: "C:\\Users\\Frank\\OneDrive\\Desktop",
    activeThemeId: "warm-desk-mat",
    showPreviews: true,
    cards: {
      a: { x: 0.1, y: 0.1, zIndex: 1 },
      b: { x: 0.2, y: 0.1, zIndex: 2 },
      c: { x: 0.3, y: 0.1, zIndex: 3 },
      d: { x: 0.1, y: 0.3, zIndex: 4 },
    },
    stacks: [
      {
        id: "st-1",
        label: "Reno",
        color: "#C4633E",
        x: 0.04,
        y: 0.06,
        zIndex: 5,
        hidePreviews: false,
        snoozedUntilMs: null,
        subfolderBackedPath: null,
        members: [
          { cardId: "m1", dx: 0, dy: 0, zIndex: 1, tabX: 40, tabY: 76 },
          { cardId: "m2", dx: 24, dy: 22, zIndex: 2, tabX: 180, tabY: 76 },
          { cardId: "m3", dx: 48, dy: 52, zIndex: 3, tabX: 320, tabY: 76 },
        ],
      },
    ],
  };
}

describe("deskStore normalized layout, ultrawide, and multi-select operations", () => {
  it("packs 105 files cleanly inside 0..1 with zero off-screen overflow on 1080p and ultrawide", () => {
    const ids = Array.from({ length: 105 }, (_, i) => `file-${i}`);

    for (const vp of [VP_1080, VP_ULTRAWIDE, { width: 1280, height: 720 }]) {
      const packed = packEntriesIntoNormalizedLayout(ids, vp, DIMS);
      expect(Object.keys(packed)).toHaveLength(105);
      for (const id of ids) {
        const pos = packed[id];
        expect(pos.x).toBeGreaterThanOrEqual(0);
        expect(pos.x).toBeLessThanOrEqual(1);
        expect(pos.y).toBeGreaterThanOrEqual(0);
        expect(pos.y).toBeLessThanOrEqual(1);
        const px = normToCardPx(pos.x, pos.y, vp, DIMS.width, DIMS.height);
        expect(px.x + DIMS.width).toBeLessThanOrEqual(vp.width);
        expect(px.y + DIMS.height).toBeLessThanOrEqual(vp.height);
      }
    }
  });

  it("migrates legacy v1 metadata with off-screen 5-column overflow into clean viewport-packed v2", () => {
    const v1Cards: LegacyDeskMetadataV1["cards"] = {};
    const ids: string[] = [];
    for (let i = 0; i < 105; i++) {
      const id = `legacy-${i}`;
      ids.push(id);
      v1Cards[id] = { x: 40 + (i % 5) * 168, y: 48 + Math.floor(i / 5) * 184, zIndex: i + 1 };
    }
    const legacy: LegacyDeskMetadataV1 = {
      version: 1,
      deskPath: "C:\\Users\\Frank\\OneDrive\\Desktop",
      activeThemeId: "warm-desk-mat",
      showPreviews: true,
      cards: v1Cards,
      stacks: [],
    };

    const migrated = ensureNormalizedMetadata(legacy, legacy.deskPath, ids, VP_1080, DIMS);
    expect(migrated.version).toBe(2);
    expect(Object.keys(migrated.cards)).toHaveLength(105);
    expect(migrated.cards["legacy-104"].y).toBeLessThanOrEqual(1);
  });

  it("groups loose cards preserving custom drop pixel offsets", () => {
    const meta = sampleMeta();
    const { metadata, stackId } = groupLooseCardsIntoStack(meta, ["a", "b"], {
      color: "#3B6FD8",
      dropPixelOffsets: { b: { dx: 34, dy: 26 } },
    });
    const created = metadata.stacks.find((s) => s.id === stackId)!;
    expect(created.members).toHaveLength(2);
    expect(created.members[1]).toMatchObject({ cardId: "b", dx: 34, dy: 26, zIndex: 2 });
  });

  it("moves multiple selected loose cards together and drops multi-selection into an existing stack", () => {
    const meta = sampleMeta();
    const moved = moveLooseCardsBatch(meta, {
      a: { x: 0.5, y: 0.5 },
      b: { x: 0.6, y: 0.5 },
    });
    expect(moved.cards.a.x).toBe(0.5);
    expect(moved.cards.b.x).toBe(0.6);

    const added = addLooseCardsToStack(moved, ["a", "b"], "st-1", 30, 30);
    expect(added.cards.a).toBeUndefined();
    expect(added.cards.b).toBeUndefined();
    expect(added.stacks[0].members).toHaveLength(5);
  });

  it("computes reading-order range for Shift+Click multi-select", () => {
    const meta = sampleMeta();
    const range = getReadingOrderRange(meta, ["a", "b", "c", "d"], "b", "d");
    expect(range).toEqual(["b", "c", "d"]);
  });

  it("adds a single loose card and nudges stack members without altering layer zIndex", () => {
    const meta = sampleMeta();
    const added = addLooseCardToStack(meta, "c", "st-1", 40, 44);
    expect(added.stacks[0].members).toHaveLength(4);

    const nudged = nudgeStackMember(added, "st-1", "m1", -12, 16);
    const m1 = nudged.stacks[0].members.find((m) => m.cardId === "m1")!;
    expect(m1).toMatchObject({ dx: -12, dy: 16, zIndex: 1 });
  });

  it("reorders stack members and Desk objects cleanly", () => {
    const meta = sampleMeta();
    const stepUp = reorderStackMemberZ(meta, "st-1", "m1", "forward");
    expect(stepUp.stacks[0].members.find((m) => m.cardId === "m1")?.zIndex).toBe(2);

    const toBack = reorderStackMemberZ(stepUp, "st-1", "m1", "back");
    expect(
      getZPositionBounds(toBack, { kind: "stack-member", stackId: "st-1", cardId: "m1" })
    ).toEqual({ isFront: false, isBack: true });

    const sentBack = reorderDeskObjectZ(meta, { kind: "stack", id: "st-1" }, "back");
    expect(sentBack.stacks[0].zIndex).toBe(1);
  });

  it("detaches cards, dissolves 1-card stacks, tidies, ungroups, and supports undo/redo", () => {
    const meta = sampleMeta();
    const first = detachStackMember(meta, "st-1", "m3", 0.5, 0.5, VP_1080, DIMS);
    expect(first.dissolved).toBe(false);

    const second = detachStackMember(first.metadata, "st-1", "m2", 0.6, 0.5, VP_1080, DIMS);
    expect(second.dissolved).toBe(true);
    expect(second.metadata.stacks).toHaveLength(0);

    const tidied = tidyStack(meta, "st-1");
    expect(tidied.stacks[0].members[2]).toMatchObject({ dx: 40, dy: 40 });

    let history = createHistory(meta);
    history = pushMetadata(history, ungroupStack(meta, "st-1", VP_1080, DIMS));
    expect(history.present.stacks).toHaveLength(0);
    history = undoHistory(history);
    expect(history.present.stacks).toHaveLength(1);
    history = redoHistory(history);
    expect(history.present.stacks).toHaveLength(0);
  });

  it("snoozes, wakes toward center, handles tab layout, and reconciles live fs updates", () => {
    const meta = sampleMeta();
    const snoozed = snoozeStack(meta, "st-1", 10_000);
    const woken = wakeExpiredStacks(snoozed, 10_001);
    expect(woken.wokenLabels).toEqual(["Reno"]);
    expect(woken.metadata.stacks[0].x).toBeCloseTo(0.48, 2);

    const manualWake = wakeStack(snoozed, "st-1", 0.5, 0.5);
    expect(manualWake.stacks[0].snoozedUntilMs).toBeNull();

    const movedTab = moveStackMemberInTab(meta, "st-1", "m1", 210, 120);
    expect(movedTab.stacks[0].members[0].tabX).toBe(210);

    const addedTab = addCardToStackInTab(movedTab, "st-1", "note-x", 360, 120);
    expect(addedTab.stacks[0].members).toHaveLength(4);

    const afterRemove = removeCardFromDesk(meta, "d", VP_1080, DIMS);
    expect(afterRemove.cards.d).toBeUndefined();

    const reconciled = reconcileEntriesWithMetadata(
      meta,
      ["a", "m1", "m2", "m3", "new-pdf"],
      VP_1080,
      DIMS
    );
    expect(reconciled.addedCount).toBe(1);
    expect(reconciled.removedCount).toBe(3);
    expect(reconciled.metadata.cards["new-pdf"].x).toBeGreaterThan(0.35);
    expect(reconciled.metadata.cards["new-pdf"].x).toBeLessThan(0.65);
  });
});
