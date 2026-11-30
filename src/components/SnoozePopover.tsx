import { useState } from "react";
import { AlarmClock, Calendar, X } from "lucide-react";
import type { StackData } from "../backend/types";

interface SnoozedDrawerProps {
  open: boolean;
  snoozedStacks: StackData[];
  onWakeStack: (stackId: string) => void;
  onClose: () => void;
}

export function formatWakeTime(untilMs: number): string {
  const diff = untilMs - Date.now();
  if (diff <= 0) return "Waking soon";
  const hours = Math.round(diff / 3_600_000);
  if (hours < 24) {
    return hours <= 1 ? "Wakes in ~1 hour" : `Wakes in ${hours} hours`;
  }
  const d = new Date(untilMs);
  return `Wakes ${d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  })} at ${d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

export function SnoozedDrawer({
  open,
  snoozedStacks,
  onWakeStack,
  onClose,
}: SnoozedDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="popover-panel snooze-popover"
      role="dialog"
      aria-label="Snoozed Stacks"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="popover-header">
        <span className="popover-title">Snoozed Stacks</span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close snoozed stacks panel"
          onClick={onClose}
        >
          <X size={16} strokeWidth={1.65} />
        </button>
      </div>

      <p className="section-help">
        Snoozed stacks wake automatically toward the center of your Desk.
      </p>

      {snoozedStacks.length === 0 ? (
        <div className="empty-hint">No snoozed stacks right now.</div>
      ) : (
        <div className="snooze-list">
          {snoozedStacks.map((st) => (
            <div key={st.id} className="snooze-row">
              <div className="snooze-row-left">
                <span
                  className="stack-color-edge"
                  style={{ backgroundColor: st.color }}
                />
                <div className="snooze-row-meta">
                  <span className="snooze-row-name">{st.label}</span>
                  <span className="snooze-row-sub">
                    {st.snoozedUntilMs ? formatWakeTime(st.snoozedUntilMs) : ""} ·{" "}
                    {st.members.length} cards
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="ui-btn"
                onClick={() => onWakeStack(st.id)}
              >
                Wake
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface SnoozePickerModalProps {
  stack: StackData | null;
  onConfirm: (stackId: string, untilMs: number, summary: string) => void;
  onClose: () => void;
}

function defaultTomorrowNineAm(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d;
}

function toDatetimeLocalValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function SnoozePickerModal({
  stack,
  onConfirm,
  onClose,
}: SnoozePickerModalProps) {
  const [customValue, setCustomValue] = useState(() =>
    toDatetimeLocalValue(defaultTomorrowNineAm())
  );

  if (!stack) return null;

  const now = Date.now();
  const presets = [
    {
      id: "2h",
      label: "In 2 hours",
      sub: new Date(now + 2 * 3_600_000).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      }),
      untilMs: now + 2 * 3_600_000,
    },
    {
      id: "tomorrow",
      label: "Tomorrow morning",
      sub: "9:00 AM",
      untilMs: defaultTomorrowNineAm().getTime(),
    },
    {
      id: "3d",
      label: "In 3 days",
      sub: new Date(now + 3 * 86_400_000).toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
      untilMs: now + 3 * 86_400_000,
    },
    {
      id: "1w",
      label: "Next week",
      sub: new Date(now + 7 * 86_400_000).toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
      untilMs: now + 7 * 86_400_000,
    },
  ];

  function handleCustomSubmit() {
    if (!stack) return;
    const ts = new Date(customValue).getTime();
    if (Number.isNaN(ts) || ts <= Date.now()) return;
    onConfirm(stack.id, ts, formatWakeTime(ts));
  }

  return (
    <div
      className="peek-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Snooze ${stack.label}`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="snooze-modal" onPointerDown={(e) => e.stopPropagation()}>
        <div className="popover-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlarmClock size={16} strokeWidth={1.65} />
            <span className="popover-title">Snooze "{stack.label}"</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Cancel snooze"
            onClick={onClose}
          >
            <X size={16} strokeWidth={1.65} />
          </button>
        </div>

        <p className="section-help">
          Clears this stack from your Desk and returns it toward the center when
          time is up.
        </p>

        <div className="snooze-presets">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className="snooze-preset-btn"
              onClick={() => onConfirm(stack.id, p.untilMs, p.label.toLowerCase())}
            >
              <span className="snooze-preset-label">{p.label}</span>
              <span className="snooze-preset-sub">{p.sub}</span>
            </button>
          ))}
        </div>

        <div className="popover-divider" />

        <div className="snooze-custom-row">
          <label className="section-caption" htmlFor="snooze-date-input">
            <Calendar
              size={14}
              strokeWidth={1.65}
              style={{ verticalAlign: "text-bottom", marginRight: 4 }}
            />
            Specific date &amp; time
          </label>
          <div className="action-row">
            <input
              id="snooze-date-input"
              type="datetime-local"
              className="ui-field"
              value={customValue}
              onChange={(e) => setCustomValue(e.target.value)}
            />
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              disabled={
                !customValue ||
                Number.isNaN(new Date(customValue).getTime()) ||
                new Date(customValue).getTime() <= Date.now()
              }
              onClick={handleCustomSubmit}
            >
              Snooze
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
