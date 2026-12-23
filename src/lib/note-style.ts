import type { NoteItem } from "@/types/notes";

export interface AnalyzedNoteStyle {
  summaryLines: string[];
  excerpts: string[];
  analyzedCount: number;
  promptBlock: string;
}

export interface RelatedNoteMatch {
  id: string;
  title: string;
  tags: string[];
  snippet: string;
  score: number;
}

const MAX_ANALYZED_NOTES = 12;
const MIN_STYLE_NOTE_CHARS = 60;
const MIN_RELATED_NOTE_CHARS = 30;
const MAX_EXCERPT_CHARS = 320;
const MAX_SNIPPET_CHARS = 420;
const MAX_EXCERPTS = 2;

const TABLE_SEP_RE =
  /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*(?::?-{3,}:?\s*)?\|?\s*$/;
const HEADING_RE = /^(#{1,3})\s+\S/;
const BULLET_RE = /^([ \t]*)[-*+]\s+(?!\[[ xX]\])(.+)$/;
const CHECKLIST_RE = /^([ \t]*)[-*+]\s+\[[ xX]\]\s+(.+)$/;
const NUMBERED_RE = /^([ \t]*)\d+\.\s+(.+)$/;
const CALLOUT_RE = /^>\s*\[!(NOTE|TIP|WARNING)\]/i;
const FLASHCARD_Q_RE = /^\s*Q:\s+\S/i;
const FLASHCARD_A_RE = /^\s*A:\s+\S/i;
const WIKILINK_RE = /\[\[[^\]\n]+\]\]/;
const INLINE_MATH_RE = /(?<!\$)\$(?!\s)([^$\n]{1,120})(?<!\s)\$(?!\$)/;
const IMAGE_OR_ATTACHMENT_RE = /!\[[^\]]*\]\([^)]+\)|\/api\/attachments\//i;

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
  "have", "has", "had", "not", "but", "you", "your", "can", "will", "just",
  "all", "any", "one", "two", "use", "used", "using", "into", "when", "what",
  "how", "why", "who", "where", "which", "their", "there", "these", "those",
  "then", "than", "also", "more", "some", "such", "about", "like", "very",
  "over", "under", "each", "other", "both", "been", "being", "does", "did",
  "its", "our", "out", "new", "note", "notes", "untitled", "page", "list",
  "make", "made", "need", "only", "most", "many", "much", "well", "good",
  "here", "should", "would", "could", "because", "between", "through",
]);

function isEligibleNote(note: NoteItem): boolean {
  if (note.deletedAt) return false;
  if (note.isLocked || Boolean(note.inheritedLockFolderId)) return false;
  if (!note.content || note.content.trimStart().startsWith('{"v":2,"w":')) {
    return false;
  }
  return true;
}

function countWords(text: string): number {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  return parts.length;
}

function sanitizeLineForExcerpt(line: string): string | null {
  if (IMAGE_OR_ATTACHMENT_RE.test(line)) return null;
  const trimmedEnd = line.replace(/\s+$/, "");
  if (/^\s*\[[^\]]+\]\(\/api\/[^)]+\)\s*$/i.test(trimmedEnd)) return null;
  return trimmedEnd;
}

