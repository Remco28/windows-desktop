import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const thumbCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string | null>>();

let activeJobs = 0;
const MAX_CONCURRENT = 2;
const queue: Array<() => void> = [];

function runQueued<T>(task: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const start = () => {
      activeJobs += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeJobs -= 1;
          const next = queue.shift();
          if (next) next();
        });
    };

    if (activeJobs < MAX_CONCURRENT) start();
    else queue.push(start);
  });
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function getCachedPdfThumbnail(cacheKey: string): string | null {
  return thumbCache.get(cacheKey) ?? null;
}

export async function renderPdfFirstPageThumbnail(
  cacheKey: string,
  loadBase64: () => Promise<string | null>
): Promise<string | null> {
  const cached = thumbCache.get(cacheKey);
  if (cached) return cached;

  const existing = inFlight.get(cacheKey);
  if (existing) return existing;

  const promise = runQueued(async () => {
    try {
      const b64 = await loadBase64();
      if (!b64) return null;
      const data = base64ToUint8Array(b64);
      const loadingTask = pdfjsLib.getDocument({ data });
      const pdf = await loadingTask.promise;
      try {
        const page = await pdf.getPage(1);
        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = 220;
        const scale = Math.min(2, targetWidth / Math.max(1, baseViewport.width));
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;

        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        const url = canvas.toDataURL("image/jpeg", 0.84);
        thumbCache.set(cacheKey, url);
        return url;
      } finally {
        await loadingTask.destroy();
      }
    } catch {
      return null;
    } finally {
      inFlight.delete(cacheKey);
    }
  });

  inFlight.set(cacheKey, promise);
  return promise;
}

export async function renderPdfPeekPages(
  b64: string,
  maxPages = 12
): Promise<{ pages: string[]; totalPages: number }> {
  const data = base64ToUint8Array(b64);
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdf = await loadingTask.promise;
  try {
    const totalPages = pdf.numPages;
    const count = Math.min(totalPages, maxPages);
    const pages: string[] = [];

    for (let pageNum = 1; pageNum <= count; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const targetWidth = 760;
      const scale = Math.min(2, targetWidth / Math.max(1, baseViewport.width));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      pages.push(canvas.toDataURL("image/jpeg", 0.88));
    }

    return { pages, totalPages };
  } finally {
    await loadingTask.destroy();
  }
}
