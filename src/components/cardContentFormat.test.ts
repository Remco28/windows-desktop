import { describe, expect, it } from "vitest";
import {
  classifyCardIconFamily,
  formatCompactBytes,
  formatTextCardPreview,
  parseDelimitedCardPreview,
  shouldPreferCraftedIcon,
  stripInlineMarkdown,
} from "./cardContentFormat";

describe("cardContentFormat", () => {
  it("strips raw markdown formatting cleanly for card snippets", () => {
    expect(
      stripInlineMarkdown("## Researcher: **7 authoritative sources** [docs](https://example.com)")
    ).toBe("Researcher: 7 authoritative sources docs");
    expect(stripInlineMarkdown("> Use `agent-media` for _fast_ judging")).toBe(
      "Use agent-media for fast judging"
    );
  });

  it("formats markdown files without frontmatter, raw asterisks, or duplicate titles", () => {
    const raw = `---
title: Ignored Frontmatter
---
# AI Ultra Plan & API Credits

We found **7 authoritative sources** covering credit limits.
- **$40** monthly credit pool
- Fast 2-stage judge pass
`;
    const res = formatTextCardPreview("# AI Ultra Plan & API Credits", raw, "Research.md", "MD");
    expect(res.isCode).toBe(false);
    expect(res.title).toBe("AI Ultra Plan & API Credits");
    expect(res.lines).toEqual([
      { text: "We found 7 authoritative sources covering credit limits.", isBullet: false },
      { text: "$40 monthly credit pool", isBullet: true },
      { text: "Fast 2-stage judge pass", isBullet: true },
    ]);
  });

  it("parses compact CSV and TSV tables safely including quoted values", () => {
    const csv = `Category,Q3 Actual,Variance
"Infra, Cloud",138k,-4k
Ops,87k,+1k`;
    const parsed = parseDelimitedCardPreview(csv, "CSV");
    expect(parsed).toEqual({
      headers: ["Category", "Q3 Actual", "Variance"],
      rows: [
        ["Infra, Cloud", "138k", "-4k"],
        ["Ops", "87k", "+1k"],
      ],
    });
    expect(parseDelimitedCardPreview("hello", "MD")).toBeNull();
  });

  it("classifies icon families and prefers crafted icons for archive, audio, and spreadsheets", () => {
    expect(classifyCardIconFamily("zip")).toBe("archive");
    expect(classifyCardIconFamily("MP3")).toBe("audio");
    expect(classifyCardIconFamily("mp4")).toBe("video");
    expect(classifyCardIconFamily("xlsx")).toBe("sheet");
    expect(classifyCardIconFamily("xls")).toBe("sheet");
    expect(classifyCardIconFamily("pptx")).toBe("slide");
    expect(classifyCardIconFamily("ts")).toBe("code");
    expect(classifyCardIconFamily("xyz")).toBe("generic");

    expect(shouldPreferCraftedIcon("archive")).toBe(true);
    expect(shouldPreferCraftedIcon("audio")).toBe(true);
    expect(shouldPreferCraftedIcon("sheet")).toBe(true);
    expect(shouldPreferCraftedIcon("video")).toBe(false);
  });

  it("formats byte sizes cleanly", () => {
    expect(formatCompactBytes(0)).toBe("");
    expect(formatCompactBytes(512)).toBe("512 B");
    expect(formatCompactBytes(24_800_000)).toBe("23.7 MB");
  });
});
