import { sanitizeNoteCover } from "@/lib/note-covers";

export type SketchColorId =
  | "ink"
  | "burgundy"
  | "blue"
  | "green"
  | "amber"
  | "plum";

export type SketchColorValue = SketchColorId | `#${string}`;
export type SketchTool = "pen" | "hl" | "text" | "eraser" | "lasso" | "hand";
export type SketchBrush = "ballpoint" | "fountain" | "pencil" | "brush" | "hl";
export type PenBrushStyle = "ballpoint" | "fountain" | "pencil" | "brush";
export type SketchLineStyle = "solid" | "dashed" | "dotted";
export type SketchPaperBg =
  | "plain"
  | "ruled"
  | "ruled-narrow"
  | "grid"
  | "grid-small"
  | "cornell"
  | "music";

export interface SketchStroke {
  /** 'pen' = opaque ink, 'hl' = translucent highlighter */
  t: "pen" | "hl";
  /** Optional brush engine for pen strokes (defaults to 'ballpoint' when omitted) */
  b?: PenBrushStyle;
  /** Optional line dash pattern: 'd' = dashed, 't' = dotted (omitted = solid) */
  ls?: "d" | "t";
  c: SketchColorValue;
  /** base stroke width in logical px */
  s: number;
  /** points: [x, y, pressure] */
  p: Array<[number, number, number]>;
  /** Recording offset in milliseconds when synced with voice memo */
  at?: number;
  /** Attachment ID of linked voice recording */
  aid?: string;
}

export interface SketchImageItem {
  id: string;
  attId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rotation in degrees (0 | 90 | 180 | 270) */
  r?: number;
  /** Layer stacking order relative to ink strokes (default 'back') */
  layer?: "back" | "front";
  name?: string;
}

export interface SketchPdfBgRef {
  attId: string;
  page: number;
  label?: string;
}

export interface SketchTextItem {
  id: string;
  x: number;
  y: number;
  w: number;
  text: string;
  fontSize?: number;
  color?: SketchColorValue;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  highlight?: string;
  align?: "left" | "center" | "right";
}

export type PenScrollDirection = "vertical" | "horizontal" | "book";
export type PenPageOrientation = "portrait" | "landscape";
export type SketchStickyColor =
  | "butter"
  | "blush"
  | "mint"
  | "sky"
  | "lavender";

export interface SketchStickyNote {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: SketchStickyColor;
  text: string;
  collapsed?: boolean;
}

export interface SketchPage {
  id: string;
  w?: number;
  h: number;
  bg?: SketchPaperBg;
  paperColor?: string;
  bookmarked?: boolean;
  bookmarkLabel?: string;
  pdfBg?: SketchPdfBgRef;
  images?: SketchImageItem[];
  texts?: SketchTextItem[];
  stickies?: SketchStickyNote[];
  strokes: SketchStroke[];
}

export interface SketchAudioMemo {
  id: string;
  url: string;
  filename: string;
  durationMs: number;
  createdAt: string;
  transcript?: string;
}

export interface SketchFavoriteSlot {
  brush: SketchBrush;
  color: SketchColorValue;
  size: number;
}

/** Inline SketchCanvas payload (v1) */
export interface SketchDocument {
  v: 1;
  w?: number;
  h: number;
  bg: SketchPaperBg;
  strokes: SketchStroke[];
}

/** Full multi-page Pen Note payload (v2, backwards-compatible with v1 JSON) */
export interface PenNoteDocument {
  v: 2;
  w: number;
  h: number;
  bg: SketchPaperBg;
  cover?: string;
  pageOrientation?: PenPageOrientation;
  scrollDirection?: PenScrollDirection;
  paperColor?: string;
  invertPdfDark?: boolean;
  pages: SketchPage[];
  ocrText?: string;
  audio?: SketchAudioMemo[];
  favorites?: SketchFavoriteSlot[];
}

export const SKETCH_COLORS: Array<{
  id: SketchColorId;
  label: string;
  cssVar: string;
  fallback: string;
}> = [
  { id: "ink", label: "Ink", cssVar: "--pen-ink", fallback: "#0f0f11" },
  {
    id: "burgundy",
    label: "Burgundy",
    cssVar: "--ink-burgundy",
    fallback: "#9b3347",
  },
  { id: "blue", label: "Blue", cssVar: "--ink-blue", fallback: "#2f6b9e" },
  { id: "green", label: "Green", cssVar: "--ink-green", fallback: "#2f7a53" },
  { id: "amber", label: "Amber", cssVar: "--ink-amber", fallback: "#b26a1b" },
  { id: "plum", label: "Plum", cssVar: "--ink-plum", fallback: "#6e4d94" },
];

export const PAPER_BG_OPTIONS: Array<{ id: SketchPaperBg; label: string }> = [
  { id: "plain", label: "Blank page" },
  { id: "ruled", label: "Lined" },
  { id: "ruled-narrow", label: "Lined (narrow)" },
  { id: "grid", label: "Grid" },
  { id: "grid-small", label: "Grid (small)" },
  { id: "cornell", label: "Cornell" },
  { id: "music", label: "Music" },
];

export const DEFAULT_FAVORITE_SLOTS: SketchFavoriteSlot[] = [
  { brush: "ballpoint", color: "ink", size: 2.8 },
  { brush: "fountain", color: "burgundy", size: 4.5 },
  { brush: "hl", color: "amber", size: 16 },
];

export const SKETCH_MIN_HEIGHT = 240;
export const SKETCH_MAX_HEIGHT = 6000;
export const SKETCH_INLINE_MAX_HEIGHT = 720;
export const SKETCH_DEFAULT_HEIGHT = 340;

export const PEN_NOTE_DEFAULT_WIDTH = 960;
export const PEN_NOTE_DEFAULT_HEIGHT = 1358;
export const PEN_NOTE_LANDSCAPE_WIDTH = 1358;
export const PEN_NOTE_LANDSCAPE_HEIGHT = 960;
export const PEN_NOTE_MIN_HEIGHT = 800;
export const PEN_NOTE_STEP_HEIGHT = 600;

export const STICKY_NOTE_COLORS: Array<{
  id: SketchStickyColor;
  label: string;
  bg: string;
  border: string;
  ink: string;
}> = [
  { id: "butter", label: "Butter", bg: "#fef3c7", border: "#d4b04c", ink: "#1c1b1a" },
  { id: "blush", label: "Blush", bg: "#fce7f3", border: "#d485ae", ink: "#1c1b1a" },
  { id: "mint", label: "Mint", bg: "#dcfce7", border: "#6db486", ink: "#1c1b1a" },
  { id: "sky", label: "Sky", bg: "#e0f2fe", border: "#6da5cf", ink: "#1c1b1a" },
  { id: "lavender", label: "Lavender", bg: "#ede9fe", border: "#9887d8", ink: "#1c1b1a" },
];

export const PAGE_COLOR_PRESETS: Array<{ label: string; value: string }> = [
  { label: "White", value: "#ffffff" },
  { label: "Cream", value: "#fbf7ee" },
  { label: "Sage", value: "#eef5ef" },
  { label: "Mist", value: "#eef3f8" },
  { label: "Charcoal", value: "#1c212b" },
  { label: "Black", value: "#000000" },
];

export function isDarkHexColor(hex: string): boolean {
  if (!isHexColor(hex)) return false;
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum < 128;
}

export function getPaperLineColors(
  paperHex: string | undefined,
  fallbackBorder: string,
  fallbackAccent: string
): { lineColor: string; accentColor: string } {
  if (!paperHex || !isHexColor(paperHex)) {
    return { lineColor: fallbackBorder, accentColor: fallbackAccent };
  }
  if (isDarkHexColor(paperHex)) {
    return {
      lineColor: "rgba(255, 255, 255, 0.28)",
      accentColor: "rgba(232, 155, 169, 0.62)",
    };
  }
  return {
    lineColor: "rgba(45, 42, 38, 0.28)",
    accentColor: "rgba(131, 63, 77, 0.50)",
  };
}

const PEN_NOTE_FENCE_RE = /^\s*```pen-note\s*\r?\n([\s\S]*?)\r?\n```\s*$/i;
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function isHexColor(val: string): val is `#${string}` {
  return HEX_COLOR_RE.test(val);
}

export function sanitizeSketchColor(
  raw: unknown,
  fallback: SketchColorValue = "ink"
): SketchColorValue {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (VALID_COLORS.has(trimmed as SketchColorId)) {
    return trimmed as SketchColorId;
  }
  if (isHexColor(trimmed)) {
    return trimmed.toLowerCase() as `#${string}`;
  }
  return fallback;
}

export function resolveSketchColor(
  color: SketchColorValue,
  palette: Record<SketchColorId, string>
): string {
  if (isHexColor(color)) return color;
  return palette[color] ?? palette.ink;
}

const VALID_COLORS = new Set<SketchColorId>(SKETCH_COLORS.map((c) => c.id));
const VALID_PAPER_BGS = new Set<SketchPaperBg>([
  "plain",
  "ruled",
  "ruled-narrow",
  "grid",
  "grid-small",
  "cornell",
  "music",
]);
const VALID_PEN_BRUSHES = new Set<PenBrushStyle>([
  "ballpoint",
  "fountain",
  "pencil",
  "brush",
]);
const VALID_ALL_BRUSHES = new Set<SketchBrush>([
  "ballpoint",
  "fountain",
  "pencil",
  "brush",
  "hl",
]);

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function clampHeight(h: unknown, defaultHeight = SKETCH_DEFAULT_HEIGHT): number {
  const num = Number(h);
  if (!Number.isFinite(num)) return defaultHeight;
  return Math.min(SKETCH_MAX_HEIGHT, Math.max(SKETCH_MIN_HEIGHT, Math.round(num)));
}

