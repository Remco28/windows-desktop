import { useMemo, useState } from "react";
import { AlertTriangle, Check, Copy, Wand2, X } from "lucide-react";
import type { FileEntry } from "../backend/types";
import type { AiStackPlan } from "../state/deskStore";
import { buildAiOrganizePrompt, parseAiOrganizeJson } from "../organize/aiOrganize";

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
  const [jsonDraft, setJsonDraft] = useState("");
  const [promptFallback, setPromptFallback] = useState(false);

  const promptText = useMemo(
    () => buildAiOrganizePrompt(unstackedEntries, existingStackLabels),
    [unstackedEntries, existingStackLabels]
  );

  const parsed = useMemo(() => {
    if (!jsonDraft.trim()) return null;
    return parseAiOrganizeJson(jsonDraft, unstackedEntries);
  }, [jsonDraft, unstackedEntries]);

  if (!open) return null;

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
    if (!parsed?.ok || !parsed.plan) return;
    onApplyPlan(parsed.plan);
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
            Copies <strong>only filenames, file types, and ages</strong> (no file
            contents) into a prompt for ChatGPT or Claude. Resulting Stacks are
            100% virtual and undoable with Ctrl+Z.
          </p>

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

          <div className="section-caption">2. Paste AI JSON response below</div>
          <textarea
            className="ui-field mono-textarea"
            rows={6}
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
                  Ready to organize into {parsed.matchedStacks.length} stacks
                  {parsed.drawerFiles.length > 0
                    ? ` (+ ${parsed.drawerFiles.length} kept in Drawer)`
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
                {parsed.matchedStacks.map((st, idx) => (
                  <div key={st.label} className="ai-plan-row">
                    <div className="ai-plan-head">
                      <span
                        className="tab-color-dot"
                        style={{
                          backgroundColor:
                            stackPalette[idx % stackPalette.length] ?? "#3B6FD8",
                        }}
                      />
                      <strong>{st.label}</strong>
                      <span className="peek-ext-badge">{st.matchedFiles.length}</span>
                    </div>
                    <div className="ai-plan-files">
                      {st.matchedFiles.join(", ")}
                    </div>
                  </div>
                ))}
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
            disabled={!parsed?.ok}
            onClick={handleApply}
          >
            Apply Virtual Stacks
          </button>
        </div>
      </div>
    </div>
  );
}
