import { base64ToUint8Array } from "./pdfPreview";

export const VIDEO_PREVIEW_EXTENSIONS = new Set([
  "MP4",
  "WEBM",
  "MOV",
  "M4V",
  "OGV",
]);

export const AUDIO_PREVIEW_EXTENSIONS = new Set([
  "MP3",
  "WAV",
  "M4A",
  "OGG",
  "FLAC",
  "AAC",
]);

export const HTML_PREVIEW_EXTENSIONS = new Set(["HTML", "HTM"]);

export const IMAGE_MIME_BY_EXT: Record<string, string> = {
  PNG: "image/png",
  JPG: "image/jpeg",
  JPEG: "image/jpeg",
  WEBP: "image/webp",
  GIF: "image/gif",
  BMP: "image/bmp",
  SVG: "image/svg+xml",
  ICO: "image/x-icon",
};

export const MEDIA_MIME_BY_EXT: Record<string, string> = {
  MP4: "video/mp4",
  M4V: "video/mp4",
  WEBM: "video/webm",
  MOV: "video/quicktime",
  OGV: "video/ogg",
  MP3: "audio/mpeg",
  WAV: "audio/wav",
  M4A: "audio/mp4",
  OGG: "audio/ogg",
  FLAC: "audio/flac",
  AAC: "audio/aac",
};

export function base64ToBlobUrl(b64: string, mimeType: string): string {
  const bytes = base64ToUint8Array(b64);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  return URL.createObjectURL(blob);
}

// ---------- CSV / TSV Table Parser ----------

export interface TablePreviewData {
  rows: string[][];
  totalRows: number;
  colCount: number;
  truncated: boolean;
}

export function parseDelimitedTable(
  text: string,
  delimiter = ",",
  maxRows = 200,
  maxCols = 40
): TablePreviewData {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let field = "";
  let inQuotes = false;
  let totalRows = 0;

  const pushRow = () => {
    currentRow.push(field);
    field = "";
    // Skip completely blank trailing lines
    if (currentRow.length === 1 && currentRow[0] === "" && rows.length > 0) {
      currentRow = [];
      return;
    }
    totalRows += 1;
    if (rows.length < maxRows) {
      rows.push(currentRow.slice(0, maxCols));
    }
    currentRow = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(field);
      field = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i += 1;
      pushRow();
    } else if (ch === "\n") {
      pushRow();
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || currentRow.length > 0) {
    pushRow();
  }

  const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const normalized = rows.map((r) =>
    r.length < colCount ? [...r, ...Array(colCount - r.length).fill("")] : r
  );

  return {
    rows: normalized,
    totalRows,
    colCount,
    truncated: totalRows > maxRows,
  };
}

// ---------- Excel (.xlsx) Parser via bundled JSZip ----------

export interface XlsxSheetPreview {
  name: string;
  rows: string[][];
  totalRows: number;
  colCount: number;
  truncated: boolean;
}

export interface XlsxPreviewData {
  sheets: XlsxSheetPreview[];
}

const xlsxCache = new Map<string, XlsxPreviewData>();

export function excelColRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Za-z]/g, "").toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const all = root.getElementsByTagName("*");
  const out: Element[] = [];
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === localName || el.tagName.endsWith(`:${localName}`)) {
      out.push(el);
    }
  }
  return out;
}

function parseXmlDoc(xml: string): Document {
  return new DOMParser().parseFromString(xml, "application/xml");
}

function parseSharedStringsXml(xml: string): string[] {
  const doc = parseXmlDoc(xml);
  const items = getElementsByLocalName(doc, "si");
  return items.map((si) => {
    const tNodes = getElementsByLocalName(si, "t");
    return tNodes.map((t) => t.textContent ?? "").join("");
  });
}

