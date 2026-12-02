import { describe, expect, it } from "vitest";
import { decodeBase64Utf8, sanitizeDocxHtml } from "./docxPreview";

describe("docxPreview helpers", () => {
  it("decodes UTF-8 base64 text cleanly", () => {
    const raw = new TextEncoder().encode("# Plan\nHello — Remy & Gawain");
    let binary = "";
    for (const byte of raw) binary += String.fromCharCode(byte);
    const b64 = btoa(binary);
    expect(decodeBase64Utf8(b64)).toBe("# Plan\nHello — Remy & Gawain");
  });

  it("strips script tags when sanitizing docx HTML", () => {
    const dirty = "<h1>Title</h1><script>alert(1)</script><p>Body text</p>";
    const clean = sanitizeDocxHtml(dirty);
    expect(clean).toContain("Title");
    expect(clean).toContain("Body text");
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("alert(1)");
  });
});
