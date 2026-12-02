import { describe, expect, it } from "vitest";
import {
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
});
