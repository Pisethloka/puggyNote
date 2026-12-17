export type SketchColorId =
  | "ink"
  | "burgundy"
  | "blue"
  | "green"
  | "amber"
  | "plum";

export type SketchColorValue = SketchColorId | `#${string}`;
export type SketchTool = "pen" | "hl" | "eraser" | "lasso" | "hand";
export type SketchBrush = "ballpoint" | "fountain" | "pencil" | "brush" | "hl";
export type PenBrushStyle = "ballpoint" | "fountain" | "pencil" | "brush";
export type SketchLineStyle = "solid" | "dashed" | "dotted";
export type SketchPaperBg = "plain" | "ruled" | "grid" | "cornell" | "music";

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
  name?: string;
}

export interface SketchPdfBgRef {
  attId: string;
  page: number;
  label?: string;
}

export interface SketchPage {
  id: string;
  w?: number;
  h: number;
  bg?: SketchPaperBg;
  pdfBg?: SketchPdfBgRef;
  images?: SketchImageItem[];
  strokes: SketchStroke[];
}

export interface SketchAudioMemo {
  id: string;
  url: string;
  filename: string;
  durationMs: number;
  createdAt: string;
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
  { id: "ink", label: "Ink", cssVar: "--text-primary", fallback: "#1c1b1a" },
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
  { id: "plain", label: "Blank" },
  { id: "ruled", label: "Ruled" },
  { id: "grid", label: "Grid" },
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
export const PEN_NOTE_MIN_HEIGHT = 800;
export const PEN_NOTE_STEP_HEIGHT = 600;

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
  "grid",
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
    ? Math.min(40, Math.max(1, round1(Number(raw.s))))
    : t === "hl"
      ? 14
      : 2.5;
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
        ? Math.min(1, Math.max(0.1, round1(pRaw)))
        : 0.5;
    points.push([round1(x), round1(y), p]);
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
    ...(name ? { name } : {}),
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

function sanitizeFavorites(raw: unknown): SketchFavoriteSlot[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_FAVORITE_SLOTS.map((slot) => ({ ...slot }));
  }
  const slots: SketchFavoriteSlot[] = [];
  for (let i = 0; i < 3; i += 1) {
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
    memos.push({ id: m.id.trim(), url, filename, durationMs, createdAt });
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
        pages.push({
          id:
            typeof rawPage.id === "string" && rawPage.id.trim()
              ? rawPage.id.trim()
              : `p${idx + 1}`,
          w: pageW,
          h: pageH,
          bg: pageBg,
          ...(pdfBg ? { pdfBg } : {}),
          ...(images.length > 0 ? { images } : {}),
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
    const favorites = sanitizeFavorites(parsed.favorites);

    return {
      v: 2,
      w: defaultW,
      h: defaultH,
      bg: defaultBg,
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
    const out: SketchPage = {
      id: pg.id?.trim() || `p${idx + 1}`,
      w: cleanW,
      h: cleanH,
      bg: cleanBg,
      ...(pg.pdfBg?.attId ? { pdfBg: pg.pdfBg } : {}),
      ...(images.length > 0 ? { images } : {}),
      strokes,
    };
    return out;
  });

  const payload: PenNoteDocument = {
    v: 2,
    w: defaultW,
    h: defaultH,
    bg: defaultBg,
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

export function extractPenNoteSvgPreview(
  content: string,
  maxStrokes = 56
): {
  width: number;
  height: number;
  bg: SketchPaperBg;
  pdfBgAttId?: string;
  pageCount: number;
  audioCount: number;
  paths: Array<{
    d: string;
    color: SketchColorValue;
    width: number;
    isHighlighter: boolean;
  }>;
} | null {
  if (!isPenNoteContent(content)) return null;
  const doc = parsePenNoteContent(content);
  const firstPage = doc.pages[0];
  const width = firstPage?.w ?? doc.w ?? PEN_NOTE_DEFAULT_WIDTH;
  const pageH = firstPage?.h ?? doc.h;
  const previewHeight = Math.max(540, Math.min(pageH, 760));
  const strokes = firstPage?.strokes ?? [];
  const paths: Array<{
    d: string;
    color: SketchColorValue;
    width: number;
    isHighlighter: boolean;
  }> = [];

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

  return {
    width,
    height: previewHeight,
    bg: firstPage?.bg ?? doc.bg,
    pdfBgAttId: firstPage?.pdfBg?.attId,
    pageCount: doc.pages.length,
    audioCount: doc.audio?.length ?? 0,
    paths,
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

  if (bg === "ruled") {
    ctx.globalAlpha = 0.28;
    for (let y = 44; y < height; y += 36) {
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
  } else if (bg === "grid") {
    ctx.globalAlpha = 0.24;
    for (let x = 32; x < width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();
    }
    for (let y = 32; y < height; y += 32) {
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

export function renderStrokeToCanvas(
  ctx: CanvasRenderingContext2D,
  stroke: SketchStroke,
  resolvedColor: string,
  options?: { opacityScale?: number }
): void {
  const pts = stroke.p;
  if (pts.length === 0) return;

  const opacityScale =
    typeof options?.opacityScale === "number"
      ? Math.max(0.05, Math.min(1, options.opacityScale))
      : 1;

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
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const midX = (prev[0] + cur[0]) / 2;
      const midY = (prev[1] + cur[1]) / 2;
      ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const brush = stroke.b ?? "ballpoint";
  if (stroke.ls === "d") {
    ctx.setLineDash([Math.max(6, stroke.s * 3.2), Math.max(5, stroke.s * 2.2)]);
  } else if (stroke.ls === "t") {
    ctx.setLineDash([Math.max(1, stroke.s * 0.25), Math.max(5, stroke.s * 2.1)]);
  }

  if (brush === "brush") {
    let prevMidX = pts[0][0];
    let prevMidY = pts[0][1];
    for (let i = 1; i < pts.length; i += 1) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const midX = (prev[0] + cur[0]) / 2;
      const midY = (prev[1] + cur[1]) / 2;
      const pressure = cur[2] > 0 ? cur[2] : 0.5;
      ctx.lineWidth = Math.max(1.2, stroke.s * (0.4 + pressure * 1.45));
      ctx.beginPath();
      ctx.moveTo(prevMidX, prevMidY);
      ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
      ctx.stroke();
      prevMidX = midX;
      prevMidY = midY;
    }
    const tail = pts[pts.length - 1];
    ctx.lineWidth = Math.max(1.2, stroke.s * 0.5);
    ctx.beginPath();
    ctx.moveTo(prevMidX, prevMidY);
    ctx.lineTo(tail[0], tail[1]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (brush === "pencil") {
    let prevMidX = pts[0][0];
    let prevMidY = pts[0][1];
    for (let i = 1; i < pts.length; i += 1) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const midX = (prev[0] + cur[0]) / 2;
      const midY = (prev[1] + cur[1]) / 2;
      const pressure = cur[2] > 0 ? cur[2] : 0.5;
      const w = Math.max(0.8, stroke.s * (0.55 + pressure * 0.65));

      ctx.globalAlpha = Math.min(0.92, (0.36 + pressure * 0.48) * opacityScale);
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(prevMidX, prevMidY);
      ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
      ctx.stroke();

      // Subtle graphite grain parallel pass
      ctx.globalAlpha = Math.min(0.45, (0.14 + pressure * 0.2) * opacityScale);
      ctx.lineWidth = Math.max(0.6, w * 0.65);
      const jitter = ((i % 3) - 1) * 0.55;
      ctx.beginPath();
      ctx.moveTo(prevMidX + jitter, prevMidY - jitter);
      ctx.quadraticCurveTo(prev[0] - jitter, prev[1] + jitter, midX + jitter, midY);
      ctx.stroke();

      prevMidX = midX;
      prevMidY = midY;
    }
    ctx.restore();
    return;
  }

  if (brush === "fountain") {
    let prevMidX = pts[0][0];
    let prevMidY = pts[0][1];
    for (let i = 1; i < pts.length; i += 1) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const midX = (prev[0] + cur[0]) / 2;
      const midY = (prev[1] + cur[1]) / 2;
      const dx = cur[0] - prev[0];
      const dy = cur[1] - prev[1];
      const angle = Math.atan2(dy, dx);
      const nibFactor = 0.45 + 0.55 * Math.abs(Math.sin(angle - Math.PI / 4));
      const pressure = cur[2] > 0 ? cur[2] : 0.5;
      ctx.lineWidth = Math.max(0.85, stroke.s * (0.45 + pressure * 1.15) * nibFactor);
      ctx.beginPath();
      ctx.moveTo(prevMidX, prevMidY);
      ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
      ctx.stroke();
      prevMidX = midX;
      prevMidY = midY;
    }
    const tail = pts[pts.length - 1];
    ctx.lineWidth = Math.max(0.85, stroke.s * 0.55);
    ctx.beginPath();
    ctx.moveTo(prevMidX, prevMidY);
    ctx.lineTo(tail[0], tail[1]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Ballpoint: crisp variable-pressure quadratic midpoints
  let prevMidX = pts[0][0];
  let prevMidY = pts[0][1];
  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const midX = (prev[0] + cur[0]) / 2;
    const midY = (prev[1] + cur[1]) / 2;
    const pressure = cur[2] > 0 ? cur[2] : 0.5;
    ctx.lineWidth = Math.max(0.9, stroke.s * (0.55 + pressure * 0.85));
    ctx.beginPath();
    ctx.moveTo(prevMidX, prevMidY);
    ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
    ctx.stroke();
    prevMidX = midX;
    prevMidY = midY;
  }
  const tail = pts[pts.length - 1];
  ctx.lineWidth = Math.max(0.9, stroke.s * (0.55 + (tail[2] > 0 ? tail[2] : 0.5) * 0.85));
  ctx.beginPath();
  ctx.moveTo(prevMidX, prevMidY);
  ctx.lineTo(tail[0], tail[1]);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws only newly added points [fromIndex..end] for opaque pen strokes
 * in O(1) time during active stylus movement without clearing the live layer.
 */
export function renderStrokeSegment(
  ctx: CanvasRenderingContext2D,
  stroke: SketchStroke,
  fromIndex: number,
  resolvedColor: string
): void {
  const pts = stroke.p;
  if (pts.length === 0 || stroke.t === "hl" || stroke.ls) return;
  const start = Math.max(1, fromIndex);
  if (start >= pts.length) return;

  ctx.save();
  ctx.strokeStyle = resolvedColor;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const brush = stroke.b ?? "ballpoint";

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

    if (brush === "pencil") {
      const w = Math.max(0.8, stroke.s * (0.55 + pressure * 0.65));
      ctx.globalAlpha = Math.min(0.92, 0.36 + pressure * 0.48);
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
      ctx.stroke();
    } else if (brush === "brush") {
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(1.2, stroke.s * (0.4 + pressure * 1.45));
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
      ctx.stroke();
    } else if (brush === "fountain") {
      const angle = Math.atan2(cur[1] - prev[1], cur[0] - prev[0]);
      const nibFactor = 0.45 + 0.55 * Math.abs(Math.sin(angle - Math.PI / 4));
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(0.85, stroke.s * (0.45 + pressure * 1.15) * nibFactor);
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
      ctx.stroke();
    } else {
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(0.9, stroke.s * (0.55 + pressure * 0.85));
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
      ctx.stroke();
    }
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
    p: stroke.p.map(([x, y, pr]) => [round1(x + dx), round1(y + dy), pr]),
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
      round1(originX + (x - originX) * sx),
      round1(originY + (y - originY) * sy),
      pr,
    ]),
  };
}