function clampWidth(w: unknown): number | undefined {
  if (w === undefined || w === null) return undefined;
  const num = Number(w);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return Math.min(2400, Math.max(320, Math.round(num)));
}

function normalizePaperBg(val: unknown, fallback: SketchPaperBg = "plain"): SketchPaperBg {
  return typeof val === "string" && VALID_PAPER_BGS.has(val as SketchPaperBg)
    ? (val as SketchPaperBg)
    : fallback;
}

function sanitizeStroke(st: unknown): SketchStroke | null {
  if (!st || typeof st !== "object") return null;
  const raw = st as Partial<SketchStroke>;
  if (!Array.isArray(raw.p) || raw.p.length === 0) return null;
  const t: "pen" | "hl" = raw.t === "hl" ? "hl" : "pen";
  const b: PenBrushStyle | undefined =
    t === "pen" &&
    typeof raw.b === "string" &&
    VALID_PEN_BRUSHES.has(raw.b as PenBrushStyle) &&
    raw.b !== "ballpoint"
      ? (raw.b as PenBrushStyle)
      : undefined;
  const c = sanitizeSketchColor(raw.c, "ink");
  const s = Number.isFinite(Number(raw.s))
    ? Math.min(40, Math.max(0.6, round1(Number(raw.s))))
    : t === "hl"
      ? 14
      : 2.4;
  const ls: "d" | "t" | undefined =
    t === "pen" && (raw.ls === "d" || raw.ls === "t") ? raw.ls : undefined;
  const points: Array<[number, number, number]> = [];
  for (const pt of raw.p) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const x = Number(pt[0]);
    const y = Number(pt[1]);
    const pRaw = pt.length >= 3 ? Number(pt[2]) : 0.5;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const p =
      Number.isFinite(pRaw) && pRaw > 0
        ? Math.min(1, Math.max(0.05, round2(pRaw)))
        : 0.5;
    points.push([round2(x), round2(y), p]);
  }
  if (points.length === 0) return null;

  const out: SketchStroke = { t, c, s, p: points };
  if (b) out.b = b;
  if (ls) out.ls = ls;
  if (typeof raw.at === "number" && Number.isFinite(raw.at) && raw.at >= 0) {
    out.at = Math.round(raw.at);
  }
  if (typeof raw.aid === "string" && raw.aid.trim().length > 0) {
    out.aid = raw.aid.trim().slice(0, 128);
  }
  return out;
}

function sanitizeImageItem(raw: unknown): SketchImageItem | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Partial<SketchImageItem>;
  if (typeof item.attId !== "string" || !item.attId.trim()) return null;
  const id =
    typeof item.id === "string" && item.id.trim()
      ? item.id.trim().slice(0, 80)
      : `img-${item.attId.trim().slice(0, 16)}`;
  const x = Number.isFinite(Number(item.x)) ? round1(Number(item.x)) : 40;
  const y = Number.isFinite(Number(item.y)) ? round1(Number(item.y)) : 40;
  const w = Number.isFinite(Number(item.w))
    ? Math.min(2200, Math.max(48, round1(Number(item.w))))
    : 280;
  const h = Number.isFinite(Number(item.h))
    ? Math.min(4800, Math.max(48, round1(Number(item.h))))
    : 200;
  const rawRot = Number(item.r);
  const r =
    Number.isFinite(rawRot) && (rawRot === 90 || rawRot === 180 || rawRot === 270)
      ? rawRot
      : undefined;
  const layer = item.layer === "front" ? "front" : undefined;
  const name =
    typeof item.name === "string" && item.name.trim()
      ? item.name.trim().slice(0, 120)
      : undefined;
  return {
    id,
    attId: item.attId.trim(),
    x,
    y,
    w,
    h,
    ...(r ? { r } : {}),
    ...(layer ? { layer } : {}),
    ...(name ? { name } : {}),
  };
}

function sanitizeTextItem(raw: unknown): SketchTextItem | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Partial<SketchTextItem>;
  if (typeof item.text !== "string" || item.text.trim().length === 0) return null;
  const id =
    typeof item.id === "string" && item.id.trim()
      ? item.id.trim().slice(0, 80)
      : `txt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const x = Number.isFinite(Number(item.x))
    ? Math.max(0, Math.min(2000, round1(Number(item.x))))
    : 52;
  const y = Number.isFinite(Number(item.y))
    ? Math.max(0, Math.min(4800, round1(Number(item.y))))
    : 64;
  const w = Number.isFinite(Number(item.w))
    ? Math.min(2200, Math.max(120, round1(Number(item.w))))
    : 600;
  const fontSize = Number.isFinite(Number(item.fontSize))
    ? Math.min(64, Math.max(12, Math.round(Number(item.fontSize))))
    : 22;
  const color = sanitizeSketchColor(item.color, "ink");
  const align =
    item.align === "center" || item.align === "right" ? item.align : undefined;
  const highlight =
    typeof item.highlight === "string" && item.highlight.trim()
      ? item.highlight.trim().slice(0, 48)
      : undefined;
  return {
    id,
    x,
    y,
    w,
    text: item.text,
    fontSize,
    color,
    ...(item.bold ? { bold: true } : {}),
    ...(item.italic ? { italic: true } : {}),
    ...(item.underline ? { underline: true } : {}),
    ...(highlight ? { highlight } : {}),
    ...(align ? { align } : {}),
  };
}

function makePageId(index: number): string {
  return `page-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptyPenPage(
  bg: SketchPaperBg = "ruled",
  index = 1,
  pdfBg?: SketchPdfBgRef
): SketchPage {
  return {
    id: makePageId(index),
    w: PEN_NOTE_DEFAULT_WIDTH,
    h: PEN_NOTE_DEFAULT_HEIGHT,
    bg,
    ...(pdfBg ? { pdfBg } : {}),
    strokes: [],
  };
}

export function createEmptySketchDocument(): SketchDocument {
  return {
    v: 1,
    h: SKETCH_DEFAULT_HEIGHT,
    bg: "plain",
    strokes: [],
  };
}

export function createEmptyPenNoteDocument(bg: SketchPaperBg = "ruled"): PenNoteDocument {
  return {
    v: 2,
    w: PEN_NOTE_DEFAULT_WIDTH,
    h: PEN_NOTE_DEFAULT_HEIGHT,
    bg,
    pages: [
      {
        id: "p1",
        w: PEN_NOTE_DEFAULT_WIDTH,
        h: PEN_NOTE_DEFAULT_HEIGHT,
        bg,
        strokes: [],
      },
    ],
    favorites: DEFAULT_FAVORITE_SLOTS.map((slot) => ({ ...slot })),
  };
}

export function createEmptyPenNoteContent(bg: SketchPaperBg = "ruled"): string {
  return serializePenNoteContent(createEmptyPenNoteDocument(bg));
}

export function isPenNoteContent(content: string): boolean {
  return PEN_NOTE_FENCE_RE.test(content);
}

export function parseSketchPayload(
  raw: string,
  defaultHeight = SKETCH_DEFAULT_HEIGHT
): SketchDocument {
  const fallback: SketchDocument = {
    v: 1,
    h: defaultHeight,
    bg: "plain",
    strokes: [],
  };
  if (!raw || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<SketchDocument>;
    const bg = normalizePaperBg(parsed.bg, "plain");
    const w = clampWidth(parsed.w);
    const h = clampHeight(parsed.h, defaultHeight);
    const rawStrokes = Array.isArray(parsed.strokes) ? parsed.strokes : [];
    const strokes: SketchStroke[] = [];
    for (const st of rawStrokes) {
      const clean = sanitizeStroke(st);
      if (clean) strokes.push(clean);
    }
    return w ? { v: 1, w, h, bg, strokes } : { v: 1, h, bg, strokes };
  } catch {
    return fallback;
  }
}

export function serializeSketchPayload(doc: SketchDocument): string {
  const cleanW = clampWidth(doc.w);
  const clean: SketchDocument = {
    v: 1,
    ...(cleanW ? { w: cleanW } : {}),
    h: clampHeight(doc.h),
    bg: normalizePaperBg(doc.bg, "plain"),
    strokes: doc.strokes
      .map((st) => sanitizeStroke(st))
      .filter((st): st is SketchStroke => st !== null),
  };
  return JSON.stringify(clean);
}

const VALID_STICKY_COLORS = new Set<SketchStickyColor>([
  "butter",
  "blush",
  "mint",
  "sky",
  "lavender",
]);
const VALID_SCROLL_DIRS = new Set<PenScrollDirection>([
  "vertical",
  "horizontal",
  "book",
]);
const VALID_ORIENTATIONS = new Set<PenPageOrientation>(["portrait", "landscape"]);

function sanitizeStickyNote(raw: unknown): SketchStickyNote | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Partial<SketchStickyNote>;
  if (typeof s.id !== "string" || !s.id.trim()) return null;
  const x = Number.isFinite(Number(s.x)) ? Math.max(0, round1(Number(s.x))) : 80;
  const y = Number.isFinite(Number(s.y)) ? Math.max(0, round1(Number(s.y))) : 80;
  const w = Number.isFinite(Number(s.w))
    ? Math.max(150, Math.min(480, Math.round(Number(s.w))))
    : 240;
  const h = Number.isFinite(Number(s.h))
    ? Math.max(110, Math.min(420, Math.round(Number(s.h))))
    : 170;
  const color: SketchStickyColor = VALID_STICKY_COLORS.has(s.color as SketchStickyColor)
    ? (s.color as SketchStickyColor)
    : "butter";
  const text = typeof s.text === "string" ? s.text.slice(0, 4000) : "";
  return {
    id: s.id.trim().slice(0, 80),
    x,
    y,
    w,
    h,
    color,
    text,
    ...(s.collapsed ? { collapsed: true } : {}),
  };
}

