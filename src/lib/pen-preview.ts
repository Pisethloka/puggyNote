export interface PenPreviewStrokePath {
  d: string;
  color: string;
  width: number;
  isHighlighter: boolean;
}

export interface PenPreviewTextItem {
  id: string;
  x: number;
  y: number;
  w: number;
  text: string;
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: "left" | "center" | "right";
}

export interface PenPreviewStickyItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  bg: string;
  border: string;
  ink: string;
  text: string;
  collapsed: boolean;
}

export interface PenPreviewPage {
  id: string;
  width: number;
  height: number;
  paperColor: string;
  isDarkPaper: boolean;
  bg: string;
  pdfBgAttId: string | null;
  bookmarkLabel: string | null;
  paths: PenPreviewStrokePath[];
  texts: PenPreviewTextItem[];
  stickies: PenPreviewStickyItem[];
}

export interface PenNotePreviewDoc {
  pages: PenPreviewPage[];
  ocrText: string;
}

const PEN_NOTE_FENCE_RE = /^\s*```pen-note\s*\r?\n([\s\S]*?)\r?\n```\s*$/i;
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

const COLOR_MAP: Record<string, string> = {
  ink: "#1c1b1a",
  burgundy: "#9b3347",
  blue: "#2f6b9e",
  green: "#2f7a53",
  amber: "#9a5810",
  plum: "#6e4d94",
};

const DARK_PAPER_COLOR_MAP: Record<string, string> = {
  ink: "#f2f0ed",
  burgundy: "#f2a0af",
  blue: "#8cc3f0",
  green: "#7ed4a6",
  amber: "#f4c37b",
  plum: "#cdb3ec",
};

const STICKY_MAP: Record<string, { bg: string; border: string; ink: string }> = {
  butter: { bg: "#fef3c7", border: "#d4b04c", ink: "#1c1b1a" },
  blush: { bg: "#fce7f3", border: "#d485ae", ink: "#1c1b1a" },
  mint: { bg: "#dcfce7", border: "#6db486", ink: "#1c1b1a" },
  sky: { bg: "#e0f2fe", border: "#6da5cf", ink: "#1c1b1a" },
  lavender: { bg: "#ede9fe", border: "#9a82c9", ink: "#1c1b1a" },
};

