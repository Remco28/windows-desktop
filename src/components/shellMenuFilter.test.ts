import { describe, expect, it } from "vitest";
import type { ShellMenuItem } from "../backend/types";
import { filterShellMenuItems, isShellRenameItem } from "./shellMenuFilter";

function makeItem(
  id: number,
  label: string,
  opts: Partial<ShellMenuItem> = {}
): ShellMenuItem {
  return {
    id,
    label,
    verb: null,
    isSeparator: false,
    disabled: false,
    isDefault: false,
    iconDataUrl: null,
    children: [],
    ...opts,
  };
}

function makeSep(id: number): ShellMenuItem {
  return makeItem(id, "", { isSeparator: true });
}

describe("filterShellMenuItems", () => {
  it("deduplicates Cut, Copy, Rename, and Delete by verb and collapses separators", () => {
    const raw: ShellMenuItem[] = [
      makeSep(1),
      makeItem(2, "Open", { verb: "open", isDefault: true }),
      makeSep(3),
      makeItem(4, "Cut", { verb: "cut" }),
      makeItem(5, "Copy", { verb: "copy" }),
      makeSep(6),
      makeItem(7, "Delete", { verb: "delete" }),
      makeItem(8, "Rename", { verb: "rename" }),
      makeSep(9),
      makeItem(10, "Properties", { verb: "properties" }),
      makeSep(11),
    ];

    const filtered = filterShellMenuItems(raw, true);
    expect(filtered.map((i) => (i.isSeparator ? "---" : i.label))).toEqual([
      "Open",
      "---",
      "Properties",
    ]);
  });

  it("deduplicates by cleaned label when verb is omitted", () => {
    const raw: ShellMenuItem[] = [
      makeItem(1, "&Open"),
      makeItem(2, "Cu&t"),
      makeItem(3, "&Copy"),
      makeItem(4, "&Delete"),
      makeItem(5, "Rena&me"),
      makeItem(6, "Copy as path", { verb: "copyaspath" }),
    ];

    const filtered = filterShellMenuItems(raw, true);
    expect(filtered.map((i) => i.label)).toEqual(["&Open", "Copy as path"]);
  });

  it("preserves nested submenus and does not strip child items named Copy/Delete", () => {
    const raw: ShellMenuItem[] = [
      makeItem(10, "7-Zip", {
        children: [
          makeSep(11),
          makeItem(12, "Extract Here"),
          makeItem(13, "Copy", { verb: "copy" }),
          makeSep(14),
        ],
      }),
      makeItem(20, "Empty Submenu", {
        children: [makeSep(21)],
      }),
    ];

    const filtered = filterShellMenuItems(raw, true);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].label).toBe("7-Zip");
    expect(filtered[0].children.map((c) => c.label)).toEqual(["Extract Here", "Copy"]);
  });

  it("keeps Cut/Copy/Rename/Delete when dedupeQuickbar is false", () => {
    const raw: ShellMenuItem[] = [
      makeItem(1, "Cut", { verb: "cut" }),
      makeItem(2, "Properties", { verb: "properties" }),
    ];
    expect(filterShellMenuItems(raw, false).map((i) => i.label)).toEqual([
      "Cut",
      "Properties",
    ]);
  });

  it("detects rename items via verb or label", () => {
    expect(isShellRenameItem(makeItem(1, "Something", { verb: "rename" }))).toBe(true);
    expect(isShellRenameItem(makeItem(2, "Rena&me"))).toBe(true);
    expect(isShellRenameItem(makeItem(3, "Rename Stack"))).toBe(false);
  });
});