function sanitizeFavorites(raw: unknown): SketchFavoriteSlot[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_FAVORITE_SLOTS.map((slot) => ({ ...slot }));
  }
  const limit = Math.min(5, Math.max(1, raw.length));
  const slots: SketchFavoriteSlot[] = [];
  for (let i = 0; i < limit; i += 1) {
    const candidate = raw[i] as Partial<SketchFavoriteSlot> | undefined;
    const def = DEFAULT_FAVORITE_SLOTS[i] ?? DEFAULT_FAVORITE_SLOTS[0];
    if (!candidate || typeof candidate !== "object") {
      slots.push({ ...def });
      continue;
    }
    const brush = VALID_ALL_BRUSHES.has(candidate.brush as SketchBrush)
      ? (candidate.brush as SketchBrush)
      : def.brush;
    const color = sanitizeSketchColor(candidate.color, def.color);
    const size = Number.isFinite(Number(candidate.size))
      ? Math.min(40, Math.max(1, round1(Number(candidate.size))))
      : def.size;
    slots.push({ brush, color, size });
  }
  return slots;
}

function sanitizeAudioList(raw: unknown): SketchAudioMemo[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const memos: SketchAudioMemo[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const m = item as Partial<SketchAudioMemo>;
    if (typeof m.id !== "string" || !m.id.trim()) continue;
    const url =
      typeof m.url === "string" && m.url.trim()
        ? m.url.trim()
        : `/api/attachments/${m.id.trim()}`;
    const filename =
      typeof m.filename === "string" && m.filename.trim()
        ? m.filename.trim()
        : "voice-memo.webm";
    const durationMs =
      typeof m.durationMs === "number" && Number.isFinite(m.durationMs)
        ? Math.max(0, Math.round(m.durationMs))
        : 0;
    const createdAt =
      typeof m.createdAt === "string" && m.createdAt.trim()
        ? m.createdAt
        : new Date().toISOString();
    const transcript =
      typeof m.transcript === "string" && m.transcript.trim()
        ? m.transcript.trim().slice(0, 20000)
        : undefined;
    memos.push({
      id: m.id.trim(),
      url,
      filename,
      durationMs,
      createdAt,
      ...(transcript ? { transcript } : {}),
    });
  }
  return memos.length > 0 ? memos : undefined;
}

export function parsePenNoteContent(content: string): PenNoteDocument {
  const match = content.match(PEN_NOTE_FENCE_RE);
  if (!match) return createEmptyPenNoteDocument("ruled");
  try {
    const parsed = JSON.parse(match[1]) as Partial<Omit<PenNoteDocument, "v">> & {
      v?: number;
      strokes?: unknown[];
    };
    const defaultW = clampWidth(parsed.w) ?? PEN_NOTE_DEFAULT_WIDTH;
    const defaultH = Math.max(
      PEN_NOTE_MIN_HEIGHT,
      clampHeight(parsed.h, PEN_NOTE_DEFAULT_HEIGHT)
    );
    const defaultBg = normalizePaperBg(parsed.bg, "ruled");

    const pages: SketchPage[] = [];
    if (Array.isArray(parsed.pages) && parsed.pages.length > 0) {
      parsed.pages.forEach((rawPage, idx) => {
        if (!rawPage || typeof rawPage !== "object") return;
        const pageW = clampWidth(rawPage.w) ?? defaultW;
        const pageH = Math.max(
          PEN_NOTE_MIN_HEIGHT,
          clampHeight(rawPage.h, defaultH)
        );
        const pageBg = normalizePaperBg(rawPage.bg, defaultBg);
        const rawStrokes = Array.isArray(rawPage.strokes) ? rawPage.strokes : [];
        const strokes = rawStrokes
          .map((st) => sanitizeStroke(st))
          .filter((st): st is SketchStroke => st !== null);
        let pdfBg: SketchPdfBgRef | undefined;
        if (
          rawPage.pdfBg &&
          typeof rawPage.pdfBg === "object" &&
          typeof rawPage.pdfBg.attId === "string" &&
          rawPage.pdfBg.attId.trim()
        ) {
          const pg = Number(rawPage.pdfBg.page);
          pdfBg = {
            attId: rawPage.pdfBg.attId.trim(),
            page: Number.isFinite(pg) && pg >= 1 ? Math.round(pg) : 1,
            ...(typeof rawPage.pdfBg.label === "string" && rawPage.pdfBg.label.trim()
              ? { label: rawPage.pdfBg.label.trim().slice(0, 120) }
              : {}),
          };
        }
        const images = Array.isArray(rawPage.images)
          ? rawPage.images
              .map((im) => sanitizeImageItem(im))
              .filter((im): im is SketchImageItem => im !== null)
          : [];
        const texts = Array.isArray(rawPage.texts)
          ? rawPage.texts
              .map((tx) => sanitizeTextItem(tx))
              .filter((tx): tx is SketchTextItem => tx !== null)
          : [];
        const stickies = Array.isArray(rawPage.stickies)
          ? rawPage.stickies
              .map((sn) => sanitizeStickyNote(sn))
              .filter((sn): sn is SketchStickyNote => sn !== null)
          : [];
        const paperColor =
          typeof rawPage.paperColor === "string" && isHexColor(rawPage.paperColor.trim())
            ? rawPage.paperColor.trim().toLowerCase()
            : undefined;
        const bookmarked = Boolean(rawPage.bookmarked);
        const bookmarkLabel =
          typeof rawPage.bookmarkLabel === "string" && rawPage.bookmarkLabel.trim()
            ? rawPage.bookmarkLabel.trim().slice(0, 60)
            : undefined;
        pages.push({
          id:
            typeof rawPage.id === "string" && rawPage.id.trim()
              ? rawPage.id.trim()
              : `p${idx + 1}`,
          w: pageW,
          h: pageH,
          bg: pageBg,
          ...(paperColor ? { paperColor } : {}),
          ...(bookmarked ? { bookmarked: true } : {}),
          ...(bookmarkLabel ? { bookmarkLabel } : {}),
          ...(pdfBg ? { pdfBg } : {}),
          ...(images.length > 0 ? { images } : {}),
          ...(texts.length > 0 ? { texts } : {}),
          ...(stickies.length > 0 ? { stickies } : {}),
          strokes,
        });
      });
    } else {
      const rawStrokes = Array.isArray(parsed.strokes) ? parsed.strokes : [];
      const strokes = rawStrokes
        .map((st) => sanitizeStroke(st))
        .filter((st): st is SketchStroke => st !== null);
      pages.push({
        id: "p1",
        w: defaultW,
        h: defaultH,
        bg: defaultBg,
        strokes,
      });
    }

    if (pages.length === 0) {
      pages.push({
        id: "p1",
        w: defaultW,
        h: defaultH,
        bg: defaultBg,
        strokes: [],
      });
    }

    const ocrText =
      typeof parsed.ocrText === "string" && parsed.ocrText.trim()
        ? parsed.ocrText
        : undefined;
    const audio = sanitizeAudioList(parsed.audio);
    const cover = sanitizeNoteCover(parsed.cover);
    const favorites = sanitizeFavorites(parsed.favorites);
    const pageOrientation = VALID_ORIENTATIONS.has(parsed.pageOrientation as PenPageOrientation)
      ? (parsed.pageOrientation as PenPageOrientation)
      : undefined;
    const scrollDirection = VALID_SCROLL_DIRS.has(parsed.scrollDirection as PenScrollDirection)
      ? (parsed.scrollDirection as PenScrollDirection)
      : undefined;
    const paperColor =
      typeof parsed.paperColor === "string" && isHexColor(parsed.paperColor.trim())
        ? parsed.paperColor.trim().toLowerCase()
        : undefined;
    const invertPdfDark = parsed.invertPdfDark === true ? true : undefined;

    return {
      v: 2,
      w: defaultW,
      h: defaultH,
      bg: defaultBg,
      ...(cover ? { cover } : {}),
      ...(pageOrientation ? { pageOrientation } : {}),
      ...(scrollDirection ? { scrollDirection } : {}),
      ...(paperColor ? { paperColor } : {}),
      ...(invertPdfDark ? { invertPdfDark } : {}),
      pages,
      ...(ocrText ? { ocrText } : {}),
      ...(audio ? { audio } : {}),
      favorites,
    };
  } catch {
    return createEmptyPenNoteDocument("ruled");
  }
}