function buildExcerpt(content: string, maxChars = MAX_EXCERPT_CHARS): string {
  const rawLines = content.split(/\r?\n/);
  const kept: string[] = [];
  let inCode = false;
  let totalLen = 0;

  for (const rawLine of rawLines) {
    if (/^\s*```/.test(rawLine)) {
      if (totalLen + rawLine.length + 1 > maxChars && kept.length > 0) break;
      inCode = !inCode;
      kept.push(rawLine);
      totalLen += rawLine.length + 1;
      continue;
    }

    const cleaned = inCode ? rawLine.replace(/\s+$/, "") : sanitizeLineForExcerpt(rawLine);
    if (cleaned === null) continue;
    if (!cleaned.trim() && kept.length === 0) continue;

    const addLen = cleaned.length + (kept.length > 0 ? 1 : 0);
    if (totalLen + addLen > maxChars) {
      if (kept.length === 0) {
        kept.push(cleaned.slice(0, maxChars).trimEnd());
      }
      break;
    }
    kept.push(cleaned);
    totalLen += addLen;
  }

  while (kept.length > 0 && !kept[kept.length - 1].trim()) {
    kept.pop();
  }
  return kept.join("\n").trim();
}

interface NoteMetrics {
  h1: number;
  h2: number;
  h3: number;
  bulletCount: number;
  bulletWordsSum: number;
  maxNestDepth: number;
  numberedCount: number;
  checklistCount: number;
  proseLines: number;
  listLines: number;
  hasTable: boolean;
  hasCodeBlock: boolean;
  hasCallout: boolean;
  hasMath: boolean;
  hasFlashcard: boolean;
  hasWikiLink: boolean;
  structureScore: number;
}

function measureNote(content: string): NoteMetrics {
  const lines = content.split(/\r?\n/);
  let inCode = false;
  let h1 = 0;
  let h2 = 0;
  let h3 = 0;
  let bulletCount = 0;
  let bulletWordsSum = 0;
  let maxNestDepth = 0;
  let numberedCount = 0;
  let checklistCount = 0;
  let proseLines = 0;
  let listLines = 0;
  let hasTable = false;
  let hasCodeBlock = false;
  let hasCallout = false;
  let hasMath = false;
  let hasQ = false;
  let hasA = false;
  let hasWikiLink = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (/^```/.test(trimmed)) {
      hasCodeBlock = true;
      inCode = !inCode;
      continue;
    }
    if (inCode || !trimmed) continue;

    if (TABLE_SEP_RE.test(rawLine)) {
      hasTable = true;
      continue;
    }
    if (CALLOUT_RE.test(trimmed)) {
      hasCallout = true;
      continue;
    }
    if (/^\$\$/.test(trimmed) || INLINE_MATH_RE.test(trimmed)) {
      hasMath = true;
    }
    if (FLASHCARD_Q_RE.test(trimmed)) hasQ = true;
    if (FLASHCARD_A_RE.test(trimmed)) hasA = true;
    if (WIKILINK_RE.test(trimmed)) hasWikiLink = true;

    const hMatch = HEADING_RE.exec(trimmed);
    if (hMatch) {
      if (hMatch[1].length === 1) h1 += 1;
      else if (hMatch[1].length === 2) h2 += 1;
      else h3 += 1;
      continue;
    }

    const cMatch = CHECKLIST_RE.exec(rawLine);
    if (cMatch) {
      checklistCount += 1;
      listLines += 1;
      const indent = cMatch[1].replace(/\t/g, "  ").length;
      const depth = Math.min(4, Math.floor(indent / 2) + 1);
      if (depth > maxNestDepth) maxNestDepth = depth;
      continue;
    }

    const bMatch = BULLET_RE.exec(rawLine);
    if (bMatch) {
      bulletCount += 1;
      listLines += 1;
      bulletWordsSum += countWords(bMatch[2]);
      const indent = bMatch[1].replace(/\t/g, "  ").length;
      const depth = Math.min(4, Math.floor(indent / 2) + 1);
      if (depth > maxNestDepth) maxNestDepth = depth;
      continue;
    }

    const nMatch = NUMBERED_RE.exec(rawLine);
    if (nMatch) {
      numberedCount += 1;
      listLines += 1;
      const indent = nMatch[1].replace(/\t/g, "  ").length;
      const depth = Math.min(4, Math.floor(indent / 2) + 1);
      if (depth > maxNestDepth) maxNestDepth = depth;
      continue;
    }

    if (!trimmed.startsWith(">") && !trimmed.startsWith("|") && !IMAGE_OR_ATTACHMENT_RE.test(trimmed)) {
      proseLines += 1;
    }
  }

  const hasFlashcard = hasQ && hasA;
  const structureScore =
    (h1 + h2 + h3 > 0 ? 2 : 0) +
    (bulletCount >= 2 ? 2 : 0) +
    (maxNestDepth >= 2 ? 1 : 0) +
    (numberedCount > 0 ? 1 : 0) +
    (checklistCount > 0 ? 1 : 0) +
    (hasTable ? 2 : 0) +
    (hasCodeBlock ? 2 : 0) +
    (hasCallout ? 2 : 0) +
    (hasMath ? 2 : 0) +
    (hasFlashcard ? 2 : 0) +
    (hasWikiLink ? 1 : 0);

  return {
    h1,
    h2,
    h3,
    bulletCount,
    bulletWordsSum,
    maxNestDepth,
    numberedCount,
    checklistCount,
    proseLines,
    listLines,
    hasTable,
    hasCodeBlock,
    hasCallout,
    hasMath,
    hasFlashcard,
    hasWikiLink,
    structureScore,
  };
}

