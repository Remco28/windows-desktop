import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChevronRight } from "lucide-react";

export interface ContextMenuQuickAction {
  id: string;
  label: string;
  title?: string;
  icon: ReactNode;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface ContextMenuQuickBar {
  kind: "quickbar";
  id: string;
  actions: ContextMenuQuickAction[];
}

export interface ContextMenuSection {
  kind: "section";
  id: string;
  label: string;
}

export interface ContextMenuEntry {
  kind: "item";
  id: string;
  label: string;
  shortcut?: string;
  icon?: ReactNode;
  iconDataUrl?: string | null;
  dotColor?: string;
  bold?: boolean;
  subtle?: boolean;
  muted?: boolean;
  disabled?: boolean;
  danger?: boolean;
  children?: ContextMenuRow[];
  onSelect?: () => void;
}

export interface ContextMenuDivider {
  kind: "divider";
  id: string;
}

export type ContextMenuRow =
  | ContextMenuQuickBar
  | ContextMenuSection
  | ContextMenuEntry
  | ContextMenuDivider;

interface ContextMenuProps {
  x: number;
  y: number;
  rows: ContextMenuRow[];
  onClose: () => void;
}

interface SubmenuPanelProps {
  anchorRect: DOMRect;
  rows: ContextMenuRow[];
  depth: number;
  onClose: () => void;
  onPointerEnterPanel: () => void;
  onPointerLeavePanel: () => void;
}

function MenuRowsList({
  rows,
  depth,
  onClose,
}: {
  rows: ContextMenuRow[];
  depth: number;
  onClose: () => void;
}) {
  const [openSub, setOpenSub] = useState<{ id: string; rect: DOMRect } | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const hasAnyIcon = rows.some(
    (r) => r.kind === "item" && (Boolean(r.icon) || Boolean(r.iconDataUrl))
  );

  const cancelCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleCloseSub = useCallback(() => {
    cancelCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpenSub(null);
      closeTimerRef.current = null;
    }, 140);
  }, [cancelCloseTimer]);

  useEffect(() => {
    return () => cancelCloseTimer();
  }, [cancelCloseTimer]);

  // If rows refresh (e.g., async Windows Shell load completes), close stale submenus
  useEffect(() => {
    setOpenSub((prev) => {
      if (!prev) return null;
      const stillExists = rows.some(
        (r) => r.kind === "item" && r.id === prev.id && r.children && r.children.length > 0
      );
      return stillExists ? prev : null;
    });
  }, [rows]);

  const openSubRow = openSub
    ? rows.find(
        (r): r is ContextMenuEntry =>
          r.kind === "item" && r.id === openSub.id && Boolean(r.children?.length)
      )
    : null;

  return (
    <>
      {rows.map((row) => {
        if (row.kind === "divider") {
          return <div key={row.id} className="context-menu-divider" role="separator" />;
        }

        if (row.kind === "section") {
          return (
            <div key={row.id} className="context-menu-section" role="presentation">
              {row.label}
            </div>
          );
        }

        if (row.kind === "quickbar") {
          return (
            <div
              key={row.id}
              className="context-menu-quickbar"
              role="group"
              aria-label="Quick actions"
              onMouseEnter={() => {
                cancelCloseTimer();
                setOpenSub(null);
              }}
            >
              {row.actions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  role="menuitem"
                  className={`context-menu-quick-btn${action.primary ? " is-primary" : ""}${
                    action.danger ? " is-danger" : ""
                  }`}
                  title={action.title ?? action.label}
                  disabled={action.disabled}
                  onClick={() => {
                    action.onSelect();
                    onClose();
                  }}
                >
                  <span className="context-menu-quick-icon" aria-hidden="true">
                    {action.icon}
                  </span>
                  <span className="context-menu-quick-label">{action.label}</span>
                </button>
              ))}
            </div>
          );
        }

        const hasChildren = Boolean(row.children && row.children.length > 0);
        const isSubOpen = openSub?.id === row.id;

        return (
          <button
            key={row.id}
            type="button"
            role="menuitem"
            aria-haspopup={hasChildren ? "menu" : undefined}
            aria-expanded={hasChildren ? isSubOpen : undefined}
            className={`context-menu-item${row.danger ? " is-danger" : ""}${
              row.bold ? " is-bold" : ""
            }${row.subtle ? " is-subtle" : ""}${row.muted ? " is-muted" : ""}${
              isSubOpen ? " is-sub-open" : ""
            }`}
            disabled={row.disabled}
            onMouseEnter={(e) => {
              cancelCloseTimer();
              if (hasChildren && !row.disabled) {
                setOpenSub({ id: row.id, rect: e.currentTarget.getBoundingClientRect() });
              } else {
                setOpenSub(null);
              }
            }}
            onMouseLeave={() => {
              if (hasChildren) {
                scheduleCloseSub();
              }
            }}
            onClick={(e) => {
              if (hasChildren && !row.onSelect) {
                e.stopPropagation();
                cancelCloseTimer();
                setOpenSub({ id: row.id, rect: e.currentTarget.getBoundingClientRect() });
                return;
              }
              if (row.onSelect) {
                row.onSelect();
                onClose();
              }
            }}
          >
            <span className="context-menu-item-left">
              {row.dotColor ? (
                <span
                  className="context-menu-dot"
                  style={{ background: row.dotColor }}
                  aria-hidden="true"
                />
              ) : hasAnyIcon ? (
                <span className="context-menu-icon" aria-hidden="true">
                  {row.iconDataUrl ? (
                    <img
                      src={row.iconDataUrl}
                      alt=""
                      className="context-menu-icon-img"
                      draggable={false}
                    />
                  ) : (
                    row.icon ?? null
                  )}
                </span>
              ) : null}
              <span className="context-menu-label">{row.label}</span>
            </span>

            {hasChildren ? (
              <ChevronRight size={13} className="context-menu-chevron" aria-hidden="true" />
            ) : row.shortcut ? (
              <span className="context-menu-shortcut">{row.shortcut}</span>
            ) : null}
          </button>
        );
      })}

      {openSub && openSubRow?.children && depth < 3 && (
        <SubmenuPanel
          anchorRect={openSub.rect}
          rows={openSubRow.children}
          depth={depth + 1}
          onClose={onClose}
          onPointerEnterPanel={cancelCloseTimer}
          onPointerLeavePanel={scheduleCloseSub}
        />
      )}
    </>
  );
}