export function serializePenNoteContent(doc: PenNoteDocument): string {
  const defaultW = clampWidth(doc.w) ?? PEN_NOTE_DEFAULT_WIDTH;
  const defaultH = Math.max(
    PEN_NOTE_MIN_HEIGHT,
    clampHeight(doc.h, PEN_NOTE_DEFAULT_HEIGHT)
  );
  const defaultBg = normalizePaperBg(doc.bg, "ruled");
  const pages = (doc.pages.length > 0
    ? doc.pages
    : [{ id: "p1", w: defaultW, h: defaultH, bg: defaultBg, strokes: [] }]
  ).map((pg, idx) => {
    const cleanW = clampWidth(pg.w) ?? defaultW;
    const cleanH = Math.max(
      PEN_NOTE_MIN_HEIGHT,
      clampHeight(pg.h, defaultH)
    );
    const cleanBg = normalizePaperBg(pg.bg, defaultBg);
    const strokes = pg.strokes
      .map((st) => sanitizeStroke(st))
      .filter((st): st is SketchStroke => st !== null);
    const images = Array.isArray(pg.images)
      ? pg.images
          .map((im) => sanitizeImageItem(im))
          .filter((im): im is SketchImageItem => im !== null)
      : [];
    const texts = Array.isArray(pg.texts)
      ? pg.texts
          .map((tx) => sanitizeTextItem(tx))
          .filter((tx): tx is SketchTextItem => tx !== null)
      : [];
    const stickies = Array.isArray(pg.stickies)
      ? pg.stickies
          .map((sn) => sanitizeStickyNote(sn))
          .filter((sn): sn is SketchStickyNote => sn !== null)
      : [];
    const cleanPaperColor =
      typeof pg.paperColor === "string" && isHexColor(pg.paperColor.trim())
        ? pg.paperColor.trim().toLowerCase()
        : undefined;
    const bookmarkLabel =
      typeof pg.bookmarkLabel === "string" && pg.bookmarkLabel.trim()
        ? pg.bookmarkLabel.trim().slice(0, 60)
        : undefined;
    const out: SketchPage = {
      id: pg.id?.trim() || `p${idx + 1}`,
      w: cleanW,
      h: cleanH,
      bg: cleanBg,
      ...(cleanPaperColor ? { paperColor: cleanPaperColor } : {}),
      ...(pg.bookmarked ? { bookmarked: true } : {}),
      ...(bookmarkLabel ? { bookmarkLabel } : {}),
      ...(pg.pdfBg?.attId ? { pdfBg: pg.pdfBg } : {}),
      ...(images.length > 0 ? { images } : {}),
      ...(texts.length > 0 ? { texts } : {}),
      ...(stickies.length > 0 ? { stickies } : {}),
      strokes,
    };
    return out;
  });

  const cover = sanitizeNoteCover(doc.cover);
  const pageOrientation = VALID_ORIENTATIONS.has(doc.pageOrientation as PenPageOrientation)
    ? doc.pageOrientation
    : undefined;
  const scrollDirection = VALID_SCROLL_DIRS.has(doc.scrollDirection as PenScrollDirection)
    ? doc.scrollDirection
    : undefined;
  const docPaperColor =
    typeof doc.paperColor === "string" && isHexColor(doc.paperColor.trim())
      ? doc.paperColor.trim().toLowerCase()
      : undefined;
  const payload: PenNoteDocument = {
    v: 2,
    w: defaultW,
    h: defaultH,
    bg: defaultBg,
    ...(cover ? { cover } : {}),
    ...(pageOrientation ? { pageOrientation } : {}),
    ...(scrollDirection ? { scrollDirection } : {}),
    ...(docPaperColor ? { paperColor: docPaperColor } : {}),
    ...(doc.invertPdfDark ? { invertPdfDark: true } : {}),
    pages,
    ...(doc.ocrText && doc.ocrText.trim() ? { ocrText: doc.ocrText.trim() } : {}),
    ...(doc.audio && doc.audio.length > 0 ? { audio: doc.audio } : {}),
    favorites: sanitizeFavorites(doc.favorites),
  };
  return `\`\`\`pen-note\n${JSON.stringify(payload)}\n\`\`\``;
}

export function extractPenNoteOcrText(content: string): string {
  if (!isPenNoteContent(content)) return "";
  const doc = parsePenNoteContent(content);
  return doc.ocrText ?? "";
}

export function extractPenNotePlainText(content: string): string {
  if (!isPenNoteContent(content)) return "";
  const doc = parsePenNoteContent(content);
  const chunks: string[] = [];
  for (const pg of doc.pages) {
    if (pg.bookmarkLabel && pg.bookmarkLabel.trim()) {
      chunks.push(pg.bookmarkLabel.trim());
    }
    if (pg.texts && pg.texts.length > 0) {
      for (const tx of pg.texts) {
        const trimmed = tx.text.trim();
        if (trimmed) chunks.push(trimmed);
      }
    }
    if (pg.stickies && pg.stickies.length > 0) {
      for (const sn of pg.stickies) {
        const trimmed = sn.text.trim();
        if (trimmed) chunks.push(trimmed);
      }
    }
  }
  if (doc.audio && doc.audio.length > 0) {
    for (const memo of doc.audio) {
      if (memo.transcript && memo.transcript.trim()) {
        chunks.push(memo.transcript.trim());
      }
    }
  }
  if (doc.ocrText && doc.ocrText.trim()) {
    chunks.push(doc.ocrText.trim());
  }
  return chunks.join("\n\n");
}

export function findFirstMatchingPenPage(content: string, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q || !isPenNoteContent(content)) return 0;
  const doc = parsePenNoteContent(content);
  for (let i = 0; i < doc.pages.length; i += 1) {
    const pg = doc.pages[i];
    if (pg.bookmarkLabel?.toLowerCase().includes(q)) return i;
    if (pg.pdfBg?.label?.toLowerCase().includes(q)) return i;
    if (pg.texts?.some((tx) => tx.text.toLowerCase().includes(q))) return i;
    if (pg.stickies?.some((sn) => sn.text.toLowerCase().includes(q))) return i;
  }
  return 0;
}

export function extractPenNoteMeta(content: string): {
  pageCount: number;
  audioCount: number;
  hasPdfBg: boolean;
  hasOcr: boolean;
} {
  if (!isPenNoteContent(content)) {
    return { pageCount: 0, audioCount: 0, hasPdfBg: false, hasOcr: false };
  }
  const doc = parsePenNoteContent(content);
  return {
    pageCount: doc.pages.length,
    audioCount: doc.audio?.length ?? 0,
    hasPdfBg: doc.pages.some((p) => Boolean(p.pdfBg?.attId)),
    hasOcr: Boolean(doc.ocrText && doc.ocrText.trim().length > 0),
  };
}

export interface PenNoteSvgPreview {
  width: number;
  height: number;
  bg: SketchPaperBg;
  paperColor?: string;
  cover?: string;
  pdfBgAttId?: string;
  pageCount: number;
  audioCount: number;
  textPreview?: string;
  paths: Array<{
    d: string;
    color: SketchColorValue;
    width: number;
    isHighlighter: boolean;
  }>;
  images: Array<{
    attId: string;
    x: number;
    y: number;
    w: number;
    h: number;
    r?: number;
    layer?: "back" | "front";
  }>;
  texts: Array<{
    x: number;
    y: number;
    w: number;
    text: string;
    fontSize: number;
    color: SketchColorValue;
    bold?: boolean;
    italic?: boolean;
    align?: "left" | "center" | "right";
  }>;
  stickies: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    color: SketchStickyColor;
    collapsed?: boolean;
  }>;
}

export function extractPenNoteSvgPreview(
  content: string,
  maxStrokes = 120
): PenNoteSvgPreview | null {
  if (!isPenNoteContent(content)) return null;
  const doc = parsePenNoteContent(content);
  const firstPage = doc.pages[0];
  const width = firstPage?.w ?? doc.w ?? PEN_NOTE_DEFAULT_WIDTH;
  const pageH = firstPage?.h ?? doc.h;
  const previewHeight = Math.max(400, pageH);
  const strokes = firstPage?.strokes ?? [];
  const paths: PenNoteSvgPreview["paths"] = [];

  for (const stroke of strokes.slice(0, maxStrokes)) {
    const pts = stroke.p;
    if (pts.length === 0) continue;
    let d = "";
    if (pts.length === 1) {
      const [x, y] = pts[0];
      d = `M ${round1(x)} ${round1(y)} L ${round1(x + 0.2)} ${round1(y + 0.2)}`;
    } else {
      const step = pts.length > 48 ? Math.ceil(pts.length / 48) : 1;
      const parts: string[] = [`M ${round1(pts[0][0])} ${round1(pts[0][1])}`];
      for (let i = step; i < pts.length; i += step) {
        parts.push(`L ${round1(pts[i][0])} ${round1(pts[i][1])}`);
      }
      const last = pts[pts.length - 1];
      parts.push(`L ${round1(last[0])} ${round1(last[1])}`);
      d = parts.join(" ");
    }
    paths.push({
      d,
      color: stroke.c,
      width: stroke.s,
      isHighlighter: stroke.t === "hl",
    });
  }

  const images: PenNoteSvgPreview["images"] = (firstPage?.images ?? [])
    .slice(0, 6)
    .map((im) => ({
      attId: im.attId,
      x: im.x,
      y: im.y,
      w: im.w,
      h: im.h,
      ...(im.r ? { r: im.r } : {}),
      ...(im.layer ? { layer: im.layer } : {}),
    }));

  const texts: PenNoteSvgPreview["texts"] = (firstPage?.texts ?? [])
    .filter((tx) => tx.text.trim().length > 0)
    .slice(0, 16)
    .map((tx) => ({
      x: tx.x,
      y: tx.y,
      w: tx.w,
      text: tx.text,
      fontSize: tx.fontSize ?? 22,
      color: tx.color ?? "ink",
      ...(tx.bold ? { bold: true } : {}),
      ...(tx.italic ? { italic: true } : {}),
      ...(tx.align ? { align: tx.align } : {}),
    }));

  const typedParts: string[] = [];
  for (const pg of doc.pages) {
    if (!pg.texts) continue;
    for (const tx of pg.texts) {
      const compact = tx.text.replace(/\s+/g, " ").trim();
      if (compact) typedParts.push(compact);
    }
  }
  const combinedTyped = typedParts.join(" ").trim();
  const textPreview = combinedTyped
    ? combinedTyped.slice(0, 140)
    : undefined;

  const stickies: PenNoteSvgPreview["stickies"] = (firstPage?.stickies ?? [])
    .slice(0, 8)
    .map((sn) => ({
      x: sn.x,
      y: sn.y,
      w: sn.w,
      h: sn.h,
      color: sn.color,
      ...(sn.collapsed ? { collapsed: true } : {}),
    }));

  const paperColor = firstPage?.paperColor ?? doc.paperColor;

  return {
    width,
    height: previewHeight,
    bg: firstPage?.bg ?? doc.bg,
    ...(paperColor ? { paperColor } : {}),
    ...(doc.cover ? { cover: doc.cover } : {}),
    pdfBgAttId: firstPage?.pdfBg?.attId,
    pageCount: doc.pages.length,
    audioCount: doc.audio?.length ?? 0,
    ...(textPreview ? { textPreview } : {}),
    paths,
    images,
    texts,
    stickies,
  };
}