function parseWorksheetXml(
  xml: string,
  sharedStrings: string[],
  maxRows = 200,
  maxCols = 30
): Omit<XlsxSheetPreview, "name"> {
  const doc = parseXmlDoc(xml);
  const rowEls = getElementsByLocalName(doc, "row");
  const rows: string[][] = [];
  let totalRows = 0;
  let maxColSeen = 0;

  for (const rowEl of rowEls) {
    totalRows += 1;
    if (rows.length >= maxRows) continue;

    const cells = getElementsByLocalName(rowEl, "c");
    const rowValues: string[] = [];
    let fallbackCol = 0;

    for (const cell of cells) {
      const refAttr = cell.getAttribute("r");
      const colIdx = refAttr ? excelColRefToIndex(refAttr) : fallbackCol;
      fallbackCol = colIdx + 1;
      if (colIdx >= maxCols) continue;

      const cellType = cell.getAttribute("t") ?? "";
      let value = "";

      if (cellType === "s") {
        const vEl = getElementsByLocalName(cell, "v")[0];
        const idx = Number(vEl?.textContent ?? "");
        value = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : "";
      } else if (cellType === "inlineStr") {
        const tNodes = getElementsByLocalName(cell, "t");
        value = tNodes.map((t) => t.textContent ?? "").join("");
      } else if (cellType === "b") {
        const vEl = getElementsByLocalName(cell, "v")[0];
        value = vEl?.textContent === "1" ? "TRUE" : "FALSE";
      } else {
        const vEl = getElementsByLocalName(cell, "v")[0];
        value = vEl?.textContent ?? "";
      }

      while (rowValues.length <= colIdx) rowValues.push("");
      rowValues[colIdx] = value;
      maxColSeen = Math.max(maxColSeen, colIdx + 1);
    }

    if (rowValues.some((v) => v.trim().length > 0) || rows.length > 0) {
      rows.push(rowValues);
    }
  }

  const colCount = Math.min(maxCols, maxColSeen);
  const normalized = rows.map((r) =>
    r.length < colCount ? [...r, ...Array(colCount - r.length).fill("")] : r.slice(0, colCount)
  );

  return {
    rows: normalized,
    totalRows,
    colCount,
    truncated: totalRows > maxRows,
  };
}

export async function parseXlsxPreview(
  cacheKey: string,
  b64: string
): Promise<XlsxPreviewData> {
  const cached = xlsxCache.get(cacheKey);
  if (cached) return cached;

  const JSZipMod = await import("jszip");
  const JSZip = JSZipMod.default ?? JSZipMod;
  const bytes = base64ToUint8Array(b64);
  const zip = await JSZip.loadAsync(bytes);

  let sharedStrings: string[] = [];
  const ssFile = zip.file("xl/sharedStrings.xml");
  if (ssFile) {
    sharedStrings = parseSharedStringsXml(await ssFile.async("string"));
  }

  // Map relationship IDs -> worksheet targets
  const relTargets = new Map<string, string>();
  const relsFile = zip.file("xl/_rels/workbook.xml.rels");
  if (relsFile) {
    const relsDoc = parseXmlDoc(await relsFile.async("string"));
    for (const rel of getElementsByLocalName(relsDoc, "Relationship")) {
      const id = rel.getAttribute("Id");
      const target = rel.getAttribute("Target");
      if (id && target) {
        const cleaned = target.replace(/^\/+/, "");
        relTargets.set(id, cleaned.startsWith("xl/") ? cleaned : `xl/${cleaned}`);
      }
    }
  }

  const sheetSpecs: Array<{ name: string; path: string }> = [];
  const wbFile = zip.file("xl/workbook.xml");
  if (wbFile) {
    const wbDoc = parseXmlDoc(await wbFile.async("string"));
    for (const sheetEl of getElementsByLocalName(wbDoc, "sheet")) {
      const name = sheetEl.getAttribute("name") || `Sheet ${sheetSpecs.length + 1}`;
      const rId =
        sheetEl.getAttribute("r:id") ||
        sheetEl.getAttributeNS(
          "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
          "id"
        );
      const target = rId ? relTargets.get(rId) : null;
      if (target && zip.file(target)) {
        sheetSpecs.push({ name, path: target });
      }
    }
  }

  // Fallback if workbook relationships were non-standard
  if (sheetSpecs.length === 0) {
    const fallbackPaths = Object.keys(zip.files)
      .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    fallbackPaths.forEach((path, i) => {
      sheetSpecs.push({ name: `Sheet ${i + 1}`, path });
    });
  }

  const sheets: XlsxSheetPreview[] = [];
  for (const spec of sheetSpecs.slice(0, 12)) {
    const file = zip.file(spec.path);
    if (!file) continue;
    const xml = await file.async("string");
    const parsed = parseWorksheetXml(xml, sharedStrings);
    sheets.push({ name: spec.name, ...parsed });
  }

  const data: XlsxPreviewData = { sheets };
  xlsxCache.set(cacheKey, data);
  return data;
}

// ---------- ZIP Archive Inspector via bundled JSZip ----------

export interface ZipEntryItem {
  path: string;
  isDir: boolean;
  sizeBytes: number | null;
}

export interface ZipPreviewData {
  entries: ZipEntryItem[];
  totalFiles: number;
  totalFolders: number;
  truncated: boolean;
}

const zipCache = new Map<string, ZipPreviewData>();

