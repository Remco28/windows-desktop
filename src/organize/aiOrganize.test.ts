import { describe, expect, it } from "vitest";
import type { FileEntry } from "../backend/types";
import { buildAiOrganizePrompt, parseAiOrganizeJson } from "./aiOrganize";

const SAMPLE_ENTRIES: FileEntry[] = [
  {
    id: "1",
    fileName: "80 ELIZABETH 3B&3C.pdf",
    relativePath: "80 ELIZABETH 3B&3C.pdf",
    kind: "file",
    extension: "PDF",
    sizeBytes: 2048,
    modifiedAtMs: Date.now() - 2 * 86_400_000,
  },
  {
    id: "2",
    fileName: "401k_est.xlsx",
    relativePath: "401k_est.xlsx",
    kind: "file",
    extension: "XLSX",
    sizeBytes: 4096,
    modifiedAtMs: Date.now() - 45 * 86_400_000,
  },
  {
    id: "3",
    fileName: "fencing-family-guide.pdf",
    relativePath: "fencing-family-guide.pdf",
    kind: "file",
    extension: "PDF",
    sizeBytes: 1024,
    modifiedAtMs: Date.now() - 10 * 86_400_000,
  },
];

describe("AI Stack Organizer prompt & JSON validator", () => {
  it("builds a conservative filename-only prompt with optional user context", () => {
    const prompt = buildAiOrganizePrompt(
      SAMPLE_ENTRIES,
      ["Work"],
      "Apt 3C at 80 Elizabeth, kids fencing"
    );
    expect(prompt).toContain("80 ELIZABETH 3B&3C.pdf");
    expect(prompt).toContain("401k_est.xlsx");
    expect(prompt).toContain("- Work");
    expect(prompt).toContain("Apt 3C at 80 Elizabeth, kids fencing");
    expect(prompt).toContain("NEVER create vague catch-all stacks");
  });

  it("parses fenced AI JSON, matches case-insensitively, and flags unknown filenames", () => {
    const raw = `\`\`\`json
{
  "stacks": [
    { "label": "Apartment 3C", "files": ["80 elizabeth 3b&3c.pdf", "made_up_file.txt"] },
    { "label": "Finances", "files": ["401k_est.xlsx"] }
  ],
  "drawer": ["fencing-family-guide.pdf"]
}
\`\`\``;
    const res = parseAiOrganizeJson(raw, SAMPLE_ENTRIES);
    expect(res.ok).toBe(true);
    expect(res.matchedStacks).toHaveLength(2);
    expect(res.matchedStacks[0].matchedFiles).toEqual(["80 ELIZABETH 3B&3C.pdf"]);
    expect(res.drawerFiles).toEqual(["fencing-family-guide.pdf"]);
    expect(res.unknownFiles).toEqual(["made_up_file.txt"]);
  });

  it("rejects malformed JSON cleanly", () => {
    const res = parseAiOrganizeJson("not json", SAMPLE_ENTRIES);
    expect(res.ok).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });
});
