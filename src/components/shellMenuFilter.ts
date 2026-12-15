import type { ShellMenuItem } from "../backend/types";

/**
 * Canonical Windows Shell verbs already represented in the top quick action bar
 * (Peek | Copy | Cut | Rename | Delete).
 */
const QUICKBAR_DEDUPE_VERBS = new Set(["cut", "copy", "delete", "rename"]);

/**
 * Fallback normalized labels for shell extensions that omit canonical verbs.
 */
const QUICKBAR_DEDUPE_LABELS = new Set(["cut", "copy", "delete", "rename"]);

function normalizeLabel(label: string): string {
  return label.replace(/&/g, "").trim().toLowerCase();
}

/**
 * Filters a Windows Shell menu tree for Unified mode:
 * - Removes top-level Cut / Copy / Rename / Delete items already shown in the quickbar
 * - Recursively cleans nested submenus
 * - Collapses leading, trailing, and consecutive separators
 */
export function filterShellMenuItems(
  items: ShellMenuItem[],
  dedupeQuickbar: boolean
): ShellMenuItem[] {
  const cleaned: ShellMenuItem[] = [];

  for (const item of items) {
    if (item.isSeparator) {
      // Collapse consecutive or leading separators
      if (cleaned.length > 0 && !cleaned[cleaned.length - 1].isSeparator) {
        cleaned.push(item);
      }
      continue;
    }

    const normLabel = normalizeLabel(item.label);
    if (!normLabel) continue;

    if (dedupeQuickbar) {
      const verb = item.verb?.trim().toLowerCase() ?? "";
      if (QUICKBAR_DEDUPE_VERBS.has(verb) || QUICKBAR_DEDUPE_LABELS.has(normLabel)) {
        continue;
      }
    }

    if (item.children.length > 0) {
      const nextChildren = filterShellMenuItems(item.children, false);
      if (nextChildren.length === 0) {
        continue;
      }
      cleaned.push({ ...item, children: nextChildren });
    } else {
      cleaned.push(item);
    }
  }

  // Trim trailing separator
  while (cleaned.length > 0 && cleaned[cleaned.length - 1].isSeparator) {
    cleaned.pop();
  }

  return cleaned;
}

/**
 * Returns true if the given Windows Shell menu item represents the native
 * Rename action, which we intercept to trigger our inline F2 card rename.
 */
export function isShellRenameItem(item: ShellMenuItem): boolean {
  const verb = item.verb?.trim().toLowerCase() ?? "";
  if (verb === "rename") return true;
  return normalizeLabel(item.label) === "rename";
}