export async function parseZipPreview(
  cacheKey: string,
  b64: string,
  maxEntries = 300
): Promise<ZipPreviewData> {
  const cached = zipCache.get(cacheKey);
  if (cached) return cached;

  const JSZipMod = await import("jszip");
  const JSZip = JSZipMod.default ?? JSZipMod;
  const bytes = base64ToUint8Array(b64);
  const zip = await JSZip.loadAsync(bytes);

  const all: ZipEntryItem[] = [];
  let totalFiles = 0;
  let totalFolders = 0;

  for (const [entryPath, obj] of Object.entries(zip.files)) {
    if (entryPath.startsWith("__MACOSX/")) continue;
    if (obj.dir) {
      totalFolders += 1;
      all.push({ path: entryPath, isDir: true, sizeBytes: null });
    } else {
      totalFiles += 1;
      const internal = obj as unknown as {
        _data?: { uncompressedSize?: number };
      };
      const rawSize = internal._data?.uncompressedSize;
      all.push({
        path: entryPath,
        isDir: false,
        sizeBytes: typeof rawSize === "number" && rawSize >= 0 ? rawSize : null,
      });
    }
  }

  all.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.path.localeCompare(b.path, undefined, { numeric: true });
  });

  const data: ZipPreviewData = {
    entries: all.slice(0, maxEntries),
    totalFiles,
    totalFolders,
    truncated: all.length > maxEntries,
  };
  zipCache.set(cacheKey, data);
  return data;
}

// ---------- PowerPoint (.pptx) Slide Extractor via bundled JSZip ----------

export interface PptxSlidePreview {
  number: number;
  title: string;
  lines: string[];
}

export interface PptxPreviewData {
  slides: PptxSlidePreview[];
}

const pptxCache = new Map<string, PptxPreviewData>();

export async function parsePptxPreview(
  cacheKey: string,
  b64: string
): Promise<PptxPreviewData> {
  const cached = pptxCache.get(cacheKey);
  if (cached) return cached;

  const JSZipMod = await import("jszip");
  const JSZip = JSZipMod.default ?? JSZipMod;
  const bytes = base64ToUint8Array(b64);
  const zip = await JSZip.loadAsync(bytes);

  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml$/i)?.[1] ?? 0);
      const nb = Number(b.match(/slide(\d+)\.xml$/i)?.[1] ?? 0);
      return na - nb;
    });

  const slides: PptxSlidePreview[] = [];
  for (let idx = 0; idx < Math.min(slidePaths.length, 40); idx++) {
    const file = zip.file(slidePaths[idx]);
    if (!file) continue;
    const xml = await file.async("string");
    const doc = parseXmlDoc(xml);
    const paraEls = getElementsByLocalName(doc, "p");
    const paragraphs: string[] = [];
    for (const p of paraEls) {
      const tNodes = getElementsByLocalName(p, "t");
      const text = tNodes.map((t) => t.textContent ?? "").join("").trim();
      if (text) paragraphs.push(text);
    }

    slides.push({
      number: idx + 1,
      title: paragraphs[0] ?? `Slide ${idx + 1}`,
      lines: paragraphs.slice(1),
    });
  }

  const data: PptxPreviewData = { slides };
  pptxCache.set(cacheKey, data);
  return data;
}

// ---------- Safe Lightweight Markdown Renderer (Zero Dependencies) ----------

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatInlineMarkdown(escaped: string): string {
  return escaped
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, "<em>$1</em>")
    .replace(/~~([^~]+)~~/g, "<s>$1</s>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "<span>$1</span>");
}