export function analyzeUserNoteStyle(
  allNotes: NoteItem[],
  currentNoteId?: string
): AnalyzedNoteStyle {
  const candidates = allNotes
    .filter((n) => isEligibleNote(n) && n.content.trim().length >= MIN_STYLE_NOTE_CHARS)
    .sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    })
    .slice(0, MAX_ANALYZED_NOTES);

  if (candidates.length === 0) {
    return {
      summaryLines: [],
      excerpts: [],
      analyzedCount: 0,
      promptBlock: "",
    };
  }

  let totalH1 = 0;
  let totalH2 = 0;
  let totalH3 = 0;
  let totalBullets = 0;
  let totalBulletWords = 0;
  let maxDepth = 0;
  let notesWithNumbered = 0;
  let notesWithChecklists = 0;
  let notesWithTables = 0;
  let notesWithCode = 0;
  let notesWithCallouts = 0;
  let notesWithMath = 0;
  let notesWithFlashcards = 0;
  let notesWithWikiLinks = 0;
  let totalListLines = 0;
  let totalProseLines = 0;

  const scored: Array<{ note: NoteItem; metrics: NoteMetrics }> = [];

  for (const note of candidates) {
    const m = measureNote(note.content);
    scored.push({ note, metrics: m });
    totalH1 += m.h1;
    totalH2 += m.h2;
    totalH3 += m.h3;
    totalBullets += m.bulletCount;
    totalBulletWords += m.bulletWordsSum;
    if (m.maxNestDepth > maxDepth) maxDepth = m.maxNestDepth;
    if (m.numberedCount > 0) notesWithNumbered += 1;
    if (m.checklistCount > 0) notesWithChecklists += 1;
    if (m.hasTable) notesWithTables += 1;
    if (m.hasCodeBlock) notesWithCode += 1;
    if (m.hasCallout) notesWithCallouts += 1;
    if (m.hasMath) notesWithMath += 1;
    if (m.hasFlashcard) notesWithFlashcards += 1;
    if (m.hasWikiLink) notesWithWikiLinks += 1;
    totalListLines += m.listLines;
    totalProseLines += m.proseLines;
  }

  const summaryLines: string[] = [];

  const headingLevels: string[] = [];
  if (totalH1 > 0) headingLevels.push("#");
  if (totalH2 > 0) headingLevels.push("##");
  if (totalH3 > 0) headingLevels.push("###");
  if (headingLevels.length > 0) {
    summaryLines.push(`Headings: uses ${headingLevels.join(", ")} hierarchy`);
  } else {
    summaryLines.push("Headings: minimal or no Markdown headings");
  }

  const totalBodyLines = totalListLines + totalProseLines;
  if (totalBodyLines > 0) {
    const listPct = Math.round((totalListLines / totalBodyLines) * 100);
    if (listPct >= 65) {
      summaryLines.push(`Layout: heavily list-driven (${listPct}% list items vs prose)`);
    } else if (listPct <= 30) {
      summaryLines.push(`Layout: prose-focused (${100 - listPct}% paragraphs vs lists)`);
    } else {
      summaryLines.push(`Layout: balanced lists and short paragraphs (${listPct}% lists)`);
    }
  }

  if (totalBullets > 0) {
    const avgWords = Math.round(totalBulletWords / totalBullets);
    const lengthDesc =
      avgWords <= 10 ? "short punchy" : avgWords <= 20 ? "medium-length" : "detailed";
    const depthDesc =
      maxDepth >= 2 ? `, nested up to ${maxDepth} levels` : ", mostly flat";
    summaryLines.push(`Bullets: ${lengthDesc} (~${avgWords} words each)${depthDesc}`);
  }

  const featureParts: string[] = [];
  if (notesWithNumbered > 0) featureParts.push("numbered lists");
  if (notesWithChecklists > 0) featureParts.push("task checklists");
  if (notesWithTables > 0) featureParts.push("Markdown tables");
  if (notesWithCode > 0) featureParts.push("fenced code blocks");
  if (notesWithCallouts > 0) featureParts.push("[!NOTE]/[!TIP]/[!WARNING] callouts");
  if (notesWithMath > 0) featureParts.push("KaTeX math ($ / $$)");
  if (notesWithFlashcards > 0) featureParts.push("Q: / A: flashcards");
  if (notesWithWikiLinks > 0) featureParts.push("[[wiki-links]]");

  if (featureParts.length > 0) {
    summaryLines.push(`Patterns used: ${featureParts.join(", ")}`);
  }

  const excerptPool = scored.filter(({ note }) => note.id !== currentNoteId);
  const poolToUse = excerptPool.length > 0 ? excerptPool : scored;
  poolToUse.sort((a, b) => {
    if (a.note.isFavorite !== b.note.isFavorite) {
      return a.note.isFavorite ? -1 : 1;
    }
    if (b.metrics.structureScore !== a.metrics.structureScore) {
      return b.metrics.structureScore - a.metrics.structureScore;
    }
    return b.note.updatedAt.localeCompare(a.note.updatedAt);
  });

  const excerpts: string[] = [];
  for (const item of poolToUse) {
    if (excerpts.length >= MAX_EXCERPTS) break;
    const excerpt = buildExcerpt(item.note.content, MAX_EXCERPT_CHARS);
    if (excerpt.length >= 25) {
      excerpts.push(excerpt);
    }
  }

  const promptParts = [
    `Match the user's natural note-taking style learned from ${candidates.length} of their own notes (unless the action specifies a strict format such as Q:/A: flashcards or a table):`,
    ...summaryLines.map((line) => `- ${line}`),
  ];

  if (excerpts.length > 0) {
    promptParts.push(
      "Short style excerpts from the user's notes (for tone and formatting only, do not copy facts unless relevant):"
    );
    excerpts.forEach((ex, idx) => {
      promptParts.push(`Sample ${idx + 1}:\n\`\`\`markdown\n${ex}\n\`\`\``);
    });
  }

  return {
    summaryLines,
    excerpts,
    analyzedCount: candidates.length,
    promptBlock: promptParts.join("\n"),
  };
}

