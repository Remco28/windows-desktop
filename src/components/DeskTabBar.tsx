import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Folder, Monitor, X } from "lucide-react";

export type OpenTabDescriptor =
  | {
      kind: "stack";
      id: string;
      stackId: string;
      label: string;
      color: string;
    }
  | {
      kind: "folder";
      id: string;
      rootPath: string;
      currentPath: string;
      label: string;
    };

interface DeskTabBarProps {
  deskLabel: string;
  activeTab: string;
  tabs: OpenTabDescriptor[];
  onSelectDesk: () => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onCloseAllTabs: () => void;
}

const MIN_TAB_BUDGET_PX = 126;
const OVERFLOW_BTN_RESERVE_PX = 66;

export function DeskTabBar({
  deskLabel,
  activeTab,
  tabs,
  onSelectDesk,
  onSelectTab,
  onCloseTab,
  onCloseAllTabs,
}: DeskTabBarProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [railWidth, setRailWidth] = useState(640);
  const [overflowOpen, setOverflowOpen] = useState(false);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const update = () => {
      const next = el.clientWidth;
      if (next > 0) setRailWidth(next);
    };
    update();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  useEffect(() => {
    if (!overflowOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOverflowOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOverflowOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [overflowOpen]);

  const { visibleTabs, overflowTabs } = useMemo(() => {
    if (tabs.length === 0) {
      return { visibleTabs: [] as OpenTabDescriptor[], overflowTabs: [] as OpenTabDescriptor[] };
    }
    const maxWithoutOverflow = Math.max(1, Math.floor(railWidth / MIN_TAB_BUDGET_PX));
    if (tabs.length <= maxWithoutOverflow) {
      return { visibleTabs: tabs, overflowTabs: [] as OpenTabDescriptor[] };
    }

    const maxWithOverflow = Math.max(
      1,
      Math.floor((railWidth - OVERFLOW_BTN_RESERVE_PX) / MIN_TAB_BUDGET_PX)
    );
    const activeIdx = tabs.findIndex((t) => t.id === activeTab);
    if (activeIdx >= maxWithOverflow) {
      const head = tabs.slice(0, Math.max(0, maxWithOverflow - 1));
      const activeItem = tabs[activeIdx];
      const vis = [...head, activeItem];
      const visIds = new Set(vis.map((t) => t.id));
      const ov = tabs.filter((t) => !visIds.has(t.id));
      return { visibleTabs: vis, overflowTabs: ov };
    }

    return {
      visibleTabs: tabs.slice(0, maxWithOverflow),
      overflowTabs: tabs.slice(maxWithOverflow),
    };
  }, [activeTab, railWidth, tabs]);

  useEffect(() => {
    if (overflowTabs.length === 0 && overflowOpen) {
      setOverflowOpen(false);
    }
  }, [overflowOpen, overflowTabs.length]);

  return (
    <div className="tab-strip" role="tablist" aria-label="Desk Spaces">
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === "desk"}
        className={`desk-tab desk-tab-pinned${activeTab === "desk" ? " is-active" : ""}`}
        onClick={onSelectDesk}
      >
        <Monitor size={15} strokeWidth={1.7} />
        <span>{deskLabel}</span>
      </button>

      <div ref={railRef} className="tab-strip-dynamic">
        {visibleTabs.map((tab) => {
          const isCurrent = activeTab === tab.id;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isCurrent}
              tabIndex={0}
              title={tab.kind === "folder" ? tab.currentPath : tab.label}
              className={`desk-tab desk-tab-item${isCurrent ? " is-active" : ""}${
                tab.kind === "folder" ? " is-folder-tab" : ""
              }`}
              onClick={() => onSelectTab(tab.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectTab(tab.id);
                }
              }}
            >
              {tab.kind === "folder" ? (
                <Folder size={14} strokeWidth={1.75} className="tab-folder-icon" />
              ) : (
                <span
                  className="tab-color-dot"
                  style={{ backgroundColor: tab.color }}
                />
              )}
              <span className="tab-label">{tab.label}</span>
              <button
                type="button"
                className="tab-close-btn"
                aria-label={`Close ${tab.label} tab`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
                }}
              >
                <X size={13} strokeWidth={1.8} />
              </button>
            </div>
          );
        })}

        {overflowTabs.length > 0 && (
          <div ref={popoverRef} className="tab-overflow-wrap">
            <button
              type="button"
              className={`tab-overflow-btn${overflowOpen ? " is-open" : ""}`}
              aria-expanded={overflowOpen}
              aria-haspopup="menu"
              title={`${overflowTabs.length} more open tab${overflowTabs.length === 1 ? "" : "s"}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setOverflowOpen((prev) => !prev)}
            >
              <span>+{overflowTabs.length}</span>
              <ChevronDown size={13} strokeWidth={1.9} />
            </button>

            {overflowOpen && (
              <div
                className="tab-overflow-popover"
                role="menu"
                aria-label="More open tabs"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="tab-overflow-header">
                  <span>Open Tabs ({tabs.length})</span>
                  <button
                    type="button"
                    className="tab-overflow-clear"
                    onClick={() => {
                      setOverflowOpen(false);
                      onCloseAllTabs();
                    }}
                  >
                    Close all
                  </button>
                </div>
                <div className="tab-overflow-list">
                  {tabs.map((tab) => {
                    const isCurrent = activeTab === tab.id;
                    return (
                      <div
                        key={tab.id}
                        role="menuitem"
                        tabIndex={0}
                        className={`tab-overflow-row${isCurrent ? " is-active" : ""}`}
                        onClick={() => {
                          onSelectTab(tab.id);
                          setOverflowOpen(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onSelectTab(tab.id);
                            setOverflowOpen(false);
                          }
                        }}
                      >
                        {tab.kind === "folder" ? (
                          <Folder size={14} strokeWidth={1.75} className="tab-folder-icon" />
                        ) : (
                          <span
                            className="tab-color-dot"
                            style={{ backgroundColor: tab.color }}
                          />
                        )}
                        <span className="tab-overflow-name">{tab.label}</span>
                        <span className="tab-overflow-kind">
                          {tab.kind === "folder" ? "Folder" : "Stack"}
                        </span>
                        <button
                          type="button"
                          className="tab-close-btn"
                          aria-label={`Close ${tab.label} tab`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseTab(tab.id);
                          }}
                        >
                          <X size={13} strokeWidth={1.8} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
