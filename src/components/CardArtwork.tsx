import { useId } from "react";
import {
  formatCompactBytes,
  type CardIconFamily,
} from "./cardContentFormat";

interface FolderPocketArtProps {
  itemCount?: number | null;
}

/**
 * v15 Soft Pocket folder artwork: rounded back tab, peeking white paper sheet,
 * curved center thumb-notch pocket, and subtle spine cuff driven by theme tokens.
 */
export function FolderPocketArt({ itemCount }: FolderPocketArtProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `fp-grad-${uid}`;
  const shadowId = `fp-sh-${uid}`;

  const countLabel =
    typeof itemCount === "number"
      ? itemCount === 0
        ? "Empty"
        : itemCount === 1
          ? "1 item"
          : `${itemCount} items`
      : "Folder";

  return (
    <div className="card-art-stage is-folder-stage">
      <svg
        viewBox="0 0 88 64"
        className="card-art-folder-svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--card-folder-top)" />
            <stop offset="100%" stopColor="var(--card-folder-bot)" />
          </linearGradient>
          <filter id={shadowId} x="-14%" y="-12%" width="128%" height="136%">
            <feDropShadow
              dx="0"
              dy="2.6"
              stdDeviation="2.4"
              floodColor="#0f172a"
              floodOpacity="0.16"
            />
          </filter>
        </defs>
        <g filter={`url(#${shadowId})`}>
          {/* Back tab silhouette */}
          <path
            d="M12 13 C12 10 14.5 7.5 17.5 7.5 L35 7.5 C37.2 7.5 39 8.8 40.3 10.8 L42.5 14 L70.5 14 C73.5 14 76 16.5 76 19.5 L76 52 C76 55.3 73.3 58 70 58 L18 58 C14.7 58 12 55.3 12 52 Z"
            fill="var(--card-folder-back)"
          />
          {/* Peeking crisp paper sheet */}
          <rect
            x="18"
            y="15.5"
            width="52"
            height="22"
            rx="3"
            fill="var(--card-folder-sheet)"
          />
          {/* Front pocket with curved thumb notch */}
          <path
            d="M11 23 C11 20.5 13 18.5 15.5 18.5 L34 18.5 C36.5 18.5 38 22.5 44 22.5 C50 22.5 51.5 18.5 54 18.5 L72.5 18.5 C75 18.5 77 20.5 77 23 L77 52 C77 55.3 74.3 58 71 58 L17 58 C13.7 58 11 55.3 11 52 Z"
            fill={`url(#${gradId})`}
            stroke="var(--card-folder-stroke)"
            strokeWidth="0.75"
          />
          {/* Subtle spine cuff accent */}
          <path
            d="M11 23 C11 20.5 13 18.5 15.5 18.5 L26 18.5 L26 58 L17 58 C13.7 58 11 55.3 11 52 Z"
            fill="var(--card-folder-back)"
            fillOpacity="0.32"
          />
          {/* Soft top edge highlight */}
          <path
            d="M15.5 20 L33.2 20 M54.8 20 L72.5 20"
            stroke="#ffffff"
            strokeOpacity="0.36"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
        </g>
      </svg>
      <span className="card-art-caption">{countLabel}</span>
    </div>
  );
}

interface FileFamilyIconArtProps {
  family: CardIconFamily;
  extension: string;
  sizeBytes?: number;
}

/**
 * Full crafted bespoke SVG icon family for non-content / icon-only Desktop cards
 * (archives, audio, video/office fallbacks, code, apps, generic files).
 */