function extractKeywords(text: string): Set<string> {
  const result = new Set<string>();
  const matches = text.toLowerCase().match(/[a-z0-9]{3,}/g);
  if (!matches) return result;
  for (const token of matches) {
    if (!STOP_WORDS.has(token) && !/^\d+$/.test(token)) {
      result.add(token);
    }
  }
  return result;
}

export function findRelatedNotes(params: {
  currentNoteId: string;
  title: string;
  tags: string[];
  content: string;
  allNotes: NoteItem[];
  limit?: number;
}): RelatedNoteMatch[] {
  const { currentNoteId, title, tags, content, allNotes, limit = 2 } = params;
  if (limit <= 0) return [];

  const sourceTags = new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean));
  const titleKeywords = extractKeywords(title);
  const bodyKeywords = extractKeywords(content.slice(0, 1500));
  const sourceKeywords = new Set<string>([...titleKeywords, ...bodyKeywords]);

  if (sourceTags.size === 0 && sourceKeywords.size === 0) {
    return [];
  }

  const scored: Array<{ match: RelatedNoteMatch; updatedAt: string }> = [];

  for (const note of allNotes) {
    if (note.id === currentNoteId) continue;
    if (!isEligibleNote(note)) continue;
    if (note.content.trim().length < MIN_RELATED_NOTE_CHARS) continue;

    let score = 0;

    for (const tag of note.tags) {
      const normalized = tag.trim().toLowerCase();
      if (normalized && sourceTags.has(normalized)) {
        score += 6;
      }
    }

    const candTitleKeywords = extractKeywords(note.title);
    for (const kw of candTitleKeywords) {
      if (sourceKeywords.has(kw)) {
        score += 4;
      }
    }

    const candBodyKeywords = extractKeywords(note.content.slice(0, 1500));
    let bodyHits = 0;
    for (const kw of candBodyKeywords) {
      if (titleKeywords.has(kw) || bodyKeywords.has(kw)) {
        bodyHits += 1;
        if (bodyHits >= 6) break;
      }
    }
    score += bodyHits;

    if (score >= 4) {
      const snippet = buildExcerpt(note.content, MAX_SNIPPET_CHARS);
      if (snippet) {
        scored.push({
          match: {
            id: note.id,
            title: note.title || "Untitled Note",
            tags: note.tags,
            snippet,
            score,
          },
          updatedAt: note.updatedAt,
        });
      }
    }
  }

  scored.sort((a, b) => {
    if (b.match.score !== a.match.score) return b.match.score - a.match.score;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  return scored.slice(0, limit).map((s) => s.match);
}
