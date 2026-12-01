import type { FileEntry } from "../backend/types";
import type { AiStackPlan } from "../state/deskStore";
import { stripMarkdownCodeFence } from "../theme/schema";

export interface ParsedAiOrganizeResult {
  ok: boolean;
  plan?: AiStackPlan;
  matchedStacks: Array<{ label: string; matchedFiles: string[] }>;
  drawerFiles: string[];
  unknownFiles: string[];
  errors: string[];
}

function shortAge(modifiedAtMs: number): string {
  const days = Math.max(0, Math.floor((Date.now() - modifiedAtMs) / 86_400_000));
  if (days === 0) return "today";
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

/**
 * Generates a compact, privacy-safe copy-paste prompt containing ONLY filenames,
 * file types, and relative ages (never file contents), plus optional user context.
 */
export function buildAiOrganizePrompt(
  unstackedEntries: FileEntry[],
  existingStackLabels: string[],
  userContext = ""
): string {
  const itemLines = unstackedEntries
    .slice(0, 200)
    .map(
      (e) =>
        `- ${e.fileName} (${e.kind === "folder" ? "folder" : e.extension}, ${shortAge(
          e.modifiedAtMs
        )})`
    )
    .join("\n");

  const contextBlock = userContext.trim()
    ? `\nContext about my projects & life:\n${userContext.trim()}\n`
    : "";

  const existingBlock =
    existingStackLabels.length > 0
      ? `\nExisting stacks you may add files into (reuse exact label if appropriate):\n${existingStackLabels
          .map((l) => `- ${l}`)
          .join("\n")}\n`
      : "";

  return `Help me organize my Windows Desktop into clean, high-confidence virtual stacks for "Desktop by Teamremco".
${contextBlock}${existingBlock}
Here are my unorganized Desktop items (filename, type, age):
${itemLines}

Return ONLY valid JSON matching this exact schema (use exact filenames from the list above):
{
  "stacks": [
    { "label": "Specific Project or Topic Name", "files": ["file1.pdf", "file2.xlsx"] }
  ],
  "drawer": ["cryptic_id_1234.pdf", "IMG_4821.jpg"]
}

Strict Rules:
- Be CONSERVATIVE. Only put files into a stack when you are genuinely confident they belong to the same specific project, topic, or area.
- NEVER create vague catch-all stacks like "Personal", "Misc", "Other", "General", or "Random".
- Put anything ambiguous, cryptic (random IDs, camera/video hashes, unclear screenshots), or one-off into "drawer" so I can quickly triage it myself.
- Prefer stacks with 2+ clearly related items over speculative 1-item stacks.
- Use the EXACT filenames from the list above. Do not invent filenames.
- Return ONLY JSON.`;
}

export function parseAiOrganizeJson(
  rawInput: string,
  validEntries: FileEntry[]
): ParsedAiOrganizeResult {
  const cleaned = stripMarkdownCodeFence(rawInput);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return {
      ok: false,
      matchedStacks: [],
      drawerFiles: [],
      unknownFiles: [],
      errors: [
        `Invalid JSON: ${err instanceof Error ? err.message : "Could not parse"}`,
      ],
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      matchedStacks: [],
      drawerFiles: [],
      unknownFiles: [],
      errors: ['JSON root must be an object with a "stacks" array.'],
    };
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.stacks)) {
    return {
      ok: false,
      matchedStacks: [],
      drawerFiles: [],
      unknownFiles: [],
      errors: ['Missing required "stacks" array.'],
    };
  }

  const byLower = new Map<string, FileEntry>(
    validEntries.map((e) => [e.fileName.toLowerCase(), e])
  );
  const seen = new Set<string>();
  const unknownFiles: string[] = [];
  const matchedStacks: Array<{ label: string; matchedFiles: string[] }> = [];
  const planStacks: Array<{ label: string; files: string[] }> = [];

  for (const rawGroup of obj.stacks) {
    if (!rawGroup || typeof rawGroup !== "object" || Array.isArray(rawGroup)) continue;
    const g = rawGroup as Record<string, unknown>;
    const label = typeof g.label === "string" ? g.label.trim().slice(0, 48) : "";
    if (!label || !Array.isArray(g.files)) continue;

    const matched: string[] = [];
    for (const rawFile of g.files) {
      if (typeof rawFile !== "string") continue;
      const entry = byLower.get(rawFile.trim().toLowerCase());
      if (!entry) {
        unknownFiles.push(rawFile.trim());
        continue;
      }
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      matched.push(entry.fileName);
    }

    if (matched.length > 0) {
      matchedStacks.push({ label, matchedFiles: matched });
      planStacks.push({ label, files: matched });
    }
  }

  const drawerFiles: string[] = [];
  if (Array.isArray(obj.drawer)) {
    for (const rawFile of obj.drawer) {
      if (typeof rawFile !== "string") continue;
      const entry = byLower.get(rawFile.trim().toLowerCase());
      if (!entry) {
        unknownFiles.push(rawFile.trim());
        continue;
      }
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      drawerFiles.push(entry.fileName);
    }
  }

  if (planStacks.length === 0 && drawerFiles.length === 0) {
    return {
      ok: false,
      matchedStacks: [],
      drawerFiles: [],
      unknownFiles,
      errors: [
        "No filenames in the JSON matched items currently on your Desktop.",
      ],
    };
  }

  return {
    ok: true,
    plan: { stacks: planStacks, drawer: drawerFiles },
    matchedStacks,
    drawerFiles,
    unknownFiles,
    errors: [],
  };
}