export function FileFamilyIconArt({
  family,
  extension,
  sizeBytes,
}: FileFamilyIconArtProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `fi-grad-${uid}`;
  const shadowId = `fi-sh-${uid}`;
  const extLabel = (extension || "FILE").toUpperCase().slice(0, 5);
  const sizeLabel = formatCompactBytes(sizeBytes);

  const toneVars: Record<
    CardIconFamily,
    { top: string; bot: string; stroke: string; detail: string; text: string }
  > = {
    archive: {
      top: "var(--card-zip-top)",
      bot: "var(--card-zip-bot)",
      stroke: "var(--card-zip-stroke)",
      detail: "var(--card-zip-metal)",
      text: "#ffffff",
    },
    audio: {
      top: "var(--card-audio-top)",
      bot: "var(--card-audio-bot)",
      stroke: "var(--card-audio-stroke)",
      detail: "#ffffff",
      text: "#ffffff",
    },
    video: {
      top: "var(--card-video-top)",
      bot: "var(--card-video-bot)",
      stroke: "var(--card-video-stroke)",
      detail: "#ffffff",
      text: "#ffffff",
    },
    sheet: {
      top: "var(--card-sheet-top)",
      bot: "var(--card-sheet-bot)",
      stroke: "var(--card-sheet-stroke)",
      detail: "#ffffff",
      text: "#ffffff",
    },
    slide: {
      top: "var(--card-slide-top)",
      bot: "var(--card-slide-bot)",
      stroke: "var(--card-slide-stroke)",
      detail: "#ffffff",
      text: "#ffffff",
    },
    doc: {
      top: "var(--card-doc-top)",
      bot: "var(--card-doc-bot)",
      stroke: "var(--card-doc-stroke)",
      detail: "#ffffff",
      text: "#ffffff",
    },
    code: {
      top: "var(--card-zip-top)",
      bot: "var(--card-zip-bot)",
      stroke: "var(--card-zip-stroke)",
      detail: "var(--card-zip-metal)",
      text: "#ffffff",
    },
    app: {
      top: "var(--card-doc-top)",
      bot: "var(--card-doc-bot)",
      stroke: "var(--card-doc-stroke)",
      detail: "#ffffff",
      text: "#ffffff",
    },
    generic: {
      top: "var(--card-generic-top)",
      bot: "var(--card-generic-bot)",
      stroke: "var(--card-generic-stroke)",
      detail: "var(--muted)",
      text: "var(--ink)",
    },
  };

  const t = toneVars[family];

  return (
    <div className="card-art-stage">
      <svg viewBox="0 0 80 72" className="card-art-file-svg" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={t.top} />
            <stop offset="100%" stopColor={t.bot} />
          </linearGradient>
          <filter id={shadowId} x="-15%" y="-12%" width="130%" height="132%">
            <feDropShadow
              dx="0"
              dy="2.4"
              stdDeviation="2.1"
              floodColor="#0f172a"
              floodOpacity="0.16"
            />
          </filter>
        </defs>
        <g filter={`url(#${shadowId})`}>
          {/* Folded-corner stationery silhouette */}
          <path
            d="M18 10 L50 10 L62 22 L62 60 C62 62.8 59.8 65 57 65 L23 65 C20.2 65 18 62.8 18 60 Z"
            fill={`url(#${gradId})`}
            stroke={t.stroke}
            strokeWidth="0.85"
          />
          <path d="M50 10 L50 22 L62 22 Z" fill="#ffffff" fillOpacity="0.34" />

          {family === "archive" && (
            <>
              <rect x="36" y="10" width="8" height="25" fill="#0f172a" fillOpacity="0.18" />
              <path
                d="M38 14 h4 M38 18 h4 M38 22 h4 M38 26 h4"
                stroke={t.detail}
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <rect
                x="36.5"
                y="29.5"
                width="7"
                height="9.5"
                rx="2.4"
                fill={t.detail}
                stroke={t.stroke}
                strokeWidth="0.85"
              />
            </>
          )}

          {family === "audio" && (
            <g stroke={t.detail} strokeWidth="2.4" strokeLinecap="round" opacity="0.92">
              <line x1="29" y1="36" x2="29" y2="28" />
              <line x1="34.5" y1="39" x2="34.5" y2="24" />
              <line x1="40" y1="41" x2="40" y2="21" />
              <line x1="45.5" y1="38" x2="45.5" y2="26" />
              <line x1="51" y1="35" x2="51" y2="29" />
            </g>
          )}

          {family === "video" && (
            <path
              d="M35 24 L49 32 L35 40 Z"
              fill={t.detail}
              fillOpacity="0.92"
              strokeLinejoin="round"
            />
          )}

          {family === "sheet" && (
            <g stroke={t.detail} strokeWidth="1.3" opacity="0.82" fill="none">
              <rect x="26" y="25" width="28" height="17" rx="2" />
              <line x1="26" y1="30.5" x2="54" y2="30.5" />
              <line x1="26" y1="36" x2="54" y2="36" />
              <line x1="36" y1="25" x2="36" y2="42" />
              <line x1="45" y1="25" x2="45" y2="42" />
            </g>
          )}

          {family === "slide" && (
            <g stroke={t.detail} strokeWidth="1.5" opacity="0.88" fill="none">
              <rect x="26" y="25" width="28" height="17" rx="2.5" />
              <line x1="31" y1="31" x2="45" y2="31" strokeLinecap="round" />
              <line x1="31" y1="36" x2="40" y2="36" strokeLinecap="round" opacity="0.7" />
            </g>
          )}

          {family === "doc" && (
            <g stroke={t.detail} strokeWidth="1.8" strokeLinecap="round" opacity="0.88">
              <line x1="27" y1="27" x2="45" y2="27" />
              <line x1="27" y1="33" x2="53" y2="33" />
              <line x1="27" y1="39" x2="49" y2="39" />
            </g>
          )}

          {family === "code" && (
            <g
              stroke={t.detail}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              opacity="0.92"
            >
              <path d="M33 27 L27 33 L33 39" />
              <path d="M47 27 L53 33 L47 39" />
              <line x1="42" y1="25" x2="38" y2="41" />
            </g>
          )}

          {family === "app" && (
            <g fill="none" stroke={t.detail} strokeWidth="1.5" opacity="0.9">
              <rect x="26" y="25" width="28" height="18" rx="3" />
              <line x1="26" y1="31" x2="54" y2="31" />
              <circle cx="30" cy="28" r="0.9" fill={t.detail} />
              <circle cx="33.5" cy="28" r="0.9" fill={t.detail} />
            </g>
          )}

          {family === "generic" && (
            <g stroke={t.detail} strokeWidth="1.5" strokeLinecap="round" opacity="0.45">
              <line x1="27" y1="28" x2="45" y2="28" />
              <line x1="27" y1="34" x2="52" y2="34" />
              <line x1="27" y1="40" x2="43" y2="40" />
            </g>
          )}

          <text
            x="40"
            y="56"
            textAnchor="middle"
            fontFamily="var(--font-mono)"
            fontSize="10"
            fontWeight="600"
            fill={t.text}
            fillOpacity={family === "generic" ? "0.72" : "0.94"}
          >
            {extLabel}
          </text>
        </g>
      </svg>
      {sizeLabel && <span className="card-art-caption">{sizeLabel}</span>}
    </div>
  );
}
