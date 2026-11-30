import { describe, expect, it } from "vitest";
import type { DeskMetadata } from "../backend/types";
import {
  addLooseCardToStack,
  createHistory,
  detachStackMember,
  getZPositionBounds,
  groupLooseCardsIntoStack,
  nudgeStackMember,
  pushMetadata,
  redoHistory,
  reorderDeskObjectZ,
  reorderStackMemberZ,
  tidyStack,
  undoHistory,
  ungroupStack,
} from "./deskStore";

function sampleMeta(): DeskMetadata {
  return {
    version: 1,
    deskPath: "C:\\Users\\Frank\\Desktop",
    activeThemeId: "warm-desk-mat",
    showPreviews: true,
    cards: {
      a: { x: 100, y: 100, zIndex: 1 },
      b: { x: 136, y: 128, zIndex: 2 },
      c: { x: 300, y: 200, zIndex: 3 },
    },
    stacks: [
      {
        id: "st-1",
        label: "Reno",
        color: "#C4633E",
        x: 50,
        y: 60,
        zIndex: 4,
        hidePreviews: false,
        snoozedUntilMs: null,
        subfolderBackedPath: null,
        members: [
          { cardId: "m1", dx: 0, dy: 0, zIndex: 1, tabX: 40, tabY: 76 },
          { cardId: "m2", dx: 30, dy: 25, zIndex: 2, tabX: 200, tabY: 76 },
          { cardId: "m3", dx: 55, dy: 60, zIndex: 3, tabX: 360, tabY: 76 },
        ],
      },
    ],
  };
}

describe("deskStore spatial & z-order operations", () => {
  it("groups loose cards preserving dropped offsets when requested", () => {
    const meta = sampleMeta();
    const { metadata, stackId } = groupLooseCardsIntoStack(meta, ["a", "b"], {
      color: "#3B6FD8",
      preserveDropOffsets: true,
    });
    expect(stackId).toBeTruthy();
    expect(metadata.cards.a).toBeUndefined();
    expect(metadata.cards.b).toBeUndefined();
    const created = metadata.stacks.find((s) => s.id === stackId)!;
    expect(created.members).toHaveLength(2);
    expect(created.members[0]).toMatchObject({ cardId: "a", dx: 0, dy: 0, zIndex: 1 });
    expect(created.members[1]).toMatchObject({ cardId: "b", dx: 36, dy: 28, zIndex: 2 });
  });

  it("adds a loose card into an existing stack at the dropped offset", () => {
    const meta = sampleMeta();
    const next = addLooseCardToStack(meta, "c", "st-1", 44, 52);
    expect(next.cards.c).toBeUndefined();
    const st = next.stacks[0];
    expect(st.members).toHaveLength(4);
    expect(st.members[3]).toMatchObject({ cardId: "c", dx: 44, dy: 52, zIndex: 4 });
  });

  it("nudges a peeking stack member WITHOUT altering its zIndex layer", () => {
    const meta = sampleMeta();
    const next = nudgeStackMember(meta, "st-1", "m1", -14, 18);
    const m1 = next.stacks[0].members.find((m) => m.cardId === "m1")!;
    expect(m1.dx).toBe(-14);
    expect(m1.dy).toBe(18);
    expect(m1.zIndex).toBe(1);
  });

  it("reorders stack members with forward, backward, front, and back", () => {
    const meta = sampleMeta();
    const stepUp = reorderStackMemberZ(meta, "st-1", "m1", "forward");
    expect(stepUp.stacks[0].members.find((m) => m.cardId === "m1")?.zIndex).toBe(2);
    expect(stepUp.stacks[0].members.find((m) => m.cardId === "m2")?.zIndex).toBe(1);

    const toFront = reorderStackMemberZ(meta, "st-1", "m1", "front");
    expect(toFront.stacks[0].members.find((m) => m.cardId === "m1")?.zIndex).toBe(3);

    const toBack = reorderStackMemberZ(toFront, "st-1", "m1", "back");
    expect(toBack.stacks[0].members.find((m) => m.cardId === "m1")?.zIndex).toBe(1);

    const bounds = getZPositionBounds(toBack, {
      kind: "stack-member",
      stackId: "st-1",
      cardId: "m1",
    });
    expect(bounds).toEqual({ isFront: false, isBack: true });
  });

  it("reorders Desk-level stacks and loose cards cleanly", () => {
    const meta = sampleMeta();
    const sentBack = reorderDeskObjectZ(meta, { kind: "stack", id: "st-1" }, "back");
    expect(sentBack.stacks[0].zIndex).toBe(1);
    expect(sentBack.cards.c.zIndex).toBe(4);
  });

  it("detaches a card and dissolves a 2-card stack cleanly", () => {
    const meta = sampleMeta();
    const first = detachStackMember(meta, "st-1", "m3", 400, 300);
    expect(first.dissolved).toBe(false);
    expect(first.metadata.cards.m3).toMatchObject({ x: 400, y: 300 });
    expect(first.metadata.stacks[0].members).toHaveLength(2);

    const second = detachStackMember(first.metadata, "st-1", "m2", 420, 320);
    expect(second.dissolved).toBe(true);
    expect(second.metadata.stacks).toHaveLength(0);
    expect(second.metadata.cards.m1).toMatchObject({ x: 50, y: 60 });
    expect(second.metadata.cards.m2).toMatchObject({ x: 420, y: 320 });
  });

  it("tidies a stack into neat 24px offsets while preserving z-order", () => {
    const meta = sampleMeta();
    const reordered = reorderStackMemberZ(meta, "st-1", "m3", "back");
    const tidied = tidyStack(reordered, "st-1");
    const m3 = tidied.stacks[0].members.find((m) => m.cardId === "m3")!;
    const m1 = tidied.stacks[0].members.find((m) => m.cardId === "m1")!;
    const m2 = tidied.stacks[0].members.find((m) => m.cardId === "m2")!;
    expect(m3).toMatchObject({ dx: 0, dy: 0, zIndex: 1 });
    expect(m1).toMatchObject({ dx: 24, dy: 24, zIndex: 2 });
    expect(m2).toMatchObject({ dx: 48, dy: 48, zIndex: 3 });
  });

  it("ungroups a stack keeping every card at its screen position and supports undo/redo", () => {
    const meta = sampleMeta();
    let history = createHistory(meta);
    const ungrouped = ungroupStack(meta, "st-1");
    history = pushMetadata(history, ungrouped);

    expect(history.present.stacks).toHaveLength(0);
    expect(history.present.cards.m2).toMatchObject({ x: 80, y: 85 });

    history = undoHistory(history);
    expect(history.present.stacks).toHaveLength(1);
    expect(history.present.cards.m2).toBeUndefined();

    history = redoHistory(history);
    expect(history.present.stacks).toHaveLength(0);
  });
});
