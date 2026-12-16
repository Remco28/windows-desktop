export type CardIconFamily =
  | "archive"
  | "audio"
  | "video"
  | "sheet"
  | "doc"
  | "slide"
  | "code"
  | "app"
  | "generic";

export interface FormattedTextCard {
  title: string;
  isCode: boolean;
  lines: Array<{ text: string; isBullet: boolean }>;
}

export interface FormattedCsvCard {
  headers: string[];
  rows: string[][];
}

const CODE_CARD_EXTENSIONS = new Set([
  "JSON",
  "YAML",
  "YML",
  "TOML",
  "INI",
  "XML",
  "CSS",
  "JS",
  "TS",
  "TSX",
  "JSX",
  "PY",
  "RS",
  "GO",
  "JAVA",
  "C",
  "CPP",
  "H",
  "CS",
  "SQL",
  "SH",
  "PS1",
  "BAT",
]);

const ARCHIVE_EXTENSIONS = new Set(["ZIP", "7Z", "RAR", "TAR", "GZ", "TGZ", "BZ2", "XZ"]);
const AUDIO_EXTENSIONS = new Set(["MP3", "WAV", "FLAC", "OGG", "M4A", "AAC", "WMA", "OPUS"]);
const VIDEO_EXTENSIONS = new Set(["MP4", "MOV", "MKV", "WEBM", "AVI", "WMV", "M4V"]);
const SHEET_EXTENSIONS = new Set(["XLSX", "XLS", "ODS", "NUMBERS"]);
const DOC_EXTENSIONS = new Set(["DOCX", "DOC", "RTF", "ODT", "PDF"]);
const SLIDE_EXTENSIONS = new Set(["PPTX", "PPT", "KEY", "ODP"]);
const APP_EXTENSIONS = new Set(["EXE", "MSI", "MSIX", "APPX", "DLL"]);

export function classifyCardIconFamily(extension: string): CardIconFamily {
  const ext = extension.trim().toUpperCase();
  if (ARCHIVE_EXTENSIONS.has(ext)) return "archive";
  if (AUDIO_EXTENSIONS.has(ext)) return "audio";
  if (VIDEO_EXTENSIONS.has(ext)) return "video";
  if (SHEET_EXTENSIONS.has(ext)) return "sheet";
  if (DOC_EXTENSIONS.has(ext)) return "doc";
  if (SLIDE_EXTENSIONS.has(ext)) return "slide";
  if (CODE_CARD_EXTENSIONS.has(ext)) return "code";
  if (APP_EXTENSIONS.has(ext)) return "app";
  return "generic";
}

/**
 * Icon-only families where Windows Shell only supplies a generic system/app icon
 * (e.g., yellow zipped folder, Excel/Calc icon, music note) rather than real file content.
 */
export function shouldPreferCraftedIcon(family: CardIconFamily): boolean {
  return family === "archive" || family === "audio" || family === "sheet";
}

export function formatCompactBytes(sizeBytes?: number): string {
  if (typeof sizeBytes !== "number" || !Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return "";
  }
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  const kb = sizeBytes / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1).replace(/\.0$/, "")} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1).replace(/\.0$/, "")} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(1).replace(/\.0$/, "")} GB`;
}

/**
 * Strips raw inline Markdown noise so small desktop card previews read cleanly.
 */
export function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/(^|\s)\*([^*]+)\*(?=\s|$|[.,;:!?])/g, "$1$2")
    .replace(/(^|\s)_([^_]+)_(?=\s|$|[.,;:!?])/g, "$1$2")
    .replace(/^#{1,6}\s+/, "")
    .replace(/^>\s?/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripYamlFrontmatter(text: string): string {
  const normalized = text.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) return normalized;
  const end = normalized.indexOf("\n---", 4);
  if (end === -1) return normalized;
  return normalized.slice(end + 4).trimStart();
}

export function formatTextCardPreview(
  previewHeading: string | undefined,
  rawText: string | undefined,
  fileName: string,
  extension: string
): FormattedTextCard {
  const ext = extension.trim().toUpperCase();
  const isCode = CODE_CARD_EXTENSIONS.has(ext);
  const fallbackTitle = fileName.replace(/\.[^.]+$/, "") || fileName;

  if (isCode) {
    const codeLines = (rawText ?? "")
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0)
      .slice(0, 6)
      .map((text) => ({ text: text.slice(0, 48), isBullet: false }));
    return {
      title: fallbackTitle,
      isCode: true,
      lines: codeLines,
    };
  }

  const bodySource = stripYamlFrontmatter(rawText ?? "");
  const rawLines = bodySource.split("\n");

  let title = previewHeading ? stripInlineMarkdown(previewHeading) : "";
  const lines: Array<{ text: string; isBullet: boolean }> = [];
  let inCodeFence = false;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("```")) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    if (/^[-*_]{3,}$/.test(trimmed)) continue;

    const bulletMatch = /^(?:[-*+]|\d+\.)\s+(.*)$/.exec(trimmed);
    const cleaned = stripInlineMarkdown(bulletMatch ? bulletMatch[1] : trimmed);
    if (!cleaned) continue;

    if (!title) {
      title = cleaned;
      continue;
    }
    if (lines.length === 0 && cleaned === title) {
      continue;
    }
    lines.push({ text: cleaned, isBullet: Boolean(bulletMatch) });
    if (lines.length >= 5) break;
  }

  return {
    title: title || fallbackTitle,
    isCode: false,
    lines,
  };
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  if (delimiter === "\t") {
    return line.split("\t").map((c) => c.trim());
  }
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export function parseDelimitedCardPreview(
  rawText: string | undefined,
  extension: string
): FormattedCsvCard | null {
  const ext = extension.trim().toUpperCase();
  if (ext !== "CSV" && ext !== "TSV") return null;
  if (!rawText || !rawText.trim()) return null;

  const delimiter = ext === "TSV" ? "\t" : ",";
  const nonEmpty = rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 5);

  if (nonEmpty.length === 0) return null;

  const parsed = nonEmpty.map((line) => splitDelimitedLine(line, delimiter));
  const colCount = Math.min(3, Math.max(1, parsed[0].length));
  if (colCount < 2 && parsed.length < 2) return null;

  const normalizeRow = (row: string[]) =>
    Array.from({ length: colCount }, (_, idx) => (row[idx] ?? "").slice(0, 14));

  return {
    headers: normalizeRow(parsed[0]),
    rows: parsed.slice(1).map(normalizeRow),
  };
}
