import { describe, expect, it } from "vitest";
import { buildPdfDocumentOptions } from "./pdfPreview";

describe("PDF preview runtime configuration", () => {
  it("provides trailing-slash WASM, ICC, and standard font URLs for PDF.js v6", () => {
    const opts = buildPdfDocumentOptions(new Uint8Array([0x25, 0x50, 0x44, 0x46]));
    expect(opts.wasmUrl).toMatch(/\/pdfjs\/wasm\/$/);
    expect(opts.iccUrl).toMatch(/\/pdfjs\/iccs\/$/);
    expect(opts.standardFontDataUrl).toMatch(/\/pdfjs\/standard_fonts\/$/);
    expect(opts.useWasm).toBe(true);
    expect(opts.useSystemFonts).toBe(true);
  });
});
