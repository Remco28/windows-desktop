import { Archive, FolderPlus, Copy } from "lucide-react";
import type { PinnedCabinet } from "../backend/types";

export function getCabinetSourceBadge(folderPath: string): string {
  const lower = folderPath.trim().toLowerCase();
  if (lower.startsWith("\\\\wsl.localhost\\") || lower.startsWith("\\\\wsl$\\")) {
    return "WSL";
  }
  if (lower.includes("onedrive")) {
    return "OneDrive";
  }
  if (
    lower.includes("google drive") ||
    lower.includes("\\my drive") ||
    lower.includes("\\shared drives")
  ) {
    return "GDrive";
  }
  const driveMatch = folderPath.trim().match(/^([A-Za-z]):/);
  if (driveMatch) {
    return `${driveMatch[1].toUpperCase()}:`;
  }
  if (lower.startsWith("\\\\")) {
    return "Network";
  }
  return "Folder";
}

export interface FilingCabinetBarProps {
  cabinets: PinnedCabinet[];
  visible: boolean;
  activeCabinetId: string | null;
  draggingCount: number;
  draggingStackLabel: string | null;
  ctrlHeld: boolean;
  shiftHeld: boolean;
}

export function FilingCabinetBar({
  cabinets,
  visible,
  activeCabinetId,
  draggingCount,
  draggingStackLabel,
  ctrlHeld,
  shiftHeld,
}: FilingCabinetBarProps) {
  if (cabinets.length === 0) return null;

  const isCopy = ctrlHeld;
  const isSubfolderWrap = Boolean(draggingStackLabel) && shiftHeld;
  const countLabel = draggingCount === 1 ? "1 item" : `${draggingCount} items`;

  return (
    <div
      className={`filing-cabinet-dock${visible ? " is-visible" : ""}`}
      aria-hidden={!visible}
    >
      <div className="filing-cabinet-hint">
        {isCopy ? (
          <>
            <Copy size={12} strokeWidth={1.7} />
            <span>
              Copying {countLabel}
              {isSubfolderWrap ? ` as "${draggingStackLabel}\\" folder` : " flat"}
            </span>
          </>
        ) : isSubfolderWrap ? (
          <>
            <FolderPlus size={12} strokeWidth={1.7} />
            <span>
              Moving as "{draggingStackLabel}\" subfolder · Hold Ctrl to copy
            </span>
          </>
        ) : draggingStackLabel ? (
          <span>
            Drop to move {countLabel} flat · Hold Shift for "{draggingStackLabel}\" folder · Ctrl to copy
          </span>
        ) : (
          <span>
            Drop to move {countLabel} · Hold Ctrl to copy
          </span>
        )}
      </div>

      <div className="filing-cabinet-row">
        {cabinets.map((cab) => {
          const isActive = activeCabinetId === cab.id;
          const badge = getCabinetSourceBadge(cab.path);
          return (
            <div
              key={cab.id}
              data-cabinet-id={cab.id}
              className={`filing-cabinet-tile${isActive ? " is-active" : ""}`}
              style={{ "--cabinet-accent": cab.color } as React.CSSProperties}
            >
              <div className="cabinet-label-tab">
                <span
                  className="cabinet-label-dot"
                  style={{ backgroundColor: cab.color }}
                />
                <span className="cabinet-label-text">{cab.label}</span>
              </div>

              <div className="cabinet-drawer-body">
                <div className="cabinet-drawer-lip" />
                <div className="cabinet-drawer-face">
                  <div className="cabinet-drawer-handle" />
                  <div className="cabinet-drawer-meta">
                    <Archive size={11} strokeWidth={1.65} />
                    <span>{badge}</span>
                  </div>
                </div>
              </div>

              {isActive && (
                <div className="cabinet-drop-cue">
                  {isCopy ? "Copy" : "Move"}
                  {isSubfolderWrap ? ` as "${draggingStackLabel}"` : ""}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