function isDarkHex(hex: string): boolean {
  if (!HEX_COLOR_RE.test(hex)) return false;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(parseInt(hex.slice(1, 3), 16));
  const g = toLinear(parseInt(hex.slice(3, 5), 16));
  const b = toLinear(parseInt(hex.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18;
}

function resolveColor(raw: unknown, isDarkPaper: boolean): string {
  if (typeof raw === "string") {
    if (HEX_COLOR_RE.test(raw)) return raw;
    if (isDarkPaper && DARK_PAPER_COLOR_MAP[raw]) return DARK_PAPER_COLOR_MAP[raw];
    if (COLOR_MAP[raw]) return COLOR_MAP[raw];
  }
  return isDarkPaper ? "#f2f0ed" : "#1c1b1a";
}

export function isPenNoteContent(content: string): boolean {
  return PEN_NOTE_FENCE_RE.test(content);
}

export function buildPenPageSvgPaths(
  strokes: unknown[],
  isDarkPaper: boolean
): PenPreviewStrokePath[] {
  const out: PenPreviewStrokePath[] = [];
  for (const raw of strokes) {
    if (!raw || typeof raw !== "object") continue;
    const s = raw as {
      t?: unknown;
      c?: unknown;
      s?: unknown;
      p?: unknown;
    };
    if (!Array.isArray(s.p) || s.p.length === 0) continue;
    const cmds: string[] = [];
    for (let i = 0; i < s.p.length; i += 1) {
      const pt = s.p[i];
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const x = Number(pt[0]);
      const y = Number(pt[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const rx = Math.round(x * 10) / 10;
      const ry = Math.round(y * 10) / 10;
      cmds.push(cmds.length === 0 ? `M${rx} ${ry}` : `L${rx} ${ry}`);
    }
    if (cmds.length === 0) continue;
    const widthRaw = Number(s.s);
    const width = Number.isFinite(widthRaw) && widthRaw > 0 ? Math.max(1.5, Math.min(48, widthRaw)) : 3;
    const isHighlighter = s.t === "hl";
    out.push({
      d: cmds.length === 1 ? `${cmds[0]} l0.1 0.1` : cmds.join(" "),
      color: resolveColor(s.c, isDarkPaper),
      width: isHighlighter ? Math.max(10, width) : width,
      isHighlighter,
    });
  }
  return out;
}

export function parsePenNotePreview(content: string): PenNotePreviewDoc {
  const match = content.match(PEN_NOTE_FENCE_RE);
  if (!match) return { pages: [], ocrText: "" };
  try {
    const parsed = JSON.parse(match[1]) as {
      w?: unknown;
      h?: unknown;
      bg?: unknown;
      paperColor?: unknown;
      ocrText?: unknown;
      pages?: unknown[];
    };
    const defaultW =
      Number.isFinite(Number(parsed.w)) && Number(parsed.w) >= 320
        ? Math.min(2400, Number(parsed.w))
        : 960;
    const defaultH =
      Number.isFinite(Number(parsed.h)) && Number(parsed.h) >= 400
        ? Math.min(6000, Number(parsed.h))
        : 1358;
    const defaultBg = typeof parsed.bg === "string" ? parsed.bg : "ruled";
    const defaultPaperColor =
      typeof parsed.paperColor === "string" && HEX_COLOR_RE.test(parsed.paperColor)
        ? parsed.paperColor
        : "#ffffff";

    const rawPages = Array.isArray(parsed.pages) ? parsed.pages : [];
    const pages: PenPreviewPage[] = rawPages.map((rawPg, idx) => {
      const pg = (rawPg && typeof rawPg === "object" ? rawPg : {}) as {
        id?: unknown;
        w?: unknown;
        h?: unknown;
        bg?: unknown;
        paperColor?: unknown;
        bookmarkLabel?: unknown;
        pdfBg?: { attId?: unknown };
        strokes?: unknown[];
        texts?: unknown[];
        stickies?: unknown[];
      };
      const width =
        Number.isFinite(Number(pg.w)) && Number(pg.w) >= 320
          ? Math.min(2400, Number(pg.w))
          : defaultW;
      const height =
        Number.isFinite(Number(pg.h)) && Number(pg.h) >= 400
          ? Math.min(6000, Number(pg.h))
          : defaultH;
      const paperColor =
        typeof pg.paperColor === "string" && HEX_COLOR_RE.test(pg.paperColor)
          ? pg.paperColor
          : defaultPaperColor;
      const isDarkPaper = isDarkHex(paperColor);
      const pdfBgAttId =
        pg.pdfBg &&
        typeof pg.pdfBg.attId === "string" &&
        /^[a-zA-Z0-9_-]+$/.test(pg.pdfBg.attId.trim())
          ? pg.pdfBg.attId.trim()
          : null;
      const texts: PenPreviewTextItem[] = Array.isArray(pg.texts)
        ? pg.texts
            .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
            .map((t, tIdx) => ({
              id: typeof t.id === "string" ? t.id : `txt-${idx}-${tIdx}`,
              x: Number.isFinite(Number(t.x)) ? Number(t.x) : 40,
              y: Number.isFinite(Number(t.y)) ? Number(t.y) : 40,
              w: Number.isFinite(Number(t.w)) ? Math.max(80, Number(t.w)) : 320,
              text: typeof t.text === "string" ? t.text : "",
              fontSize: Number.isFinite(Number(t.fontSize))
                ? Math.max(12, Math.min(72, Number(t.fontSize)))
                : 22,
              color: resolveColor(t.color, isDarkPaper),
              bold: Boolean(t.bold),
              italic: Boolean(t.italic),
              underline: Boolean(t.underline),
              align: (t.align === "center" || t.align === "right"
                ? t.align
                : "left") as "left" | "center" | "right",
            }))
            .filter((t) => t.text.trim().length > 0)
        : [];
      const stickies: PenPreviewStickyItem[] = Array.isArray(pg.stickies)
        ? pg.stickies
            .filter((sn): sn is Record<string, unknown> => Boolean(sn && typeof sn === "object"))
            .map((sn, sIdx) => {
              const palette =
                typeof sn.color === "string" && STICKY_MAP[sn.color]
                  ? STICKY_MAP[sn.color]
                  : STICKY_MAP.butter;
              return {
                id: typeof sn.id === "string" ? sn.id : `sn-${idx}-${sIdx}`,
                x: Number.isFinite(Number(sn.x)) ? Number(sn.x) : 40,
                y: Number.isFinite(Number(sn.y)) ? Number(sn.y) : 40,
                w: Number.isFinite(Number(sn.w)) ? Math.max(120, Number(sn.w)) : 220,
                h: Number.isFinite(Number(sn.h)) ? Math.max(80, Number(sn.h)) : 160,
                ...palette,
                text: typeof sn.text === "string" ? sn.text : "",
                collapsed: Boolean(sn.collapsed),
              };
            })
        : [];
      return {
        id: typeof pg.id === "string" ? pg.id : `page-${idx}`,
        width,
        height,
        paperColor,
        isDarkPaper,
        bg: typeof pg.bg === "string" ? pg.bg : defaultBg,
        pdfBgAttId,
        bookmarkLabel:
          typeof pg.bookmarkLabel === "string" && pg.bookmarkLabel.trim()
            ? pg.bookmarkLabel.trim()
            : null,
        paths: buildPenPageSvgPaths(Array.isArray(pg.strokes) ? pg.strokes : [], isDarkPaper),
        texts,
        stickies,
      };
    });

    return {
      pages,
      ocrText: typeof parsed.ocrText === "string" ? parsed.ocrText : "",
    };
  } catch {
    return { pages: [], ocrText: "" };
  }
}

export function extractPenNoteSummaryText(content: string): {
  pageCount: number;
  snippet: string;
} {
  const match = content.match(PEN_NOTE_FENCE_RE);
  if (!match) return { pageCount: 1, snippet: "" };
  try {
    const parsed = JSON.parse(match[1]) as {
      ocrText?: unknown;
      pages?: Array<{
        bookmarkLabel?: unknown;
        texts?: Array<{ text?: unknown }>;
        stickies?: Array<{ text?: unknown }>;
      }>;
    };
    const pages = Array.isArray(parsed.pages) ? parsed.pages : [];
    const parts: string[] = [];
    for (const pg of pages) {
      if (!pg || typeof pg !== "object") continue;
      if (typeof pg.bookmarkLabel === "string" && pg.bookmarkLabel.trim()) {
        parts.push(pg.bookmarkLabel.trim());
      }
      if (Array.isArray(pg.texts)) {
        for (const t of pg.texts) {
          if (t && typeof t.text === "string" && t.text.trim()) {
            parts.push(t.text.trim());
          }
        }
      }
      if (Array.isArray(pg.stickies)) {
        for (const sn of pg.stickies) {
          if (sn && typeof sn.text === "string" && sn.text.trim()) {
            parts.push(sn.text.trim());
          }
        }
      }
      if (parts.join(" ").length > 180) break;
    }
    if (parts.length === 0 && typeof parsed.ocrText === "string" && parsed.ocrText.trim()) {
      parts.push(parsed.ocrText.trim());
    }
    return {
      pageCount: pages.length || 1,
      snippet: parts.join(" ").replace(/\s+/g, " ").trim().slice(0, 140),
    };
  } catch {
    return { pageCount: 1, snippet: "" };
  }
}