export function drawPaperTemplate(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bg: SketchPaperBg,
  lineColor: string,
  accentLineColor?: string
): void {
  if (bg === "plain") return;

  ctx.save();
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 1;

  if (bg === "ruled" || bg === "ruled-narrow") {
    const stepY = bg === "ruled-narrow" ? 24 : 36;
    const startY = bg === "ruled-narrow" ? 36 : 44;
    ctx.globalAlpha = 0.28;
    for (let y = startY; y < height; y += stepY) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }
    ctx.strokeStyle = accentLineColor ?? lineColor;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.moveTo(74.5, 0);
    ctx.lineTo(74.5, height);
    ctx.stroke();
  } else if (bg === "grid" || bg === "grid-small") {
    const step = bg === "grid-small" ? 20 : 32;
    ctx.globalAlpha = 0.24;
    for (let x = step; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();
    }
    for (let y = step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }
  } else if (bg === "cornell") {
    const headerY = 112;
    const footerY = Math.max(headerY + 240, height - 168);
    const cueX = Math.min(230, Math.round(width * 0.24));

    // Ruled lines inside main note area
    ctx.globalAlpha = 0.24;
    for (let y = headerY + 36; y < footerY; y += 36) {
      ctx.beginPath();
      ctx.moveTo(cueX, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }

    // Structural dividers (top header, cue column, summary footer)
    ctx.strokeStyle = accentLineColor ?? lineColor;
    ctx.globalAlpha = 0.36;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, headerY + 0.5);
    ctx.lineTo(width, headerY + 0.5);
    ctx.moveTo(cueX + 0.5, headerY);
    ctx.lineTo(cueX + 0.5, footerY);
    ctx.moveTo(0, footerY + 0.5);
    ctx.lineTo(width, footerY + 0.5);
    ctx.stroke();
  } else if (bg === "music") {
    ctx.globalAlpha = 0.34;
    const staffMarginX = 36;
    const lineGap = 11;
    const staffGap = 64;
    const staffHeight = lineGap * 4;
    let y = 64;
    while (y + staffHeight < height - 48) {
      for (let i = 0; i < 5; i += 1) {
        const ly = y + i * lineGap + 0.5;
        ctx.beginPath();
        ctx.moveTo(staffMarginX, ly);
        ctx.lineTo(width - staffMarginX, ly);
        ctx.stroke();
      }
      y += staffHeight + staffGap;
    }
  }

  ctx.restore();
}

export function hitTestStroke(
  px: number,
  py: number,
  stroke: SketchStroke,
  eraserRadius = 12
): boolean {
  const threshold = eraserRadius + (stroke.t === "hl" ? stroke.s * 0.45 : stroke.s * 0.5);
  const thresholdSq = threshold * threshold;
  const pts = stroke.p;
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    const dx = px - pts[0][0];
    const dy = py - pts[0][1];
    return dx * dx + dy * dy <= thresholdSq;
  }
  const bounds = getStrokeBounds(stroke);
  if (
    px < bounds.minX - threshold ||
    px > bounds.maxX + threshold ||
    py < bounds.minY - threshold ||
    py > bounds.maxY + threshold
  ) {
    return false;
  }
  for (let i = 1; i < pts.length; i += 1) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0.0001) {
      t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    }
    const cx = ax + dx * t;
    const cy = ay + dy * t;
    const distSq = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    if (distSq <= thresholdSq) {
      return true;
    }
  }
  return false;
}

const GRAPHITE_TILE_CACHE = new Map<string, HTMLCanvasElement>();

function parseCssColorToRgb(colorStr: string): [number, number, number] {
  const s = colorStr.trim();
  if (s.startsWith("#") && (s.length === 7 || s.length === 4)) {
    const hex =
      s.length === 4
        ? `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`
        : s;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [r, g, b];
    }
  }
  const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (m) {
    return [
      Math.max(0, Math.min(255, Math.round(Number(m[1])))),
      Math.max(0, Math.min(255, Math.round(Number(m[2])))),
      Math.max(0, Math.min(255, Math.round(Number(m[3])))),
    ];
  }
  return [28, 27, 26];
}

function getGraphitePattern(
  ctx: CanvasRenderingContext2D,
  resolvedColor: string
): CanvasPattern | null {
  if (typeof document === "undefined") return null;
  let tile = GRAPHITE_TILE_CACHE.get(resolvedColor);
  if (!tile) {
    tile = document.createElement("canvas");
    tile.width = 96;
    tile.height = 96;
    const tctx = tile.getContext("2d");
    if (!tctx) return null;
    const [r, g, b] = parseCssColorToRgb(resolvedColor);
    const img = tctx.createImageData(96, 96);
    const data = img.data;
    // Deterministic 32-bit LCG for repeatable paper-tooth graphite texture
    let seed = 0x51a9c3;
    for (let y = 0; y < 96; y += 1) {
      for (let x = 0; x < 96; x += 1) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const n1 = (seed >>> 16) / 65535;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const n2 = (seed >>> 16) / 65535;
        // Fine diagonal paper grain + tooth speckles
        const ridge = 0.5 + 0.5 * Math.sin((x * 0.55 + y * 0.35) * 1.15);
        const tooth = n1 * 0.58 + n2 * 0.27 + ridge * 0.15;
        // Sparse pinholes give realistic chalk/graphite paper bite
        const alphaFrac = tooth < 0.22 ? 0.14 : tooth > 0.72 ? 0.9 : 0.25 + tooth * 0.72;
        const idx = (y * 96 + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = Math.round(Math.max(0.14, Math.min(0.92, alphaFrac)) * 255);
      }
    }
    tctx.putImageData(img, 0, 0);
    if (GRAPHITE_TILE_CACHE.size >= 32) {
      const oldest = GRAPHITE_TILE_CACHE.keys().next().value;
      if (oldest) GRAPHITE_TILE_CACHE.delete(oldest);
    }
    GRAPHITE_TILE_CACHE.set(resolvedColor, tile);
  }
  return ctx.createPattern(tile, "repeat");
}

function strokeQuadraticPath(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number, number]>
): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const midX = (prev[0] + cur[0]) / 2;
    const midY = (prev[1] + cur[1]) / 2;
    ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
  }
  const tail = pts[pts.length - 1];
  ctx.lineTo(tail[0], tail[1]);
  ctx.stroke();
}

function sampleSmoothCurve(
  pts: Array<[number, number, number]>,
  maxStep = 2.5,
  maxStepsPerSeg = 40
): Array<[number, number, number]> {
  if (pts.length <= 2) return pts;
  const out: Array<[number, number, number]> = [pts[0]];
  let prevMidX = pts[0][0];
  let prevMidY = pts[0][1];
  let prevP = pts[0][2];

  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const isLast = i === pts.length - 1;
    const endX = isLast ? cur[0] : (prev[0] + cur[0]) / 2;
    const endY = isLast ? cur[1] : (prev[1] + cur[1]) / 2;
    const endP = cur[2];
    const chord =
      Math.hypot(prev[0] - prevMidX, prev[1] - prevMidY) +
      Math.hypot(endX - prev[0], endY - prev[1]);
    const steps = Math.max(1, Math.min(maxStepsPerSeg, Math.ceil(chord / maxStep)));
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      const mt = 1 - t;
      const x = mt * mt * prevMidX + 2 * mt * t * prev[0] + t * t * endX;
      const y = mt * mt * prevMidY + 2 * mt * t * prev[1] + t * t * endY;
      const p = prevP + (endP - prevP) * t;
      out.push([x, y, p]);
    }
    prevMidX = endX;
    prevMidY = endY;
    prevP = endP;
  }
  return out;
}

