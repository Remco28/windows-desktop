import { base64ToUint8Array } from "./pdfPreview";

const ALLOWED_TAGS = new Set([
  "P",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "UL",
  "OL",
  "LI",
  "STRONG",
  "B",
  "EM",
  "I",
  "U",
  "S",
  "SUP",
  "SUB",
  "BR",
  "HR",
  "BLOCKQUOTE",
  "PRE",
  "CODE",
  "TABLE",
  "THEAD",
  "TBODY",
  "TR",
  "TH",
  "TD",
  "IMG",
  "SPAN",
]);

const docxCache = new Map<string, string>();

/** Sanitizes mammoth HTML into safe semantic markup (preserving headings, lists, tables & inline data-URL images). */
export function sanitizeDocxHtml(rawHtml: string): string {
  if (typeof DOMParser === "undefined") {
    return rawHtml.replace(/<script[\s\S]*?<\/script>/gi, "");
  }

  const doc = new DOMParser().parseFromString(rawHtml, "text/html");

  function cleanNode(node: Node): Node | null {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent ?? "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (tag === "SCRIPT" || tag === "STYLE" || tag === "IFRAME" || tag === "OBJECT") {
      return null;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      const frag = document.createDocumentFragment();
      for (const child of Array.from(el.childNodes)) {
        const cleaned = cleanNode(child);
        if (cleaned) frag.appendChild(cleaned);
      }
      return frag;
    }

    const safeEl = document.createElement(tag.toLowerCase());
    if (tag === "IMG") {
      const src = el.getAttribute("src") ?? "";
      if (src.startsWith("data:image/")) {
        safeEl.setAttribute("src", src);
        safeEl.setAttribute("alt", el.getAttribute("alt") ?? "Embedded document image");
      } else {
        return null;
      }
    } else if (tag === "TH" || tag === "TD") {
      const colspan = el.getAttribute("colspan");
      const rowspan = el.getAttribute("rowspan");
      if (colspan && /^\d+$/.test(colspan)) safeEl.setAttribute("colspan", colspan);
      if (rowspan && /^\d+$/.test(rowspan)) safeEl.setAttribute("rowspan", rowspan);
    }

    for (const child of Array.from(el.childNodes)) {
      const cleaned = cleanNode(child);
      if (cleaned) safeEl.appendChild(cleaned);
    }
    return safeEl;
  }

  const container = document.createElement("div");
  for (const child of Array.from(doc.body.childNodes)) {
    const cleaned = cleanNode(child);
    if (cleaned) container.appendChild(cleaned);
  }
  return container.innerHTML;
}

export async function renderDocxPeekHtml(
  cacheKey: string,
  b64: string
): Promise<string> {
  const cached = docxCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const bytes = base64ToUint8Array(b64);
  const arrayBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(arrayBuffer).set(bytes);
  const mammothModule = await import("mammoth/mammoth.browser");
  const mammoth = mammothModule.default ?? mammothModule;
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const safeHtml = sanitizeDocxHtml(result.value);
  docxCache.set(cacheKey, safeHtml);
  return safeHtml;
}

export function decodeBase64Utf8(b64: string): string {
  const bytes = base64ToUint8Array(b64);
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

export const TEXT_PREVIEW_EXTENSIONS = new Set([
  "MD",
  "TXT",
  "JSON",
  "CSV",
  "TSV",
  "LOG",
  "YAML",
  "YML",
  "TOML",
  "INI",
  "XML",
  "HTML",
  "HTM",
  "CSS",
  "JS",
  "TS",
  "TSX",
  "JSX",
  "PY",
  "RS",
  "SQL",
  "SH",
  "PS1",
  "BAT",
]);

export const IMAGE_PREVIEW_EXTENSIONS = new Set([
  "PNG",
  "JPG",
  "JPEG",
  "WEBP",
  "GIF",
  "BMP",
  "SVG",
]);
