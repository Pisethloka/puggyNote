export type SketchColorId =
  | "ink"
  | "burgundy"
  | "blue"
  | "green"
  | "amber"
  | "plum";

export type SketchTool = "pen" | "hl" | "eraser";
export type SketchPaperBg = "plain" | "ruled" | "grid";

export interface SketchStroke {
  /** 'pen' = opaque ink, 'hl' = translucent highlighter */
  t: "pen" | "hl";
  c: SketchColorId;
  /** base stroke width in logical px */
  s: number;
  /** points: [x, y, pressure] */
  p: Array<[number, number, number]>;
}

export interface SketchDocument {
  v: 1;
  w?: number;
  h: number;
  bg: SketchPaperBg;
  strokes: SketchStroke[];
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

export const SKETCH_MIN_HEIGHT = 240;
export const SKETCH_MAX_HEIGHT = 6000;
export const SKETCH_INLINE_MAX_HEIGHT = 720;
export const SKETCH_DEFAULT_HEIGHT = 340;

export const PEN_NOTE_DEFAULT_WIDTH = 960;
export const PEN_NOTE_DEFAULT_HEIGHT = 1400;
export const PEN_NOTE_MIN_HEIGHT = 800;
export const PEN_NOTE_STEP_HEIGHT = 600;

const PEN_NOTE_FENCE_RE = /^\s*```pen-note\s*\r?\n([\s\S]*?)\r?\n```\s*$/i;

const VALID_COLORS = new Set<SketchColorId>(SKETCH_COLORS.map((c) => c.id));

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

export function createEmptySketchDocument(): SketchDocument {
  return {
    v: 1,
    h: SKETCH_DEFAULT_HEIGHT,
    bg: "plain",
    strokes: [],
  };
}

export function createEmptyPenNoteDocument(bg: SketchPaperBg = "ruled"): SketchDocument {
  return {
    v: 1,
    w: PEN_NOTE_DEFAULT_WIDTH,
    h: PEN_NOTE_DEFAULT_HEIGHT,
    bg,
    strokes: [],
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
    const bg: SketchPaperBg =
      parsed.bg === "ruled" || parsed.bg === "grid" ? parsed.bg : "plain";
    const w = clampWidth(parsed.w);
    const h = clampHeight(parsed.h, defaultHeight);
    const rawStrokes = Array.isArray(parsed.strokes) ? parsed.strokes : [];
    const strokes: SketchStroke[] = [];
    for (const st of rawStrokes) {
      if (!st || !Array.isArray(st.p) || st.p.length === 0) continue;
      const t: "pen" | "hl" = st.t === "hl" ? "hl" : "pen";
      const c: SketchColorId = VALID_COLORS.has(st.c as SketchColorId)
        ? (st.c as SketchColorId)
        : "ink";
      const s = Number.isFinite(Number(st.s))
        ? Math.min(28, Math.max(1, round1(Number(st.s))))
        : t === "hl"
          ? 14
          : 2.5;
      const points: Array<[number, number, number]> = [];
      for (const pt of st.p) {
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
      if (points.length > 0) {
        strokes.push({ t, c, s, p: points });
      }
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
    bg: doc.bg === "ruled" || doc.bg === "grid" ? doc.bg : "plain",
    strokes: doc.strokes.map((st) => ({
      t: st.t === "hl" ? "hl" : "pen",
      c: VALID_COLORS.has(st.c) ? st.c : "ink",
      s: Math.min(28, Math.max(1, round1(st.s))),
      p: st.p.map(([x, y, p]) => [
        round1(x),
        round1(y),
        Math.min(1, Math.max(0.1, round1(p > 0 ? p : 0.5))),
      ]),
    })),
  };
  return JSON.stringify(clean);
}

export function parsePenNoteContent(content: string): SketchDocument {
  const match = content.match(PEN_NOTE_FENCE_RE);
  if (!match) return createEmptyPenNoteDocument("ruled");
  const parsed = parseSketchPayload(match[1], PEN_NOTE_DEFAULT_HEIGHT);
  return {
    ...parsed,
    w: parsed.w ?? PEN_NOTE_DEFAULT_WIDTH,
    h: Math.max(PEN_NOTE_MIN_HEIGHT, parsed.h),
  };
}

export function serializePenNoteContent(doc: SketchDocument): string {
  const normalized: SketchDocument = {
    ...doc,
    w: doc.w ?? PEN_NOTE_DEFAULT_WIDTH,
    h: Math.max(PEN_NOTE_MIN_HEIGHT, doc.h),
  };
  return `\`\`\`pen-note\n${serializeSketchPayload(normalized)}\n\`\`\``;
}

export function extractPenNoteSvgPreview(
  content: string,
  maxStrokes = 48
): {
  width: number;
  height: number;
  bg: SketchPaperBg;
  paths: Array<{
    d: string;
    color: SketchColorId;
    width: number;
    isHighlighter: boolean;
  }>;
} | null {
  if (!isPenNoteContent(content)) return null;
  const doc = parsePenNoteContent(content);
  const width = doc.w ?? PEN_NOTE_DEFAULT_WIDTH;
  const previewHeight = Math.max(540, Math.min(doc.h, 760));
  const paths: Array<{
    d: string;
    color: SketchColorId;
    width: number;
    isHighlighter: boolean;
  }> = [];

  for (const stroke of doc.strokes.slice(0, maxStrokes)) {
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
    bg: doc.bg,
    paths,
  };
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
  resolvedColor: string
): void {
  const pts = stroke.p;
  if (pts.length === 0) return;

  ctx.save();
  ctx.strokeStyle = resolvedColor;
  ctx.fillStyle = resolvedColor;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = stroke.t === "hl" ? 0.32 : 1;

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

  // Smooth variable-pressure pen segments using quadratic midpoints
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
