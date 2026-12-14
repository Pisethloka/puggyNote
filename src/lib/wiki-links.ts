import type { FolderItem, NoteItem } from "@/types/notes";

export const WIKI_LINK_RE = /\[\[([^\[\]\n]+?)\]\]/g;

export interface BacklinkEntry {
  note: NoteItem;
  folderName: string | null;
  snippet: string;
  isLocked: boolean;
}

export function extractWikiLinkTargets(markdown: string): string[] {
  const seen = new Set<string>();
  const targets: string[] = [];
  const lines = markdown.split("\n");
  let inCodeFence = false;

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    const withoutInlineCode = line.replace(/`[^`]*`/g, "");
    const re = new RegExp(WIKI_LINK_RE.source, "g");
    let match: RegExpExecArray | null;
    while ((match = re.exec(withoutInlineCode)) !== null) {
      const clean = match[1].trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        targets.push(clean);
      }
    }
  }

  return targets;
}

export function resolveWikiLinkNote(
  rawTitle: string,
  notes: NoteItem[]
): NoteItem | null {
  const target = rawTitle.trim().toLowerCase();
  if (!target) return null;
  return (
    notes.find(
      (n) => !n.deletedAt && n.title.trim().toLowerCase() === target
    ) ?? null
  );
}

export function detectActiveWikiTrigger(
  text: string,
  caret: number
): { start: number; query: string } | null {
  const cursor = Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, cursor);
  const lastOpen = before.lastIndexOf("[[");
  if (lastOpen === -1) return null;
  const fragment = before.slice(lastOpen + 2);
  if (fragment.includes("]]") || fragment.includes("\n") || fragment.includes("[")) {
    return null;
  }
  return { start: lastOpen, query: fragment };
}

export function findBacklinks(
  targetNote: NoteItem,
  allNotes: NoteItem[],
  folders: FolderItem[],
  isNoteEffectivelyLocked: (note: NoteItem) => boolean
): BacklinkEntry[] {
  const targetKey = targetNote.title.trim().toLowerCase();
  if (!targetKey) return [];

  const folderMap = new Map(folders.map((f) => [f.id, f.name]));
  const entries: BacklinkEntry[] = [];

  for (const candidate of allNotes) {
    if (candidate.id === targetNote.id || candidate.deletedAt) continue;
    const targets = extractWikiLinkTargets(candidate.content);
    const hasMatch = targets.some((t) => t.toLowerCase() === targetKey);
    if (!hasMatch) continue;

    const locked = isNoteEffectivelyLocked(candidate);
    let snippet = "";
    if (locked) {
      snippet = "Locked note (unlock to preview context)";
    } else {
      const lines = candidate.content.split("\n");
      const matchingLine = lines.find((line) => {
        const stripped = line.replace(/`[^`]*`/g, "");
        const re = new RegExp(WIKI_LINK_RE.source, "g");
        let m: RegExpExecArray | null;
        while ((m = re.exec(stripped)) !== null) {
          if (m[1].trim().toLowerCase() === targetKey) {
            return true;
          }
        }
        return false;
      });
      snippet = (matchingLine ?? candidate.content.split("\n")[0] ?? "")
        .replace(/--\[image\]--/g, "[Image]")
        .trim()
        .slice(0, 140);
    }

    entries.push({
      note: candidate,
      folderName: candidate.folderId ? folderMap.get(candidate.folderId) ?? null : null,
      snippet,
      isLocked: locked,
    });
  }

  return entries;
}
