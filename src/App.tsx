import { useEffect, useMemo, useState } from "react";
import { Clock, Eye, EyeOff, Folder, Monitor, Palette, Plus } from "lucide-react";
import { createDeskBackend } from "./backend/adapter";
import type { DeskSnapshot, FileEntry, StackData } from "./backend/types";
import { ThemePopover } from "./components/ThemePopover";
import { DEFAULT_THEME_ID, STARTER_THEMES } from "./theme/presets";
import { applyThemeToDocument, type DeskTheme } from "./theme/schema";
import "./App.css";

function renderSampleGraphic(kind?: "garden" | "ui") {
  if (kind === "garden") {
    return (
      <svg viewBox="0 0 110 82" className="card-graphic">
        <rect x="6" y="6" width="98" height="70" rx="4" fill="#D5E6D3" stroke="#9BB998" />
        <path d="M12 68 Q44 38 98 52 L98 72 L12 72 Z" fill="#C4B69F" opacity="0.85" />
        <circle cx="28" cy="26" r="11" fill="#6AA072" />
        <circle cx="46" cy="22" r="8" fill="#51895B" />
        <circle cx="80" cy="28" r="10" fill="#6AA072" />
        <rect x="46" y="42" width="28" height="16" rx="2" fill="#EFE9DF" stroke="#B7AA96" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 110 82" className="card-graphic">
      <rect x="8" y="8" width="94" height="66" rx="4" fill="#FFFFFF" stroke="#C5D0E0" />
      <rect x="8" y="8" width="94" height="12" rx="4" fill="#DCE4F0" />
      <rect x="14" y="26" width="38" height="22" rx="2" fill="#EBF1FA" />
      <rect x="58" y="26" width="38" height="8" rx="2" fill="#D6E0EE" />
      <rect x="58" y="38" width="26" height="6" rx="2" fill="#E6ECF5" />
      <rect x="14" y="54" width="82" height="12" rx="2" fill="#F2F5FA" />
    </svg>
  );
}

export function App() {
  const backend = useMemo(() => createDeskBackend(), []);
  const [snapshot, setSnapshot] = useState<DeskSnapshot | null>(null);
  const [customThemes, setCustomThemes] = useState<DeskTheme[]>([]);
  const [themeOpen, setThemeOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const allThemes = useMemo(
    () => [...STARTER_THEMES, ...customThemes],
    [customThemes]
  );

  const activeThemeId = snapshot?.metadata.activeThemeId ?? DEFAULT_THEME_ID;
  const activeTheme = useMemo(
    () => allThemes.find((t) => t.id === activeThemeId) ?? STARTER_THEMES[0],
    [allThemes, activeThemeId]
  );

  useEffect(() => {
    let active = true;
    Promise.all([backend.loadDefaultDesk(), backend.loadCustomThemes()]).then(
      ([desk, themes]) => {
        if (!active) return;
        setSnapshot(desk);
        setCustomThemes(themes);
      }
    );
    return () => {
      active = false;
    };
  }, [backend]);

  useEffect(() => {
    applyThemeToDocument(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(id);
  }, [toast]);

  function notify(message: string) {
    setToast(message);
  }

  function updateMetadata(updater: (prev: DeskSnapshot["metadata"]) => DeskSnapshot["metadata"]) {
    setSnapshot((prev) => {
      if (!prev) return prev;
      const nextMeta = updater(prev.metadata);
      void backend.saveDeskMetadata(prev.deskId, nextMeta);
      return { ...prev, metadata: nextMeta };
    });
  }

  function handleSelectTheme(themeId: string) {
    updateMetadata((m) => ({ ...m, activeThemeId: themeId }));
    const chosen = allThemes.find((t) => t.id === themeId);
    if (chosen) notify(`Theme: ${chosen.name}`);
  }

  function handleImportTheme(theme: DeskTheme) {
    const nextThemes = [...customThemes.filter((t) => t.id !== theme.id), theme];
    setCustomThemes(nextThemes);
    void backend.saveCustomThemes(nextThemes);
    updateMetadata((m) => ({ ...m, activeThemeId: theme.id }));
  }

  function handleDeleteCustomTheme(themeId: string) {
    const nextThemes = customThemes.filter((t) => t.id !== themeId);
    setCustomThemes(nextThemes);
    void backend.saveCustomThemes(nextThemes);
    if (activeThemeId === themeId) {
      updateMetadata((m) => ({ ...m, activeThemeId: DEFAULT_THEME_ID }));
    }
    notify("Removed custom theme");
  }

  function handleTogglePreviews() {
    updateMetadata((m) => {
      const next = !m.showPreviews;
      notify(next ? "File previews enabled" : "Privacy mode: previews hidden");
      return { ...m, showPreviews: next };
    });
  }

  async function handleAddNote() {
    if (!snapshot) return;
    const note = await backend.createNote(snapshot.deskId, "Quick desk note…");
    setSnapshot((prev) => {
      if (!prev) return prev;
      const nextMeta = {
        ...prev.metadata,
        cards: {
          ...prev.metadata.cards,
          [note.id]: {
            x: 470 + Math.round((Math.random() - 0.5) * 48),
            y: 230 + Math.round((Math.random() - 0.5) * 36),
            zIndex: 40,
          },
        },
      };
      void backend.saveDeskMetadata(prev.deskId, nextMeta);
      return {
        ...prev,
        entries: [...prev.entries, note],
        metadata: nextMeta,
      };
    });
    notify(`Created ${note.fileName} in center landing zone`);
  }

  if (!snapshot) {
    return <div className="desk-loading">Loading Desk…</div>;
  }

  const entryMap = new Map<string, FileEntry>(
    snapshot.entries.map((entry) => [entry.id, entry])
  );

  const visibleStacks: StackData[] = snapshot.metadata.stacks.filter(
    (st) => st.snoozedUntilMs === null
  );
  const snoozedStacks = snapshot.metadata.stacks.filter(
    (st) => st.snoozedUntilMs !== null
  );

  const stackedCardIds = new Set<string>();
  for (const st of snapshot.metadata.stacks) {
    for (const m of st.members) stackedCardIds.add(m.cardId);
  }

  const looseEntries = snapshot.entries.filter((e) => !stackedCardIds.has(e.id));
  const showPreviews = snapshot.metadata.showPreviews;

  function renderCard(entry: FileEntry, x: number, y: number, zIndex: number, hideOverride = false) {
    const concealed = !showPreviews || hideOverride;
    if (entry.kind === "note") {
      return (
        <div
          key={entry.id}
          className="desk-card is-note"
          style={{ left: x, top: y, zIndex }}
        >
          <div className="note-bar">
            <span>Note</span>
            <span>.{entry.extension.toLowerCase()}</span>
          </div>
          <div className="note-content">
            {concealed ? "Note hidden" : entry.previewText}
          </div>
        </div>
      );
    }

    if (entry.kind === "shortcut") {
      return (
        <div
          key={entry.id}
          className="desk-card is-shortcut"
          style={{ left: x, top: y, zIndex }}
          onDoubleClick={async () => notify(await backend.openEntry(entry))}
        >
          <div className="shortcut-body">
            <div className="shortcut-badge">
              {entry.fileName.slice(0, 1).toUpperCase()}
              <span className="shortcut-arrow">↗</span>
            </div>
          </div>
          <div className="card-footer">
            <span className="card-name">{entry.fileName}</span>
          </div>
        </div>
      );
    }

    return (
      <div
        key={entry.id}
        className="desk-card"
        style={{ left: x, top: y, zIndex }}
        onDoubleClick={async () => notify(await backend.openEntry(entry))}
      >
        <div className="card-preview">
          {concealed && entry.kind !== "folder" ? (
            <div className="preview-concealed">{entry.extension}</div>
          ) : entry.kind === "folder" ? (
            <div className="folder-body">
              <div className="folder-head">
                <Folder size={16} strokeWidth={1.65} />
                <span>Folder</span>
              </div>
              <span className="folder-sub">{entry.itemCount ?? 0} items · Explorer</span>
            </div>
          ) : entry.thumbnailKind ? (
            renderSampleGraphic(entry.thumbnailKind)
          ) : (
            <div className="doc-preview">
              <div className="doc-heading">{entry.previewHeading ?? entry.fileName}</div>
              <div className="doc-snippet">{entry.previewText}</div>
            </div>
          )}
        </div>
        <div className="card-footer">
          <span className="card-name" title={entry.fileName}>
            {entry.fileName}
          </span>
          <span className="card-ext">{entry.extension}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="desk-app"
      onPointerDown={() => {
        if (themeOpen) setThemeOpen(false);
      }}
    >
      <header className="desk-topbar">
        <div className="tab-strip">
          <button type="button" className="desk-tab is-active">
            <Monitor size={16} strokeWidth={1.65} />
            <span>{snapshot.label}</span>
          </button>
          <span className="desk-path-hint" title={snapshot.rootPath}>
            {snapshot.rootPath}
          </span>
        </div>

        <div className="topbar-controls">
          <button type="button" className="ui-btn" onClick={handleAddNote}>
            <Plus size={16} strokeWidth={1.65} />
            Note
          </button>
          <button
            type="button"
            className={`ui-btn${!showPreviews ? " ui-btn-active" : ""}`}
            onClick={handleTogglePreviews}
          >
            {showPreviews ? (
              <Eye size={16} strokeWidth={1.65} />
            ) : (
              <EyeOff size={16} strokeWidth={1.65} />
            )}
            {showPreviews ? "Previews" : "Hidden"}
          </button>
          <button
            type="button"
            className="ui-btn"
            onClick={() => notify(`${snoozedStacks.length} snoozed stack — drawer arrives in Milestone 3`)}
          >
            <Clock size={16} strokeWidth={1.65} />
            Snoozed
            <span className="count-pill">{snoozedStacks.length}</span>
          </button>
          <button
            type="button"
            className={`ui-btn${themeOpen ? " ui-btn-active" : ""}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setThemeOpen((o) => !o)}
          >
            <Palette size={16} strokeWidth={1.65} />
            Theme
          </button>
        </div>
      </header>

      <main className={`desk-canvas desk-pattern-${activeTheme.deskPattern}`}>
        <div className="landing-zone" aria-hidden="true">
          <span className="landing-zone-label">
            Center landing zone · incoming &amp; waking items
          </span>
        </div>

        {visibleStacks.map((stack) => (
          <section
            key={stack.id}
            className="desk-stack"
            style={{ left: stack.x, top: stack.y, zIndex: stack.zIndex }}
          >
            <div className="stack-label-bar">
              <span
                className="stack-color-edge"
                style={{ backgroundColor: stack.color }}
              />
              <span className="stack-label-text">{stack.label}</span>
              <span className="stack-count">{stack.members.length}</span>
            </div>
            {stack.members.map((member) => {
              const entry = entryMap.get(member.cardId);
              if (!entry) return null;
              return renderCard(
                entry,
                member.dx,
                member.dy,
                member.zIndex,
                stack.hidePreviews
              );
            })}
          </section>
        ))}

        {looseEntries.map((entry) => {
          const layout = snapshot.metadata.cards[entry.id] ?? {
            x: 460,
            y: 220,
            zIndex: 10,
          };
          return renderCard(entry, layout.x, layout.y, layout.zIndex, Boolean(layout.hidePreview));
        })}

        <ThemePopover
          open={themeOpen}
          themes={allThemes}
          activeThemeId={activeTheme.id}
          onSelectTheme={handleSelectTheme}
          onImportTheme={handleImportTheme}
          onDeleteCustomTheme={handleDeleteCustomTheme}
          onClose={() => setThemeOpen(false)}
          onNotify={notify}
        />

        {toast && (
          <div className="desk-toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </main>
    </div>
  );
}
