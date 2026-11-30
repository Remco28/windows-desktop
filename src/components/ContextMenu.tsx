import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface ContextMenuEntry {
  kind: "item";
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

export interface ContextMenuDivider {
  kind: "divider";
  id: string;
}

export type ContextMenuRow = ContextMenuEntry | ContextMenuDivider;

interface ContextMenuProps {
  x: number;
  y: number;
  rows: ContextMenuRow[];
  onClose: () => void;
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
      {rows.map((row) =>
        row.kind === "divider" ? (
          <div key={row.id} className="context-menu-divider" role="separator" />
        ) : (
          <button
            key={row.id}
            type="button"
            role="menuitem"
            className={`context-menu-item${row.danger ? " is-danger" : ""}`}
            disabled={row.disabled}
            onClick={() => {
              row.onSelect();
              onClose();
            }}
          >
            <span className="context-menu-label">{row.label}</span>
            {row.shortcut && (
              <span className="context-menu-shortcut">{row.shortcut}</span>
            )}
          </button>
        )
      )}
    </div>
  );
}