function SubmenuPanel({
  anchorRect,
  rows,
  depth,
  onClose,
  onPointerEnterPanel,
  onPointerLeavePanel,
}: SubmenuPanelProps) {
  const subRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({
    left: anchorRect.right - 2,
    top: anchorRect.top - 4,
  });

  useLayoutEffect(() => {
    const el = subRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = anchorRect.right - 2;
    if (left + rect.width > vw - pad) {
      // Flip to the left of the parent item
      left = Math.max(pad, anchorRect.left - rect.width + 2);
    }

    let top = anchorRect.top - 4;
    if (top + rect.height > vh - pad) {
      top = Math.max(pad, vh - rect.height - pad);
    }

    setPos({ left, top });
  }, [anchorRect, rows]);

  return (
    <div
      ref={subRef}
      className="context-menu context-submenu"
      role="menu"
      style={{ left: pos.left, top: pos.top, zIndex: 900 + depth * 10 }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseEnter={onPointerEnterPanel}
      onMouseLeave={onPointerLeavePanel}
      onContextMenu={(e) => e.preventDefault()}
    >
      <MenuRowsList rows={rows} depth={depth} onClose={onClose} />
    </div>
  );
}

export function ContextMenu({ x, y, rows, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.min(x, Math.max(pad, window.innerWidth - rect.width - pad));
    const top = Math.min(y, Math.max(pad, window.innerHeight - rect.height - pad));
    setPos({ left, top });
  }, [x, y, rows]);

  useEffect(() => {
    function handleOutside() {
      onClose();
    }
    window.addEventListener("pointerdown", handleOutside);
    return () => window.removeEventListener("pointerdown", handleOutside);
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      style={{ left: pos.left, top: pos.top }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <MenuRowsList rows={rows} depth={0} onClose={onClose} />
    </div>
  );
}
