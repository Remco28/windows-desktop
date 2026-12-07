import { describe, expect, it } from "vitest";
import {
  analyzeHtmlForCardPreview,
  excelColRefToIndex,
  parseDelimitedTable,
  renderMarkdownPreviewHtml,
} from "./richPreviews";

describe("richPreviews zero-bloat parsers", () => {
  it("parses CSV and TSV with quoted commas and escaped quotes", () => {
    const csv = 'Name,Amount,Notes\n"Smith, Jane",1250,"Paid ""Q1"" invoice"\nBob,840,OK\n';
    const parsed = parseDelimitedTable(csv, ",");
    expect(parsed.totalRows).toBe(3);
    expect(parsed.colCount).toBe(3);
    expect(parsed.rows[0]).toEqual(["Name", "Amount", "Notes"]);
    expect(parsed.rows[1]).toEqual(["Smith, Jane", "1250", 'Paid "Q1" invoice']);
    expect(parsed.rows[2]).toEqual(["Bob", "840", "OK"]);

    const tsv = "ColA\tColB\n1\t2\n";
    const parsedTsv = parseDelimitedTable(tsv, "\t");
    expect(parsedTsv.rows).toEqual([
      ["ColA", "ColB"],
      ["1", "2"],
    ]);
  });

  it("maps Excel column letters accurately", () => {
    expect(excelColRefToIndex("A1")).toBe(0);
    expect(excelColRefToIndex("Z5")).toBe(25);
    expect(excelColRefToIndex("AA10")).toBe(26);
    expect(excelColRefToIndex("AB2")).toBe(27);
  });

  it("renders safe Markdown HTML while escaping embedded scripts", () => {
    const md = [
      "# Project Plan",
      "- [x] Done task with **bold** and `code`",
      "- [ ] Next task",
      "<script>alert('xss')</script>",
    ].join("\n");
    const html = renderMarkdownPreviewHtml(md);
    expect(html).toContain("<h1>Project Plan</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<code>code</code>");
    expect(html).toContain("☑");
    expect(html).toContain("☐");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("uses live mini-page for static HTML reports and falls back cleanly for JS-only SPA shells", () => {
    const report = `<!DOCTYPE html><html><head><title>Budget Report #9</title><style>body{background:#fff}</style></head><body><h1>Q4 Budget Summary</h1><p>Total spend came in 12% under target.</p><script>fetch('https://evil.test')</script></body></html>`;
    const staticInfo = analyzeHtmlForCardPreview("k-report", report, "budget-no-9.html");
    expect(staticInfo.hasVisualBody).toBe(true);
    expect(staticInfo.title).toBe("Budget Report #9");
    expect(staticInfo.miniSrcDoc).toContain("Q4 Budget Summary");
    expect(staticInfo.miniSrcDoc).not.toContain("evil.test");
    expect(staticInfo.miniSrcDoc).toContain("Content-Security-Policy");

    const spaShell = `<!DOCTYPE html><html><head><title>Vite App</title></head><body><div id="root"></div><script type="module" src="/main.js"></script></body></html>`;
    const spaInfo = analyzeHtmlForCardPreview("k-spa", spaShell, "app.html");
    expect(spaInfo.hasVisualBody).toBe(false);
    expect(spaInfo.miniSrcDoc).toBeNull();
    expect(spaInfo.title).toBe("Vite App");
  });
});