function traceSmoothContour(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  reverse: boolean
): void {
  const n = pts.length;
  if (n < 2) return;
  if (!reverse) {
    for (let i = 1; i < n - 1; i += 1) {
      const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
      const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    ctx.lineTo(pts[n - 1][0], pts[n - 1][1]);
  } else {
    for (let i = n - 2; i >= 1; i -= 1) {
      const mx = (pts[i][0] + pts[i - 1][0]) * 0.5;
      const my = (pts[i][1] + pts[i - 1][1]) * 0.5;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    ctx.lineTo(pts[0][0], pts[0][1]);
  }
}

function fillSmoothRibbonOutline(
  ctx: CanvasRenderingContext2D,
  leftPts: Array<[number, number]>,
  rightPts: Array<[number, number]>,
  startPt: [number, number],
  endPt: [number, number],
  startR: number,
  endR: number
): void {
  const n = leftPts.length;
  if (n < 2 || rightPts.length !== n) return;

  ctx.beginPath();
  ctx.moveTo(leftPts[0][0], leftPts[0][1]);
  traceSmoothContour(ctx, leftPts, false);
  ctx.lineTo(rightPts[n - 1][0], rightPts[n - 1][1]);
  traceSmoothContour(ctx, rightPts, true);
  ctx.closePath();
  ctx.fill();

  // Solid rounded caps at start and end eliminate any flat edge or arc-inversion notch at 500% zoom
  ctx.beginPath();
  ctx.arc(startPt[0], startPt[1], Math.max(0.25, startR), 0, Math.PI * 2);
  ctx.moveTo(endPt[0] + Math.max(0.25, endR), endPt[1]);
  ctx.arc(endPt[0], endPt[1], Math.max(0.25, endR), 0, Math.PI * 2);
  ctx.fill();
}

export function renderStrokeToCanvas(
  ctx: CanvasRenderingContext2D,
  stroke: SketchStroke,
  resolvedColor: string,
  options?: { opacityScale?: number; viewScale?: number }
): void {
  const pts = stroke.p;
  if (pts.length === 0) return;

  const opacityScale =
    typeof options?.opacityScale === "number"
      ? Math.max(0.05, Math.min(1, options.opacityScale))
      : 1;
  const viewScale = Math.max(0.5, options?.viewScale ?? 1);
  const adaptiveStep = Math.max(0.4, Math.min(2.2, 2.6 / viewScale));

  ctx.save();
  ctx.strokeStyle = resolvedColor;
  ctx.fillStyle = resolvedColor;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = (stroke.t === "hl" ? 0.32 : 1) * opacityScale;

  if (pts.length === 1) {
    const [x, y, pr] = pts[0];
    const radius = Math.max(
      0.8,
      (stroke.s * (stroke.t === "hl" ? 1 : 0.65 + pr * 0.65)) / 2
    );
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (stroke.t === "hl") {
    ctx.lineWidth = stroke.s;
    strokeQuadraticPath(ctx, pts);
    ctx.restore();
    return;
  }

  const brush = stroke.b ?? "ballpoint";
  if (stroke.ls === "d") {
    ctx.setLineDash([Math.max(6, stroke.s * 3.2), Math.max(5, stroke.s * 2.2)]);
  } else if (stroke.ls === "t") {
    ctx.setLineDash([Math.max(1, stroke.s * 0.25), Math.max(5, stroke.s * 2.1)]);
  }

  if (brush === "pencil") {
    let sumP = 0;
    for (const pt of pts) sumP += pt[2] > 0 ? pt[2] : 0.5;
    const avgP = sumP / pts.length;
    const baseW = Math.max(1.2, stroke.s * (0.82 + avgP * 0.42));
    const grain = getGraphitePattern(ctx, resolvedColor);
    if (grain) {
      ctx.strokeStyle = grain;
    }
    ctx.globalAlpha = 0.88 * opacityScale;
    ctx.lineWidth = baseW;
    strokeQuadraticPath(ctx, pts);

    ctx.globalAlpha = 0.28 * opacityScale;
    ctx.lineWidth = Math.max(0.8, baseW * 0.56);
    strokeQuadraticPath(ctx, pts);
    ctx.restore();
    return;
  }

  if (brush === "fountain") {
    if (stroke.ls) {
      let prevMidX = pts[0][0];
      let prevMidY = pts[0][1];
      for (let i = 1; i < pts.length; i += 1) {
        const prev = pts[i - 1];
        const cur = pts[i];
        const midX = (prev[0] + cur[0]) / 2;
        const midY = (prev[1] + cur[1]) / 2;
        const angle = Math.atan2(cur[1] - prev[1], cur[0] - prev[0]);
        const nibFactor = 0.25 + 0.95 * Math.abs(Math.sin(angle - Math.PI / 4));
        const pressure = cur[2] > 0 ? cur[2] : 0.5;
        ctx.lineWidth = Math.max(0.6, stroke.s * (0.7 + pressure * 0.7) * nibFactor);
        ctx.beginPath();
        ctx.moveTo(prevMidX, prevMidY);
        ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
        ctx.stroke();
        prevMidX = midX;
        prevMidY = midY;
      }
      ctx.restore();
      return;
    }

    // 45-degree oblique chisel nib swept as a single unified smooth calligraphy ribbon
    const dense = sampleSmoothCurve(pts, adaptiveStep, 40);
    const n = dense.length;
    ctx.globalAlpha = 1 * opacityScale;
    if (n === 1) {
      const pr = dense[0][2] > 0 ? dense[0][2] : 0.5;
      const hw = Math.max(1.0, stroke.s * (0.85 + pr * 0.65) * 0.5);
      const ht = Math.max(0.45, stroke.s * 0.18 * 0.5);
      ctx.beginPath();
      ctx.ellipse(dense[0][0], dense[0][1], hw, ht, -Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const cosN = Math.SQRT1_2;
    const sinN = -Math.SQRT1_2;
    const perpX = -sinN;
    const perpY = cosN;
    const leftPts: Array<[number, number]> = new Array(n);
    const rightPts: Array<[number, number]> = new Array(n);

    for (let i = 0; i < n; i += 1) {
      const pt = dense[i];
      const pr = pt[2] > 0 ? pt[2] : 0.5;
      const hw = Math.max(1.0, stroke.s * (0.85 + pr * 0.65) * 0.5);
      const ht = Math.max(0.45, stroke.s * 0.18 * 0.5);
      const hx = cosN * hw;
      const hy = sinN * hw;
      const tx = perpX * ht;
      const ty = perpY * ht;

      // Orient nib left/right relative to local tangent so the ribbon never self-twists
      const prev = dense[i > 0 ? i - 1 : 0];
      const next = dense[i < n - 1 ? i + 1 : n - 1];
      const cross = (next[0] - prev[0]) * hy - (next[1] - prev[1]) * hx;
      if (cross >= 0) {
        leftPts[i] = [pt[0] - hx - tx, pt[1] - hy - ty];
        rightPts[i] = [pt[0] + hx + tx, pt[1] + hy + ty];
      } else {
        leftPts[i] = [pt[0] + hx - tx, pt[1] + hy - ty];
        rightPts[i] = [pt[0] - hx + tx, pt[1] - hy + ty];
      }
    }

    ctx.beginPath();
    ctx.moveTo(leftPts[0][0], leftPts[0][1]);
    traceSmoothContour(ctx, leftPts, false);
    ctx.lineTo(rightPts[n - 1][0], rightPts[n - 1][1]);
    traceSmoothContour(ctx, rightPts, true);
    ctx.closePath();
    ctx.fill();

    // Small nib caps at start/end preserve the oblique chisel terminals
    const p0 = dense[0];
    const pr0 = p0[2] > 0 ? p0[2] : 0.5;
    const hw0 = Math.max(1.0, stroke.s * (0.85 + pr0 * 0.65) * 0.5);
    const ht0 = Math.max(0.45, stroke.s * 0.18 * 0.5);
    ctx.beginPath();
    ctx.ellipse(p0[0], p0[1], hw0, ht0, -Math.PI / 4, 0, Math.PI * 2);
    const pEnd = dense[n - 1];
    const prEnd = pEnd[2] > 0 ? pEnd[2] : 0.5;
    const hwEnd = Math.max(1.0, stroke.s * (0.85 + prEnd * 0.65) * 0.5);
    const htEnd = Math.max(0.45, stroke.s * 0.18 * 0.5);
    ctx.moveTo(pEnd[0] + hwEnd * cosN, pEnd[1] + hwEnd * sinN);
    ctx.ellipse(pEnd[0], pEnd[1], hwEnd, htEnd, -Math.PI / 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (brush === "brush") {
    const dense = sampleSmoothCurve(pts, adaptiveStep, 40);
    const n = dense.length;
    if (stroke.ls || n < 3) {
      let prevMidX = pts[0][0];
      let prevMidY = pts[0][1];
      for (let i = 1; i < pts.length; i += 1) {
        const prev = pts[i - 1];
        const cur = pts[i];
        const midX = (prev[0] + cur[0]) / 2;
        const midY = (prev[1] + cur[1]) / 2;
        const d = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
        const velFactor = Math.max(0.52, Math.min(1.2, 1.12 - d / 44));
        const pressure = cur[2] > 0 ? cur[2] : 0.5;
        const tFrac = i / Math.max(1, pts.length - 1);
        const taper =
          tFrac < 0.12 ? 0.35 + (tFrac / 0.12) * 0.65 : tFrac > 0.82 ? 0.25 + ((1 - tFrac) / 0.18) * 0.75 : 1;
        ctx.lineWidth = Math.max(1, stroke.s * (0.35 + pressure * 1.6) * velFactor * taper);
        ctx.beginPath();
        ctx.moveTo(prevMidX, prevMidY);
        ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
        ctx.stroke();
        prevMidX = midX;
        prevMidY = midY;
      }
      ctx.restore();
      return;
    }

    // Unified painterly brush ribbon with entry/exit taper & velocity modulation
    const leftPts: Array<[number, number]> = [];
    const rightPts: Array<[number, number]> = [];
    let smoothSpeed = 4;

    for (let i = 0; i < n; i += 1) {
      const prev = dense[Math.max(0, i - 1)];
      const cur = dense[i];
      const next = dense[Math.min(n - 1, i + 1)];
      const tx = next[0] - prev[0];
      const ty = next[1] - prev[1];
      const tLen = Math.hypot(tx, ty) || 1;
      const nx = -ty / tLen;
      const ny = tx / tLen;

      if (i > 0) {
        const segD = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
        smoothSpeed = smoothSpeed * 0.72 + segD * 0.28;
      }
      const speedMod = Math.max(0.54, Math.min(1.18, 1.12 - smoothSpeed / 26));
      const pressure = cur[2] > 0 ? cur[2] : 0.5;
      const frac = i / (n - 1);
      const entryTaper = frac < 0.12 ? 0.32 + (frac / 0.12) * 0.68 : 1;
      const exitTaper = frac > 0.82 ? 0.22 + ((1 - frac) / 0.18) * 0.78 : 1;
      const radius = Math.max(
        0.7,
        stroke.s * (0.28 + pressure * 1.67) * speedMod * entryTaper * exitTaper * 0.5
      );
      leftPts.push([cur[0] + nx * radius, cur[1] + ny * radius]);
      rightPts.push([cur[0] - nx * radius, cur[1] - ny * radius]);
    }

    ctx.beginPath();
    ctx.moveTo(leftPts[0][0], leftPts[0][1]);
    traceSmoothContour(ctx, leftPts, false);
    const endPt = dense[n - 1];
    ctx.lineTo(endPt[0], endPt[1]);
    ctx.lineTo(rightPts[n - 1][0], rightPts[n - 1][1]);
    traceSmoothContour(ctx, rightPts, true);
    const startPt = dense[0];
    ctx.quadraticCurveTo(
      startPt[0] - (dense[1][0] - startPt[0]) * 0.15,
      startPt[1] - (dense[1][1] - startPt[1]) * 0.15,
      leftPts[0][0],
      leftPts[0][1]
    );
    ctx.closePath();

    ctx.globalAlpha = 1 * opacityScale;
    ctx.fill();
    ctx.restore();
    return;
  }

  // Ballpoint: smooth variable-width filled vector ribbon (crisp at 100% and 500% zoom)
  ctx.globalAlpha = 1 * opacityScale;
  if (stroke.ls) {
    let sumP = 0;
    for (let i = 0; i < pts.length; i += 1) {
      sumP += pts[i][2] > 0 ? pts[i][2] : 0.5;
    }
    const avgP = sumP / pts.length;
    ctx.lineWidth = Math.max(0.8, stroke.s * (0.78 + avgP * 0.44));
    strokeQuadraticPath(ctx, pts);
    ctx.restore();
    return;
  }

  const dense = sampleSmoothCurve(pts, adaptiveStep, 40);
  const n = dense.length;
  if (n < 2) {
    const [x, y, pr] = pts[0];
    const r = Math.max(0.45, stroke.s * (0.65 + (pr > 0 ? pr : 0.5) * 0.65) * 0.5);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  let minP = 1;
  let maxP = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const pr = pts[i][2] > 0 ? pts[i][2] : 0.5;
    if (pr < minP) minP = pr;
    if (pr > maxP) maxP = pr;
  }
  const hasPressure = maxP - minP >= 0.05;

  // Compute cumulative arc length for natural tapered stroke ends
  const cumLen = new Float64Array(n);
  let totalLen = 0;
  for (let i = 1; i < n; i += 1) {
    totalLen += Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]);
    cumLen[i] = totalLen;
  }

  if (totalLen < 0.8) {
    const pMid = (minP + maxP) * 0.5;
    const r = Math.max(0.45, stroke.s * (0.62 + pMid * 0.68) * 0.5);
    ctx.beginPath();
    ctx.arc(dense[0][0], dense[0][1], r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const rawRadii = new Float64Array(n);
  const taperStartLen = totalLen > 12 ? Math.min(14, totalLen * 0.14) : 0;
  const taperEndLen = totalLen > 12 ? Math.min(22, totalLen * 0.22) : 0;
  let smoothP = dense[0][2] > 0 ? dense[0][2] : 0.5;
  let smoothSegLen = 1.5;

  for (let i = 0; i < n; i += 1) {
    const pr = dense[i][2] > 0 ? dense[i][2] : 0.5;
    smoothP = smoothP * 0.55 + pr * 0.45;
    if (i > 0) {
      const d = cumLen[i] - cumLen[i - 1];
      smoothSegLen = smoothSegLen * 0.8 + d * 0.2;
    }
    const baseFactor = hasPressure ? 0.46 + smoothP * 0.82 : 0.94;
    const velMod = Math.max(0.78, Math.min(1.06, 1.05 - smoothSegLen * 0.018));
    let taper = 1;
    if (taperStartLen > 0 && cumLen[i] < taperStartLen) {
      const t = cumLen[i] / taperStartLen;
      taper *= 0.62 + 0.38 * (t * (2 - t));
    }
    const distFromEnd = totalLen - cumLen[i];
    if (taperEndLen > 0 && distFromEnd < taperEndLen) {
      const t = distFromEnd / taperEndLen;
      taper *= 0.38 + 0.62 * (t * (2 - t));
    }
    rawRadii[i] = Math.max(0.32, stroke.s * baseFactor * velMod * taper * 0.5);
  }

  // Smooth radii across neighbors so width transitions are liquid-smooth
  const radii = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const prevR = rawRadii[i > 0 ? i - 1 : 0];
    const curR = rawRadii[i];
    const nextR = rawRadii[i < n - 1 ? i + 1 : n - 1];
    radii[i] = prevR * 0.25 + curR * 0.5 + nextR * 0.25;
  }

  const leftPts: Array<[number, number]> = new Array(n);
  const rightPts: Array<[number, number]> = new Array(n);
  let lastNx = 0;
  let lastNy = -1;

  for (let i = 0; i < n; i += 1) {
    const prev = dense[i > 0 ? i - 1 : 0];
    const next = dense[i < n - 1 ? i + 1 : n - 1];
    const tx = next[0] - prev[0];
    const ty = next[1] - prev[1];
    const tLen = Math.hypot(tx, ty);
    let nx = lastNx;
    let ny = lastNy;
    if (tLen > 0.001) {
      nx = -ty / tLen;
      ny = tx / tLen;
      lastNx = nx;
      lastNy = ny;
    }
    const r = radii[i];
    leftPts[i] = [dense[i][0] + nx * r, dense[i][1] + ny * r];
    rightPts[i] = [dense[i][0] - nx * r, dense[i][1] - ny * r];
  }

  fillSmoothRibbonOutline(
    ctx,
    leftPts,
    rightPts,
    [dense[0][0], dense[0][1]],
    [dense[n - 1][0], dense[n - 1][1]],
    radii[0],
    radii[n - 1]
  );
  ctx.restore();
}

/**
 * Draws only newly added points [fromIndex..end] for uniform ballpoint pen strokes
 * in O(1) time during active stylus movement without clearing the live layer.
 */
export function renderStrokeSegment(
  ctx: CanvasRenderingContext2D,
  stroke: SketchStroke,
  fromIndex: number,
  resolvedColor: string
): void {
  const pts = stroke.p;
  if (
    pts.length === 0 ||
    stroke.t === "hl" ||
    stroke.ls ||
    (stroke.b && stroke.b !== "ballpoint")
  ) {
    return;
  }
  const start = Math.max(1, fromIndex);
  if (start >= pts.length) return;

  ctx.save();
  ctx.strokeStyle = resolvedColor;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = 1;

  for (let i = start; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const pressure = cur[2] > 0 ? cur[2] : 0.5;
    let p0x = prev[0];
    let p0y = prev[1];
    if (i >= 2) {
      const pp = pts[i - 2];
      p0x = (pp[0] + prev[0]) / 2;
      p0y = (pp[1] + prev[1]) / 2;
    }
    const midX = (prev[0] + cur[0]) / 2;
    const midY = (prev[1] + cur[1]) / 2;

    ctx.lineWidth = Math.max(1, stroke.s * (0.9 + pressure * 0.22));
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
    if (i === pts.length - 1) {
      ctx.lineTo(cur[0], cur[1]);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export interface StrokeBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function getStrokeBounds(stroke: SketchStroke): StrokeBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const pad = Math.max(2, stroke.s * 0.55);
  for (const [x, y] of stroke.p) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

export function getSelectionBounds(
  strokes: SketchStroke[],
  indices: number[]
): StrokeBounds | null {
  if (indices.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;
  for (const idx of indices) {
    const st = strokes[idx];
    if (!st || st.p.length === 0) continue;
    found = true;
    const b = getStrokeBounds(st);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return found ? { minX, minY, maxX, maxY } : null;
}

export function pointInPolygon(
  px: number,
  py: number,
  poly: Array<[number, number]>
): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function strokeIntersectsLasso(
  stroke: SketchStroke,
  poly: Array<[number, number]>
): boolean {
  if (poly.length < 3 || stroke.p.length === 0) return false;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [px, py] of poly) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  const sb = getStrokeBounds(stroke);
  if (sb.maxX < minX || sb.minX > maxX || sb.maxY < minY || sb.minY > maxY) {
    return false;
  }

  let insideCount = 0;
  const step = stroke.p.length > 24 ? Math.ceil(stroke.p.length / 24) : 1;
  let sampled = 0;
  for (let i = 0; i < stroke.p.length; i += step) {
    sampled += 1;
    if (pointInPolygon(stroke.p[i][0], stroke.p[i][1], poly)) {
      insideCount += 1;
    }
  }
  return insideCount > 0 && insideCount >= Math.max(1, Math.floor(sampled * 0.25));
}

export function translateStroke(
  stroke: SketchStroke,
  dx: number,
  dy: number
): SketchStroke {
  return {
    ...stroke,
    p: stroke.p.map(([x, y, pr]) => [round2(x + dx), round2(y + dy), pr]),
  };
}

export function scaleStroke(
  stroke: SketchStroke,
  originX: number,
  originY: number,
  sx: number,
  sy: number
): SketchStroke {
  return {
    ...stroke,
    p: stroke.p.map(([x, y, pr]) => [
      round2(originX + (x - originX) * sx),
      round2(originY + (y - originY) * sy),
      pr,
    ]),
  };
}

/**
 * Splits or trims a stroke around the circular area eraser at (cx, cy).
 * Returns null if the stroke was not intersected (zero allocation/mutation),
 * [] if completely erased, or 1+ fragment strokes with clean circle-boundary caps.
 */
export function eraseStrokeArea(
  stroke: SketchStroke,
  cx: number,
  cy: number,
  radius: number
): SketchStroke[] | null {
  const rawPts = stroke.p;
  if (rawPts.length === 0) return null;

  const effR = Math.max(4, radius + stroke.s * 0.35);
  const effRSq = effR * effR;

  if (rawPts.length === 1) {
    const dx = rawPts[0][0] - cx;
    const dy = rawPts[0][1] - cy;
    return dx * dx + dy * dy <= effRSq ? [] : null;
  }

  const sb = getStrokeBounds(stroke);
  if (
    cx < sb.minX - effR ||
    cx > sb.maxX + effR ||
    cy < sb.minY - effR ||
    cy > sb.maxY + effR
  ) {
    return null;
  }

  if (!hitTestStroke(cx, cy, stroke, radius)) {
    return null;
  }

  // Densify only segments near the eraser circle for crisp cuts without per-point overhead elsewhere
  const dense: Array<[number, number, number]> = [rawPts[0]];
  for (let i = 1; i < rawPts.length; i += 1) {
    const [ax, ay, ap] = rawPts[i - 1];
    const [bx, by, bp] = rawPts[i];
    const segMinX = ax < bx ? ax : bx;
    const segMaxX = ax > bx ? ax : bx;
    const segMinY = ay < by ? ay : by;
    const segMaxY = ay > by ? ay : by;
    if (
      segMaxX >= cx - effR &&
      segMinX <= cx + effR &&
      segMaxY >= cy - effR &&
      segMinY <= cy + effR
    ) {
      const segLen = Math.hypot(bx - ax, by - ay);
      if (segLen > 5) {
        const steps = Math.min(96, Math.ceil(segLen / 4));
        for (let k = 1; k < steps; k += 1) {
          const t = k / steps;
          dense.push([ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t]);
        }
      }
    }
    dense.push([bx, by, bp]);
  }

  const isOutside = (x: number, y: number) =>
    (x - cx) * (x - cx) + (y - cy) * (y - cy) > effRSq;

  const fragments: Array<Array<[number, number, number]>> = [];
  let current: Array<[number, number, number]> = [];
  let anyRemoved = false;

  const pushPt = (x: number, y: number, pr: number) => {
    const rx = round2(x);
    const ry = round2(y);
    const rp = Math.min(1, Math.max(0.05, round2(pr)));
    const prev = current[current.length - 1];
    if (!prev || Math.hypot(rx - prev[0], ry - prev[1]) >= 0.15) {
      current.push([rx, ry, rp]);
    }
  };

  for (let i = 1; i < dense.length; i += 1) {
    const [ax, ay, ap] = dense[i - 1];
    const [bx, by, bp] = dense[i];
    const dx = bx - ax;
    const dy = by - ay;
    const fx = ax - cx;
    const fy = ay - cy;
    const aCoeff = dx * dx + dy * dy;
    const ts: number[] = [0];

    if (aCoeff > 1e-6) {
      const bCoeff = 2 * (fx * dx + fy * dy);
      const cCoeff = fx * fx + fy * fy - effRSq;
      const disc = bCoeff * bCoeff - 4 * aCoeff * cCoeff;
      if (disc > 0) {
        const root = Math.sqrt(disc);
        const t1 = (-bCoeff - root) / (2 * aCoeff);
        const t2 = (-bCoeff + root) / (2 * aCoeff);
        if (t1 > 0.001 && t1 < 0.999) ts.push(t1);
        if (t2 > 0.001 && t2 < 0.999 && Math.abs(t2 - t1) > 0.001) ts.push(t2);
      }
    }
    ts.push(1);
    ts.sort((m, n) => m - n);

    for (let s = 0; s < ts.length - 1; s += 1) {
      const t0 = ts[s];
      const t1 = ts[s + 1];
      const tm = (t0 + t1) * 0.5;
      const mx = ax + dx * tm;
      const my = ay + dy * tm;
      if (isOutside(mx, my)) {
        pushPt(ax + dx * t0, ay + dy * t0, ap + (bp - ap) * t0);
        pushPt(ax + dx * t1, ay + dy * t1, ap + (bp - ap) * t1);
      } else {
        anyRemoved = true;
        if (current.length > 0) {
          fragments.push(current);
          current = [];
        }
      }
    }
  }
  if (current.length > 0) {
    fragments.push(current);
  }

  if (!anyRemoved) {
    return null;
  }

  const out: SketchStroke[] = [];
  for (const frag of fragments) {
    if (frag.length < 2) continue;
    let fragLen = 0;
    for (let i = 1; i < frag.length; i += 1) {
      fragLen += Math.hypot(frag[i][0] - frag[i - 1][0], frag[i][1] - frag[i - 1][1]);
    }
    if (fragLen < 2.5) continue;
    out.push({
      ...stroke,
      p: frag,
    });
  }
  return out;
}

const SKETCH_TEXT_FONT_FAMILY = '"IBM Plex Sans", system-ui, -apple-system, sans-serif';

export function buildSketchTextFont(item: Pick<SketchTextItem, "fontSize" | "bold" | "italic">): string {
  const size = Math.min(64, Math.max(12, Math.round(item.fontSize ?? 22)));
  const weight = item.bold ? "700" : "400";
  const style = item.italic ? "italic" : "normal";
  return `${style} ${weight} ${size}px ${SKETCH_TEXT_FONT_FAMILY}`;
}

export function wrapSketchTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const limit = Math.max(40, maxWidth);
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push("");
      continue;
    }
    const words = para.split(/(\s+)/);
    let current = "";
    for (const token of words) {
      const candidate = current + token;
      if (ctx.measureText(candidate).width <= limit || current.length === 0) {
        if (ctx.measureText(candidate).width > limit && token.trim().length > 0 && current.length === 0) {
          // Break very long single tokens cleanly
          let chunk = "";
          for (const ch of token) {
            if (chunk.length > 0 && ctx.measureText(chunk + ch).width > limit) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        } else {
          current = candidate;
        }
      } else {
        lines.push(current.trimEnd());
        current = token.trimStart();
        if (current.length > 0 && ctx.measureText(current).width > limit) {
          let chunk = "";
          for (const ch of current) {
            if (chunk.length > 0 && ctx.measureText(chunk + ch).width > limit) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    lines.push(current);
  }
  return lines.length > 0 ? lines : [""];
}

export function estimateSketchTextHeight(
  ctx: CanvasRenderingContext2D,
  item: SketchTextItem
): number {
  const fontSize = Math.min(64, Math.max(12, Math.round(item.fontSize ?? 22)));
  const lineHeight = Math.round(fontSize * 1.42);
  ctx.save();
  ctx.font = buildSketchTextFont(item);
  const lines = wrapSketchTextLines(ctx, item.text, item.w);
  ctx.restore();
  return Math.max(lineHeight, lines.length * lineHeight);
}

export function drawSketchTextItem(
  ctx: CanvasRenderingContext2D,
  item: SketchTextItem,
  colorCss: string
): void {
  if (!item.text) return;
  const fontSize = Math.min(64, Math.max(12, Math.round(item.fontSize ?? 22)));
  const lineHeight = Math.round(fontSize * 1.42);
  const align = item.align ?? "left";

  ctx.save();
  ctx.font = buildSketchTextFont(item);
  ctx.textBaseline = "top";
  ctx.textAlign = align;
  const lines = wrapSketchTextLines(ctx, item.text, item.w);
  const anchorX =
    align === "center"
      ? item.x + item.w / 2
      : align === "right"
        ? item.x + item.w
        : item.x;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const ly = item.y + i * lineHeight;
    if (!line) continue;

    const lineW = ctx.measureText(line).width;
    const drawLeft =
      align === "center"
        ? anchorX - lineW / 2
        : align === "right"
          ? anchorX - lineW
          : anchorX;

    if (item.highlight) {
      ctx.fillStyle = item.highlight;
      ctx.fillRect(drawLeft - 3, ly - 1, lineW + 6, fontSize + 4);
    }

    ctx.fillStyle = colorCss;
    ctx.fillText(line, anchorX, ly);

    if (item.underline) {
      ctx.strokeStyle = colorCss;
      ctx.lineWidth = Math.max(1.2, fontSize * 0.065);
      const uy = ly + fontSize + 2;
      ctx.beginPath();
      ctx.moveTo(drawLeft, uy);
      ctx.lineTo(drawLeft + lineW, uy);
      ctx.stroke();
    }
  }
  ctx.restore();
}
