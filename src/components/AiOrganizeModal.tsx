import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Copy, Wand2, X } from "lucide-react";
import type { FileEntry } from "../backend/types";
import type { AiStackPlan } from "../state/deskStore";
import { buildAiOrganizePrompt, parseAiOrganizeJson } from "../organize/aiOrganize";

const CONTEXT_STORAGE_KEY = "teamremco.desktop.aiOrganizeContext.v1";

interface AiOrganizeModalProps {
  open: boolean;
  unstackedEntries: FileEntry[];
  existingStackLabels: string[];
  stackPalette: string[];
  onApplyPlan: (plan: AiStackPlan) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function AiOrganizeModal({
  open,
  unstackedEntries,
  existingStackLabels,
  stackPalette,
  onApplyPlan,
  onClose,
  onNotify,
}: AiOrganizeModalProps) {
  const [userContext, setUserContext] = useState(() => {
    try {
      return window.localStorage.getItem(CONTEXT_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [jsonDraft, setJsonDraft] = useState("");
  const [promptFallback, setPromptFallback] = useState(false);
  const [disabledStacks, setDisabledStacks] = useState<Set<string>>(() => new Set());
  const [removedFiles, setRemovedFiles] = useState<Set<string>>(() => new Set());

  const promptText = useMemo(
    () => buildAiOrganizePrompt(unstackedEntries, existingStackLabels, userContext),
    [unstackedEntries, existingStackLabels, userContext]
  );

  const parsed = useMemo(() => {
    if (!jsonDraft.trim()) return null;
    return parseAiOrganizeJson(jsonDraft, unstackedEntries);
  }, [jsonDraft, unstackedEntries]);

  useEffect(() => {
    setDisabledStacks(new Set());
    setRemovedFiles(new Set());
  }, [jsonDraft]);

  function handleContextChange(value: string) {
    setUserContext(value);
    try {
      window.localStorage.setItem(CONTEXT_STORAGE_KEY, value);
    } catch {
      // Ignore storage errors.
    }
  }

  if (!open) return null;

  const filteredPlan: AiStackPlan | null = parsed?.ok
    ? {
        stacks: parsed.matchedStacks
          .filter((s) => !disabledStacks.has(s.label))
          .map((s) => ({
            label: s.label,
            files: s.matchedFiles.filter((f) => !removedFiles.has(`${s.label}::${f}`)),
          }))
          .filter((s) => s.files.length > 0),
        drawer: parsed.drawerFiles,
      }
    : null;

  const activeStackCount = filteredPlan?.stacks.length ?? 0;
  const activeFileCount =
    filteredPlan?.stacks.reduce((sum, s) => sum + s.files.length, 0) ?? 0;

  async function handleCopyPrompt() {
    try {
      await navigator.clipboard.writeText(promptText);
      const readBack = await navigator.clipboard.readText().catch(() => null);
      if (readBack !== null && readBack !== promptText) {
        setPromptFallback(true);
        onNotify("Clipboard could not be verified — copy the prompt below manually");
        return;
      }
      setPromptFallback(false);
      onNotify(`Copied prompt with ${unstackedEntries.length} filenames to clipboard`);
    } catch {
      setPromptFallback(true);
      onNotify("Clipboard blocked — copy the prompt below manually");
    }
  }

  function handleApply() {
    if (!filteredPlan || (activeStackCount === 0 && (filteredPlan.drawer?.length ?? 0) === 0)) {
      return;
    }
    onApplyPlan(filteredPlan);
    setJsonDraft("");
    onClose();
  }

  return (
    <div
      className="peek-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="AI Stack Organizer"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ai-org-dialog" onPointerDown={(e) => e.stopPropagation()}>
        <div className="peek-header">
          <div className="peek-title-wrap">
            <Wand2 size={16} strokeWidth={1.65} />
            <span className="peek-title">AI Stack Organizer</span>
            <span className="peek-ext-badge">{unstackedEntries.length} items</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close AI Stack Organizer"
            onClick={onClose}
          >
            <X size={16} strokeWidth={1.65} />
          </button>
        </div>

        <div className="ai-org-body">
          <p className="section-help">
            Copies <strong>only filenames, types, and ages</strong> (no file
            contents). Ambiguous files stay in your Drawer instead of being
            guessed into catch-all stacks. Everything is undoable with Ctrl+Z.
          </p>

          <div className="section-caption">
            Optional context hint (dramatically improves grouping)
          </div>
          <input
            type="text"
            className="ui-field"
            placeholder="e.g. Apt 3C at 80 Elizabeth, kids' fencing, work/POS system, 2025 taxes…"
            value={userContext}
            onChange={(e) => handleContextChange(e.target.value)}
          />

          <div className="action-row">
            <button type="button" className="ui-btn" onClick={() => void handleCopyPrompt()}>
              <Copy size={15} strokeWidth={1.65} />
              1. Copy AI Organize Prompt ({unstackedEntries.length} filenames)
            </button>
          </div>

          {promptFallback && (
            <textarea
              className="ui-field mono-textarea"
              rows={5}
              readOnly
              value={promptText}
              onFocus={(e) => e.currentTarget.select()}
            />
          )}

          <div className="section-caption">
            2. Paste AI JSON response &amp; review before applying
          </div>
          <textarea
            className="ui-field mono-textarea"
            rows={5}
            placeholder='Paste the JSON returned by ChatGPT / Claude (markdown ```json fences are stripped automatically)…'
            value={jsonDraft}
            onChange={(e) => setJsonDraft(e.target.value)}
          />

          {parsed && !parsed.ok && (
            <div className="validation-box validation-error">
              {parsed.errors.map((err) => (
                <div key={err}>{err}</div>
              ))}
            </div>
          )}

          {parsed?.ok && (
            <div className="ai-plan-preview">
              <div className="validation-box validation-ok">
                <Check size={14} strokeWidth={1.7} />
                <span>
                  Will group {activeFileCount} files into {activeStackCount} stack(s)
                  {parsed.drawerFiles.length > 0
                    ? ` · ${parsed.drawerFiles.length} kept in Drawer`
                    : ""}
                </span>
              </div>

              {parsed.unknownFiles.length > 0 && (
                <div className="validation-box validation-warn">
                  <div className="validation-warn-head">
                    <AlertTriangle size={14} strokeWidth={1.7} />
                    <span>
                      Skipped {parsed.unknownFiles.length} unrecognized filename(s)
                    </span>
                  </div>
                </div>
              )}

              <div className="ai-plan-list">
                {parsed.matchedStacks.map((st, idx) => {
                  const enabled = !disabledStacks.has(st.label);
                  const visibleFiles = st.matchedFiles.filter(
                    (f) => !removedFiles.has(`${st.label}::${f}`)
                  );
                  return (
                    <div
                      key={st.label}
                      className={`ai-plan-row${!enabled ? " is-muted-row" : ""}`}
                    >
                      <label className="ai-plan-head">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => {
                            setDisabledStacks((prev) => {
                              const next = new Set(prev);
                              if (next.has(st.label)) next.delete(st.label);
                              else next.add(st.label);
                              return next;
                            });
                          }}
                        />
                        <span
                          className="tab-color-dot"
                          style={{
                            backgroundColor:
                              stackPalette[idx % stackPalette.length] ?? "#3B6FD8",
                          }}
                        />
                        <strong>{st.label}</strong>
                        <span className="peek-ext-badge">{visibleFiles.length}</span>
                      </label>
                      {enabled && visibleFiles.length > 0 && (
                        <div className="ai-plan-file-chips">
                          {visibleFiles.map((fileName) => (
                            <span key={fileName} className="ai-file-chip">
                              <span>{fileName}</span>
                              <button
                                type="button"
                                className="ai-file-chip-x"
                                title={`Exclude ${fileName} from "${st.label}"`}
                                aria-label={`Exclude ${fileName}`}
                                onClick={() => {
                                  setRemovedFiles((prev) => {
                                    const next = new Set(prev);
                                    next.add(`${st.label}::${fileName}`);
                                    return next;
                                  });
                                }}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="triage-footer">
          <button type="button" className="ui-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            disabled={!filteredPlan || (activeStackCount === 0 && (filteredPlan.drawer?.length ?? 0) === 0)}
            onClick={handleApply}
          >
            Apply {activeStackCount} Stack{activeStackCount === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </div>
  );
}
