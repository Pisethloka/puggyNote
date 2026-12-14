import { IMAGE_TOKEN } from "@/lib/editor-images";

export function normalizeTag(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^#+/, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 32);
  return cleaned.length > 0 ? cleaned : null;
}

export function normalizeTagList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const tag = normalizeTag(item);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= 20) break;
  }
  return out;
}

export interface OutlineHeading {
  id: string;
  level: 1 | 2 | 3;
  text: string;
  lineIndex: number;
  charOffset: number;
}

export function extractOutline(text: string): OutlineHeading[] {
  const headings: OutlineHeading[] = [];
  const lines = text.split("\n");
  let offset = 0;
  let inCodeFence = false;
  let inMathFence = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inCodeFence = !inCodeFence;
      offset += line.length + 1;
      continue;
    }
    if (!inCodeFence && trimmed.startsWith("$$")) {
      const afterOpen = trimmed.slice(2);
      if (afterOpen.includes("$$")) {
        offset += line.length + 1;
        continue;
      }
      inMathFence = !inMathFence;
      offset += line.length + 1;
      continue;
    }
    if (!inCodeFence && !inMathFence) {
      const m = /^(#{1,3})\s+(.+)$/.exec(line);
      if (m) {
        const level = m[1].length as 1 | 2 | 3;
        const headingText = m[2].trim();
        if (headingText) {
          headings.push({
            id: `h-${i}`,
            level,
            text: headingText,
            lineIndex: i,
            charOffset: offset,
          });
        }
      }
    }
    offset += line.length + 1;
  }

  return headings;
}

export function computeEditorStats(text: string): {
  words: number;
  chars: number;
  readingMinutes: number;
} {
  const chars = text.length;
  const trimmed = text.trim();
  if (!trimmed) {
    return { words: 0, chars, readingMinutes: 0 };
  }
  const words = trimmed.split(/\s+/).length;
  const readingMinutes = Math.max(1, Math.ceil(words / 200));
  return { words, chars, readingMinutes };
}

export type TableAlign = "left" | "center" | "right";

export type MarkdownBlock =
  | { kind: "code"; lang: string; content: string; startLine: number }
  | {
      kind: "table";
      headers: string[];
      alignments: TableAlign[];
      rows: string[][];
      startLine: number;
    }
  | { kind: "blockquote"; lines: string[]; startLine: number }
  | { kind: "hr"; lineIndex: number }
  | { kind: "heading"; id: string; level: 1 | 2 | 3; text: string; lineIndex: number }
  | {
      kind: "checklist";
      checked: boolean;
      text: string;
      indent: number;
      lineIndex: number;
    }
  | { kind: "bullet"; text: string; indent: number; lineIndex: number }
  | { kind: "image-token"; lineIndex: number }
  | { kind: "legacy-image"; alt: string; url: string; lineIndex: number }
  | { kind: "blank"; lineIndex: number }
  | { kind: "paragraph"; text: string; lineIndex: number };

function splitTableCells(line: string): string[] {
  const trimmed = line.trim();
  const stripped = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  return stripped.split("|").map((cell) => cell.trim());
}

function parseTableAlignments(line: string, expectedCols: number): TableAlign[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes("|") && !trimmed.includes("-")) return null;
  const cells = splitTableCells(trimmed);
  if (cells.length !== expectedCols || cells.length === 0) return null;
  const alignments: TableAlign[] = [];
  for (const cell of cells) {
    if (!/^:?-{2,}:?$/.test(cell)) return null;
    if (cell.startsWith(":") && cell.endsWith(":")) {
      alignments.push("center");
    } else if (cell.endsWith(":")) {
      alignments.push("right");
    } else {
      alignments.push("left");
    }
  }
  return alignments;
}

export function parseMarkdownBlocks(text: string): MarkdownBlock[] {
  const lines = text.split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const startLine = i;
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith("```")) {
        i += 1;
      }
      blocks.push({
        kind: "code",
        lang,
        content: codeLines.join("\n"),
        startLine,
      });
      continue;
    }

    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      lines[i + 1].includes("-")
    ) {
      const headers = splitTableCells(line);
      const alignments =
        headers.length >= 1
          ? parseTableAlignments(lines[i + 1], headers.length)
          : null;
      if (alignments) {
        const startLine = i;
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
          const cells = splitTableCells(lines[i]);
          while (cells.length < headers.length) cells.push("");
          rows.push(cells.slice(0, headers.length));
          i += 1;
        }
        blocks.push({
          kind: "table",
          headers,
          alignments,
          rows,
          startLine,
        });
        continue;
      }
    }

    if (/^(---|___|\*\*\*)$/.test(trimmed)) {
      blocks.push({ kind: "hr", lineIndex: i });
      i += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const startLine = i;
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({
        kind: "blockquote",
        lines: quoteLines,
        startLine,
      });
      continue;
    }

    if (trimmed === IMAGE_TOKEN) {
      blocks.push({ kind: "image-token", lineIndex: i });
      i += 1;
      continue;
    }

    const legacyMatch = /^!\[([^\]]*)\]\((\/api\/attachments\/[^)\s]+)\)$/.exec(
      trimmed
    );
    if (legacyMatch) {
      blocks.push({
        kind: "legacy-image",
        alt: legacyMatch[1] || "Attached image",
        url: legacyMatch[2],
        lineIndex: i,
      });
      i += 1;
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3;
      blocks.push({
        kind: "heading",
        id: `h-${i}`,
        level,
        text: headingMatch[2],
        lineIndex: i,
      });
      i += 1;
      continue;
    }

    const checkMatch = /^(\s*)- \[([ xX])\] (.*)$/.exec(line);
    if (checkMatch) {
      blocks.push({
        kind: "checklist",
        indent: Math.floor(checkMatch[1].length / 2),
        checked: checkMatch[2].toLowerCase() === "x",
        text: checkMatch[3],
        lineIndex: i,
      });
      i += 1;
      continue;
    }

    const bulletMatch = /^(\s*)(?:-|\*) (.*)$/.exec(line);
    if (bulletMatch) {
      blocks.push({
        kind: "bullet",
        indent: Math.floor(bulletMatch[1].length / 2),
        text: bulletMatch[2],
        lineIndex: i,
      });
      i += 1;
      continue;
    }

    if (trimmed === "") {
      blocks.push({ kind: "blank", lineIndex: i });
      i += 1;
      continue;
    }

    blocks.push({
      kind: "paragraph",
      text: line,
      lineIndex: i,
    });
    i += 1;
  }

  return blocks;
}

export function sanitizeLinkHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\/api\/attachments\/[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === "http:" ||
      parsed.protocol === "https:" ||
      parsed.protocol === "mailto:"
    ) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function extractTitleFromMarkdown(filename: string, text: string): string {
  const stem = filename
    .replace(/\.(md|markdown|txt)$/i, "")
    .replace(/[_-]+/g, " ")
    .trim();
  if (stem.length > 0) {
    return stem.slice(0, 200);
  }
  const heading = /^#\s+(.+)$/m.exec(text);
  if (heading && heading[1].trim().length > 0) {
    return heading[1].trim().slice(0, 200);
  }
  return "Imported Note";
}
