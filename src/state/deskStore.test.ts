import { describe, expect, it } from "vitest";
import {
  CARD_DENSITY_DIMENSIONS,
  type DeskMetadata,
  type FileEntry,
  type LegacyDeskMetadataV1,
} from "../backend/types";
import {
  CALM_DESK_INITIAL_LIMIT,
  addCardToStackInTab,
  addDrawerCardToStack,
  addLooseCardToStack,
  addLooseCardsToStack,
  applyAiStackPlan,
  arrangeLooseCardsCleanly,
  arrangeStackTabGrid,
  buildCalmInitialMetadata,
  createHistory,
  cycleStackTopCard,
  detachStackMember,
  detachStackMembers,
  detectAndRecoverClutteredPileup,
  ensureNormalizedMetadata,
  ensureStackTabSpacing,
  findOpenDeskSlot,
  findSpatialNeighborCard,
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
  moveLooseCardsBatch,
  moveStackMemberInTab,
  moveStackMembersBatchInTab,
  normToCardPx,
  normToStackPx,
  nudgeStackMember,
  nudgeStackMemberToLoose,
  packEntriesIntoNormalizedLayout,
  placeDrawerCardOnDesk,
  pushMetadata,
  reconcileEntriesWithMetadata,
  redoHistory,
  removeCardFromDesk,
  removeCardsFromDesk,
  renameCardIdInMetadata,
  reorderDeskObjectZ,
  reorderStackMemberZ,
  setStackTopCard,
  setStackViewMode,
  snoozeStack,
  sweepStaleLooseToDrawer,
  tidyStack,
  toggleStickOutStackMember,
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

    const entries: FileEntry[] = ids.map((id, i) => ({
      id,
      fileName: `${id}.pdf`,
      relativePath: `${id}.pdf`,
      kind: "file",
      extension: "PDF",
      sizeBytes: 1000,
      modifiedAtMs: 1_700_000_000_000 + i * 1000,
    }));

    const { metadata: migrated } = ensureNormalizedMetadata(
      legacy,
      legacy.deskPath,
      entries,
      VP_1080,
      DIMS
    );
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

    const { metadata: withSecondStack, stackId: st2 } = groupLooseCardsIntoStack(
      added,
      ["c", "d"],
      { color: "#3D8B68" }
    );
    expect(withSecondStack.stacks).toHaveLength(2);
    const merged = mergeStacks(withSecondStack, st2, "st-1");
    expect(merged.stacks).toHaveLength(1);
    expect(merged.stacks[0].members).toHaveLength(7);
  });

  it("computes reading-order range for Shift+Click multi-select", () => {
    const meta = sampleMeta();
    const range = getReadingOrderRange(meta, ["a", "b", "c", "d"], "b", "d");
    expect(range).toEqual(["b", "c", "d"]);
  });

  it("adds a single loose card and nudges stack members without shifting the stack or altering layer zIndex", () => {
    const meta = sampleMeta();
    const added = addLooseCardToStack(meta, "c", "st-1", 40, 44);
    expect(added.stacks[0].members).toHaveLength(4);

    const beforePx = normToStackPx(added.stacks[0], VP_1080, DIMS);
    const nudged = nudgeStackMember(added, "st-1", "m1", 160, 140);
    const afterPx = normToStackPx(nudged.stacks[0], VP_1080, DIMS);
    expect(afterPx).toEqual(beforePx);

    const m1 = nudged.stacks[0].members.find((m) => m.cardId === "m1")!;
    expect(m1).toMatchObject({ dx: 160, dy: 140, zIndex: 1 });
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

  it("keeps cluttered 105-file first launch calm via Unsorted Drawer and recovers buried pileups", () => {
    const now = Date.now();
    const entries: FileEntry[] = Array.from({ length: 105 }, (_, i) => ({
      id: `f-${i}`,
      fileName: `doc-${i}.pdf`,
      relativePath: `doc-${i}.pdf`,
      kind: "file",
      extension: "PDF",
      sizeBytes: 1024,
      modifiedAtMs: now - i * 86_400_000,
    }));

    const fresh = buildCalmInitialMetadata(entries, "C:\\Desktop", VP_1080, DIMS);
    expect(Object.keys(fresh.metadata.cards)).toHaveLength(CALM_DESK_INITIAL_LIMIT);
    expect(fresh.tuckedToDrawer).toBe(105 - CALM_DESK_INITIAL_LIMIT);
    expect(fresh.metadata.drawerIds).toHaveLength(105 - CALM_DESK_INITIAL_LIMIT);

    // Simulate the v1.1 bottom-edge pileup (70 cards clamped at y = 1.0) + 1 existing stack
    const pileupCards: DeskMetadata["cards"] = {};
    entries.slice(0, 70).forEach((e, idx) => {
      pileupCards[e.id] = { x: (idx % 5) * 0.15, y: 1.0, zIndex: idx + 1 };
    });
    const piledMeta: DeskMetadata = {
      ...sampleMeta(),
      cards: pileupCards,
      drawerIds: [],
    };
    const recovered = detectAndRecoverClutteredPileup(piledMeta, entries, VP_1080, DIMS);
    expect(recovered.recoveredToDrawer).toBeGreaterThan(40);
    expect(Object.keys(recovered.metadata.cards).length).toBeLessThanOrEqual(
      CALM_DESK_INITIAL_LIMIT
    );
    expect(recovered.metadata.stacks).toHaveLength(1); // Existing stacks preserved
  });

  it("finds unobstructed slots, sweeps stale loose cards, pulls from Drawer, and applies AI Stack plan", () => {
    const now = Date.now();
    const entries: FileEntry[] = [
      { id: "a", fileName: "80_Elizabeth.pdf", relativePath: "80_Elizabeth.pdf", kind: "file", extension: "PDF", sizeBytes: 100, modifiedAtMs: now - 2 * 86_400_000 },
      { id: "b", fileName: "apt3c_report.pdf", relativePath: "apt3c_report.pdf", kind: "file", extension: "PDF", sizeBytes: 100, modifiedAtMs: now - 45 * 86_400_000 },
      { id: "c", fileName: "401k_est.xlsx", relativePath: "401k_est.xlsx", kind: "file", extension: "XLSX", sizeBytes: 100, modifiedAtMs: now - 60 * 86_400_000 },
      { id: "d", fileName: "fencing_guide.pdf", relativePath: "fencing_guide.pdf", kind: "file", extension: "PDF", sizeBytes: 100, modifiedAtMs: now - 90 * 86_400_000 },
    ];

    const meta = sampleMeta();
    const openSlot = findOpenDeskSlot(meta, VP_1080, DIMS);
    expect(openSlot).not.toBeNull();

    // Sweep files older than 30 days into Drawer
    const swept = sweepStaleLooseToDrawer(meta, entries, 30, now);
    expect(swept.sweptCount).toBe(3); // b, c, d
    expect(swept.metadata.cards.a).toBeDefined();
    expect(swept.metadata.drawerIds).toEqual(expect.arrayContaining(["b", "c", "d"]));

    // Pull one back from Drawer onto Desk & add another directly into an existing Stack
    const pulled = placeDrawerCardOnDesk(swept.metadata, "b", VP_1080, DIMS);
    expect(pulled.placed).toBe(true);
    expect(pulled.metadata.cards.b).toBeDefined();
    expect(pulled.metadata.drawerIds).not.toContain("b");

    const stacked = addDrawerCardToStack(pulled.metadata, "c", "st-1");
    expect(stacked.stacks[0].members.some((m) => m.cardId === "c")).toBe(true);

    // Arrange cleanly
    const arranged = arrangeLooseCardsCleanly(meta, VP_1080, DIMS);
    expect(arranged.arrangedCount).toBe(4);

    // Apply AI Stack plan across loose + Drawer items
    const aiApplied = applyAiStackPlan(
      swept.metadata,
      entries,
      {
        stacks: [
          { label: "Apartment 3C", files: ["80_Elizabeth.pdf", "apt3c_report.pdf"] },
          { label: "Finances", files: ["401k_est.xlsx", "nonexistent_hallucination.pdf"] },
        ],
        drawer: ["fencing_guide.pdf"],
      },
      ["#C4633E", "#3B6FD8"],
      VP_1080,
      DIMS
    );
    expect(aiApplied.stacksCreated).toBe(2);
    expect(aiApplied.filesGrouped).toBe(3);
    expect(aiApplied.metadata.drawerIds).toContain("d");
  });

  it("preserves exact Desk/Stack/Drawer layout across file renames and removes filed batches cleanly", () => {
    const meta: DeskMetadata = {
      ...sampleMeta(),
      drawerIds: ["drawer-1"],
    };

    const renamedLoose = renameCardIdInMetadata(meta, "a", "a-renamed");
    expect(renamedLoose.cards["a"]).toBeUndefined();
    expect(renamedLoose.cards["a-renamed"]).toEqual(meta.cards["a"]);

    const renamedStacked = renameCardIdInMetadata(renamedLoose, "m2", "m2-renamed");
    expect(renamedStacked.stacks[0].members.some((m) => m.cardId === "m2-renamed")).toBe(true);
    expect(renamedStacked.stacks[0].members.some((m) => m.cardId === "m2")).toBe(false);

    const renamedDrawer = renameCardIdInMetadata(renamedStacked, "drawer-1", "drawer-renamed");
    expect(renamedDrawer.drawerIds).toEqual(["drawer-renamed"]);

    // Filing an entire stack removes the stack cleanly without leaving orphans
    const afterStackFiled = removeCardsFromDesk(
      renamedDrawer,
      ["m1", "m2-renamed", "m3"],
      VP_1080,
      DIMS
    );
    expect(afterStackFiled.stacks).toHaveLength(0);
    expect(afterStackFiled.cards["m1"]).toBeUndefined();
  });

  it("supports multi-select batch drag, Shift-range select, grid arrange & batch detach inside a Stack Tab", () => {
    const meta = sampleMeta();
    const range = getTabReadingOrderRange(meta.stacks[0], "m1", "m3");
    expect(range).toEqual(["m1", "m2", "m3"]);

    const batchMoved = moveStackMembersBatchInTab(meta, "st-1", {
      m1: { tabX: 120, tabY: 160 },
      m2: { tabX: 250, tabY: 160 },
    });
    expect(batchMoved.stacks[0].members.find((m) => m.cardId === "m1")?.tabX).toBe(120);
    expect(batchMoved.stacks[0].members.find((m) => m.cardId === "m2")?.tabX).toBe(250);

    const gridded = arrangeStackTabGrid(batchMoved, "st-1", VP_1080, DIMS);
    expect(gridded.stacks[0].members.find((m) => m.cardId === "m1")?.tabY).toBe(72);

    const detached = detachStackMembers(gridded, "st-1", ["m1", "m2"], VP_1080, DIMS);
    expect(detached.dissolved).toBe(true);
    expect(detached.metadata.stacks).toHaveLength(0);
    expect(detached.metadata.cards["m1"]).toBeDefined();
    expect(detached.metadata.cards["m2"]).toBeDefined();
    expect(detached.metadata.cards["m3"]).toBeDefined();
  });

  it("renders compact Stacked paper piles for 20-card stacks and switches cleanly between Stacked, Loose, and Fanned views", () => {
    const bigMembers = Array.from({ length: 20 }, (_, i) => ({
      cardId: `doc-${i + 1}`,
      dx: 0,
      dy: 0,
      zIndex: i + 1,
      tabX: 32 + (i % 5) * 136,
      tabY: 72 + Math.floor(i / 5) * 150,
    }));
    const meta: DeskMetadata = {
      ...sampleMeta(),
      stacks: [
        {
          id: "big-stack",
          label: "20 Docs",
          color: "#3B6FD8",
          viewMode: "stacked",
          x: 0.2,
          y: 0.2,
          zIndex: 10,
          hidePreviews: false,
          snoozedUntilMs: null,
          subfolderBackedPath: null,
          members: bigMembers,
        },
      ],
    };

    const bigStack = meta.stacks[0];
    expect(getStackViewMode(bigStack)).toBe("stacked");
    expect(getStackTopCardId(bigStack)).toBe("doc-20");

    // Stacked footprint stays compact regardless of 20 items, with top card at (0,0) and <= 6 visible sheets
    const stackedFp = getStackFootprint(bigStack, DIMS);
    expect(stackedFp.width).toBe(DIMS.width + 15);
    expect(stackedFp.height).toBe(DIMS.height + 15);
    const stackedPoses = getStackMemberRenderLayout(bigStack);
    expect(stackedPoses.get("doc-20")).toMatchObject({ dx: 0, dy: 0, rotation: 0, visible: true });
    const visibleCount = Array.from(stackedPoses.values()).filter((p) => p.visible).length;
    expect(visibleCount).toBe(6);

    // Switching to Loose generates organic scatter with non-zero offsets and subtle angles
    const looseMeta = setStackViewMode(meta, "big-stack", "loose");
    const looseStack = looseMeta.stacks[0];
    expect(getStackViewMode(looseStack)).toBe("loose");
    const loosePoses = getStackMemberRenderLayout(looseStack);
    expect(Array.from(loosePoses.values()).every((p) => p.visible)).toBe(true);
    expect(looseStack.members.some((m) => m.dx !== 0 || m.dy !== 0)).toBe(true);

    // Custom manual offsets survive Stacked -> Loose round-trip
    const nudged = nudgeStackMember(looseMeta, "big-stack", "doc-5", 74, 18);
    const backToStacked = setStackViewMode(nudged, "big-stack", "stacked");
    const backToLoose = setStackViewMode(backToStacked, "big-stack", "loose");
    expect(
      backToLoose.stacks[0].members.find((m) => m.cardId === "doc-5")
    ).toMatchObject({ dx: 74, dy: 18 });

    // Fanned mode caps step for 20-card stacks so it does not explode off-screen
    const fannedMeta = setStackViewMode(backToLoose, "big-stack", "fanned");
    expect(getStackViewMode(fannedMeta.stacks[0])).toBe("fanned");
    const fannedFp = getStackFootprint(fannedMeta.stacks[0], DIMS);
    expect(fannedFp.width).toBeLessThanOrEqual(DIMS.width + 200);
  });

  it("supports Cover Card selection, forward/backward riffle cycling, and Stick Out / Tuck In on buried cards", () => {
    const meta = sampleMeta();
    const stacked = setStackViewMode(meta, "st-1", "stacked");

    // Promote buried m1 to top
    const promoted = setStackTopCard(stacked, "st-1", "m1");
    expect(getStackTopCardId(promoted.stacks[0])).toBe("m1");

    // Riffle next cycles through every card cleanly and prev reverses it
    const next1 = cycleStackTopCard(promoted, "st-1", "next");
    expect(getStackTopCardId(next1.stacks[0])).toBe("m3");
    const backToM1 = cycleStackTopCard(next1, "st-1", "prev");
    expect(getStackTopCardId(backToM1.stacks[0])).toBe("m1");

    // Stick Out pops buried m2 to a visible peeking edge in Loose mode without changing its zIndex
    const origZ = backToM1.stacks[0].members.find((m) => m.cardId === "m2")!.zIndex;
    const stuck = toggleStickOutStackMember(backToM1, "st-1", "m2", DIMS);
    expect(stuck.stuckOut).toBe(true);
    expect(getStackViewMode(stuck.metadata.stacks[0])).toBe("loose");
    const stuckM2 = stuck.metadata.stacks[0].members.find((m) => m.cardId === "m2")!;
    expect(isMemberStuckOut(stuckM2)).toBe(true);
    expect(stuckM2.zIndex).toBe(origZ);

    // Sticking out a second non-stuck-out card (m1) chooses a distinct peeking slot
    const stuck2 = toggleStickOutStackMember(stuck.metadata, "st-1", "m1", DIMS);
    expect(stuck2.stuckOut).toBe(true);
    const stuckM1 = stuck2.metadata.stacks[0].members.find((m) => m.cardId === "m1")!;
    expect(isMemberStuckOut(stuckM1)).toBe(true);
    expect(Math.hypot(stuckM1.dx - stuckM2.dx, stuckM1.dy - stuckM2.dy)).toBeGreaterThan(24);

    // Toggling Stick Out again tucks the card back into the pile
    const tucked = toggleStickOutStackMember(stuck2.metadata, "st-1", "m2", DIMS);
    expect(tucked.stuckOut).toBe(false);
    const tuckedM2 = tucked.metadata.stacks[0].members.find((m) => m.cardId === "m2")!;
    expect(isMemberStuckOut(tuckedM2)).toBe(false);

    // Nudging a card directly out of a Stacked pile transitions to Loose without shifting stack anchor
    const anchorBefore = normToStackPx(stacked.stacks[0], VP_1080, DIMS);
    const nudgedLoose = nudgeStackMemberToLoose(stacked, "st-1", "m3", 42, 18);
    expect(getStackViewMode(nudgedLoose.stacks[0])).toBe("loose");
    expect(normToStackPx(nudgedLoose.stacks[0], VP_1080, DIMS)).toEqual(anchorBefore);
  });

  it("navigates Stack Tab cards spatially with cursor keys including row wrap and reading order", () => {
    // 2x3 grid of cards in a Stack Tab
    const cards = [
      { id: "c1", cx: 80, cy: 120 },
      { id: "c2", cx: 216, cy: 120 },
      { id: "c3", cx: 352, cy: 120 },
      { id: "c4", cx: 80, cy: 270 },
      { id: "c5", cx: 216, cy: 270 },
      { id: "c6", cx: 352, cy: 270 },
    ];

    expect(findSpatialNeighborCard(cards, null, "right")).toBe("c1");
    expect(findSpatialNeighborCard(cards, null, "left")).toBe("c6");
    expect(findSpatialNeighborCard(cards, "c1", "right")).toBe("c2");
    expect(findSpatialNeighborCard(cards, "c3", "right")).toBe("c4"); // wraps to next row
    expect(findSpatialNeighborCard(cards, "c4", "left")).toBe("c3"); // wraps to previous row
    expect(findSpatialNeighborCard(cards, "c2", "down")).toBe("c5");
    expect(findSpatialNeighborCard(cards, "c5", "up")).toBe("c2");
    expect(findSpatialNeighborCard(cards, "c2", "up")).toBe("c2"); // stays at top edge

    const meta = sampleMeta();
    expect(getTabReadingOrderIds(meta.stacks[0])).toEqual(["m1", "m2", "m3"]);
  });

  it("gives new stacks comfortable tab spacing and auto-spreads legacy cramped stacks", () => {
    const roomy = CARD_DENSITY_DIMENSIONS.roomy;
    const base = sampleMeta();
    const grouped = groupLooseCardsIntoStack(base, ["a", "b"], {
      id: "st-new",
      color: "#3B6FD8",
    });
    const newStack = grouped.metadata.stacks.find((s) => s.id === "st-new")!;
    expect(Math.abs(newStack.members[1].tabX - newStack.members[0].tabX)).toBeGreaterThanOrEqual(
      roomy.width + 20
    );

    // Legacy 136px stride in Roomy mode (0px gap) gets auto-spread cleanly
    const cramped: DeskMetadata = {
      ...base,
      stacks: [
        {
          ...base.stacks[0],
          members: [
            { cardId: "m1", dx: 0, dy: 0, zIndex: 1, tabX: 32, tabY: 72 },
            { cardId: "m2", dx: 18, dy: 18, zIndex: 2, tabX: 168, tabY: 72 },
          ],
        },
      ],
    };
    const fixed = ensureStackTabSpacing(cramped, "st-1", VP_1080, roomy);
    const fixedMembers = fixed.stacks[0].members;
    expect(fixedMembers[1].tabX - fixedMembers[0].tabX).toBe(roomy.width + 20);

    // Deliberately spaced layout is left untouched
    const custom: DeskMetadata = {
      ...base,
      stacks: [
        {
          ...base.stacks[0],
          members: [
            { cardId: "m1", dx: 0, dy: 0, zIndex: 1, tabX: 40, tabY: 80 },
            { cardId: "m2", dx: 18, dy: 18, zIndex: 2, tabX: 320, tabY: 140 },
          ],
        },
      ],
    };
    const untouched = ensureStackTabSpacing(custom, "st-1", VP_1080, roomy);
    expect(untouched.stacks[0].members[1]).toEqual(custom.stacks[0].members[1]);
  });
});