export function renderMarkdownPreviewHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let inCode = false;
  let codeLines: string[] = [];
  let listType: "ul" | "ol" | null = null;

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const rawLine of lines) {
    if (rawLine.trim().startsWith("```")) {
      closeList();
      if (inCode) {
        out.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }

    if (inCode) {
      codeLines.push(rawLine);
      continue;
    }

    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      closeList();
      out.push("<hr />");
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      closeList();
      const level = headingMatch[1].length;
      out.push(`<h${level}>${formatInlineMarkdown(escapeHtml(headingMatch[2]))}</h${level}>`);
      continue;
    }

    if (trimmed.startsWith(">")) {
      closeList();
      const quoteBody = trimmed.replace(/^>\s?/, "");
      out.push(`<blockquote>${formatInlineMarkdown(escapeHtml(quoteBody))}</blockquote>`);
      continue;
    }

    const taskMatch = trimmed.match(/^[-*+]\s+\[([ xX])\]\s+(.+)$/);
    if (taskMatch) {
      if (listType !== "ul") {
        closeList();
        out.push("<ul>");
        listType = "ul";
      }
      const mark = taskMatch[1].toLowerCase() === "x" ? "☑" : "☐";
      out.push(`<li>${mark} ${formatInlineMarkdown(escapeHtml(taskMatch[2]))}</li>`);
      continue;
    }

    const ulMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (ulMatch) {
      if (listType !== "ul") {
        closeList();
        out.push("<ul>");
        listType = "ul";
      }
      out.push(`<li>${formatInlineMarkdown(escapeHtml(ulMatch[1]))}</li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listType !== "ol") {
        closeList();
        out.push("<ol>");
        listType = "ol";
      }
      out.push(`<li>${formatInlineMarkdown(escapeHtml(olMatch[1]))}</li>`);
      continue;
    }

    closeList();
    out.push(`<p>${formatInlineMarkdown(escapeHtml(trimmed))}</p>`);
  }

  if (inCode) {
    out.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  }
  closeList();
  return out.join("\n");
}

// ---------- Smart Hybrid HTML Card Analyzer ----------

export interface HtmlCardPreviewInfo {
  title: string;
  snippet: string;
  hasVisualBody: boolean;
  miniSrcDoc: string | null;
}

const htmlCardCache = new Map<string, HtmlCardPreviewInfo>();

const MINI_IFRAME_GUARD =
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:;">` +
  `<style>html,body{overflow:hidden !important;pointer-events:none !important;}</style>`;

/**
 * Analyzes a local HTML document for card thumbnails:
 * - Static/styled pages with real visible content get a hardened mini-page `srcDoc`
 *   (scripts & external requests stripped).
 * - JS-only SPA shells (e.g. `<div id="root"></div>`) set `hasVisualBody = false`
 *   so cards fall back to a crisp Web Page Summary Card instead of a blank white square.
 */
export function analyzeHtmlForCardPreview(
  cacheKey: string,
  rawHtml: string,
  fallbackFileName: string
): HtmlCardPreviewInfo {
  const cached = htmlCardCache.get(cacheKey);
  if (cached) return cached;

  const fallbackTitle = fallbackFileName.replace(/\.(html|htm)$/i, "");
  // Strip <script>, <noscript>, <iframe>, <object>, <embed> blocks up front
  const stripped = rawHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, "")
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, "")
    .replace(/<(object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, "");

  let title = "";
  let bodyText = "";
  let hasVisualNodes = false;

  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(stripped, "text/html");
    title =
      doc.querySelector("title")?.textContent?.trim() ||
      doc.querySelector("h1, h2")?.textContent?.trim() ||
      "";

    const bodyClone = doc.body?.cloneNode(true) as HTMLElement | null;
    if (bodyClone) {
      for (const el of Array.from(bodyClone.querySelectorAll("style, script, noscript, template"))) {
        el.remove();
      }
      hasVisualNodes = Boolean(bodyClone.querySelector("svg, img, table"));
      bodyText = (bodyClone.textContent ?? "").replace(/\s+/g, " ").trim();
    }
  } else {
    const titleMatch = stripped.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const h1Match = stripped.match(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/i);
    title = (titleMatch?.[1] ?? h1Match?.[1] ?? "").replace(/<[^>]+>/g, "").trim();

    const bodyMatch = stripped.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const bodyInner = (bodyMatch?.[1] ?? stripped)
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
      .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, "");
    hasVisualNodes = /<(svg|img|table)\b/i.test(bodyInner);
    bodyText = bodyInner
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  const cleanTitle = title || fallbackTitle;
  const snippet = bodyText.slice(0, 180);
  const hasVisualBody = bodyText.length >= 12 || hasVisualNodes;

  let miniSrcDoc: string | null = null;
  if (hasVisualBody) {
    if (/<head\b[^>]*>/i.test(stripped)) {
      miniSrcDoc = stripped.replace(/<head\b[^>]*>/i, (m) => `${m}${MINI_IFRAME_GUARD}`);
    } else if (/<html\b[^>]*>/i.test(stripped)) {
      miniSrcDoc = stripped.replace(
        /<html\b[^>]*>/i,
        (m) => `${m}<head>${MINI_IFRAME_GUARD}</head>`
      );
    } else {
      miniSrcDoc = `<!DOCTYPE html><html><head>${MINI_IFRAME_GUARD}</head><body>${stripped}</body></html>`;
    }
  }

  const result: HtmlCardPreviewInfo = {
    title: cleanTitle,
    snippet,
    hasVisualBody,
    miniSrcDoc,
  };
  htmlCardCache.set(cacheKey, result);
  return result;
}
